# SPDX-License-Identifier: GPL-3.0-or-later
"""Machine modules through the base's events and tables: the registry (machine_registry.c), the admission of
independent machine packages (machine_contributors.c), and the machine ports (machine-ports.json). Host C runs
with ASan/UBSan; no firmware, no stock bytes."""
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
OT = ROOT / 'sdk/machines/octatrack'
ADAPTERS = OT / 'module-adapters'
sys.path.insert(0, str(ROOT / 'sdk/octabam/tools'))
sys.path.insert(0, str(ADAPTERS))
import machine_ports  # noqa: E402
from host_flags import SANITIZE  # noqa: E402
FIVE = ('poly8', 'vector', 'synth', 'quantizer', 'analog-bassdrum')
INCLUDES = ['-I', OT / 'module-adapters', '-I', OT / 'elekloader', '-I', OT / 'include', '-I', ROOT / 'sdk/runtime/loader',
            '-I', ROOT / 'sdk/runtime/upload']


def host(test, *sources):
    cc = shutil.which('cc')
    if not cc:
        test.skipTest('no host C compiler')
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run([cc, '-std=c99', '-Wall', '-Wextra', '-Werror', '-g', *SANITIZE,
                        '-fno-sanitize-recover=all', '-DMODWERK_RUNTIME_EVENTS', '-DRUNTIME_MODULES=128u', *INCLUDES,
                        *sources, '-o', temp + '/t'], check=True, capture_output=True)
        return subprocess.run([temp + '/t'], capture_output=True, text=True)


class MachineEventTests(unittest.TestCase):
    def test_machine_can_ask_for_muted_tracks_without_a_subscription(self):
        with tempfile.TemporaryDirectory() as temp:
            # Keep synth's ev_in_use so runtime_declaration accepts it. From 0.1.6 synth names no rests of its own: the
            # base owns those sites as hooks 69 to 90.
            own = json.loads((ROOT / 'sdk/octabam/modules/synth/runtime.json').read_text())
            Path(temp, 'runtime.json').write_text(json.dumps({
                'schema': 1, 'raise': ['ev_trig_muted'], 'subscribe': own['subscribe'],
            }))
            declared = machine_ports.declaration('synth', folder=temp)
        self.assertEqual(declared['raise'], ['ev_trig_muted'])
        self.assertIn('ot_machines', [row['to'] for row in declared['contribute']])
        builder = machine_ports._builder()
        hooks = builder.subscribe([], [], {'raise_ev_trig_muted': 16}, raises=declared['raise'])
        self.assertEqual(hooks[35], builder.RAISE << 24 | 16)

    def test_registry_on_the_host(self):
        result = host(self, OT / 'elekloader/test_machine_registry.c')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_charge_resolves_each_track_owner_once(self):
        result = host(self, '-finstrument-functions', ROOT / 'sdk/tests/test_machine_charge.c')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_midi_generators_on_the_host(self):
        result = host(self, OT / 'elekloader/test_midi_generators.c')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_lfo_pmtr_dest_on_the_host(self):
        result = host(self, OT / 'elekloader/test_lfo_pmtr_dest.c')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_part_menu_on_the_host(self):
        # ot_part_menu (part_menu.c): the Part Edit window's two columns, stock's with no contribution.
        result = host(self, OT / 'elekloader/test_part_menu.c')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_sample_memory_on_the_host(self):
        # ot_sample_memory (sample_memory.c): pages borrowed from stock's sample pool survive a cold init and come back.
        result = host(self, OT / 'elekloader/test_sample_memory.c')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_registry_knows_every_protect_port_signature(self):
        # The validator keeps a known PROTECT machine's 12 bytes while it is absent (the boot's battery restore runs
        # before the saved set reinstalls it: beta finding 24). The list must be exactly the PROTECT ports and the
        # native PROTECT machine modules' declared signatures (their package rows), each with its version range.
        text = (OT / 'elekloader/machine_registry.c').read_text()
        listed = re.search(r'\} known\[\] = \{(.*?)\};', text).group(1)
        known = {(a + b, int(lo), int(hi)) for a, b, lo, hi in re.findall(r"\{\{'(.)', '(.)'\}, (\d+), (\d+)\}", listed)}
        ports = json.loads((ADAPTERS / 'machine-ports.json').read_text())['ports']
        protect = {(p['machine']['sig'], p['machine']['lo'], p['machine']['hi']) for p in ports.values()
                   if 'PROTECT' in p.get('machine', {}).get('flags', [])}
        # A native machine module's descriptor (.sig, .sig_lo, .sig_hi, .flags) in its own sources, modules and
        # drafts alike, so a new PROTECT machine cannot be left off. A package row (partSignature) sets the range the
        # base keeps where it is wider than the descriptor's.
        rows = json.loads((ROOT / 'src/engine/assets/octatrack-module-packages.json').read_text())['packages']
        wide = {r['partSignature']['sig']: (r['partSignature']['lo'], r['partSignature']['hi']) for r in rows
                if 'PROTECT' in r.get('partSignature', {}).get('flags', [])}
        self.assertEqual(wide.get('WV'), (1, 15))  # SYNTIZ: the model is the version byte, 1-6 used, up to 15 kept
        native = set()
        for source in [*ROOT.glob('sdk/octatrack/modules/*/*.c'), *ROOT.glob('sdk/drafts/*/*.c')]:
            text_c = source.read_text(errors='replace')
            for m in re.finditer(r"\.sig\s*=\s*\{\s*'(.)',\s*'(.)'\s*\},\s*\.sig_lo\s*=\s*(\w+),\s*\.sig_hi\s*=\s*(\w+)",
                                 text_c):
                if 'MODWERK_MACHINE_PROTECT' not in text_c[m.end():text_c.find('};', m.end())]:
                    continue
                sig = m[1] + m[2]
                if sig in wide:
                    native.add((sig, *wide[sig]))
                else:
                    self.assertTrue(m[3].isdigit() and m[4].isdigit(), f'{source}: give {sig} a numeric range')
                    native.add((sig, int(m[3]), int(m[4])))
        self.assertTrue({'AM', 'GR', 'CX', 'FR', 'WV'} <= {sig for sig, _, _ in native}, native)
        self.assertEqual(known, protect | native)
        self.assertIn(('AB', 1, 1), known)

    def test_chooser_rows_match_the_tables_room(self):
        # Each admitted machine can contribute a START record; both tables fit the registry's chooser rows.
        rows = int(re.search(r'#define ROWS (\d+)u', (OT / 'elekloader/machine_registry.c').read_text()).group(1))
        events = {e['event']: e for e in json.loads((OT / 'events.json').read_text())['events']}
        for name in ('ot_machines', 'ot_machine_starts'):
            self.assertEqual(rows, 5 + events[name]['room'], name)

    def test_contributor_admission_on_the_host(self):
        result = host(self, ADAPTERS / 'test_machine_contributors.c', ADAPTERS / 'machine_lifetime.c', ADAPTERS / 'machine_parts.c')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_board_start_admission_before_ordinary_fast_path(self):
        result = host(self, ADAPTERS / 'test_machine_start_admission.c',
                      *(ADAPTERS / (name + '.c') for name in ('machine_contributors', 'machine_lifetime', 'machine_parts',
                        'machine_admission', 'machine_declarations', 'table_admission', 'table_declarations',
                        'sample_editor_actions')))
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_ordinary_modules_are_not_retired_while_their_ui_is_open(self):
        result = host(self, ADAPTERS / 'test_module_ui_roots.c',
                      *(ADAPTERS / (name + '.c') for name in ('machine_contributors', 'machine_lifetime', 'machine_parts',
                        'machine_admission', 'machine_declarations', 'table_admission', 'table_declarations',
                        'sample_editor_actions')))
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_ui_roots_admission_cross_compiles(self):
        gcc = shutil.which('m68k-elf-gcc')
        if not gcc:
            self.skipTest('no ColdFire compiler')
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([gcc, '-mcpu=5475', '-msoft-float', '-O2', '-std=c99', '-ffreestanding', '-fno-builtin', '-Wall', '-Wextra',
                            '-Werror', '-DMODWERK_RUNTIME_EVENTS', '-DMODWERK_RUNTIME_UI_ROOTS', '-DRUNTIME_MODULES=128u', *INCLUDES, '-c',
                            ADAPTERS / 'machine_admission_runtime.c', '-o', temp + '/a.o'], check=True, capture_output=True)

    def test_registry_cross_compiles_without_new_optimisation_flags(self):
        gcc = shutil.which('m68k-elf-gcc')
        if not gcc:
            self.skipTest('no ColdFire compiler')
        with tempfile.TemporaryDirectory() as temp:
            for source in (OT / 'elekloader/machine_registry.c', OT / 'elekloader/lfo_pmtr_dest.c',
                           ADAPTERS / 'machine_contributors.c', ADAPTERS / 'machine_admission_runtime.c'):
                subprocess.run([gcc, '-mcpu=5475', '-msoft-float', '-O2', '-std=c99', '-ffreestanding', '-fno-builtin', '-Wall', '-Wextra',
                            '-Werror', '-DMODWERK_RUNTIME_EVENTS', '-DRUNTIME_MODULES=128u', *INCLUDES, '-c',
                            source, '-o', temp + '/' + source.stem + '.o'], check=True, capture_output=True)
            subprocess.run(['m68k-elf-as', '-mcpu=5475', OT / 'elekloader/machine_registry.s', '-o', temp + '/s.o'],
                           check=True, capture_output=True)
            # The registry's C needs its assembly half: that takes the direct FLEX render and a dropped start's render, and
            # clears a finished event's sample offset where stock's instruction (the placeholder) kept it.
            names = subprocess.run(['m68k-elf-nm', temp + '/s.o'], check=True, capture_output=True, text=True).stdout.split()
            self.assertLessEqual({'mw_frame_plain', 'mw_owed_render', 'mw_stock_fn'}, set(names))
            self.assertNotIn('modwerk_stock_4000d52e_4', names)
            subprocess.run(['m68k-elf-as', '-mcpu=5475', OT / 'elekloader/lfo_pmtr_dest.s', '-o', temp + '/ls.o'],
                           check=True, capture_output=True)

    def test_assignment_counter_is_defined_once_with_or_without_the_controller_board(self):
        """mw_assign counts into modwerk_machine_assigned. controller_board.c defines it, but only a base built with
        --resident-stock-hooks links that file, so a base without it (the minimal dev base) failed its core link.
        machine_registry.c defines it exactly when MODWERK_RESIDENT_ON_DEMAND (which comes with those hooks) is off."""
        gcc, nm = shutil.which('m68k-elf-gcc'), shutil.which('m68k-elf-nm')
        if not gcc or not nm:
            self.skipTest('no ColdFire compiler')
        with tempfile.TemporaryDirectory() as temp:
            for on_demand, kind in ((False, 'defined'), (True, 'U')):
                with self.subTest(resident_on_demand=on_demand):
                    out = temp + '/registry.o'
                    subprocess.run([gcc, '-mcpu=54455', '-msoft-float', '-O2', '-std=c99', '-ffreestanding', '-fno-builtin',
                                    '-DMODWERK_RUNTIME_EVENTS', '-DRUNTIME_MODULES=128u',
                                    *(['-DMODWERK_RESIDENT_ON_DEMAND'] if on_demand else []), *INCLUDES, '-c',
                                    OT / 'elekloader/machine_registry.c', '-o', out], check=True, capture_output=True)
                    symbols = {line.split()[-1]: line.split()[-2] for line in
                               subprocess.check_output([nm, out], text=True).splitlines() if line.strip()}
                    found = symbols.get('modwerk_machine_assigned')
                    self.assertIsNotNone(found)
                    self.assertEqual(found == 'U', kind == 'U', found)

    def test_ports_are_bound_to_the_sources_they_were_reviewed_against(self):
        for name in FIVE:
            with self.subTest(name):
                machine_ports.check_sources(name, machine_ports.port(name))

    def test_retarget_covers_a_wider_hook_without_changing_the_author_manifest(self):
        from remix import registry
        synth = next(m for m in registry.modules().values() if m.name == 'synth')
        original = next(d for d in synth.detours if d.symbol == 'po_mtrig')
        self.assertEqual(original.pad_to, 8)
        ported = machine_ports.ported(synth)
        self.assertNotIn('po_mtrig', {d.symbol for d in ported.detours})
        self.assertNotIn('rests', machine_ports.declaration('synth'))
        self.assertEqual(original.pad_to, 8)
        doc = json.loads(machine_ports.PORTS.read_text())
        del doc['ports']['synth']['retarget']['po_mtrig']['padTo']
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp, 'ports.json')
            path.write_text(json.dumps(doc))
            with self.assertRaisesRegex(ValueError, 'po_mtrig.*cover it'):
                machine_ports.ported(synth, path=path)

    def test_glue_assembles_and_names_only_declared_records(self):
        asm = shutil.which('m68k-elf-as')
        events = json.loads((OT / 'events.json').read_text())
        records = {e['event']: e['record'] for e in events['events'] if e.get('kind') == 'table'}
        for name in FIVE:
            entry = machine_ports.port(name)
            text = machine_ports.glue(name, entry)
            fns = {s['fn'] for s in entry.get('subscribe', [])} | {c['data'] for c in entry.get('contribute', [])}
            self.assertTrue(all(re.search(r'^%s:' % re.escape(f), text, re.M) for f in fns), name)
            if asm:
                with tempfile.TemporaryDirectory() as temp:
                    Path(temp, 'g.s').write_text(text)
                    subprocess.run([asm, '-mcpu=54455', temp + '/g.s', '-o', temp + '/g.o'], check=True, capture_output=True)
                    if entry.get('machine'):  # the descriptor is exactly one ot_machines record (a SETUP_PAGE one's
                        # struct modwerk_machine_setup: the machine and two words)
                        out = subprocess.check_output(['m68k-elf-nm', '-n', temp + '/g.o'], text=True).split('\n')
                        at = {l.split()[2]: int(l.split()[0], 16) for l in out if len(l.split()) == 3}
                        setup = 8 if 'SETUP_PAGE' in entry['machine']['flags'] else 0
                        self.assertEqual(at['mw_machine_label'] - at['mw_machine'], records['ot_machines'] + setup, name)

    def test_setup_page_words_follow_the_machine_only_with_the_flag(self):
        entry = {'machine': {'sig': 'XS', 'lo': 1, 'hi': 1, 'label': 'X', 'flags': ['POOL'], 'fields': {'setup_page': 'x_page'}}}
        with self.assertRaises(ValueError):
            machine_ports.glue('x', entry)
        entry['machine']['flags'].append('SETUP_PAGE')
        entry['machine']['fields']['setup_knob'] = 'x_knob'
        text = machine_ports.glue('x', entry)
        self.assertIn('.byte   0, 0, 0, 0\n        .long   x_page\n        .long   x_knob\nmw_machine_label:', text)
        self.assertIn('.long   mw_machine_label, 66, 0, 0\n', text)

    def test_no_kept_code_returns_into_the_middle_of_a_base_site(self):
        """A taker's entry and every kept unit return to stock past each base-owned site, never into its bytes."""
        from remix import registry
        reg = json.loads((OT / 'events.json').read_text())
        spans = [(int(s['site'], 16), s['length']) for s in reg['sites']]
        spans += [(int(s['site'], 16), s['length']) for e in reg['events'] if e.get('kind') == 'table' for s in e['sites']]
        modules = {m.name: m for m in registry.modules().values()}
        for name in FIVE:
            ported = machine_ports.ported(modules[name])
            for unit in ported.linked:
                path = Path(unit.source)
                path = path if path.is_absolute() else (ROOT / 'sdk/octabam' / path if (ROOT / 'sdk/octabam' / path).exists() else ROOT / path)
                for target in re.findall(r'\bj(?:mp|sr)\s+\(?(?:0x([0-9a-fA-F]+)|(\d{9,10}))', path.read_text()):
                    at = int(target[0], 16) if target[0] else int(target[1])
                    inside = [hex(a) for a, n in spans if a < at < a + n]
                    self.assertEqual(inside, [], '%s %s jumps to %#x' % (name, unit.label, at))

    def test_start_selection_leaves_existing_module_writes_disjoint(self):
        """Do not take the selected call: Mute Modes owns its argument pushes/call."""
        from remix import registry
        reg = json.loads((OT / 'events.json').read_text())
        start = next(e for e in reg['events'] if e['event'] == 'ot_machine_starts')
        spans = [(int(s['site'], 16), s['length']) for s in start['sites']]
        for module in registry.modules().values():
            writes = [(d.site, d.pad_to or 6) for d in module.detours]
            writes += [(p.addr, len(p.write)) for p in module.pokes]
            writes += [(r.addr, 4) for r in module.symbol_refs]
            for at, length in writes:
                self.assertFalse(any(at < a + n and a < at + length for a, n in spans),
                                 '%s writes at %#x overlap source START selection' % (module.name, at))

    def test_a_hook_raised_when_a_routine_returns_keeps_its_caller(self):
        """An "after" hook: the site's tail keeps the caller's return address and puts the base's after-entry in its
        place, and that entry returns to the kept address after raising the hook. The dispatch assembles."""
        spec = importlib.util.spec_from_file_location('ot_events', OT / 'events.py')
        events = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(events)
        reg = events.load()
        text = events.asm(reg)
        after = [e for e in reg['events'] if e.get('after')]
        self.assertGreaterEqual(len(after), 5)
        for e in after:
            at = '%08x' % e['after']
            tail = [x for x in reg['sites'][e['after']]['tail'] if isinstance(x, str)]
            self.assertEqual(sum('modwerk_return_' + at in x for x in tail), 1, e['event'])
            self.assertEqual(sum('modwerk_after_' + at in x for x in tail), 1, e['event'])
            self.assertIn('modwerk_after_%s:\n        move.l  modwerk_return_%s,-(%%sp)\n        pea     modwerk_runtime_event_row+%d\n'
                          '        bra.w   modwerk_after_row\n' % (at, at, 4 * (e['index'] - 4)), text)
            self.assertIn('modwerk_return_%s: .long 0' % at, text)
        doc = json.loads((OT / 'events.json').read_text())
        with tempfile.TemporaryDirectory() as temp:  # two hooks after one site: refused
            doc['events'].append(dict(next(x for x in doc['events'] if x.get('after')), event='ev_twice', index=doc['events'][-1]['index'] + 1))
            Path(temp, 'e.json').write_text(json.dumps(doc))
            with self.assertRaises(ValueError):
                events.load(Path(temp, 'e.json'))
        asm = shutil.which('m68k-elf-as')
        if asm:
            with tempfile.TemporaryDirectory() as temp:
                Path(temp, 'e.s').write_text(text)
                subprocess.run([asm, '-mcpu=54455', temp + '/e.s', '-o', temp + '/e.o'], check=True, capture_output=True)


    def test_a_skipped_event_asks_the_base_before_any_handler(self):
        """A call event's "skip": the site calls the base's predicate first and, on nonzero, runs no handler.
        ev_project_new skips USB DISK MODE's end (runtime.c modwerk_machine_usb_disk_recent). Only call events at a site."""
        spec = importlib.util.spec_from_file_location('ot_events', OT / 'events.py')
        events = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(events)
        reg = events.load()
        new = next(e for e in reg['events'] if e['event'] == 'ev_project_new')
        self.assertEqual(new['skip'], 'modwerk_machine_usb_disk_recent')
        self.assertIn('int modwerk_machine_usb_disk_recent(void)', (OT / 'elekloader/runtime.c').read_text())
        self.assertIn('| ev_project_new: void f(void)\n        jsr     modwerk_machine_usb_disk_recent\n        tst.l   %d0\n'
                      '        bne     .L400909d8_ev_project_new_end\n        movea.l modwerk_runtime_event_row+', events.asm(reg))
        doc = json.loads((OT / 'events.json').read_text())
        take = next(i for i, x in enumerate(doc['events']) if x.get('kind') == 'take')
        doc['events'][take]['skip'] = 'modwerk_machine_usb_disk_recent'
        with tempfile.TemporaryDirectory() as temp:
            Path(temp, 'e.json').write_text(json.dumps(doc))
            with self.assertRaisesRegex(ValueError, 'skip'):
                events.load(Path(temp, 'e.json'))


    def test_the_generators_read_and_write_utf8_with_any_system_code_page(self):
        """Windows' Python reads and writes files in the system's code page with CRLF, so --check called current files
        stale there and --write broke them. An ASCII locale stands in for the code page on macOS and Linux."""
        env = dict(os.environ, PYTHONUTF8='0', PYTHONCOERCECLOCALE='0', LC_ALL='C')
        for path in sorted((ROOT / 'sdk/machines').glob('*/events.py')):
            with self.subTest(machine=path.parent.name), tempfile.TemporaryDirectory() as temp:
                copy = Path(temp, path.parent.name)
                shutil.copytree(path.parent, copy, ignore=shutil.ignore_patterns('*.elemod', '*.bin', '__pycache__'))
                run = [sys.executable, '-B', str(copy / 'events.py')]
                before = {f: f.read_bytes().replace(b'\r\n', b'\n') for f in copy.rglob('*') if f.is_file()}
                for f, data in before.items():
                    f.write_bytes(data)
                check = subprocess.run(run + ['--check'], env=env, capture_output=True, text=True)
                self.assertEqual(check.returncode, 0, check.stderr)
                write = subprocess.run(run + ['--write'], env=env, capture_output=True, text=True)
                self.assertEqual(write.returncode, 0, write.stderr)
                for f, data in before.items():
                    self.assertEqual(f.read_bytes(), data, f.name)


if __name__ == '__main__':
    unittest.main()
