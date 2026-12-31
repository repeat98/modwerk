# SPDX-License-Identifier: GPL-3.0-or-later
"""The stock OS fixes every Octatrack base carries (sdk/machines/octatrack/elekloader/stock-fixes). No firmware.

1. The sites: six whole stock instructions, each guarded by a SHA-256, none meeting another, a base event's or owned
   table's site, or Direct Jump Kyoti's Plays-Free splice (0x4009b6f2..0x4009b703), so that module installs beside them.
2. The sources: Zac-Kyoti's three files are the vendored originals (vendor/kyoti-stock-fixes, pinned by
   sdk/imports/kyoti-stock-fixes-2cd3109.json) but for the marked MODWERK changes; with ColdFire binutils they assemble
   to the bytes his manifests pin (the Part fix's code with its two snapshot bytes moved to .bss).
3. The build: build_core.py links the sources and patches the sites in every base, and refuses a changed stock byte.
"""
import ast
import hashlib
import importlib.util
import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIXES = ROOT / 'sdk/machines/octatrack/elekloader/stock-fixes'
VENDOR = ROOT / 'vendor/kyoti-stock-fixes'
RECORD = ROOT / 'sdk/imports/kyoti-stock-fixes-2cd3109.json'
BUILD_CORE = ROOT / 'sdk/machines/octatrack/elekloader/build_core.py'
EVENTS = ROOT / 'sdk/machines/octatrack/events.json'
DJ = ROOT / 'sdk/octatrack/modules/direct-jump-kyoti/manifest.py'
BINUTILS = all(shutil.which('m68k-elf-' + tool) for tool in ('as', 'ld', 'objcopy', 'nm'))
# (base copy, vendored original, {original label: base label}); part_reapply.s also moves its two bytes to .bss.
COPIES = (('pattern_led.s', 'patch_pattern_led.s', {'cave': 'mw_fix_pattern_led'}),
          ('part_reapply.s', 'patch_partreapply.s', {'cave': 'mw_fix_part_tail', 'cave2': 'mw_fix_part_head'}),
          ('trigless_locks.s', 'patch_triglock.s', {'cave': 'mw_fix_trigless_audio', 'cave_midi': 'mw_fix_trigless_midi'}))
# The bytes Zac-Kyoti's manifests pin at 2cd3109 (batch-bugfixes PL_PINNED, PR_PINNED's first 400 bytes linked at
# 0x400d7000, erase-empty-trigless-locks REFERENCE linked at 0x400d7200), as SHA-256.
PINNED = {'pattern_led.s': (0x400d7000, None, 318, 'bba9a36a315002a9c3a48e2790323ec1b7c9765114010609be2563fd8b654c27'),
          'part_reapply.s': (0x400d7000, 0x400d7190, 400, '0d5aa9fca21c4c3175bf39c677e6039e96d2173c2e2c428ba5cb37b2ac3a9053'),
          'trigless_locks.s': (0x400d7200, None, 240, '0fa04f4dad79809cdf7d6c9ef174e76424f49c3f5128697380fd86a2356c6571')}


# Stock code a shorter frame loop skips: first byte, end and the hooks in it that the loop looks for on every call.
SKIPPED = (
    (0x4000413a, 0x40004172, ()), (0x40008768, 0x40008776, ()), (0x4000d654, 0x4000d6ce, ()),
    (0x4000888a, 0x400088a4, ()), (0x40008e60, 0x40008e7a, ()),
    (0x4000c0b4, 0x4000c28e, (0x4000c0d6, 0x4000c140)),
    (0x4000c436, 0x4000c59e, ()), (0x4000c5a4, 0x4000c614, ()),
    (0x4000cc96, 0x4000cd22, ()), (0x4000cd7a, 0x4000cdfe, ()),
    (0x4000ce42, 0x4000cefc, ()),
)


def named(path):
    """The OS addresses a manifest, build script or recipe names, comments and docstrings left out."""
    text = path.read_text(encoding='utf-8')
    if path.suffix == '.json':
        return {int(a, 16) for a in re.findall(r'"(0x[0-9a-fA-F]{8})"', text)}
    if '0x4000' not in text.lower():
        return set()
    values = [n.value for n in ast.walk(ast.parse(text)) if isinstance(n, ast.Constant)]
    return {int(v, 16) if type(v) is str else v for v in values
            if type(v) is int or type(v) is str and re.fullmatch(r'0x[0-9a-fA-F]{8}', v)}


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


FIX = load('modwerk_stock_fixes_test', FIXES / 'stock_fixes.py')


def modwerk_form(text, names):
    """The vendored original with the base's marked changes applied: the result must equal the base's copy."""
    for old, new in names.items():
        text = re.sub(r'^(\s*)\.global(\s+)%s[ \t]*$' % re.escape(old),
                      lambda m: '%s.global%s%s%s| MODWERK: was `%s`; it links beside the base'
                      % (m.group(1), m.group(2), new, ' ' * max(1, 26 - len(new)), old), text, flags=re.M)
        text = re.sub(r'^%s:' % re.escape(old), new + ':', text, flags=re.M)
    return text.replace('    .align 2\ndirty_save_ram:', '| MODWERK: the two snapshot bytes live in the base\'s .bss, not '
                        'inside the code.\n    .section .bss\ndirty_save_ram:')


class SiteTests(unittest.TestCase):
    def test_six_guarded_whole_instruction_sites(self):
        self.assertEqual(len(FIX.SITES), 6)
        for address, n, guard, op, target in FIX.SITES:
            self.assertEqual((n, address % 2, op in ('jmp', 'jsr')), (6, 0, True), hex(address))
            self.assertRegex(guard, r'^[0-9a-f]{64}$')
            self.assertTrue(target.startswith('mw_fix_'), target)
        spans = sorted((a, a + n) for a, n, *_ in FIX.SITES)
        for (_, end), (start, _) in zip(spans, spans[1:]):
            self.assertLessEqual(end, start)

    def test_no_site_meets_a_base_event_or_table(self):
        registry = json.loads(EVENTS.read_text(encoding='utf-8'))
        owned = [(int(e['site'], 16), e['length'], e['event']) for e in registry['events'] if e.get('site')]
        owned += [(int(o['site'], 16), o['length'], o['table']) for o in registry.get('owned', [])]
        for address, n, *_ in FIX.SITES:
            for at, length, name in owned:
                self.assertFalse(address < at + length and at < address + n, '%#x meets %s' % (address, name))

    def test_timing_sites_are_guarded_and_leave_the_event_hooks_intact(self):
        targets = [('advance_fwd', 6), ('advance_rev', 6), ('sl_entry', 6),
                   *[('fl_copy', 4)] * 3, ('fl_count', 6), ('fl_stereo', 6), ('fl_slew', 6), ('fl_next', 6),
                   ('lskip_rest', 6), ('lskip_apply', 6),
                   ('sr_part', 6),
                   ('lfo_rest', 6),
                   ('sr_morph', 8), ('sr_bonly', 6), ('sr_aonly', 8)]
        guards = {a: g for a, g, _, _ in FIX.STABILITY}
        registry = json.loads(EVENTS.read_text(encoding='utf-8'))
        reserved = [(int(e['site'], 16), e['length']) for e in registry['events'] + registry.get('owned', [])
                    if e.get('site')]
        reserved += [(a, n) for a, n, *_ in FIX.SITES]
        stock_at = lambda a, n: a.to_bytes(4, 'big') + bytes(n - 4)
        sites = FIX.stability_sites(stock_at, lambda data: guards[int.from_bytes(data[:4], 'big')])
        reserved += [(int(s['addr'], 16), len(s['stock']) // 2) for s in sites]
        timing = [(s, int(s['addr'], 16), len(s['stock']) // 2) for s in sites if s.get('target') in dict(targets)]
        self.assertCountEqual([(s['target'], size) for s, _, size in timing], targets)
        for site, addr, size in timing:
            self.assertEqual((addr % 2, site['op']), (0, 'ptr' if size == 4 else 'jmp'))
            self.assertEqual(sum(a < addr + size and addr < a + n for a, n in reserved), 1, hex(addr))
            with self.assertRaisesRegex(ValueError, hex(addr)):
                FIX.stability_sites(stock_at, lambda data: '' if data == stock_at(addr, size)
                                    else guards[int.from_bytes(data[:4], 'big')])

    def test_no_hook_is_skipped_unseen(self):
        """A shorter loop skips a hook along with the stock code around it. Modules, drafts and the base name none in there
        but those the loop looks for."""
        found = set()
        for folder in ('sdk/octatrack/modules', 'sdk/drafts', 'sdk/machines/octatrack'):
            for path in (ROOT / folder).rglob('*'):
                if path.suffix in ('.py', '.json') and path.parent != FIXES and 'evidence' not in path.parts:
                    found |= named(path)
        self.assertGreater(len(found), 500)
        sources = ''.join((FIXES / name).read_text(encoding='utf-8') for name in FIX.SOURCES)
        for start, end, looked_for in SKIPPED:
            self.assertEqual({hex(a) for a in found if start <= a < end}, {hex(a) for a in looked_for})
            self.assertTrue([a for a, *_ in FIX.STABILITY if start <= a < end], hex(start))
            for a in looked_for:
                self.assertIn('cmp.l   %#x,' % a, sources)
        # A resting LFO skips three of the base's own hooks (lfo_rest.s says when it may). An empty slide runs its loop once.
        self.assertEqual({hex(a) for a in found if 0x4000d014 <= a < 0x4000d080 or 0x4000cbfc <= a < 0x4000cc36},
                         {'0x4000d03e', '0x4000d046', '0x4000d07a'})

    def test_an_undo_is_never_judged(self):
        """Stock's keys take a refused undo for "nothing to undo" and save the current state over the undo buffer."""
        self.assertFalse({a for a, *_ in FIX.PASTE} & {0x4002b962, 0x40029b54})
        text = (FIXES.parent / 'part_paste.s').read_text(encoding='utf-8')
        self.assertRegex(text, r'mw_src_paste:\n\s+cmpa\.l\s+#UNDO,%a2.*\n\s+beq\.s\s+2f\n')
        self.assertIn('\n2:      move.b  19(%a2),%d3', text)

    def test_direct_jump_kyoti_keeps_its_splice(self):
        """Its Plays-Free fix splices 0x4009b6f2..0x4009b703; the base's entry is the next instruction after the store
        that splice feeds, so the module's package still finds stock bytes there."""
        text = DJ.read_text(encoding='utf-8')
        hook = int(re.search(r'^TS_HOOK = (0x[0-9a-f]+)', text, re.M).group(1), 16)
        length = int(re.search(r'stock_guard\(TS_HOOK, (\d+),', text).group(1))
        self.assertEqual((hook, length), (0x4009b6f2, 18))
        for address, n, _, _, target in FIX.SITES:
            self.assertFalse(address < hook + length + 4 and hook < address + n, '%s meets the splice' % target)
        self.assertIn((0x4009b708, 'mw_fix_plays_free'), [(a, t) for a, _, _, _, t in FIX.SITES])

    def test_a_changed_stock_byte_is_refused(self):
        with self.assertRaisesRegex(ValueError, 'Stock bytes at 0x4009a464'):
            FIX.recipe_sites(lambda address, n: bytes(n), lambda data: hashlib.sha256(data).hexdigest())
        # With the guards holding, each site becomes the jmp or jsr the kit writes over exactly those bytes.
        guards = {a: g for a, _, g, _, _ in FIX.SITES}
        sites = FIX.recipe_sites(lambda address, n: address.to_bytes(4, 'big') + bytes(n - 4),
                                 lambda data: guards[int.from_bytes(data[:4], 'big')])
        self.assertEqual([(s['addr'], len(bytes.fromhex(s['stock'])), s['op'], s['target']) for s in sites],
                         [(hex(a), n, op, t) for a, n, _, op, t in FIX.SITES])


class SourceTests(unittest.TestCase):
    def test_record_pins_the_vendored_originals(self):
        record = json.loads(RECORD.read_text(encoding='utf-8'))
        self.assertEqual((record['repository'], record['revision'], record['license']),
                         ('https://github.com/Zac-Kyoti/octatrack-kyoti-fw', '2cd3109811c1d2b354f80366ffc154b1854c0a3a', 'MIT'))
        pinned = {item['to']: item['sha256'] for item in record['files']}
        for _, original, _ in COPIES:
            path = 'vendor/kyoti-stock-fixes/' + original
            self.assertEqual(hashlib.sha256((ROOT / path).read_bytes()).hexdigest(), pinned[path])
        self.assertEqual((FIXES / 'LICENSE.kyoti').read_bytes(), (VENDOR / 'LICENSE').read_bytes())

    def test_base_copies_differ_only_where_marked(self):
        for copy, original, names in COPIES:
            self.assertEqual((FIXES / copy).read_text(encoding='utf-8'),
                             modwerk_form((VENDOR / original).read_text(encoding='utf-8'), names), copy)

    def test_every_site_target_is_defined(self):
        defined = set()
        for name in FIX.SOURCES:
            defined |= set(re.findall(r'^\s*\.glob(?:a)?l\s+(\w+)', (FIXES / name).read_text(encoding='utf-8'), re.M))
        self.assertEqual({t for *_, t in FIX.SITES} - defined, set())

    @unittest.skipUnless(BINUTILS, 'no ColdFire binutils')
    def test_upstream_bytes(self):
        """Zac-Kyoti's hardware-tested bytes: the label renames change nothing, the .bss move only the snapshot."""
        with tempfile.TemporaryDirectory() as tmp:
            for copy, (text_at, bss_at, n, digest) in PINNED.items():
                obj, elf, out = (Path(tmp) / (copy + ext) for ext in ('.o', '.elf', '.bin'))
                subprocess.run(['m68k-elf-as', '-mcpu=5407', str(FIXES / copy), '-o', str(obj)], check=True)
                subprocess.run(['m68k-elf-ld', '-e', '0', '-Ttext=%#x' % text_at, *(['-Tbss=%#x' % bss_at] if bss_at else []),
                                '-o', str(elf), str(obj)], check=True)
                subprocess.run(['m68k-elf-objcopy', '-O', 'binary', '-j', '.text', str(elf), str(out)], check=True)
                data = out.read_bytes()
                self.assertEqual((len(data), hashlib.sha256(data).hexdigest()), (n, digest), copy)

    @unittest.skipUnless(BINUTILS and importlib.util.find_spec('unicorn'), 'no ColdFire binutils or Unicorn')
    def test_late_ticks_do_not_stop_a_running_clock(self):
        """clock.s: the lost-clock count ends only once no clock byte has come for 5.5 of its 60 Hz ticks."""
        from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, m68k_const as m
        self.assertIn((0x40056cb6, 'jsr', 'clk_tick'), [(a, op, value) for a, _, op, value in FIX.STABILITY])
        with tempfile.TemporaryDirectory() as tmp:
            obj, elf, out = (Path(tmp) / name for name in ('clock.o', 'clock.elf', 'clock.bin'))
            subprocess.run(['m68k-elf-as', '-mcpu=54455', str(FIXES / 'clock.s'), '-o', str(obj)], check=True)
            subprocess.run(['m68k-elf-ld', '-Ttext=0x10000', '-e', '0x10000', '-o', str(elf), str(obj)], check=True)
            subprocess.run(['m68k-elf-objcopy', '-O', 'binary', str(elf), str(out)], check=True)
            code = out.read_bytes()
        count, stamp, timer, back, lost = 0x46104cac, 0x46c8345a, 0xfc07000c, 0x20000, 1034880
        cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        cpu.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
        for page in (0x10000, back, 0x46104000, 0x46c83000, 0xfc070000):
            cpu.mem_map(page, 0x1000)
        cpu.mem_write(0x10000, code)
        write = lambda at, value: cpu.mem_write(at, (value & 0xffffffff).to_bytes(4, 'big'))

        def tick(left, age, now=0x1000, byte_at=None):  # a clock byte comes before instruction byte_at
            write(timer, now)
            write(stamp, now - age)
            cpu.reg_write(m.UC_M68K_REG_A7, back + 0x800)
            write(back + 0x800, back)
            cpu.reg_write(m.UC_M68K_REG_D0, left)
            at = 0x10000
            for step in range(20):
                if step == byte_at:
                    write(timer, now + 9)
                    write(stamp, now + 9)
                if at != back:
                    cpu.emu_start(at, back, count=1)
                    at = cpu.reg_read(m.UC_M68K_REG_PC)
            self.assertEqual(at, back)
            return int.from_bytes(cpu.mem_read(count, 4), 'big')
        for now in (0x1000, 0xfffffff0):  # the timer wraps every 380 s
            self.assertEqual([tick(0, age, now) for age in (0, lost - 1, lost, 0x90000000)], [1, 1, 0, 0])
        self.assertEqual([tick(left, 2 * lost) for left in (6, 1)], [6, 1])  # not yet at its end: as stock
        self.assertEqual({tick(0, lost // 2, byte_at=step) for step in range(20)}, {1})

    @unittest.skipUnless(BINUTILS and importlib.util.find_spec('unicorn'), 'no ColdFire binutils or Unicorn')
    def test_a_name_starts_in_the_cluster_of_its_first_row(self):
        """dir_edge.s: a run of free rows that crosses a cluster edge keeps the cluster in which it began."""
        from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, m68k_const as m
        sites = {value: a for a, _, op, value in FIX.STABILITY if op == 'jmp'}
        self.assertEqual([sites[n] for n in ('mw_dir_unused', 'mw_dir_free', 'mw_dir_found')],
                         [0x4001a4d2, 0x4001a4ee, 0x4001a4fc])
        with tempfile.TemporaryDirectory() as tmp:
            obj, elf, out = (Path(tmp) / name for name in ('dir.o', 'dir.elf', 'dir.bin'))
            subprocess.run(['m68k-elf-as', '-mcpu=54455', str(FIXES / 'dir_edge.s'), '-o', str(obj)], check=True)
            subprocess.run(['m68k-elf-ld', '-Ttext=0x10000', '-Tbss=0x11000', '-e', '0x10000', '-o', str(elf), str(obj)],
                           check=True)
            subprocess.run(['m68k-elf-objcopy', '-O', 'binary', '-j', '.text', str(elf), str(out)], check=True)
            symbols = {line.split()[2]: int(line.split()[0], 16) for line in
                       subprocess.run(['m68k-elf-nm', str(elf)], check=True, capture_output=True, text=True).stdout.splitlines()}
            code = out.read_bytes()
        read, free, count, following, write = 0x40016e28, 0x4001a4ee, 0x4001a4f6, 0x4001a522, 0x4001a5c4
        cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        cpu.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
        for page in (0x10000, 0x11000, 0x20000, 0x40016000, 0x4001a000):
            cpu.mem_map(page, 0x1000)
        cpu.mem_write(0x10000, code)
        cpu.mem_write(read, b'\x4e\x75')                        # the test's own rts for stock's read
        reads = []
        cpu.hook_add(4, lambda uc, at, *_: reads.append(int.from_bytes(                    # UC_HOOK_CODE
            uc.mem_read(uc.reg_read(m.UC_M68K_REG_A7) + 4, 4), 'big')) if at == read else None)
        names = dict(d1=m.UC_M68K_REG_D1, d3=m.UC_M68K_REG_D3, d4=m.UC_M68K_REG_D4, d5=m.UC_M68K_REG_D5,
                     d6=m.UC_M68K_REG_D6, a2=m.UC_M68K_REG_A2, a3=m.UC_M68K_REG_A3)

        def run(entry, stops, **regs):
            for name, value in regs.items():
                cpu.reg_write(names[name], value & 0xffffffff)
            cpu.reg_write(m.UC_M68K_REG_A6, 0x20800)
            cpu.reg_write(m.UC_M68K_REG_A7, 0x20700)
            at = symbols[entry]
            for _ in range(40):
                if at in stops:
                    self.assertEqual(cpu.reg_read(m.UC_M68K_REG_A7), 0x20700)
                    return at, {n: cpu.reg_read(r) for n, r in names.items()}
                cpu.emu_start(at, 0, count=1)
                at = cpu.reg_read(m.UC_M68K_REG_PC)
            self.fail(entry + ' never came back')

        # erased rows: the run begins on row 511 of cluster 7 and is long enough in cluster 9
        at, r = run('mw_dir_free', {count}, d1=511, d4=7, a3=-1)
        self.assertEqual((at, r['a3']), (count, 511))
        self.assertEqual(run('mw_dir_free', {count}, d1=0, d4=9, a3=511)[1]['a3'], 511)
        self.assertEqual(run('mw_dir_found', {following}, d3=-1, d4=9)[1]['d3'], 7)
        self.assertEqual(run('mw_dir_found', {following}, d3=5, d4=9)[1]['d3'], 5)       # the first run stands
        # never used rows, three needed: 510 and 511 of cluster 7, then row 0 of cluster 9
        self.assertEqual(run('mw_dir_unused', {free}, d1=510, d4=7, d5=2, d6=0, a2=-1)[1]['a2'], 510)
        self.assertEqual(run('mw_dir_unused', {free}, d1=511, d4=7, d5=2, d6=1, a2=510)[1]['d6'], 2)
        at, r = run('mw_dir_unused', {free, write}, d1=0, d4=9, d5=2, d6=2, a2=510)
        self.assertEqual((at, r['d4'], r['a2'], r['d6'], reads), (write, 7, 510, 1, [7]))
        # all in one cluster: nothing is read again
        run('mw_dir_unused', {free}, d1=3, d4=9, d5=1, d6=0, a2=-1)
        at, r = run('mw_dir_unused', {free, write}, d1=4, d4=9, d5=1, d6=1, a2=3)
        self.assertEqual((at, r['d4'], r['a2'], reads), (write, 9, 3, [7]))

    def test_only_waves_that_read_the_phase_alone_may_rest(self):
        """EXP (6), iEXP (7), RND (10) and a module's wave (19-31) keep state a skipped call would leave stale."""
        text = (FIXES / 'lfo_rest.s').read_text(encoding='utf-8')
        mask = int(re.search(r'move\.l\s+#(0x[0-9a-f]+),%d4', text).group(1), 16)
        self.assertEqual({wave for wave in range(32) if mask >> wave & 1}, {*range(6), 8, 9, *range(11, 19)})

    @unittest.skipUnless(BINUTILS, 'no ColdFire binutils')
    def test_lfo_rest_checks_the_dispatcher_only_on_event_bases(self):
        with tempfile.TemporaryDirectory() as tmp:
            obj = Path(tmp) / 'rest.o'
            for args in ([], ['--defsym', 'MW_LFO_DEPTH_ROW=264']):
                subprocess.run(['m68k-elf-as', '-mcpu=54455', *args, str(FIXES / 'lfo_rest.s'), '-o', str(obj)],
                               check=True)
                symbols = subprocess.check_output(['m68k-elf-nm', '-u', str(obj)], text=True)
                self.assertEqual('modwerk_runtime_event_row' in symbols, bool(args))

    @unittest.skipUnless(BINUTILS, 'no ColdFire binutils')
    def test_plays_free_assembles_for_the_base(self):
        with tempfile.TemporaryDirectory() as tmp:
            obj = Path(tmp) / 'plays_free.o'
            subprocess.run(['m68k-elf-as', '-mcpu=54455', str(FIXES / 'plays_free.s'), '-o', str(obj)], check=True)
            symbols = subprocess.check_output(['m68k-elf-nm', str(obj)], text=True)
            self.assertRegex(symbols, r'T mw_fix_plays_free')


class BuildTests(unittest.TestCase):
    def test_every_base_links_the_fixes(self):
        """build_core.py patches the sites and links the sources outside every flag's branch."""
        text = BUILD_CORE.read_text(encoding='utf-8')
        self.assertIn("HERE / 'stock-fixes/stock_fixes.py'", text)
        block = text[text.index('for name in STOCK_FIXES.SOURCES:'):]
        block = block[:block.index('\n    recipe[\'sites\'] += (usb_profiles')]
        self.assertIn("recipe['sources'] += list(STOCK_FIXES.SOURCES)", block)
        self.assertIn("recipe['sites'] += STOCK_FIXES.recipe_sites(stock_at, sha)", block)
        line = next(l for l in text.splitlines() if 'for name in STOCK_FIXES.SOURCES:' in l)
        self.assertEqual(len(line) - len(line.lstrip()), 4, 'not inside a flag\'s branch')

    def test_the_sources_are_in_the_base_identity(self):
        """The base's source hash scans folders without descending: stock-fixes/ is named, so a changed fix changes the
        base (and octatrack-base.test.ts asks for the rebuild)."""
        text = BUILD_CORE.read_text(encoding='utf-8')
        line = next(l for l in text.splitlines() if l.strip().startswith('folders = (logger, upload, loader, HERE'))
        self.assertIn("HERE / 'stock-fixes'", line)


if __name__ == '__main__':
    unittest.main()
