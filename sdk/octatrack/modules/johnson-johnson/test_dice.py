"""Exercise the actual decimator on a repeatable DICE hit, without a unit or firmware."""
import math
import unittest
from pathlib import Path

from verify import G, HERE, TABLE, assemble, knobs, stream, v

FS = 44100
SCALE = (1 << 23) - 1


def sine(hz, amplitude):
    return [round(SCALE * amplitude * math.sin(2 * math.pi * hz * i / FS)) for i in range(4096)]


def settings(program, move=127, kind=4):
    return knobs(TYPE=kind, VOIC=program, MOVE=move, MIX=127, SEED=11, MODE=0, DENS=127)


@unittest.skipUnless(G.tools_present(HERE), "requires dsp_asm, dsp_disasm and dsp_host")
class DiceDecimator(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = cls.enterClassContext(G.workdir('jj-dice-'))
        cls.asm = assemble(Path(tmp))

    def render(self, signal, row, phase, *, rows=None, split=None, step=13):
        # Seed 11 picks DECI on step 14. Drive both cores on identical input.
        pair = [G.Instance(signal, knobs=row, rows=rows, core=core) for core in (0, 1)]
        image = self.asm.image(extra=TABLE, x=stream(step, phase))
        result = G.run(self.asm, pair, image=image, split=split, guard=True)
        self.assertEqual(*result.outputs)
        self.assertFalse(any(result.clobbers) or any(result.stray))
        return result.outputs[0][0]

    def test_quiet_slices_survive(self):
        tone = sine(220, .10)
        for program, path in enumerate(v.HOLDS):
            with self.subTest(program=program + 1):
                phase = path.index(max(path)) * 2048
                wet = self.render(tone, settings(program, 64), phase)[512:]
                rms = math.sqrt(sum(x * x for x in wet) / len(wet)) / SCALE
                self.assertGreater(rms, .05)
                self.assertLess(rms, .09)
        # Direct 2BIT still has its deliberate quarter-scale threshold.
        self.assertEqual(self.render(tone, settings(4, kind=1), 6144), [0] * len(tone))

    def test_long_holds_soften_both_edges(self):
        tone = sine(440, .75)
        for program, path in enumerate(v.HOLDS):
            if max(path) <= 11:
                continue
            with self.subTest(program=program + 1):
                phase = path.index(max(path)) * 2048
                wet = self.render(tone, settings(program), phase)
                self.assertEqual(wet, self.render(tone, settings(program), phase, split=1))
                self.assertGreater(max(wet), .2 * SCALE)
                self.assertLess(min(wet), -.2 * SCALE)
                self.assertLess(max(abs(a - b) for a, b in zip(wet, wet[1:])), .12 * SCALE)

    def test_direct_deci_does_not_lend_dice_a_long_hold(self):
        direct = settings(5, kind=1)
        signal = [round(.7 * SCALE)] * 16 + [0] * 240
        # The late P6 hold normally lasts 155 samples. Change TYPE after 16.
        held = self.render(signal, direct, 32000)
        changed = self.render(signal, direct, 32000, rows={0: direct, 1: settings(5)})
        self.assertEqual(held[:16], changed[:16])
        self.assertGreater(held[128], .6 * SCALE)
        self.assertLess(max(map(abs, changed[128:])), .001 * SCALE)

    def test_hot_transients_at_the_start_of_the_sweep(self):
        square = [round(.8 * SCALE) * (1 if i % 16 < 8 else -1) for i in range(4096)]
        for program in (5, 6):
            wet = self.render(square, settings(program), 0)
            self.assertLess(max(abs(a - b) for a, b in zip(wet, wet[1:])), .2 * SCALE)
            self.assertGreater(max(wet), .1 * SCALE)

    def test_long_hold_returns_to_digital_silence(self):
        for sign in (-1, 1):
            signal = [sign * round(.9 * SCALE)] * 512 + [0] * 2048
            wet = self.render(signal, settings(5), 32000)
            self.assertEqual(wet[-1024:], [0] * 1024)

    def test_other_picks_and_short_clean_holds_are_unchanged(self):
        signal = G.noise(2048, .45, 37)
        for step, kind in ((2, 0), (3, 2), (4, 3), (13, 1)):
            with self.subTest(step=step + 1):
                dice = self.render(signal, settings(6, 32), 24576, step=step)
                direct = self.render(signal, settings(6, 32, kind), 24576, step=step)
                self.assertEqual(dice, direct)


if __name__ == '__main__':
    unittest.main()
