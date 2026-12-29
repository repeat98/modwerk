# SPDX-License-Identifier: GPL-3.0-or-later
"""The Octatrack's envelopes read a tempo of their own (elekloader/README.md, "The envelopes' tempo"). No firmware.

1. The ColdFire puts it into the records right before stock sends them, once a frame, and HOLD back after it.
2. The DSP words: only the offset into the track record changes, 31 to 1.
3. FILTER's word changes in the unpacked copy of both cores, after the shared catalogue has rebuilt core 1's.
"""
import collections
import importlib.util
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KIT = ROOT / 'sdk/machines/octatrack/elekloader'
sys.path.append(str(KIT))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


DSP = load('modwerk_dsp_loader_envelopes', KIT / 'dsp_loader.py')
CORE = load('modwerk_build_core_envelopes', KIT / 'build_core.py')

PING, RECORDS, ROW, SENT, HOLD = 0x800000e4, 0x80000110, 0x9000, 0x9100, 0x9200


def run(entry, memory, source=None):
    """envelope_tempo.s run instruction by instruction, on {address: 16-bit word}; the registers it leaves and the exit."""
    source = source or (KIT / 'envelope_tempo.s').read_text(encoding='utf-8')
    source = re.sub(r'\.irp track,([\d,]+)\n(.*?)\.endr\n', lambda m: ''.join(
        m[2].replace('\\track', t) for t in m[1].split(',')), source, flags=re.S)
    names = dict(re.findall(r'\.equ (\w+),(\w+)', source), sent=SENT, hold=HOLD, modwerk_runtime_event_row=ROW, MW_ENVELOPE_ROW=0)
    code, labels = [], {}
    for line in source[:source.index('.data')].splitlines():
        line = line.split('|')[0].strip()
        if m := re.match(r'(\w+):\s*', line):
            labels.setdefault(m[1], []).append(len(code))
            line = line[m.end():]
        if line and line[0] != '.':
            code.append(line.split(None, 1))
    value = lambda text: eval(text, {}, {k: int(str(v), 0) for k, v in names.items()}) if text else 0
    reg = {'%' + b + str(i): 0xdead0000 + i for b in 'da' for i in range(8)}
    reg.update({'%sp': 0xa000}, **{r: 0x55550000 + i for i, r in enumerate(('%d2', '%a2', '%a3'))})
    before, zero, pc, calls = dict(reg), False, labels[entry][0], []

    def place(text, size):
        if text in reg or text[0] == '#':
            return text
        if m := re.fullmatch(r'(-?[^(]*)\((%\w+)\)(\+?)', text):
            at = reg[m[2]] + value(m[1])
            reg[m[2]] += size if m[3] else 0
            return at
        return value(text)

    def get(at, size):
        if isinstance(at, str):
            return (value(at[1:]) if at[0] == '#' else reg[at]) & (1 << 8 * size) - 1
        return memory[at] if size == 2 else memory[at] << 16 | memory[at + 2]

    def put(at, size, v):
        v &= (1 << 8 * size) - 1
        if isinstance(at, str):
            reg[at] = v if size == 4 or at[1] == 'a' else reg[at] & ~0xffff | v
        elif size == 2:
            memory[at] = v
        else:
            memory[at], memory[at + 2] = v >> 16, v & 0xffff

    def target(name):
        if name[:-1].isdigit():
            return min(n for n in labels[name[:-1]] if n >= pc) if name[-1] == 'f' else max(n for n in labels[name[:-1]] if n < pc)
        return labels[name][0]

    for _ in range(2000):
        op, args = (code[pc] + [''])[:2]
        pc += 1
        name, _, size = op.partition('.')
        size = {'w': 2}.get(size, 4)
        args = args.split(',') if name != 'movem' else re.split(r',(?=\(|%d2/)', args)
        if name in ('rts', 'jmp', 'clr') and op != 'clr.l':
            if not calls or name != 'rts':
                return reg, before, op
            pc = calls.pop()
        elif name in ('beq', 'bne', 'bra', 'bsr'):
            if name == 'bsr':
                calls.append(pc)
            if name in ('bra', 'bsr') or zero == (name == 'beq'):
                pc = target(args[0])
        elif name == 'movem':
            saved = ('%d2', '%a2', '%a3')
            for i, r in enumerate(saved):
                if args[0] == '(%sp)':
                    reg[r] = get(reg['%sp'] + 4 * i, 4)
                else:
                    put(reg['%sp'] + 4 * i, 4, reg[r])
        elif name == 'lea':
            reg[args[1]] = place(args[0], 0)
        elif name == 'swap':
            v = reg[args[0]]
            reg[args[0]] = (v & 0xffff) << 16 | v >> 16
        elif name in ('tst', 'clr'):
            at = place(args[0], size)
            if name == 'clr':
                put(at, size, 0)
            zero = get(at, size) == 0
        else:
            v, at = get(place(args[0], size), size), place(args[1], size)
            old = 0 if name in ('move', 'movea', 'moveq') else get(at, size)
            v = {'move': v, 'movea': v, 'moveq': v, 'and': old & v, 'lsl': old << (v & 63), 'lsr': old >> (v & 63),
                 'addi': old + v, 'adda': old + v, 'subi': old - v, 'subq': old - v}[name]
            put(at, size, v)
            zero = v & 0xffffffff == 0 if name not in ('movea', 'adda') else zero
    raise AssertionError('no end')


class SwapTests(unittest.TestCase):
    """What the routines do to the records, all 16 of them."""
    def memory(self, half, *modules):
        m = {RECORDS + 2 * i: 0x1000 + i for i in range(512)}
        m.update({SENT: 0, SENT + 2: 0, PING: 0, PING + 2: half})
        m.update({HOLD + 2 * i: 0xffff for i in range(8)})
        rows = []
        for i, words in enumerate(modules):
            record, at = 0x9300 + 4 * i, 0x9400 + 32 * i if words else 0
            rows += [record]
            m.update({record: 0, record + 2: at})
            m.update({at + 2 * j: w for j, w in enumerate(words or ())})
        m.update({ROW: 0, ROW + 2: 0x9500})
        for i, row in enumerate(rows + [0]):
            m.update({0x9500 + 4 * i: 0, 0x9502 + 4 * i: row})
        return m

    def test_the_tempo_goes_in_and_hold_comes_back(self):
        one = [0] * 16
        one[3], one[8], one[13], one[15] = 7, 8, 13, 32767
        two = [0] * 16
        two[13], two[14] = 99, 14
        for half in (0, 1):
            for modules in ((), (one,), (one, two), (None, one), ([0] * 16,)):
                with self.subTest(half=half, modules=modules):
                    m = self.memory(half, *modules)
                    first = dict(m)
                    reg, before, end = run('mw_envelope_send', m)
                    self.assertEqual(end, 'rts')
                    for r in ('%d2', '%a2', '%a3', '%sp'):
                        self.assertEqual(reg[r], before[r], r)
                    want = {a: first[a] for a in range(RECORDS, RECORDS + 1024, 2)}
                    for track in range(8):
                        at = RECORDS + 512 * half + 64 * track
                        given = [w[half * 8 + track] for w in modules if w and w[half * 8 + track]]
                        want[at + 2] = given[-1] if given else first[at + 62]
                    self.assertEqual({a: m[a] for a in want}, want)
                    for i, words in enumerate(modules):
                        for j, w in enumerate(words or ()):
                            self.assertEqual(m[0x9400 + 32 * i + 2 * j], 0 if j // 8 == half else w)
                    self.assertEqual(run('mw_envelope_sent', m)[2], 'clr.b')
                    self.assertEqual({a: m[a] for a in want}, {a: first[a] for a in want})
                    kept = dict(m)
                    run('mw_envelope_restore', m)
                    self.assertEqual(m, kept, 'a second restore changes nothing')

    def test_it_notices_a_wrong_swap(self):
        """The mistakes the pattern checks below cannot see."""
        source = (KIT / 'envelope_tempo.s').read_text(encoding='utf-8')
        for good, bad in (('+60(%a0)', '+58(%a0)'), ('lsr.l #5', 'lsr.l #4'), ('clr.l -4(%a1)', 'tst.l -4(%a1)'),
                          ('move.w %d0,64(%a3)', 'move.w %d0,(%a3)'), ('        bsr mw_envelope_restore\n', '')):
            self.assertEqual(source.count(good), 1, good)
            m = self.memory(1, [0 if i % 8 < 2 else i + 1 for i in range(16)])
            right = dict(m)
            wrong = collections.defaultdict(int, m)
            for memory, text in ((right, source), (wrong, source.replace(good, bad))):
                run('mw_envelope_send', memory, text)
                memory['sent records'] = {a: v for a, v in memory.items() if a != 'sent records'}
                run('mw_envelope_sent', memory, text)
            self.assertFalse(right == wrong, good)


class ColdFireTests(unittest.TestCase):
    def test_the_swap_comes_with_the_dsp_words(self):
        """A base whose envelopes read halfword 1 without the swap would play HOLD as the tempo."""
        hooks = {label: (address, size) for address, size, _, label in CORE.DYNLOAD_HOOKS}
        self.assertEqual(hooks['mw_envelope_sent'], (0x40004b44, 8))
        self.assertEqual(hooks['dl_state3'], (0x400049ca, 8))
        text = (KIT / 'build_core.py').read_text(encoding='utf-8')
        self.assertIn("'dsp_core1.s', 'envelope_tempo.s'", text)

    def test_once_a_frame_on_the_way_into_stocks_state_3(self):
        """Not at the completion of the base's own transfers, which enter state 3 again."""
        sys.path.append(str(ROOT / 'sdk/machines/octatrack/module-adapters'))
        import stream_probe
        stock = (KIT / 'dsp_core1.s').read_text(encoding='utf-8')
        for text in (stock, stream_probe.core1(stock, type('Args', (), dict(stream_channel=True)))):
            flow = text[text.index('dl_state3:'):text.index('jmp STATE3')]
            self.assertEqual(text.count('jsr mw_envelope_send'), 1)
            label = flow.rindex('\n3:')
            self.assertTrue(flow[label:].startswith('\n3:      jsr mw_envelope_send'))
            self.assertNotIn('DONE', flow[label:])

    def test_a_chain_that_stopped_gets_its_hold_back(self):
        """Before the next frame: its interrupt stays masked until stock's state 7 or recover()."""
        text = (KIT / 'dsp.c').read_text(encoding='utf-8')
        body = text[text.index('static void recover(unsigned reason)'):]
        body = body[:body.index('\n}\n')]
        self.assertEqual(body.count('mw_envelope_restore();'), 1)
        self.assertLess(body.index('modwerk_machine_mask()'), body.index('mw_envelope_restore();'))
        self.assertLess(body.index('mw_envelope_restore();'), body.index('0xfc04801du'))

    def test_the_table(self):
        registry = json.loads((ROOT / 'sdk/machines/octatrack/events.json').read_text(encoding='utf-8'))
        table = next(e for e in registry['events'] if e['event'] == 'ot_envelope_tempo')
        self.assertEqual((table['index'], table['kind'], table['record']), (108, 'table', 4))

    @unittest.skipUnless(all(shutil.which('m68k-elf-' + t) for t in ('as', 'objdump')), 'no ColdFire binutils')
    def test_it_assembles_with_and_without_the_table(self):
        with tempfile.TemporaryDirectory() as tmp:
            for flags, calls in (((), 0), (('--defsym', 'MW_ENVELOPE_ROW=416'), 1)):
                out = tmp + '/e.o'
                subprocess.run(['m68k-elf-as', '-mcpu=54455', *flags, str(KIT / 'envelope_tempo.s'), '-o', out], check=True)
                code = subprocess.check_output(['m68k-elf-objdump', '-dr', out], text=True)
                self.assertEqual(code.count('modwerk_runtime_event_row'), calls)
                # eight tracks each way: HOLD out, the tempo in, HOLD back
                self.assertEqual(len(re.findall(r'movew %a0@(\(\w+\))?,%a1@\+', code)), 8)
                self.assertEqual(len(re.findall(r'movew %a0@\(\w+\),%a0@', code)), 8)
                self.assertEqual(len(re.findall(r'movew %a1@\+,%a0@', code)), 8)


class DspTests(unittest.TestCase):
    def test_only_the_record_offset_changes(self):
        """`move x:(rN+aaaaaaa),D`: bits 11-16 and 6 hold the offset."""
        field = 63 << 11 | 1 << 6
        offset = lambda w: (w >> 11 & 63) << 1 | w >> 6 & 1
        for old, new in DSP.ENVELOPE_WORDS.items():
            self.assertEqual((old & ~field, offset(old), offset(new)), (new & ~field, 31, 1), hex(old))

    def layout(self, b_differs):
        a = [0x100 + i for i in range(40)]
        a[DSP.FILTER_READ[1]] = 0x0278d4
        b = [w + (0x1000 if i in b_differs else 0) for i, w in enumerate(a)]
        entry = lambda words: dict(key='FILTER', words=words, relocations=[3], init=0, proc=12, slots=3, buffer=0)
        return {t: dict(words={4: w}, stock={4: entry(w)}, reads=[0] * 32) for t, w in (('A', a), ('B', b))}

    @unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
    def test_both_cores_run_filter_on_its_own_tempo(self):
        for differs in ((), (3, 9)):
            layout = self.layout(differs)
            catalog = DSP.catalog_c(layout, {4: 100})
            for shared in (catalog, CORE.share_sparse_stock_catalog(catalog, layout)[0]):
                text = ('#include <stdint.h>\n#include <stdio.h>\nstruct dl_package { int v[7]; };\n' +
                        re.sub(r'struct dl_package dl_catalog.*?;\n', '', DSP.envelope_tempo(shared, layout), flags=re.S) +
                        'int main(void) { modwerk_dsp_unpack(); for (int c = 0; c < 2; ++c) for (int i = 0; i < 40; ++i)\n'
                        'printf("%x ", (unsigned)dl_codes[c][4].words[i]); }\n')
                with tempfile.TemporaryDirectory() as tmp:
                    (Path(tmp) / 'unpack.c').write_text(text)
                    subprocess.run(['cc', '-w', '-o', tmp + '/unpack', tmp + '/unpack.c'], check=True)
                    got = [int(w, 16) for w in subprocess.check_output([tmp + '/unpack'], text=True).split()]
                want = [list(layout[t]['words'][4]) for t in 'AB']
                for words in want:
                    words[DSP.FILTER_READ[1]] = 0x0200d4
                self.assertEqual(got, want[0] + want[1])


if __name__ == '__main__':
    unittest.main()
