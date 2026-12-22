"""Analog BD's DSP engine reads its record whatever the host port leaves above each word's 16 bits.

That byte is one latch, so it is the same for a whole record: $03 since stock's boot upload. The same notes run in a
DSP56300 interpreter with several; the audio must be the same, and every call must end. From $80 up the glue misses its
tag (it compares with b2 still set) and the record goes to the chain before a knob is read. Needs octabam's emulator build (sdk/octatrack/tools/source_engine.py).
"""
from pathlib import Path
import random
import shutil
import sys
import tempfile
import unittest

SDK = Path(__file__).resolve().parents[1]
MODULE = SDK / 'octatrack/modules/analog-bassdrum'
sys.path[:0] = [str(SDK / 'octatrack/tools'), str(SDK / 'machines/octatrack/module-adapters')]
import hook_engines  # noqa: E402
import source_engine  # noqa: E402

TYPE = 6  # knob: 0 the 808, else the 909


def source():
    """hook_engines' engine text and initial X from the module's folder, not from the generated SDK copy."""
    with tempfile.TemporaryDirectory() as folder:
        sdk = Path(folder).resolve()
        shutil.copytree(MODULE, sdk / 'modules/analog-bassdrum')
        (sdk / 'tools/build').mkdir(parents=True)
        for name in ('ab_image.py', 'ab_records.py'):
            shutil.copy(SDK / 'octabam/tools/build' / name, sdk / 'tools/build')
        return hook_engines.analog_text(sdk, source_engine.CONT)


@unittest.skipUnless(source_engine.available(), 'needs octabam\'s DSP56300 interpreter')
class Record(unittest.TestCase):
    def play(self, top):
        """200 blocks on four tracks: both models, every trig offset, moving knobs. -> audio, dearest call"""
        text, at, init = source()
        engine, rnd, out, most = source_engine.SourceEngine(text, {at: init}, forms=None), random.Random(909), [], 0
        for block in range(200):
            slot, record = block % 4, [0] * 168
            trig = rnd.random() < .3
            record[0], record[2], record[3] = 0xab09, 0x0909, int(trig)
            record[8:20] = [rnd.choice((0, 127, rnd.randrange(128))) for _ in range(12)]
            record[8 + TYPE] = slot & 1
            audio, spent = engine.track(record, slot, offset=block // 4 % 16, top=top)
            self.assertIsNotNone(audio, 'its own record was refused, block %d' % block)
            out.append(audio); most = max(most, spent)
        return out, most

    def test_top_bytes_change_nothing(self):
        clean, most = self.play(0)
        self.assertGreater(len({w for audio in clean for w in audio}), 1000)  # it plays
        for top in (3, 0x7f):
            with self.subTest(top=top):
                audio, spent = self.play(top)
                self.assertEqual(spent, most)
                self.assertEqual(audio, clean)

    def test_foreign_records_go_to_the_chain(self):
        text, at, init = source()
        engine = source_engine.SourceEngine(text, {at: init}, forms=None)
        for first, third in ((0xab09, 0), (0, 0x0909), (0xab08, 0x0909), (0x5346, 0x0909)):
            for top in (0, 3, 0x80, None):
                self.assertIsNone(engine.track([first, 0, third] + [0] * 165, top=top)[0])
        for top in (0x80, 0xff):
            self.assertIsNone(engine.track([0xab09, 0, 0x0909] + [127] * 165, top=top)[0])


if __name__ == '__main__':
    unittest.main()
