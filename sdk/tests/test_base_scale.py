#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The project's shared scale in the base (sdk/machines/octatrack/elekloader/scale.c, #1145).

1. The service on the host (test_scale.c): boot translation of Scale Quantizer's bytes, the project file's lines
   (canonical, legacy, newer, damaged, failed loads), the save line, the SEQUENCER rows and ev_scale_snap's answer
   for every track and pitch against the written snap rule, with the shared catalogue's own tables.
2. The rows' names are octabam's sc_shorts, from the vendored file the masks come from.
3. The registry: ev_scale_snap is a base accessor whose raise entry tail-calls scale.c's provider, a module may only
   raise it, ev_project_new calls the base before any module, and the base links scale.c and the shared snap.
4. ColdFire, with binutils and Unicorn: scale.c, scale_state.c and modwerk_scale.s built as the base builds them
   (-mcpu=54455, the MCF54455 codegen check), and a module's call through its raise slot into the generated accessor
   answers as the host does, with the C registers kept, reading the battery-RAM record it wrote.
"""
import importlib.util
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_shared_scale import BINUTILS, UNICORN, rule, shared_masks, shared_translation  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OT = ROOT / 'sdk/machines/octatrack'
BASE = OT / 'elekloader'
VENDORED = ROOT / 'vendor/octabam-scales/scales.s'
GCC = shutil.which('m68k-elf-gcc')


def tables_c():
    """The shared catalogue's tables and the written snap rule, in C, for the host."""
    masks, translation = shared_masks(), shared_translation()
    return ('#include <stdint.h>\n'
            'const uint16_t modwerk_scale_masks[52] = {%s};\n'
            'const uint8_t modwerk_scale_from_quantizer[25] = {%s};\n'
            'int modwerk_test_rule(int note, unsigned id, unsigned root)\n{\n'
            '    unsigned mask = modwerk_scale_masks[id - 1];\n'
            '    for (int distance = 0; distance < 12; ++distance)\n'
            '        for (int side = 0; side < 2; ++side) {\n'
            '            int c = side ? note + distance : note - distance;\n'
            '            if (c >= 0 && c <= 127 && (mask >> ((c - (int)root + 120) %% 12) & 1)) return c;\n'
            '        }\n'
            '    return note;\n}\n'
            'int modwerk_scale_snap(int note, unsigned id, unsigned root)\n{\n'
            '    if (note < 0 || note > 127 || id < 1 || id > 52 || root > 11) return note;\n'
            '    return modwerk_test_rule(note, id, root);\n}\n') % (', '.join(map(str, masks)), ', '.join(map(str, translation)))


def octabam_shorts():
    text = VENDORED.read_text()
    at = text.index('\nsc_shorts:\n')
    block = text[at:text.index('\n\n', at)]
    raw = ''.join(re.findall(r'\.ascii\s+"([^"]*)"', block)).replace('\\0', '\0')
    return [raw[i:i + 4].rstrip('\0') for i in range(0, len(raw), 4)]


class Host(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
    def test_service_on_the_host(self):
        with tempfile.TemporaryDirectory(prefix='modwerk-base-scale-') as folder:
            work = Path(folder)
            (work / 'tables.c').write_text(tables_c())
            built = subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-g', '-fsanitize=address,undefined',
                                    '-fno-sanitize-recover=all', '-I', str(BASE), '-I', str(OT / 'include'),
                                    str(BASE / 'test_scale.c'), str(BASE / 'scale_state.c'), str(work / 'tables.c'),
                                    '-o', str(work / 't')], capture_output=True, text=True)
            self.assertEqual(built.returncode, 0, built.stderr)
            run = subprocess.run([str(work / 't')], capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            self.assertIn('PASS scale:', run.stdout)

    @unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
    def test_project_file_seams_carry_the_scale(self):
        # fxmap.c as the base links it, with scale.c as its own unit (fxmap.c's weak stand-ins give way to it).
        with tempfile.TemporaryDirectory(prefix='modwerk-base-scale-') as folder:
            work = Path(folder)
            (work / 'tables.c').write_text(tables_c() + '#include <stdint.h>\nstruct sc_record { uint32_t w[34]; };\n'
                                           'struct sc_record sc_test_record;\nuint8_t sc_test_legacy[5];\n')
            built = subprocess.run(['cc', '-std=c99', '-Wall', '-Wextra', '-Werror', '-g', '-fsanitize=address,undefined',
                                    '-fno-sanitize-recover=all', '-DMODWERK_HOST', '-I', str(BASE), '-I', str(OT / 'include'),
                                    str(BASE / 'test_fxmap_scale.c'), str(work / 'tables.c'), '-x', 'c', '-DSC_HOST',
                                    str(BASE / 'scale.c'), str(BASE / 'scale_state.c'), '-o', str(work / 't')],
                                   capture_output=True, text=True)
            self.assertEqual(built.returncode, 0, built.stderr)
            run = subprocess.run([str(work / 't')], capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            self.assertIn('PASS fxmap scale', run.stdout)

    def test_rule_in_c_is_the_written_rule(self):
        # tables_c's copy of the rule against test_shared_scale.rule, which the ColdFire snaps are checked against.
        text = tables_c()
        self.assertIn('(c - (int)root + 120) % 12', text)
        masks = shared_masks()
        for root in range(12):
            for note in range(128):
                expected = rule(note, masks[5], root)
                nearest = min((c for c in range(128) if masks[5] >> ((c - root) % 12) & 1),
                              key=lambda c: (abs(c - note), c))
                self.assertEqual(expected, nearest)

    def test_row_names_are_octabams_short_names(self):
        names = re.search(r'sc_names\[MODWERK_SCALE_COUNT\]\[5\] = \{(.*?)\};', (BASE / 'scale.c').read_text(), re.S).group(1)
        self.assertEqual(re.findall(r'"([^"]*)"', names), octabam_shorts())
        self.assertEqual(len(octabam_shorts()), 52)


class Registry(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location('base_scale_events', OT / 'events.py')
        self.events = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.events)
        self.reg = self.events.load()

    def test_snap_is_a_base_accessor_a_module_only_raises(self):
        e = next(e for e in self.reg['events'] if e['event'] == 'ev_scale_snap')
        # An accessor loads as a raised call to the package builder (events.py), flagged as the base's own answer.
        self.assertEqual((e['kind'], e.get('accessor'), e['provider'], e['prototype'], e['site']),
                         ('call', True, 'modwerk_scale_snap_track', 'int f(unsigned track, int pitch)', None))
        self.assertEqual(e['index'], len(self.reg['events']) + self.events.FIRST - 1)  # the registry's last, no gap
        self.assertIn('modwerk_raise_ev_scale_snap:\n        jmp     modwerk_scale_snap_track:l\n', self.events.asm(self.reg))
        self.assertIn('ev_scale_snap', self.events.raised(self.reg))
        sdk = self.events.sdk(self.reg)
        self.assertIn('typedef int modwerk_ev_scale_snap(unsigned track, int pitch);', sdk)
        self.assertIn('#define MODWERK_EV_SCALE_SNAP %d' % e['index'], sdk)
        # A module (here a fixture's runtime.json) raises it; a subscription to it is refused.
        caller = {'schema': 1, 'raise': ['ev_scale_snap']}
        spec = importlib.util.spec_from_file_location('base_scale_builder', ROOT / 'sdk/runtime/loader/build.py')
        builder = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(builder)
        hooks = builder.subscribe([], [], {'raise_ev_scale_snap': 0x40}, raises=caller['raise'])
        self.assertEqual(hooks[e['index']], builder.RAISE << 24 | 0x40)
        # The loader refuses any other word for it (loader.c prepare_context, RUNTIME_SITE_EVENT_ACCESSORS).
        header = self.events.loader(self.reg)
        flags = re.search(r'#define RUNTIME_SITE_EVENT_ACCESSORS \{ ([^}]*) \}', header).group(1).split(', ')
        self.assertEqual([i + self.events.FIRST for i, f in enumerate(flags) if f == '1'], [e['index']])
        # The browser checks the same: its kind for this index is the accessor's.
        site = json.loads((OT / 'site-events.json').read_text())
        self.assertEqual(site['events'][e['index'] - 4], {'index': e['index'], 'event': 'ev_scale_snap', 'kind': 'accessor'})

    def test_new_project_calls_the_base_before_any_module(self):
        text = self.events.asm(self.reg)
        site = text[text.index('modwerk_site_400909d8:'):]
        site = site[:site.index('modwerk_stock_400909d8')]
        self.assertLess(site.index('jsr     modwerk_scale_project_new'), site.index('modwerk_runtime_event_row+'))
        broken = json.loads((OT / 'events.json').read_text())
        new = next(e for e in broken['events'] if e['event'] == 'ev_project_new')
        new['base'] = 'printf'
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'events.json'
            path.write_text(json.dumps(broken))
            with self.assertRaises(ValueError):
                self.events.load(path)

    def test_the_base_links_the_service_and_the_shared_snap(self):
        build = (BASE / 'build_core.py').read_text()
        for name in ("'scale.c'", "'scale_state.c'", "'modwerk_scale.s')", "include/modwerk_scale.h'"):
            self.assertIn(name, build)
        ledger = json.loads((OT / 'battery-ram.json').read_text())
        self.assertIn({'from': '0x100f8f40', 'to': '0x100f8fc8'},
                      [{'from': r['from'], 'to': r['to']} for r in ledger['ranges'] if r['owner'] == 'base'])
        self.assertIn('(volatile struct sc_record *)0x100f8f40u', (BASE / 'scale.c').read_text())


def run(cmd, **kw):
    return subprocess.run([str(c) for c in cmd], check=True, capture_output=True, text=True, **kw)


class ColdFire(unittest.TestCase):
    CODE, BATTERY, LEGACY, STACK, RETURN = 0x40000000, 0x100f8000, 0x100b1000, 0x7f000, 0x7eff0

    @unittest.skipUnless(GCC and BINUTILS, 'no ColdFire compiler')
    def test_service_builds_as_the_base_builds_it(self):
        spec = importlib.util.spec_from_file_location('base_scale_codegen', ROOT / 'sdk/runtime/m68k_codegen.py')
        codegen = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(codegen)
        with tempfile.TemporaryDirectory() as folder:
            objects = self.objects(Path(folder), codegen)
            self.assertEqual(codegen.check_mcf54455(objects[:2]), 2)

    def objects(self, work, codegen):
        flags = ['-mcpu=54455', '-msoft-float', '-Os', '-std=c99', '-ffreestanding', '-fno-builtin', '-fno-common',
                 *codegen.FLAGS, '-Wall', '-Wextra', '-Werror', '-I', BASE, '-I', OT / 'include']
        out = []
        for source in (BASE / 'scale.c', BASE / 'scale_state.c'):
            obj = work / (source.stem + '.o')
            run(['m68k-elf-gcc', *flags, '-c', source, '-o', obj])
            out.append(obj)
        obj = work / 'modwerk_scale.o'
        run(['m68k-elf-as', '-mcpu=54455', OT / 'modwerk_scale.s', '-o', obj])
        out.append(obj)
        return out

    @unittest.skipUnless(GCC and BINUTILS and UNICORN, 'no ColdFire compiler or Unicorn')
    def test_a_module_call_through_the_accessor_answers_as_the_host(self):
        from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN
        from unicorn import m68k_const as m
        spec = importlib.util.spec_from_file_location('base_scale_codegen', ROOT / 'sdk/runtime/m68k_codegen.py')
        codegen = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(codegen)
        spec = importlib.util.spec_from_file_location('base_scale_events2', OT / 'events.py')
        events = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(events)
        accessor = events.asm(events.load())
        accessor = accessor[accessor.index('| ---- base accessor: ev_scale_snap'):]
        accessor = accessor[:accessor.index('modwerk_events_code_end:')]
        with tempfile.TemporaryDirectory() as folder:
            work = Path(folder)
            objects = self.objects(work, codegen)
            # The generated accessor, and a module's caller: its zero raise slot, filled as the loader fills it.
            (work / 'glue.s').write_text(
                '        .text\n' + accessor +
                '        .globl  caller\ncaller:\n        movea.l raise_ev_scale_snap,%a0\n        move.l  8(%sp),-(%sp)\n'
                '        move.l  8(%sp),-(%sp)\n        jsr     (%a0)\n        addq.l  #8,%sp\n        rts\n'
                '        .data\n        .globl  raise_ev_scale_snap\nraise_ev_scale_snap: .long 0\n')
            run(['m68k-elf-as', '-mcpu=54455', work / 'glue.s', '-o', work / 'glue.o'])
            elf = work / 'scale.elf'
            run(['m68k-elf-ld', '-Ttext=%#x' % self.CODE, '-e', 'caller', '-o', elf, *objects, work / 'glue.o'])
            run(['m68k-elf-objcopy', '-O', 'binary', elf, work / 'scale.bin'])
            symbols = {line.split()[2]: int(line.split()[0], 16) for line in run(['m68k-elf-nm', elf]).stdout.splitlines()
                       if len(line.split()) == 3}
            image = (work / 'scale.bin').read_bytes()
        uc = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        uc.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
        uc.mem_map(self.CODE, 0x100000)
        uc.mem_write(self.CODE, image)
        uc.mem_map(self.BATTERY, 0x8000)
        uc.mem_map(self.LEGACY, 0x1000)
        uc.mem_map(0x7e000, 0x2000)
        uc.mem_write(self.RETURN, b'\x4e\x71')
        uc.mem_write(symbols['raise_ev_scale_snap'], struct.pack('>I', symbols['modwerk_raise_ev_scale_snap']))
        # Scale Quantizer's bytes for the project in RAM: AUDIO 2 OFF, SCALE 11 (HRM.MIN), ROOT A, no MIDI track OFF.
        uc.mem_write(0x100b14eb, bytes((0x02, 11, 0, 9, 0)))

        def call(name, *args):
            sp = self.STACK - 4 * (len(args) + 1)
            uc.mem_write(sp, struct.pack('>%dI' % (len(args) + 1), self.RETURN, *(a & 0xffffffff for a in args)))
            uc.reg_write(m.UC_M68K_REG_A7, sp)
            kept = (m.UC_M68K_REG_D2, m.UC_M68K_REG_D3, m.UC_M68K_REG_D4, m.UC_M68K_REG_D5, m.UC_M68K_REG_D6,
                    m.UC_M68K_REG_D7, m.UC_M68K_REG_A2, m.UC_M68K_REG_A3, m.UC_M68K_REG_A4, m.UC_M68K_REG_A5)
            for i, reg in enumerate(kept):
                uc.reg_write(reg, 0x11111111 * (i + 2))
            uc.emu_start(symbols[name], self.RETURN, count=200000)
            self.assertEqual(uc.reg_read(m.UC_M68K_REG_PC), self.RETURN)
            self.assertEqual(uc.reg_read(m.UC_M68K_REG_A7), sp + 4)
            self.assertEqual([uc.reg_read(r) for r in kept], [0x11111111 * (i + 2) for i in range(len(kept))])
            return uc.reg_read(m.UC_M68K_REG_D0)

        masks, translation = shared_masks(), shared_translation()
        self.assertEqual(call('modwerk_scale_value'), translation[11] | 9 << 8 | 0x02 << 16)  # boot: the legacy bytes, once
        record = bytes(uc.mem_read(0x100f8f40, 136))
        self.assertEqual(record[:4], b'MWSC')
        for track in range(16):
            for pitch in range(128):
                follows = track != 1
                want = rule(pitch, masks[translation[11] - 1], (9 + 4) % 12 if track < 8 else 9) if follows else pitch
                got = call('caller', track, pitch)
                self.assertEqual(got if got < 0x80000000 else got - 0x100000000, want, (track, pitch))
        self.assertEqual(call('caller', 16, 60), 60)
        self.assertEqual(call('caller', 3, -1) & 0xffffffff, 0xffffffff)
        # A project's canonical line, read and written by the ColdFire build: the line buffer in the module's stack area.
        line, out = 0x7e100, 0x7e200
        uc.mem_write(line, b'#MODWERK_SCALE=1:22:0:0:255\0')
        call('modwerk_scale_project_begin')
        call('modwerk_scale_project_read', line)
        call('modwerk_scale_project_loaded', 1)
        self.assertEqual(call('modwerk_scale_value'), 22 | 255 << 24)
        n = call('modwerk_scale_project_line', out, 64)
        self.assertEqual(bytes(uc.mem_read(out, n + 1)), b'#MODWERK_SCALE=1:22:0:0:255\r\n\0')
        self.assertEqual(call('caller', 8, 61), 61)  # MIDI tracks OFF
        self.assertEqual(call('caller', 0, 65), rule(65, masks[21], 4))


if __name__ == '__main__':
    unittest.main()
