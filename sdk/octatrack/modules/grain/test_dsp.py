"""Grain on the DSP (dsp/send.h, dsp/engine.asm) against its own ColdFire renderer, gran_render, bit for bit.

The sender runs on this computer from the module's source; the assembled engine runs in a DSP56300 interpreter, called
as the base's chain calls it. Needs a C compiler and octabam's emulator build (sdk/octatrack/tools/source_engine.py).
"""
import ctypes
import re
import shutil
import struct
from pathlib import Path
import random
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
SDK = next(p for p in HERE.parents if (p / 'machines/octatrack/dsp-sites.json').exists())
sys.path[:0] = [str(SDK / 'octatrack/tools'), str(SDK / 'machines/octatrack/module-adapters')]
import coldfire_core  # noqa: E402
import grain_dsp_source  # noqa: E402
import hook_engines  # noqa: E402
import source_engine  # noqa: E402
from source_engine import RECORD  # noqa: E402

HANN, TRI, PERC, SQUARE = range(4)
STEPS = [(1, 0), (1, 0x80000000), (0, 0x80000000), (2, 0x05f2fbb8), (0, 0xffffffff)]


def signed(v, bits=16):
    return v - (v >> bits - 1 << bits)


def engine():
    """The assembled engine with its windows, in the interpreter."""
    text = (HERE / 'dsp/engine.asm').read_text()
    dsp = source_engine.SourceEngine(text, {hook_engines.GRAIN_X: [0] * hook_engines.GRAIN_WORDS})
    for i, w in enumerate(hook_engines.grain_tables()):   # in place of its last word
        dsp.lib.se_p(dsp.h, source_engine.ORG + len(dsp.words) - 1 + i, w)
    dsp.lib.se_alu.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint64), ctypes.c_int]
    return dsp


def halves(data):
    return [data[i] << 8 | data[i + 1] for i in range(0, len(data), 2)]


@unittest.skipUnless(source_engine.available(), 'needs octabam\'s DSP56300 interpreter')
class OnTheDsp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as work:
            out = Path(work) / 'send.so'
            subprocess.run(['cc', '-std=c11', '-O2', '-shared', '-fPIC', '-o', out, 'send_test.c'], cwd=HERE / 'dsp', check=True)
            cls.cf = ctypes.CDLL(str(out))
        cls.dsp = engine()
        cls.random = random.Random(11)

    def note(self, seed, bytes=2, channels=2, shape=HANN, edge=0, grains=6, loud=0, step=(1, 0)):
        self.cf.note(ctypes.c_uint32(seed), bytes, channels, shape, edge, grains, loud, step[0], ctypes.c_uint32(step[1]))

    def packet(self, first=0, n=None):
        """One frame a trig splits at `first`: ('runs', instructions). The packet must be what gran_render plays."""
        n = 16 - first if n is None else n
        at = 16 + 8 * first
        record = (ctypes.c_uint8 * 336)(*self.random.randbytes(336))
        want, without = ((ctypes.c_int32 * 64)() for _ in range(2))
        record[4] = record[5] = 0
        front = bytes(record[:at + 16])
        sent = self.cf.packet(record, at, n, want, without)
        self.assertGreaterEqual(sent, 0)
        self.assertEqual(want[:2 * n], without[:2 * n])                 # the ColdFire's own mix of what it sent
        self.assertEqual(bytes(record[:at + 16]), front)
        if not sent:
            self.assertFalse(any(want[:2 * n]) or any(record[at + 16:at + 16 + 8 * n]))
            return 0, 0
        record[4], record[5] = 0x47, at >> 2
        out, spent = self.engine(bytes(record))
        w = at // 2 + 8
        self.assertEqual(out[:2] + [0] + out[3:w], halves(front))  # the headers and the first packet
        self.assertEqual([signed(v) << 16 for v in out[w:w + 4 * n:2]], want[:2 * n])
        self.assertFalse(any(out[w + 1:w + 4 * n:2]))
        return sent, spent

    def engine(self, record, slot=2):
        """The record after one call. The engine always returns to the chain; it keeps every register but b, r4, x0."""
        before, after = (ctypes.c_uint64 * 4)(*(self.random.getrandbits(b) for b in (56, 56, 48, 48))), (ctypes.c_uint64 * 4)()
        self.dsp.lib.se_alu(self.dsp.h, before, 1)
        out, spent = self.dsp.track(halves(record), slot)
        self.dsp.lib.se_alu(self.dsp.h, after, 0)
        self.assertIsNone(out)
        self.assertEqual((before[0], before[2] >> 24, before[3]), (after[0], after[2] >> 24, after[3]))
        return [self.dsp.x(RECORD + i) & 0xffff for i in range(168)], spent

    def test_every_grain_is_gran_renders(self):
        """Both formats, mono and stereo, every window and edge, five pitches, page and sample ends, births and deaths."""
        seen = set()
        for seed in range(1, 641):
            r = random.Random(seed)
            self.note(seed, r.choice((2, 3)), channels := r.choice((1, 2, 2)), seed & 3, seed >> 2 & 3, r.randrange(7), step=r.choice(STEPS))
            for _ in range(6):
                sent, _ = self.packet(r.choice((0, 0, r.randrange(16))))
                seen.add((channels, sent))
        self.assertTrue({(1, n) for n in range(1, 7)} | {(2, n) for n in range(1, 5)} | {(2, 8 + 3)} <= seen, seen)

    def test_full_scale_sums_are_held_as_gran_render_holds_them(self):
        for seed in range(40):
            for channels in (1, 2):
                self.note(seed, 2, channels, SQUARE, 0, 6, loud=1)
                self.packet()

    def test_longer_packets(self):
        """Stock asks for as many source frames as it plays; up to 24 fit."""
        for n in (1, 2, 17, 23, 24):
            for seed in range(20):
                self.note(seed, 3, 1 + seed % 2, seed % 4)
                self.packet(0, n)

    def test_stock_and_other_machines_records_are_left_alone(self):
        for w0, w2 in ((0, 0), (0x464d, 0x464d), (0x4358, 0x4358), (0, 0x4d00), (0, 0x4e48), (0, 0x0047), (0x4700, 0)):
            record = bytearray(self.random.randbytes(336))
            record[0:2], record[4:6] = w0.to_bytes(2, 'big'), w2.to_bytes(2, 'big')
            out, spent = self.engine(bytes(record))
            self.assertEqual(out, halves(record))
            self.assertLessEqual(spent, 8)

    def test_a_damaged_record_stays_inside_its_words(self):
        """track() guards the words beside the engine's and the record; the engine must also return."""
        for _ in range(3000):
            record = bytearray(self.random.randbytes(336))
            record[4] = 0x47
            if self.random.random() < .8:
                record[5] = self.random.choice((0, 4, 8, 36, 72, 75, 76, 77))
                at = 4 * record[5] + 16
                if at < 335:
                    record[at:at + 2] = (self.random.randrange(1, 25) << 4 | self.random.randrange(16)).to_bytes(2, 'big')
            self.engine(bytes(record))

    def test_cost(self):
        """The dearest packets, in instructions: what grain_dsp_price.json declares, with the chain's calls."""
        worst = {}
        for channels, grains in ((1, 1), (1, 6), (2, 1), (2, 4), (2, 6)):
            for shape in range(4):
                for seed in range(60):
                    self.note(seed, 2, channels, shape, 1, grains)
                    for _ in range(2):
                        sent, spent = self.packet()
                        key = channels, sent
                        worst[key] = max(worst.get(key, 0), spent)
        dearest = max(worst.values())
        print('\n[INFO] instructions a 16-sample block, by (channels, runs + 8 with a residual):', dict(sorted(worst.items())))
        self.assertLessEqual((dearest + 9 + 3 * 8) / 16, hook_engines.engine_price('grain')[0])


RECORD_AT, CURSOR, LANE = 0x80001c90, 0x80001c80, 0x80000510
DESCRIPTOR, ARENA, INDICES, MAP, BANK, ORIGIN = 0x46c922c4, 0x40a955e0, 0x46000000, 0x46000100, 0x46200000, 0x47000000
TRACK = 2
FLEX_START, FLEX_RENDER, BEGIN, END = 0x4000f450, 0x40004008, 0x47e00000, 0x47e00010


class Grain:
    """grain_machine.c as the instrument runs it, compiled for the card or with the sender; stock's Flex reader and the
    base's write lease are stand-ins. Its sample is 3,000 frames on scattered pages."""

    def __init__(self, sends, bytes=2, channels=2):
        with tempfile.TemporaryDirectory() as work:
            asm, obj, elf, image = (Path(work) / n for n in ('grain.s', 'grain.o', 'grain.elf', 'grain.bin'))
            if sends:
                grain_dsp_source.sender(HERE, asm)
            else:
                asm.write_text((HERE / 'grain_core.s').read_text())
            subprocess.run(['m68k-elf-as', '-mcpu=54455', asm, '-o', obj], check=True)
            subprocess.run(['m68k-elf-ld', '--no-warn-rwx-segments', '-Ttext', hex(ORIGIN), '-e', '0', '--defsym', 'modwerk_controller_write_begin=%d' % BEGIN,
                            '--defsym', 'modwerk_controller_write_end=%d' % END, '--unresolved-symbols=ignore-all', '-o', elf, obj], check=True)
            subprocess.run(['m68k-elf-objcopy', '-O', 'binary', elf, image], check=True)
            self.at = {n: int(a, 16) for a, _, n in re.findall(r'^([0-9a-f]+) (\w) (\w+)$', subprocess.check_output(['m68k-elf-nm', elf], text=True), re.M)}
            self.cpu = cpu = coldfire_core.ColdFire({FLEX_START: lambda *_: 1, FLEX_RENDER: self.flex, BEGIN: self.begin, END: self.end})
            cpu.load(ORIGIN, image.read_bytes())
        self.grants, self.held, self.leases, self.ping = True, False, 0, 0
        size = bytes * channels
        mode, perpage = (2 if bytes == 2 else 0) + channels - 1, 6144 // size
        cpu.put(0x800049d8 + 168 * TRACK, 1 << 24, DESCRIPTOR)
        cpu.put(DESCRIPTOR, mode, 0, 0, 0, 3000, 1)
        cpu.put(0x46c920a4, 1)
        cpu.put(0x40096f82, 14000)
        cpu.put(0x4000045e, ARENA)
        cpu.put(0x80006914, MAP, INDICES)
        cpu.put(INDICES, 0)
        cpu.put(0x46c82456, BANK)
        cpu.put(0x8000181c, 3360)
        r = random.Random(4)
        pages = r.sample(range(1, 600), 3000 // perpage + 1)
        cpu.load(MAP, b''.join(p.to_bytes(2, 'big') for p in pages))
        for p in pages:
            cpu.load(ARENA + 6144 * p, r.randbytes(6144))

    def knobs(self, ptch=64, pos=64, size=79, dens=64, spry=0, scan=64, shape=HANN, sync=0, edge=0, direction=0, pan=0):
        self.lane = struct.pack('>6H', *(v << 8 for v in (ptch, pos, size, dens, spry, scan))) + bytes(12) + bytes((shape, 0, 0, sync, edge, 0)) + bytes(18)
        for ping in (0, 384):
            self.cpu.load(LANE + 48 * TRACK + ping, self.lane)
        self.cpu.load(BANK + 0x8ed80 + 30 * TRACK + 63, bytes((direction, pan)))

    def flex(self, track, ping, start, end):
        at = self.cpu.long(CURSOR)
        self.cpu.put(at, 256 | end - start, 0x1234, 0x04000000, 0)
        self.cpu.put(CURSOR, at + 16 + 8 * (end - start))

    def begin(self, entry, feature, lease, _):
        assert (entry, feature) == (self.at['grain_send'], 128) and not self.held
        self.leases += 1
        self.held = self.grants
        return int(self.grants)

    def end(self, *_):
        assert self.held
        self.held = False
        return 1

    def frame(self, split=0, trig=False):
        """One frame as the packer asks for it: up to the trig, then from it. The record, and the instructions."""
        self.ping ^= 1
        record = RECORD_AT + 336 * TRACK + 0xa80 * self.ping
        self.cpu.put(0x800062a8, LANE + 48 * TRACK + 384 * self.ping)
        self.cpu.put(CURSOR, record)
        self.cpu.load(record, b'\x5a' * 336)
        self.cpu.call(self.at['grain_render'], TRACK, self.ping, 0, split)
        spent = self.cpu.spent
        if trig:
            self.cpu.call(self.at['grain_start'], TRACK, 0, 0xc0)
        self.cpu.call(self.at['grain_render'], TRACK, self.ping, split, 16)
        assert self.cpu.long(CURSOR) == record + 32 + 128 and self.cpu.read(LANE + 48 * TRACK + 384 * self.ping, 48) == self.lane
        return self.cpu.read(record, 336), spent + self.cpu.spent


@unittest.skipUnless(source_engine.available() and coldfire_core.available() and shutil.which('m68k-elf-gcc'),
                     'needs octabam\'s emulator build and the ColdFire toolchain')
class AsInstalled(unittest.TestCase):
    """The compiled machine with the sender, then the engine, against the card's compiled machine."""

    def test_the_two_builds_play_the_same(self):
        dsp, played = engine(), 0
        for bytes, channels in ((2, 2), (3, 2), (2, 1), (3, 1)):
            card, base = Grain(False, bytes, channels), Grain(True, bytes, channels)
            for seed in range(12):
                r = random.Random(seed)
                for frame in range(60):
                    if frame % 20 == 0:
                        knobs = dict(ptch=r.choice((64, 64, 4, 71, 124)), pos=r.randrange(128), size=r.randrange(128), dens=r.randrange(60, 128), spry=r.choice((0, 9, 127)),
                                     scan=r.choice((64, 90, 0)), shape=r.randrange(4), sync=r.randrange(2), edge=r.randrange(4), direction=r.choice((0, 64, 127)), pan=r.choice((0, 127, 40)))
                        card.knobs(**knobs); base.knobs(**knobs)
                    trig = frame % 13 == 0
                    split = r.randrange(16) if trig else 0
                    base.grants = r.random() < .98
                    before = base.leases
                    (want, _), (got, _) = card.frame(split, trig), base.frame(split, trig)
                    self.assertLessEqual(base.leases, before + 1)
                    if got[4] == 0x47:
                        self.assertIsNone(dsp.track(halves(got), TRACK)[0])
                        got = b''.join((dsp.x(RECORD + i) & 0xffff).to_bytes(2, 'big') for i in range(168))
                        played += 1
                        self.assertEqual(base.leases, before + 1)
                    self.assertEqual(got[:160], want[:160], (bytes, channels, seed, frame))
        self.assertGreater(played, 1000)

    def test_the_coldfire_is_relieved(self):
        """Instructions a frame, both calls, the longest of 200 frames after the first 100: a report, and less at every count of grains."""
        for channels in (2, 1):
            for label, knobs in (('default', {}), ('four grains', dict(dens=127, size=90)), ('six grains', dict(size=127, dens=127, sync=1, spry=127, pan=127, direction=64, ptch=71))):
                cost = []
                for sends in (False, True):
                    g = Grain(sends, 3, channels)
                    g.knobs(**knobs)
                    cost.append(max([g.frame(trig=frame == 0)[1] for frame in range(300)][100:]))
                print('\n[INFO] ColdFire instructions a frame, %s, %s: card %d, sending %d' % ('stereo' if channels == 2 else 'mono', label, *cost))
                self.assertLess(cost[1], cost[0])

    def test_a_refusing_engine_is_not_asked_every_frame(self):
        g = Grain(True)
        g.knobs(dens=127)
        g.grants = False
        for frame in range(64):
            record, _ = g.frame(trig=frame == 0)
            self.assertEqual(record[4], 0)
        self.assertEqual(g.leases, 2)
        g.grants = True
        for _ in range(32):
            record, _ = g.frame()
        self.assertEqual(record[4], 0x47)


if __name__ == '__main__':
    unittest.main()
