"""FM Synth on the DSP (dsp/send.c, dsp/engine.asm) against its ColdFire renderer, one frame at a time.

Both run poly.s with the same notes on a ColdFire core. One renders; the other sends its record to the assembled
engine in a DSP56300 interpreter. The two outputs are compared at the 16 bits the ColdFire ships.
Needs Unicorn, the ColdFire toolchain and octabam's emulator build (sdk/octatrack/tools/source_engine.py).
"""
import importlib.util
from pathlib import Path
import random
import re
import struct
import sys
import tempfile
import unittest

from test_envelope import SOURCE, TOOLS, Voice
from test_silence import T, build
import test_silence

HERE = Path(__file__).resolve().parent
SDK = SOURCE.parents[5]
sys.path[:0] = [str(SDK / 'octatrack/tools'), str(SDK / 'machines/octatrack/module-adapters')]
import fm_dsp_source  # noqa: E402
import fm_runtime  # noqa: E402
import hook_engines  # noqa: E402
import source_engine  # noqa: E402

RECORD = 0x80001c90 + 336 * T
LEASE = '''
        .global modwerk_controller_write_begin, modwerk_controller_write_end, lease_grants, lease_begins, lease_ends, lease_args
modwerk_controller_write_begin:
        addq.l  #1,lease_begins
        move.l  4(%sp),%d0
        move.l  %d0,lease_args
        move.l  8(%sp),%d0
        move.l  %d0,lease_args+4
        move.l  lease_grants,%d0
        rts
modwerk_controller_write_end:
        addq.l  #1,lease_ends
        moveq   #1,%d0
        rts
        .balign 4
lease_grants: .long 1
lease_begins: .long 0
lease_ends:   .long 0
lease_args:   .long 0, 0
'''


def build_sender():
    """The composed poly.s with the sender and a scripted write lease linked beside it."""
    with tempfile.TemporaryDirectory() as folder:
        poly, send, lease = (Path(folder) / name for name in ('dsp-poly.s', 'send.s', 'lease.s'))
        poly.write_text(fm_dsp_source.with_sender(fm_runtime.hook_callbacks(SOURCE.read_text())))
        fm_dsp_source.sender(HERE, send)
        lease.write_text(LEASE)
        return build([], poly, (send, lease))


class Player(Voice):
    """A Voice whose two halves go into the packer's own record, as on the instrument."""
    engine = None  # a SourceEngine: this one sends

    def frame(self, ping, start=None, glide=0):
        u, s, split = self.u, self.sym, start or 0
        u.mem_write(s['PING_AT'], struct.pack('>I', ping))
        u.mem_write(s['GLIDE_AT'], bytes([glide]))
        u.mem_write(s['NIBBLE'], bytes(0x10 | start if t == T and start is not None else 0 for t in range(8)))
        u.mem_write(s['po_clock'] + s['CK_FRAMES'], struct.pack('>I', self.frames))
        self.frames += 1
        base = RECORD + ping * 0xa80
        u.mem_write(base, bytes([0xa5]) * 336)
        u.mem_write(s['CURSOR'], struct.pack('>I', base))
        used = self.count
        self.call('fm_frame')
        if start is not None:
            self.call('fm_start', T)
        routed = bool(u.mem_read(s['fm_fr'] + s['FR_ROUTE'], 1)[0] >> T & 1)
        for ours, first, last in ((self.slot, 0, split), (routed, split, 16)):
            if ours:
                Voice.__mro__[1].call(self, 'sy_render', T, ping, first, last)
            else:  # stock's silent supplier
                at = self.read(s['CURSOR'], 4)
                u.mem_write(at, struct.pack('>4I', last - first, 0, 0x04000000, 0) + bytes(8 * (last - first)))
                u.mem_write(s['CURSOR'], struct.pack('>I', at + 16 + 8 * (last - first)))
        self.slot, self.cost = routed, self.count - used
        u.mem_write(s['NIBBLE'], bytes(8))
        assert self.read(s['CURSOR'], 4) == base + 32 + 128
        return struct.unpack('>84I', u.mem_read(base, 336))

    frames = 100
    cost = 0

    def play(self, start=None, glide=0):
        """The frame's 16 samples as stock's source or the engine leaves them, at the ColdFire's 16 bits."""
        self.ping ^= 1
        self.call_params()
        longs = self.frame(self.ping, start, glide)
        self.spent = 0
        if self.engine:
            words = [h for v in longs for h in (v >> 16, v & 0xffff)]
            out, self.spent = self.engine.track(words, T & 3)
            self.sent = out is not None
            if out is not None:
                assert out[::2] == out[1::2]
                return [(v - (v >> 23 << 24)) / 256 for v in out[::2]]
        out, at = [], 0
        for _ in range(2):
            count, _, rate, _ = longs[at:at + 4]
            assert rate == 0x04000000
            pcm = longs[at + 4:at + 4 + 2 * count]
            assert pcm[::2] == pcm[1::2]
            out += [(v - (v >> 31 << 32)) / 65536 for v in pcm[::2]]
            at += 4 + 2 * count
        assert len(out) == 16
        return out

    def call_params(self):
        self.u.mem_write(test_silence.REC, struct.pack('>6H', *(v << 8 for v in self.params)))

    def grant(self, yes):
        self.u.mem_write(self.sym['lease_grants'], struct.pack('>I', yes))

    def voices(self, n):
        self.u.mem_write(self.lane + 8, bytes([n]))


READY = TOOLS and importlib.util.find_spec('unicorn') and source_engine.available()


@unittest.skipUnless(READY, 'needs Unicorn, the ColdFire toolchain and octabam\'s DSP56300 interpreter')
class OnTheDsp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as folder:
            poly = Path(folder) / 'poly.s'
            poly.write_text(fm_runtime.hook_callbacks(SOURCE.read_text()))
            cls.cpu = build([], poly)
        cls.dsp = build_sender()
        cls.engine = source_engine.SourceEngine((HERE / 'dsp/engine.asm').read_text(), {0x7c00: hook_engines.fm_x()})

    def pair(self, **kw):
        self.engine.reset()
        a, b = Player(self.cpu, **kw), Player(self.dsp, **kw)
        b.engine = self.engine
        b.u.mem_write(b.lane + 11, bytes([20])); a.u.mem_write(a.lane + 11, bytes([20]))
        for m in (a, b):
            m.transport(1)
        return a, b

    def same(self, pair, tolerance=1, **kw):
        x, y = (m.play(**kw) for m in pair)
        worst = max(abs(p - q) for p, q in zip(x, y))
        self.assertLessEqual(worst, tolerance, (kw, x, y))
        return x, worst

    def both(self, pair, name, *args):
        for m in pair:
            getattr(m, name)(*args)

    def test_the_layout_the_sender_names_is_poly_s(self):
        """send.c's offsets are poly.s's; the sender never reads a renamed or moved field."""
        text, code = SOURCE.read_text(), (HERE / 'dsp/send.c').read_text()
        at = lambda name: int(re.search(r'\.set +%s, *(\d+)' % name, text)[1])
        for i, field in enumerate(('PHC', 'PHM', 'ENV', 'INC', 'INCM', 'IEFF', 'GAIN', 'FB', 'LASTM')):
            self.assertEqual((at('S_' + field), at('V_' + field)), (4 * i, 4 * i))
        for macro, name in re.findall(r'#define (\w+)\(\w\) AT\(\w+, \w, (\d+)\)', code):
            self.assertEqual(at(macro), int(name), macro)
        self.assertEqual((at('CK_FRAMES'), at('ST_STRIDE'), at('V_STRIDE')), (12, 128, 64))

    def test_one_voice_is_sample_exact(self):
        """VOIC 1 over splits at every sample, warm and cold retriggers, release, feedback and moving controls."""
        pair, rnd = self.pair(attack=3, release=40), random.Random(1)
        for i in range(400):
            self.params(pair, rnd, i)
            if i % 97 == 60:
                self.both(pair, 'release')
            start = rnd.randrange(16) if i % 23 == 0 else None
            self.same(pair, 0, start=start)

    def params(self, pair, rnd, i):
        if i % 7 == 0:
            new = [rnd.randrange(30, 100), rnd.randrange(0, 128), rnd.randrange(128), 64, rnd.choice((0, 0, rnd.randrange(128))), rnd.randrange(128)]
            for m in pair:
                m.params = list(new)

    def test_chords_and_changes_between_one_voice_and_chords(self):
        """VOIC 1-4 changing at every START: the tails of the chord and the mono voice fade in both, within one step."""
        rnd, exact = random.Random(2), 0
        for hold in (127, 20):
            pair = self.pair(attack=2, release=50, hold=hold)
            for i in range(400):
                self.params(pair, rnd, i)
                if i % 61 == 40:
                    self.both(pair, 'release')
                start = None
                if i % 13 == 0:
                    self.both(pair, 'voices', rnd.choice((1, 1, 2, 3, 4)))
                    start = rnd.randrange(16)
                _, worst = self.same(pair, 2, start=start)
                exact += worst == 0
        self.assertGreater(exact, 100)

    def test_every_split_of_a_running_note(self):
        """A trig that splits a sounding frame at s: both halves come from the engine, in one lease."""
        for voices in (1, 4):
            for split in range(16):
                pair = self.pair(voices=voices)
                self.same(pair, 1, start=0)
                for _ in range(4):
                    self.same(pair, 1)
                before = [pair[1].read(pair[1].sym[n], 4) for n in ('lease_begins', 'lease_ends')]
                self.same(pair, 1, start=split)
                self.assertTrue(pair[1].sent)
                self.assertEqual([pair[1].read(pair[1].sym[n], 4) for n in ('lease_begins', 'lease_ends')], [v + 1 for v in before])
        m = pair[1]
        self.assertEqual((m.read(m.sym['lease_args'], 4), m.read(m.sym['lease_args'] + 4, 4)), (m.sym['fm_dsp_frame'], 32))

    def test_sender_writes_only_the_packed_words(self):
        """One signature pair, then one header and eight words per voice, even across a chord change."""
        import unicorn
        pair = self.pair(voices=1, attack=2, release=50)
        m = pair[1]
        writes = []
        def capture(cpu, access, addr, size, value, data):
            if m.read(m.sym['lease_begins'], 4) != m.read(m.sym['lease_ends'], 4):
                writes.append((addr, size, value & 0xffffffff))
        m.u.hook_add(unicorn.UC_HOOK_MEM_WRITE, capture, begin=0x80001c90, end=0x80001c90 + 2 * 0xa80 - 1)
        for i in range(64):
            if i % 4 == 0:
                self.both(pair, 'voices', 4 if i % 8 == 0 else 1)
            writes.clear()
            self.same(pair, 2, start=i // 4 if i % 4 == 0 else None)
            self.assertTrue(m.sent)
            base = RECORD + m.ping * 0xa80
            self.assertEqual([(a, size) for a, size, _ in writes], [(base + 4 * j, 4) for j in range(len(writes))])
            words = [v for _, _, v in writes]
            self.assertEqual(words[:2], [0x464d0000] * 2)
            at = 2
            samples = 0
            while at < len(words):
                head = words[at]
                samples += head >> 16
                self.assertLessEqual(head & 255, 5)
                at += 1 + 8 * (head & 255)
            self.assertEqual((at, samples), (len(words), 16))
            self.assertLessEqual(len(words), 84)

    def test_no_engine_is_the_coldfire_renderer(self):
        """A refused lease: every frame is the ColdFire's own, and the record never carries the signature."""
        for voices in (1, 3):
            pair = self.pair(voices=voices)
            pair[1].grant(0)
            for i in range(100):
                self.same(pair, 0, start=i % 16 if i % 17 == 0 else None)
                self.assertFalse(pair[1].sent)
            self.assertEqual(pair[1].read(pair[1].sym['lease_ends'], 4), 0)

    def test_the_engine_arrives_and_leaves_during_a_note(self):
        """Placing or losing the engine under a note changes who renders, not the note: at most the held half (15
        samples before a trig) is silent, once, when it leaves in a split frame."""
        for voices in (1, 4):
            for split in (None, 9):
                pair = self.pair(voices=voices)
                for m in pair:
                    m.params[4] = 0  # without feedback a changed renderer leaves no history behind
                pair[1].grant(0)
                self.same(pair, 0, start=0)
                for i in range(1, 60):
                    if i == 20:
                        pair[1].grant(1)
                    if i == 40:
                        pair[1].grant(0)
                    start = split if i % 5 == 0 and split else None
                    if i == 40 and split:
                        x, y = (m.play(start) for m in pair)
                        self.assertEqual(y[:split], [0] * split)
                        self.assertEqual(x[split:], y[split:])
                    else:
                        self.same(pair, 1, start=start)
                    self.assertEqual(pair[1].sent, 20 <= i < 40 and not (i == 20 and start is not None))

    def test_rest_and_stop_are_silent_and_stock_s(self):
        """After a note ends its track is stock's again: no signature, no engine work beyond the chain's test."""
        pair = self.pair(voices=4, release=0)
        self.same(pair, 1, start=3)
        for _ in range(20):
            self.same(pair, 1)
        for m in pair:
            m.call('fm_hook_transport_stop'); m.transport(0)
        for _ in range(40):
            self.same(pair, 1)
        self.assertFalse(pair[1].sent)
        self.assertEqual((pair[1].play(), pair[1].spent), ([0] * 16, 9))
        pair[1].transport(1); pair[0].transport(1)
        self.same(pair, 1, start=0)

    def test_the_declared_price_is_the_dearest_frame(self):
        """The dearest record: a mono voice over four fading voices, split by a trig. Per sample, rounded up, with the
        chain's instructions for it and FM Synth's test on the core's three other tracks."""
        def voice(slot):
            return [0x1234, 0x5678] * 4 + [100, slot, 1, 16384, 0, 256, 77, 0x6000 + slot]
        record = [0x464d, 0, 0x464d, 0]
        for n in (7, 9):
            record += [n, 0x105] + voice(4) + [w for i in range(4) for w in voice(i)]
        self.assertEqual(len(record), 168)
        _, spent = self.engine.track(record, 3)
        _, other = self.engine.track([0] * 168)
        own = 1 + 1 + 2 + 2 + 1 + 2  # resident_dsp.chain_layout: site jsr, bra, two dormant members, bsr, trampoline
        cost = -(-(spent + own + 3 * (other + 1)) // 16)
        print('\nFM track at worst: %d instructions a frame, %d a sample' % (spent, cost))
        self.assertEqual(hook_engines.engine_price('fm'), (cost, 'executed'))

    def test_a_damaged_record_cannot_run_away(self):
        """Any words under the signature end inside the frame's budget and write nowhere else."""
        rnd = random.Random(3)
        for _ in range(300):
            record = [rnd.randrange(65536) for _ in range(168)]
            record[0] = record[2] = 0x464d
            if rnd.random() < .5:
                record[4:6] = [rnd.randrange(20), rnd.randrange(8)]
            out, spent = self.engine.track(record, rnd.randrange(4))
            self.assertLess(spent, 16 * 450)
        for at in range(0x7c00, 0x7e00):
            self.assertEqual(self.engine.x(at), hook_engines.fm_x()[at - 0x7c00])

    def test_cost(self):
        for voices in (1, 4):
            pair = self.pair(voices=voices)
            costs = []
            for i in range(80):
                self.same(pair, 1, start=0 if i == 0 else None)
                if i > 40:
                    costs.append([m.cost for m in pair] + [pair[1].spent])
            cpu, sender, dsp = (sum(c) / len(c) for c in zip(*costs))
            print('\nVOIC %d a frame: ColdFire %.0f instructions, with the DSP %.0f; DSP %.0f' % (voices, cpu, sender, dsp))
            self.assertLess(sender, cpu)


if __name__ == '__main__':
    unittest.main()
