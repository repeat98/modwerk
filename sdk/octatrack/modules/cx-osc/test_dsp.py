"""CX OSC on the DSP (dsp/send.c, dsp/engine.asm) against its ColdFire renderer, one frame at a time.

Both sides run standalone/poly.s's sy_mono on the packer's own record, in a track's two halves, with the same state.
One renders; the other sends its record to the assembled engine in a DSP56300 interpreter. Notes, envelopes and knob
slews are above sy_mono and are the same code on both sides, so the state is written here as they leave it.
Needs Unicorn, the ColdFire toolchain and octabam's emulator build (sdk/octatrack/tools/source_engine.py).
"""
import importlib.util
from pathlib import Path
import random
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
SDK = HERE.parents[2]
SOURCE = HERE / 'standalone/poly.s'
sys.path[:0] = [str(SDK / 'octatrack/tools'), str(SDK / 'machines/octatrack/module-adapters')]
import cx_dsp_source  # noqa: E402
import hook_engines  # noqa: E402
import source_engine  # noqa: E402

CODE, STACK, RETURN, T = 0x100000, 0x200000, 0x20e000, 2
RECORD, PING = 0x80001c90 + 336 * T, 0x800000e0
LEASE = '''
        .text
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
# sy_render's frame around sy_mono: (track, header, state) at 52, 56 and 60 of the stack it leaves through sy_done.
CALL = '''
        .global mono_call, sy_done
mono_call:
        lea     -48(%sp),%sp
        movem.l %d2-%d7/%a2-%a6,(%sp)
        move.l  56(%sp),%a2
        move.l  60(%sp),%a3
        mvz.b   3(%a2),%d7
        lea     16(%a2),%a1
        jmp     sy_mono
'''


def build(poly, send=False):
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)
        units = {'p': poly + CALL + ('' if send else '\n        .global ' + cx_dsp_source.STATE + '\n'), 'l': LEASE}
        if send:
            cx_dsp_source.sender(HERE, work / 's.s')
            units['s'] = (work / 's.s').read_text()
        for name, text in units.items():
            (work / (name + '.s')).write_text(text)
            subprocess.run(['m68k-elf-as', '-mcpu=5475', name + '.s', '-o', name + '.o'], cwd=work, check=True)
        subprocess.run(['m68k-elf-ld', '-Ttext', hex(CODE), '-e', 'mono_call', '--unresolved-symbols=ignore-all',
                        *(n + '.o' for n in units), '-o', 'p.elf'], cwd=work, check=True, stderr=subprocess.DEVNULL)
        subprocess.run(['m68k-elf-objcopy', '-O', 'binary', 'p.elf', 'p.bin'], cwd=work, check=True)
        rows = subprocess.check_output(['m68k-elf-nm', 'p.elf'], cwd=work, text=True).splitlines()
        return (work / 'p.bin').read_bytes(), {f[2]: int(f[0], 16) for f in map(str.split, rows) if len(f) == 3}


class Player:
    def __init__(self, compiled, engine=None):
        import unicorn
        from unicorn import m68k_const as regs
        image, self.sym = compiled
        self.regs, self.engine = regs, engine
        self.u = u = unicorn.Uc(unicorn.UC_ARCH_M68K, unicorn.UC_MODE_BIG_ENDIAN)
        u.ctl_set_cpu_model(regs.UC_CPU_M68K_CFV4E)
        for at, size in ((CODE, 0x40000), (STACK, 0x10000), (0x80000000, 0x10000)):
            u.mem_map(at, size)
        u.mem_write(CODE, image)
        self.count = self.frames = self.ping = 0
        u.hook_add(unicorn.UC_HOOK_CODE, self.tick)
        self.state = self.sym['sy_state'] + 128 * T
        self.mod = 0

    def tick(self, *_):
        self.count += 1

    def put(self, at, value):
        self.u.mem_write(at, struct.pack('>I', value & 0xffffffff))

    def read(self, at):
        return struct.unpack('>I', self.u.mem_read(at, 4))[0]

    def field(self, name, value=None):
        at = self.state + self.sym['S_' + name]
        return self.read(at) if value is None else self.put(at, value)

    def grant(self, yes):
        self.put(self.sym['lease_grants'], yes)

    def cold(self, k):
        """sy_cold's part: phases from the morphs, no history, the slews at their targets."""
        self.u.mem_write(self.state, bytes(128))
        phase = lambda m: m << 25 if m <= 64 else 0x80000000 - (m - 64) * 34087042
        self.field('PHC', phase(k['car'])); self.field('PHM', phase(k['mod']))
        self.put(self.sym['sy_foldq'] + 4 * T, k['fold'] << 10)
        self.mod = 0

    def controls(self, k):
        """What sy_render has done to the state when it reaches sy_mono."""
        if not k['mod']:
            self.field('DUTY', 0)
        elif not self.mod:
            before = (self.field('PHM') - k['mi'] & 0xffffffff) >> 16
            self.field('DPWM', before * before >> 16)
        self.mod = k['mod']
        for name, value in (('INC', k['ci']), ('INCM', k['mi']), ('IEFF', k['index']), ('GAIN', k['gain']), ('FB', k['fb'] * 2064)):
            self.field(name, value)
        for name, value in (('sy_pwmq', k['pwm']), ('sy_mixq', k['mix']), ('sy_foldtarget', k['fold'] << 10)):
            self.put(self.sym[name] + 4 * T, value)
        self.u.mem_write(self.sym['sy_cxparm'] + 4 * T, bytes([0, k['sym'], k['car'], k['mod']]))

    def segment(self, header, first, last, k):
        self.u.mem_write(header, struct.pack('>4I', last - first, first, 0x04000000, first << 26) + bytes(8 * (last - first)))
        if k:
            self.controls(k)
            sp = STACK + 0x8000
            self.u.mem_write(sp, struct.pack('>4I', RETURN, T, header, self.state))
            self.u.reg_write(self.regs.UC_M68K_REG_A7, sp)
            self.u.emu_start(self.sym['mono_call'], RETURN, count=100000)

    def play(self, k, start=0, cold=False, before='same'):
        """A frame that a trig splits at `start`; `before`: the controls up to it, None for stock's silence."""
        self.ping ^= 1
        base = RECORD + self.ping * 0xa80
        self.put(PING, self.ping)
        self.put(self.sym['po_clock'] + 12, 100 + self.frames)
        self.frames += 1
        self.u.mem_write(base, bytes([0xa5]) * 336)
        used, before = self.count, k if before == 'same' else before
        self.segment(base, 0, start, before if start else None)
        if cold:
            self.cold(k)
        self.segment(base + 16 + 8 * start, start, 16, k)
        self.cost = self.count - used
        assert bytes(self.u.mem_read(base + 160, 176)) == bytes([0xa5]) * 176 or self.engine
        longs = struct.unpack('>84I', self.u.mem_read(base, 336))
        self.sent = False
        if self.engine:
            out, self.spent = self.engine.track([h for v in longs for h in (v >> 16, v & 0xffff)], T)
            self.sent = out is not None
            if self.sent:
                assert out[::2] == out[1::2]
                return [(v - (v >> 23 << 24)) / 256 for v in out[::2]]
        out, at = [], 0
        for _ in range(2):
            count = longs[at]
            out += [(v - (v >> 31 << 32)) / 65536 for v in longs[at + 4:at + 4 + 2 * count:2]]
            at += 4 + 2 * count
        assert len(out) == 16
        return out


BASE = dict(ci=10000000, mi=15000000, index=60000, fb=20, fold=4000, mix=3000, pwm=16384, car=0, mod=0, sym=64, gain=32768)
READY = (importlib.util.find_spec('unicorn') and source_engine.available()
         and all(shutil.which('m68k-elf-' + tool) for tool in ('as', 'ld', 'nm', 'objcopy', 'gcc')))


@unittest.skipUnless(READY, 'needs Unicorn, the ColdFire toolchain and octabam\'s DSP56300 interpreter')
class OnTheDsp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        poly = SOURCE.read_text()
        cls.cpu, cls.dsp = build(poly), build(cx_dsp_source.with_sender(poly), True)
        cls.engine = source_engine.SourceEngine((HERE / 'dsp/engine.asm').read_text(), {0x7e40: hook_engines.CX_X}, hook_engines.cx_tables())

    def pair(self):
        self.engine.reset()
        return Player(self.cpu), Player(self.dsp, self.engine)

    def same(self, pair, tolerance, k, **kw):
        x, y = (m.play(k, **kw) for m in pair)
        worst = max(abs(p - q) for p, q in zip(x, y))
        self.assertLessEqual(worst, tolerance, (k, kw, x, y))
        return worst

    def test_the_layout_the_sender_names_is_poly_s(self):
        text, code = SOURCE.read_text(), (HERE / 'dsp/send.c').read_text()
        fields = re.findall(r'#define (S_\w+)\(\w\) AT\(\w+, \w, (\d+)\)', code)
        self.assertEqual(len(fields), 12)
        for name, at in fields:
            self.assertEqual(re.search(r'\.set +%s, *(\d+)' % name, text)[1], at, name)
        self.assertRegex(text, r'\.set +CK_FRAMES, *12\b')

    def test_sounds_splits_and_retriggers(self):
        """Every morph with moving controls, over splits at any sample, cold and warm trigs and level ramps."""
        rnd, worst = random.Random(3), {}
        for case, (car, mod) in enumerate(((0, 0), (40, 0), (64, 0), (100, 0), (127, 0), (0, 30), (0, 64), (0, 90), (0, 127), (70, 110))):
            pair, k = self.pair(), dict(BASE, car=car, mod=mod, fb=0 if case % 2 else 20)
            self.same(pair, 40, k, start=case, cold=True, before=None)
            for i in range(1, 120):
                was = dict(k)
                k.update(gain=rnd.randrange(8000, 32769), index=rnd.randrange(80000), pwm=min(127 << 8, max(0, k['pwm'] + rnd.randrange(-200, 201))),
                         mix=rnd.randrange(2000, 5000), fold=max(0, k['fold'] + rnd.randrange(-300, 301)))
                cold = i % 41 == 40
                split = rnd.randrange(16) if i % 7 == 0 or cold else 0
                worst[car, mod] = max(worst.get((car, mod), 0), self.same(pair, 40, k, start=split, cold=cold, before=was))
        print('\nlargest difference in 16-bit steps by CMOR, MMOR:', {k: round(v, 1) for k, v in worst.items()})

    def test_every_split_is_one_lease(self):
        for split in range(16):
            pair = self.pair()
            self.same(pair, 4, BASE, cold=True)
            before = [pair[1].read(pair[1].sym[n]) for n in ('lease_begins', 'lease_ends')]
            self.same(pair, 4, BASE, start=split)
            self.assertTrue(pair[1].sent)
            self.assertEqual([pair[1].read(pair[1].sym[n]) for n in ('lease_begins', 'lease_ends')], [v + 1 for v in before])
        m = pair[1]
        self.assertEqual((m.read(m.sym['lease_args']), m.read(m.sym['lease_args'] + 4)), (m.sym['cx_dsp_frame'], 64))

    def test_no_engine_is_the_coldfire_renderer(self):
        pair = self.pair()
        pair[1].grant(0)
        for i in range(60):
            self.same(pair, 0, dict(BASE, mod=100, car=30), start=i % 16 if i % 5 == 0 else 0, cold=i == 0)
            self.assertFalse(pair[1].sent)
        self.assertEqual(pair[1].read(pair[1].sym['lease_ends']), 0)

    def test_the_engine_arrives_and_leaves_during_a_note(self):
        """Who renders changes, the note does not: at most the held half is silent, once, when it leaves in a split frame."""
        k = dict(BASE, fb=0)
        for split in (0, 9):
            pair = self.pair()
            pair[1].grant(0)
            self.same(pair, 0, k, cold=True)
            for i in range(1, 60):
                if i in (20, 40):
                    pair[1].grant(i == 20)
                start = split if i % 5 == 0 else 0
                if i == 40 and split:
                    x, y = (m.play(k, start) for m in pair)
                    self.assertEqual(y[:split], [0] * split)
                    self.assertLessEqual(max(abs(p - q) for p, q in zip(x[split:], y[split:])), 4)
                else:
                    self.same(pair, 4, k, start=start)
                self.assertEqual(pair[1].sent, 20 <= i < 40 and not (i == 20 and start))

    def test_another_track_costs_the_chain_s_test(self):
        self.assertEqual(self.engine.track([0] * 168), (None, 9))

    def test_the_declared_price_is_the_dearest_frame(self):
        """The dearest record a search over every field found (48,000 tries, values outside the controls' ranges too): a
        fresh and a kept history, both morphs above the saw, a split. Random ones stay below it. Per sample, rounded up,
        with the chain's instructions and CX OSC's test on the core's three other tracks."""
        dearest = [257, 0, 41336, 0, 0, 32091, 65535, 0, 42217, 63204, 0, 0, 40, 62890, 65535, 51237, 38147, 65519, 30544, 42529, 65535, 65535, 47, 65535,
                   271, 65535, 0, 65471, 118, 61241, 1347, 0, 1974, 65535, 65535, 28982, 21, 2048, 14320, 65535, 0, 65535, 9419, 25402, 2048, 0, 64637, 56319]
        rnd = random.Random(4)
        spent = lambda halves: self.engine.track([0x4358, 0, 0x4358, 0] + halves + [0] * (164 - len(halves)), 3)[1]
        most = spent(dearest)
        for _ in range(1500):
            n = rnd.randrange(1, 16)
            self.assertLessEqual(spent([w for k in (n, 16 - n) for w in [k | 0x100] + [rnd.randrange(65536) for _ in range(23)]]), most)
        _, other = self.engine.track([0] * 168)
        own = 1 + 1 + 2 + 2 + 1 + 2  # resident_dsp.chain_layout: site jsr, bra, two dormant members, bsr, trampoline
        cost = -(-(most + own + 3 * (other + 1)) // 16)
        print('\nCX OSC track at worst: %d instructions a frame, %d a sample' % (most, cost))
        self.assertEqual(hook_engines.engine_price('cx'), (cost, 'executed'))

    def test_a_damaged_record_cannot_run_away(self):
        rnd = random.Random(3)
        for _ in range(300):
            record = [rnd.randrange(65536) for _ in range(168)]
            record[0] = record[2] = 0x4358
            if rnd.random() < .7:
                record[4] = rnd.randrange(1, 17) | rnd.choice((0, 0x100, 0x200))
            _, spent = self.engine.track(record, rnd.randrange(4))
            self.assertLess(spent, 16 * 600)

    def test_cost(self):
        for name, k in (('sine', BASE), ('dearest morphs', dict(BASE, car=100, mod=100, pwm=9000))):
            pair = self.pair()
            for i in range(20):
                self.same(pair, 40, k, cold=i == 0)
            print('\n%s, a frame in sy_mono: ColdFire %d instructions, with the DSP %d; DSP %d' % (name, pair[0].cost, pair[1].cost, pair[1].spent))
            self.assertLess(pair[1].cost, pair[0].cost)


if __name__ == '__main__':
    unittest.main()
