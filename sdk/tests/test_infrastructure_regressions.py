"""Behavior regressions for assembly audits, dispatch coverage and DSP ownership."""
import contextlib
import io
import os
import pathlib
import runpy
import struct
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1] / 'octabam'
sys.path.insert(0, str(ROOT / 'tools'))
import toolpath
import ast, re, subprocess
build_bus = types.ModuleType('assembly_audit_fixture')
build_bus.__dict__.update(re=re, os=os, sys=sys, subprocess=subprocess,
                          _SCRATCH=pathlib.Path(tempfile.gettempdir()), DISASM='synthetic')
tree = ast.parse((ROOT / 'tools/build/build_bus.py').read_text(encoding='utf-8'))
needed = {'_LISTLINE', '_RT_NUM', '_RT_LABEL', 'MPYSU_AUDITED', '_VARIANT_FLAGS',
          '_listing', '_rt_fields', '_rt_same', '_roundtrip'}
body = [n for n in tree.body if getattr(n, 'name', None) in needed or
        isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in needed for t in n.targets)]
exec(compile(ast.Module(body=body, type_ignores=[]), 'assembly_audit_fixture', 'exec'), build_bus.__dict__)
import verify_dirtystate as dirty
from remix import ledger
from remix.schema import Claims, DspHook, DspRange, DspSection, Kind, Module, NO_FALLBACK

class AssemblyAudit(unittest.TestCase):
    def audit(self, source, decode):
        with tempfile.TemporaryDirectory() as d, patch.object(build_bus, '_SCRATCH', pathlib.Path(d)), \
             patch.object(build_bus.subprocess, 'run', return_value=types.SimpleNamespace(stdout=decode)), \
             patch.dict(os.environ, {}, clear=True):
            build_bus._roundtrip(source, b'\0' * 3, 0, 'fixture')

    def test_parallel_moves_and_operands_survive(self):
        self.audit('000000: mac x1,y0,b x:(r1)+,x1 y:(r7)+,y0 ; f4f9ea',
                   '000000: mac X1,Y0,B X:(R1)+,X1 Y:(R7)+,Y0 ; f4f9ea')
        self.audit('000000: move #32,x0 ; 000000', '000000: move #$20,x0 ; 000000')
        self.audit('000000: lua (r1+n1),r2 ; 000000', '000000: lua (r1)+n1,r2 ; 000000')

    def test_lost_move_changed_operand_and_absent_decode_fail(self):
        source = '000000: mac x1,y0,b x:(r1)+,x1 y:(r7)+,y0 ; f4f9ea'
        for decode in ('000000: mac x1,y0,b x:(r1)+,x1 ; f4f9ea',
                       '000000: mac x0,y0,b x:(r1)+,x1 y:(r7)+,y0 ; f4f9ea', ''):
            with self.subTest(decode=decode), self.assertRaises(SystemExit):
                self.audit(source, decode)

class XTablePlacement(unittest.TestCase):
    def candidates(self, texts, stock_dsp):
        # Execute the actual candidate-selection block without booting the
        # firmware-dependent builder. The boundary stops before any image read.
        candidates = next(node for node in ast.walk(tree) if isinstance(node, ast.Assign)
                          and any(isinstance(target, ast.Name) and target.id == '_xt_tables'
                                  for target in node.targets))
        parent = next(nodes for node in ast.walk(tree)
                      for _, nodes in ast.iter_fields(node)
                      if isinstance(nodes, list) and candidates in nodes)
        start = parent.index(candidates)
        stop = next(index for index in range(start + 1, len(parent))
                    if isinstance(parent[index], ast.Assign)
                    and any(isinstance(target, ast.Name) and target.id == '_pristine'
                            for target in parent[index].targets))
        fixture = {'CARRIED': list(reversed(texts)), '_texts': texts,
                   '_MODS': {key: types.SimpleNamespace(dsp=types.SimpleNamespace(priority=index))
                             for index, key in enumerate(texts)},
                   'PTABLE_MARK': '$fab1e0', 'STOCK_DSP': stock_dsp}
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            exec(compile(ast.Module(body=parent[start:stop], type_ignores=[]),
                         'xtable_selection_fixture', 'exec'), fixture)
        return fixture['_xt_tables'], output.getvalue()

    def test_hook_tables_stay_in_p_beside_dispatched_effects(self):
        texts = {'Spectrum': 'move #$facade,r1', 'Sidechain': 'move #$fab1e0,r1',
                 'Character': 'move #$facade,r1', 'Air Chorus': 'move #$fab1e0,r1',
                 'No table': 'rts'}
        candidates, output = self.candidates(texts, {'Sidechain', 'No table'})
        self.assertEqual(candidates, ['Spectrum', 'Character', 'Air Chorus'])
        self.assertIn("Sidechain's table stays in P", output)
        self.assertNotIn("No table's", output)

    def test_hook_only_selection_never_parks_a_table(self):
        candidates, output = self.candidates({'Sidechain': '$fab1e0'}, {'Sidechain'})
        self.assertEqual(candidates, [])
        self.assertIn('not hardware-proven', output)

class DirtyStateCoverage(unittest.TestCase):
    def test_fill_targets_the_actual_fx2_block(self):
        with tempfile.TemporaryDirectory() as d:
            d = pathlib.Path(d); base = d / 'base.mem'
            base.write_bytes(struct.pack('<BII', 255, 0, 0))
            result = dirty.mem_with_fill(base, 0x5a5a5a, d / 'filled.mem')
            self.assertEqual(struct.unpack('<BII', result.read_bytes()[:9]), (1, 0x6200, 256))

    def test_builds_the_named_image_and_refuses_missing_code(self):
        remix = types.SimpleNamespace(name='fixture', modules=('FX',), fallback=NO_FALLBACK)
        mod = types.SimpleNamespace(name='fixture', dsp=types.SimpleNamespace(asm='fx.asm'),
                                    menu=types.SimpleNamespace(fx2_id=4, stock_dsp=False))
        with tempfile.TemporaryDirectory() as d, patch.object(dirty.tempfile, 'mkdtemp', return_value=d), \
             patch.object(dirty.registry, 'remix', return_value=remix), \
             patch.object(dirty.registry, 'modules', return_value={'FX': mod}), \
             patch.object(dirty.send_probe, 'dump_mem', return_value=pathlib.Path(d) / 'dummy'), \
             patch.object(dirty.send_probe, 'entry_points', return_value=(12, 13)), \
             patch.object(dirty.subprocess, 'run', return_value=types.SimpleNamespace(returncode=0)) as build, \
             patch.object(sys, 'argv', ['verify_dirtystate', 'fixture']), contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(SystemExit) as failure:
                dirty.main()
            self.assertEqual(failure.exception.code, 1)
            self.assertEqual(build.call_args.kwargs['env']['REMIX'], 'fixture')

class MemoryOwnership(unittest.TestCase):
    def module(self, name, site, **claims):
        return Module(name, name.upper(), Kind.HYBRID, 'fixture',
                      dsp=DspSection('absent.asm', 20, hooks=(DspHook(site, (0, 0), 'entry'),)),
                      claims=Claims(**claims))

    def test_adjacent_two_word_hooks_collide(self):
        a = self.module('a', 0x88); b = self.module('b', 0x89)
        self.assertTrue(any('DSP hook site' in str(p) for p in ledger.check([a, b])))
        self.assertFalse(any('DSP hook site' in str(p) for p in ledger.check([a, self.module('b', 0x8a)])))

    def test_declared_range_cannot_enter_another_fx2_buffer(self):
        a = self.module('a', 0x88, owns_fx2_buffers=True)
        b = self.module('b', 0x98, dsp_ranges=(DspRange('y', 0x4100, 16, 'fixture'),))
        self.assertTrue(any('FX2 buffer region' in str(p) for p in ledger.check([a, b])))

class CycleExit(unittest.TestCase):
    def test_cli_over_budget_has_unsuccessful_exit(self):
        # Run the real command-line guard after replacing expensive measurement
        # with a deterministic over-budget result, without a toolchain or firmware.
        text = (ROOT / 'tools/build/cycle_count.py').read_text(encoding='utf-8')
        import ast
        tree = ast.parse(text); main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'main')
        lines = text.splitlines(True)
        text = ''.join(lines[:main.lineno - 1]) + 'def main():\n    global OVER\n    OVER = True\n' + ''.join(lines[main.end_lineno:])
        with patch.object(sys, 'argv', ['cycle_count']), self.assertRaises(SystemExit):
            exec(compile(text, 'cycle_count.py', 'exec'), {'__name__': '__main__', '__file__': str(ROOT / 'tools/build/cycle_count.py')})
        with patch.object(sys, 'argv', ['cycle_count', '--json']):
            exec(compile(text, 'cycle_count.py', 'exec'), {'__name__': '__main__', '__file__': str(ROOT / 'tools/build/cycle_count.py')})

class FloatingCavePlacement(unittest.TestCase):
    """A floating cave past the clone window goes to the overflow run, as the browser places it."""
    def setUp(self):
        names = {'OVERFLOW_RUN', 'OVERFLOW_RUN_END', 'floating_cave_at'}
        body = [n for n in tree.body if getattr(n, 'name', None) in names or
                isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in names for t in n.targets)]
        self.ns = {}
        exec(compile(ast.Module(body=body, type_ignores=[]), 'floating_cave_fixture', 'exec'), self.ns)

    def test_window_first_then_overflow_then_refusal(self):
        at, run, end, limit = self.ns['floating_cave_at'], self.ns['OVERFLOW_RUN'], self.ns['OVERFLOW_RUN_END'], 0x400d7c3c
        self.assertEqual(at(0x400d7001, run, 0x80, limit), 0x400d7080)        # next 128-byte boundary
        self.assertEqual(at(0x400d7b00, run, 0x13c, limit), 0x400d7b00)       # ends exactly at the limit
        self.assertEqual(at(0x400d7b00, run + 2, 0x13d, limit), run + 4)      # one byte over: overflow, 4-aligned
        self.assertEqual(at(0x400d7c80, run, 4, limit), run)                  # window cursor already past the limit
        self.assertEqual(at(0x400d7c01, end - 0x10, 0x10, limit), end - 0x10)  # the overflow's last bytes
        self.assertIsNone(at(0x400d7b00, end - 0x10, 0x200, limit))           # fits neither: the build refuses

    def test_the_window_assert_no_longer_runs_before_the_overflow(self):
        source = (ROOT / 'tools/build/build_bus.py').read_text(encoding='utf-8')
        loop = source[source.index('    for _c, _b in _plan:'):]
        self.assertLess(loop.index('floating_cave_at('), loop.index('past the stock zero run (or into the long chooser list)'))

class OmittedCardEffects(unittest.TestCase):
    def omitted(self, modules, selected):
        # Run the builder's own selection of omitted modules, without booting the firmware-dependent builder.
        select = next(node for node in ast.walk(tree) if isinstance(node, ast.Assign)
                      and any(isinstance(target, ast.Name) and target.id == '_omitted' for target in node.targets))
        fixture = {'remix_modules': lambda: {m.key: m for m in modules}, 'REMIX': types.SimpleNamespace(modules=set(selected)),
                   'NEW_IDS': {m.key: m.menu.fx2_id for m in modules if m.key in selected},
                   'remix_registry': types.SimpleNamespace(CARD_FX_IDS=0x20)}
        exec(compile(ast.Module(body=[select], type_ignores=[]), 'omitted_fixture', 'exec'), fixture)
        return [m.key for m in fixture['_omitted']]

    def test_only_free_ids_inside_the_card_tables_are_aliased(self):
        def module(key, fx2_id):
            return types.SimpleNamespace(key=key, is_stock=False, menu=types.SimpleNamespace(fx2_id=fx2_id, replaces=None))
        modules = [module('CHOSEN', 0x0a), module('SAME ID', 0x0a), module('LAST', 0x1f), module('USB ONLY', 0x20), module('FREE', 0x0b)]
        self.assertEqual(self.omitted(modules, ['CHOSEN']), ['LAST', 'FREE'])
        # The id is free again once the module that shares it is left out too.
        self.assertEqual(self.omitted(modules, []), ['CHOSEN', 'SAME ID', 'LAST', 'FREE'])

class ToolSyntax(unittest.TestCase):
    def test_all_vendored_python_tools_parse(self):
        import ast
        for source in (ROOT / 'tools').rglob('*.py'):
            with self.subTest(source=str(source.relative_to(ROOT))):
                ast.parse(source.read_text(encoding='utf-8'), str(source))

# Builder extensions after the Poly8 record, oldest first. Each proves its own exact before/after transition.
EXTENSIONS = ['air-chorus-split-builder.json', 'plain-formatter-builder.json', 'floating-cave-overflow-builder.json', 'octabam-emulator-gates-5c71bc8c.json',
              'ptable2-builder.json', 'octabam-emulator-parent-exit-54200264.json', 'dram-rom-symbols-builder.json', 'runtime-join-builder.json',
              'fx-ids-preferred-builder.json', 'loadable-dsp-subst-builder.json', 'mpysu-spectrum-row-builder.json',
              'seven-position-switch-builder.json', 'select-own-widget-builder.json', 'omitted-card-ids-builder.json']
# Documentation-only imports, oldest first: upstream files byte for byte, no build input.
DOC_IMPORTS = ['octabam-docs-30fbb8e4.json', 'octabam-docs-dcf93d37.json', 'octabam-docs-6328143e.json', 'octabam-docs-bc144523.json',
               'octabam-docs-5f8e779f.json', 'octabam-docs-54200264.json', 'octabam-docs-f7d72906.json']

class SelectiveImport(unittest.TestCase):
    def assert_current_builder_identity(self, path, historical):
        import hashlib, json
        record = json.loads((ROOT.parent / 'infrastructure-verification/poly8-shared-builder.json').read_text())
        adaptation = record['builderAdaptations'].get(path)
        if adaptation:
            self.assertEqual(adaptation['before'], historical)
        current = adaptation['after'] if adaptation else historical
        # Keep the earlier import and Poly8 records historical. Each later
        # opt-in extension proves its own exact before/after transition.
        for name in EXTENSIONS:
            extension = json.loads((ROOT.parent / 'infrastructure-verification' / name).read_text())
            adaptation = extension['builderAdaptations'].get(path)
            if adaptation:
                self.assertEqual(adaptation['before'], current)
                current = adaptation['after']
        self.assertEqual(hashlib.sha256((ROOT / path).read_bytes()).hexdigest(), current)

    def assert_extension_holds(self, name, path, after):
        """An extension's result is the current file, or the next extension's starting point."""
        import hashlib, json
        for later in EXTENSIONS[EXTENSIONS.index(name) + 1:]:
            adaptation = json.loads((ROOT.parent / 'infrastructure-verification' / later).read_text())['builderAdaptations'].get(path)
            if adaptation:
                self.assertEqual(adaptation['before'], after)
                return
        self.assertEqual(hashlib.sha256((ROOT / path).read_bytes()).hexdigest(), after)

    def test_air_chorus_extension_preserves_existing_native_builds(self):
        import hashlib, json
        record = json.loads((ROOT.parent / 'infrastructure-verification/air-chorus-split-builder.json').read_text())
        self.assertEqual(record['kind'], 'air-chorus-opt-in-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py', 'tools/build/ab_image.py', 'tools/remix/schema.py'})
        self.assertEqual(len(record['selections']), 38)
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('air-chorus-split-builder.json', path, change['after'])
        for row in record['selections']:
            self.assertNotIn('airwindows-chorus', row['moduleIds'])
            self.assertEqual(row['before'], row['after'])

    def test_plain_formatter_fix_preserves_native_builds(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/plain-formatter-builder.json').read_text())
        self.assertEqual(record['kind'], 'plain-formatter-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py'})
        self.assertGreaterEqual(len(record['selections']), 38)
        self.assertTrue(any('airwindows-chorus' in row['moduleIds'] for row in record['selections']))
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('plain-formatter-builder.json', path, change['after'])
        for row in record['selections']:
            self.assertEqual(row['before'], row['after'])

    def test_floating_cave_overflow_keeps_every_image_and_refuses_no_less(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/floating-cave-overflow-builder.json').read_text())
        self.assertEqual(record['kind'], 'floating-cave-overflow-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('floating-cave-overflow-builder.json', path, change['after'])
        changed = [row for row in record['selections'] if row['before'] != row['after']]
        self.assertGreaterEqual(len(record['selections']) - len(changed), 100)
        self.assertTrue(any('bytes' in row['after'] for row in record['selections']))
        for row in changed:
            # Only refusals change, and only their reason: no image moves and nothing refused now builds.
            self.assertIn('refused', row['before'])
            self.assertIn('refused', row['after'])
        self.assertTrue(any('past the stock zero run' in row['before']['refused'] for row in changed))
        self.assertFalse(any('past the stock zero run' in row['after'].get('refused', '') for row in record['selections']))

    def test_ptable2_builder_keeps_every_image_and_refusal(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/ptable2-builder.json').read_text())
        self.assertEqual(record['kind'], 'ptable2-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py', 'tools/remix/schema.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('ptable2-builder.json', path, change['after'])
        self.assertEqual(len(record['selections']), 128)
        for row in record['selections']:
            self.assertIsNotNone(row['after'])
            self.assertEqual(row['before'], row['after'])

    def test_dram_rom_symbols_keeps_every_image_and_refusal(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/dram-rom-symbols-builder.json').read_text())
        self.assertEqual(record['kind'], 'dram-rom-symbols-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('dram-rom-symbols-builder.json', path, change['after'])
        self.assertEqual(len(record['selections']), 128)
        for row in record['selections']:
            self.assertIsNotNone(row['after'])
            self.assertEqual(row['before'], row['after'])

    def test_runtime_join_keeps_every_image_and_refusal(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/runtime-join-builder.json').read_text())
        self.assertEqual(record['kind'], 'runtime-join-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('runtime-join-builder.json', path, change['after'])
        self.assertEqual(len(record['selections']), 128)
        for row in record['selections']:
            self.assertIsNotNone(row['after'])
            self.assertEqual(row['before'], row['after'])

    def test_preferred_fx_ids_change_validation_only(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/fx-ids-preferred-builder.json').read_text())
        self.assertEqual(record['kind'], 'fx-ids-preferred-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/remix/schema.py', 'tools/remix/registry.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('fx-ids-preferred-builder.json', path, change['after'])
        # The builder and the ledger are untouched; every module declaration loads as before, none past a card's 0x1f.
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('fx-ids-preferred-builder.json', path, digest)
        declarations = record['declarations']
        self.assertEqual(declarations['beforeSha256'], declarations['afterSha256'])
        self.assertLess(declarations['highestFx2Id'], 0x20)
        self.assertEqual(declarations['cardRefusals'], [])

    def test_loadable_dsp_subst_preserves_existing_native_builds(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/loadable-dsp-subst-builder.json').read_text())
        self.assertEqual(record['kind'], 'loadable-dsp-subst-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('loadable-dsp-subst-builder.json', path, change['after'])
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('loadable-dsp-subst-builder.json', path, digest)
        self.assertEqual(len(record['selections']), 128)
        for row in record['selections']:
            self.assertIsNotNone(row['after'])
            self.assertEqual(row['before'], row['after'])

    def test_a_select_keeping_its_own_widget_preserves_existing_native_builds(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/select-own-widget-builder.json').read_text())
        self.assertEqual(record['kind'], 'select-own-widget-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/remix/schema.py', 'tools/verify/verify_menu.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('select-own-widget-builder.json', path, change['after'])
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('select-own-widget-builder.json', path, digest)
        # No module on the base commit gives a STEPPED select its own widget word: the isolated package build on the base
        # commit and on the change writes identical files.
        self.assertGreaterEqual(len(record['packages']), 12)
        self.assertTrue({'dsp-packages.json', 'descriptor-recipes.json', 'menu-recipes.json'} <= {row['path'] for row in record['packages']})
        for row in record['packages']:
            self.assertEqual(row['before'], row['after'], row['path'])

    def test_the_seven_position_switch_preserves_existing_native_builds(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/seven-position-switch-builder.json').read_text())
        self.assertEqual(record['kind'], 'seven-position-switch-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py', 'tools/remix/schema.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('seven-position-switch-builder.json', path, change['after'])
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('seven-position-switch-builder.json', path, digest)
        # No module on the base commit has a seven-value STEPPED control: the isolated package build on the base commit and
        # on the change writes identical files.
        self.assertGreaterEqual(len(record['packages']), 12)
        self.assertTrue({'dsp-packages.json', 'descriptor-recipes.json', 'requested-packages.json'} <= {row['path'] for row in record['packages']})
        for row in record['packages']:
            self.assertEqual(row['before'], row['after'], row['path'])

    def test_the_omitted_card_ids_fix_preserves_existing_native_builds(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/omitted-card-ids-builder.json').read_text())
        self.assertEqual(record['kind'], 'omitted-card-ids-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('omitted-card-ids-builder.json', path, change['after'])
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('omitted-card-ids-builder.json', path, digest)
        self.assertGreaterEqual(len(record['packages']), 12)
        for row in record['packages']:
            self.assertEqual(row['before'], row['after'], row['path'])

    def test_dropping_the_stale_spectrum_mpysu_row_preserves_existing_native_builds(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/mpysu-spectrum-row-builder.json').read_text())
        self.assertEqual(record['kind'], 'mpysu-audit-table-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('mpysu-spectrum-row-builder.json', path, change['after'])
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('mpysu-spectrum-row-builder.json', path, digest)
        # The card exporter left with the card composer (12 Nov 2026): the builder's path on main is the isolated package build,
        # run on main and on the change. Every file it wrote is identical.
        self.assertGreaterEqual(len(record['packages']), 12)
        self.assertTrue({'dsp-packages.json', 'coldfire-packages.json', 'requested-packages.json'} <= {row['path'] for row in record['packages']})
        for row in record['packages']:
            self.assertEqual(row['before'], row['after'], row['path'])

    def test_poly8_builder_preserves_current_main_without_poly8(self):
        import json
        record = json.loads((ROOT.parent / 'infrastructure-verification/poly8-shared-builder.json').read_text())
        self.assertEqual(record['kind'], 'poly8-guarded-builder-regression')
        self.assertEqual(set(record['builderAdaptations']), {'tools/build/build_bus.py', 'tools/remix/ledger.py', 'tools/remix/platform_build.py', 'tools/remix/schema.py'})
        self.assertEqual(len(record['selections']), 38)
        for row in record['selections']:
            self.assertNotIn('poly8', row['moduleIds'])
            self.assertEqual(row['before'], row['after'])

    def test_emulator_and_gates_extension_changes_no_builder_file(self):
        import hashlib, json
        sdk = ROOT.parent
        record = json.loads((sdk / 'infrastructure-verification/octabam-emulator-gates-5c71bc8c.json').read_text(encoding='utf-8'))
        self.assertEqual(record['kind'], 'emulator-and-gates-extension')
        self.assertEqual(set(record['builderAdaptations']), {'Makefile', 'tools/emu/ot_emu/main.cpp', 'tools/emu/ot_emu/rtos.cpp', 'tools/emu/ot_emu/rtos.h',
                                                             'tools/emu/ot_emu/test_periph.cpp', 'tools/emu/ot_emu/usb.cpp', 'tools/emu/ot_emu/usb.h'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('octabam-emulator-gates-5c71bc8c.json', path, change['after'])
        # The builder is untouched: the native images and refusals of the earlier records hold by identity.
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('octabam-emulator-gates-5c71bc8c.json', path, digest)
        imported = json.loads((sdk / record['importRecord']).read_text(encoding='utf-8'))
        self.assertEqual(imported['revision'], record['upstreamRevision'])
        self.assertEqual(imported['modules'], [])
        # A later docs or infrastructure import pins its newer copy of a file this one also brought.
        later = {f['path'] for name in DOC_IMPORTS for f in json.loads((sdk / 'imports' / name).read_text(encoding='utf-8'))['files']}
        later |= {f['path'] for f in json.loads((sdk / 'imports/octabam-infrastructure-54200264.json').read_text(encoding='utf-8'))['files']}
        for file in imported['files']:
            with self.subTest(path=file['path']):
                self.assertFalse(file['path'].startswith('modules/'))
                if file['path'] not in later:
                    self.assertEqual(hashlib.sha256((ROOT / file['path']).read_bytes()).hexdigest(), file['vendoredSha256'])
        # Every vendored copy that is not a recorded local adaptation is upstream's file byte for byte.
        adapted = {f['path'] for f in imported['files'] if f['sourceSha256'] != f['vendoredSha256']}
        self.assertEqual(adapted, {'Makefile', 'tools/emu/ot_emu/main.cpp', 'tools/emu/ot_emu/test_periph.cpp'})

    def test_emulator_parent_exit_extension_changes_only_main_cpp(self):
        import hashlib, json
        sdk = ROOT.parent
        record = json.loads((sdk / 'infrastructure-verification/octabam-emulator-parent-exit-54200264.json').read_text(encoding='utf-8'))
        self.assertEqual(record['kind'], 'emulator-extension')
        self.assertEqual(set(record['builderAdaptations']), {'tools/emu/ot_emu/main.cpp'})
        for path, change in record['builderAdaptations'].items():
            self.assert_extension_holds('octabam-emulator-parent-exit-54200264.json', path, change['after'])
        for path, digest in record['builderSourcesUnchanged'].items():
            self.assert_extension_holds('octabam-emulator-parent-exit-54200264.json', path, digest)
        imported = json.loads((sdk / record['importRecord']).read_text(encoding='utf-8'))
        self.assertEqual((imported['kind'], imported['modules'], imported['revision']), ('infrastructure-backport', [], record['upstreamRevision']))
        self.assertEqual([f['path'] for f in imported['files']], ['tools/emu/ot_emu/main.cpp'])
        self.assertEqual(imported['files'][0]['vendoredSha256'], record['builderAdaptations']['tools/emu/ot_emu/main.cpp']['after'])
        source = (ROOT / 'tools/emu/ot_emu/main.cpp').read_text(encoding='utf-8')
        # The watcher sits in the --interactive server only, and nothing else of upstream's newer main.cpp came with it.
        self.assertEqual(source.count('::getppid()'), 2)
        self.assertLess(source.index('int serveInteractive('), source.index('::getppid()'))
        self.assertNotIn('OT_STALL_CPU', source)

    def test_cycle_scan_import_sits_outside_the_module_source_fingerprint(self):
        import hashlib, json
        imported = json.loads((ROOT.parent / 'imports/octabam-cycle-scan-cc7cffc1.json').read_text(encoding='utf-8'))
        self.assertEqual((imported['kind'], imported['modules']), ('infrastructure-backport', []))
        self.assertEqual(imported['revision'], 'cc7cffc1a675a763c5b8d6fbe1659f2b322cc540')
        # sdk/cycle-scan, not sdk/octabam/tools: tools/ is in the module-source fingerprint (scripts/module-source.mjs), and
        # no compiler reads these files, so they must not make every module package count as rebuilt.
        self.assertEqual(imported['destination'], 'sdk/cycle-scan')
        scan_dir = ROOT.parent / 'cycle-scan'
        self.assertEqual([f['path'] for f in imported['files']], ['interlock_scan.py', 'dsp_host.cpp', 'CYCLE_SCAN.md'])
        for file in imported['files']:
            with self.subTest(path=file['path']):
                self.assertEqual(hashlib.sha256((scan_dir / file['path']).read_bytes()).hexdigest(), file['vendoredSha256'])
        self.assertFalse((ROOT / 'tools/build/interlock_scan.py').exists())
        # Two adaptations, both in the scanner: it finds sdk/octabam from its own folder, and, Modwerk having no SEND module
        # (FX2 id 0x09 is LOFI2's), its scratch remix is the module beside the stock effects with no fallback, as the
        # modules' perf.py builds theirs. dsp_host.cpp and the page are upstream's byte for byte.
        adapted = {f['path'] for f in imported['files'] if f['sourceSha256'] != f['vendoredSha256']}
        self.assertEqual(adapted, {'interlock_scan.py'})
        scan = (scan_dir / 'interlock_scan.py').read_text(encoding='utf-8')
        self.assertIn('def _send():', scan)
        self.assertIn("fallback=\"NONE\",\\n    static_stock=True", scan)
        self.assertNotIn('registry.by_name("send")', scan)
        self.assertIn('os.environ.get("OCTABAM_ROOT"', scan)
        # The harness copy under tools/ stays the 5c71bc8c import's; build-tools.sh stages upstream's -steptrace copy over the
        # vendor tree's only when the scan's tools are built.
        self.assertNotIn('-steptrace', (ROOT / 'tools/harness/dsp_host/dsp_host.cpp').read_text(encoding='utf-8'))
        self.assertIn('-steptrace', (scan_dir / 'dsp_host.cpp').read_text(encoding='utf-8'))
        self.assertIn('cp "$here/dsp_host.cpp" vendor/dsp56300/source/dsp_host/dsp_host.cpp', (scan_dir / 'build-tools.sh').read_text(encoding='utf-8'))

    def test_docs_imports_are_upstream_files_byte_for_byte(self):
        import hashlib, json
        records = [json.loads((ROOT.parent / 'imports' / name).read_text(encoding='utf-8')) for name in DOC_IMPORTS]
        for index, (name, imported) in enumerate(zip(DOC_IMPORTS, records)):
            self.assertEqual((imported['kind'], imported['modules']), ('docs-backport', []))
            # A later docs import pins its newer copy of a file this one also brought.
            later = {f['path'] for record in records[index + 1:] for f in record['files']}
            for file in imported['files']:
                with self.subTest(record=name, path=file['path']):
                    self.assertTrue(file['path'].startswith('docs/') and file['path'].endswith('.md'))
                    self.assertEqual(file['sourceSha256'], file['vendoredSha256'])
                    if file['path'] not in later:
                        self.assertEqual(hashlib.sha256((ROOT / file['path']).read_bytes()).hexdigest(), file['vendoredSha256'])

    def test_exact_adapted_file_identities_and_scope(self):
        import hashlib, json
        sdk = ROOT.parent
        record = json.loads((sdk / 'imports/octabam-infrastructure-7b2984c8.json').read_text(encoding='utf-8'))
        self.assertEqual(record['modules'], [])
        self.assertEqual(record['revision'], '7b2984c859732ae6c797ae49c7d61d250b1b6519')
        self.assertTrue(record['files'])
        for file in record['files']:
            with self.subTest(path=file['path']):
                self.assertFalse(file['path'].startswith('modules/'))
                self.assert_current_builder_identity(file['path'], file['vendoredSha256'])

    def test_native_comparison_keeps_images_and_refusals_exact(self):
        import hashlib, json
        record = json.loads((ROOT.parent / 'infrastructure-verification/octabam-7b2984c8.json').read_text(encoding='utf-8'))
        self.assertEqual(len(record['selections']), 38)
        for row in record['selections']:
            self.assertEqual(row['before'], row['after'])
        for path, fingerprint in record['builderSourcesAfter'].items():
            self.assert_current_builder_identity(path, fingerprint)
