# SPDX-License-Identifier: GPL-3.0-or-later
"""Cross-compatibility gate (scripts/module-compat.py): the memo, the scope of its pair loops, the changed set and the shadow."""
import contextlib
from dataclasses import replace
import importlib.util
import io
import itertools
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('module_compat_scope', ROOT / 'scripts/module-compat.py')
gate = importlib.util.module_from_spec(spec); spec.loader.exec_module(gate)
from remix import ledger  # noqa: E402  (the gate put sdk/octabam/tools on the path)
from remix.schema import Claims, Detour, DspRange, DspSection, Kind, MenuEntry, Module  # noqa: E402

SITE = 0x40002318
SUFFIX = ' (not from your change: main is broken or the branch is behind)'
# What the ledger scans a DSP source for: a core-private Y word, a literal inside the declared range, the curve bank record
# addressed directly and a table the build may park there. Synthetic words, not stock code.
PLANT_SOURCE = ' move y:>$0912,a\n move a,y:>$0505\n move x:>$4840,b\n move #$facade,r0\n'


def module(name, *sites):
    """A synthetic ColdFire module detouring 8 bytes at each site (placeholder guard bytes, not stock)."""
    return Module(name=name, key=name.upper(), kind=Kind.CF_PATCH, doc='synthetic',
                  detours=tuple(Detour(s, bytes(8), name, 'hook', pad_to=8) for s in sites))


def plant(name, source):
    """A synthetic effect replacing stock LO-FI, with a detour at SITE and DSP code in `source`. Two of them clash on every
    route a module can (planted, so that no module release can take the clashes the repository tests need away)."""
    return replace(module(name, SITE), kind=Kind.DSP_EFFECT, dsp=DspSection(asm=str(source), priority=0),
                   menu=MenuEntry(fx2_id=0x1c, donor_desc=0, abbr=b'PLNT', fullname=b'PLANT', replaces='LO-FI'),
                   claims=Claims(dsp_ranges=(DspRange('y', 0x500, 0x10, 'plant state'),)))


def touching(problems, names):
    return [p for p in problems if set(names) & set(p['modules'])]


@contextlib.contextmanager
def units():
    """The work units counted inside, as {unit: total}."""
    with tempfile.TemporaryDirectory() as folder:
        path, totals = os.path.join(folder, 'units.jsonl'), {}
        with mock.patch.dict(os.environ, {'MODWERK_WORK_UNITS': path, 'MODWERK_WORK_STEP': 'modules:compat'}):
            yield totals
        for line in Path(path).read_text().splitlines() if os.path.exists(path) else ():
            record = json.loads(line)
            totals[record['unit']] = totals.get(record['unit'], 0) + record['n']


class RepositoryTests(unittest.TestCase):
    """The repository's modules as they are, beside two planted ones: what those clash on does not depend on what the
    repository's modules declare today."""
    @classmethod
    def setUpClass(cls):
        cls.ids, cls.modules, cls.inputs, problems = gate.repository_inputs()
        assert problems == [], problems
        source = Path(cls.enterClassContext(tempfile.TemporaryDirectory())) / 'plant.asm'
        source.write_text(PLANT_SOURCE)
        cls.plants = [plant('plant-a', source), plant('plant-b', source)]
        # The native manifests clash with the base's hooks and tables (the ports are what makes them install): real findings.
        cls.natives = [cls.inputs['natives'][m.name] for m in cls.modules] + cls.plants
        cls.native_inputs = dict(cls.inputs, natives=None)
        cls.library = gate.check(cls.natives, **cls.native_inputs)

    def test_memoised_and_unmemoised_findings_are_the_same_for_the_whole_set(self):
        modules = self.modules + self.plants
        reads, read_text, outputs, check = [], Path.read_text, [], ledger.check
        def counted(path, *args, **kwargs):
            reads.append(path.suffix)
            return read_text(path, *args, **kwargs)
        def recorded(selected):  # what octabam's ledger finds for each pair and the whole set, before the gate filters it
            outputs[-1].append(check(selected))
            return outputs[-1][-1]
        runs, counts = [], []
        for memo in (True, False):
            reads.clear(); outputs.append([])
            with mock.patch.object(Path, 'read_text', counted), mock.patch.object(ledger, 'check', recorded):
                runs.append(gate.check(modules, **self.inputs, memo=memo))
            counts.append(reads.count('.asm'))
        self.assertEqual(runs[0], runs[1])
        self.assertEqual(outputs[0], outputs[1])
        self.assertEqual(len(outputs[0]), 1 + len(modules) * (len(modules) - 1) // 2)
        found = {text.split(': ', 1)[0] for pair in outputs[0] for text in pair}
        self.assertTrue({'DSP data range overlap', 'DSP data range reference', 'fx2 id', 'core-private Y', 'X:0x4840 curve bank'}
                        <= found, found)
        self.assertLess(counts[0] * 10, counts[1], counts)  # each source scanned once per run, not once per pair
        # The scans themselves, module by module and for the whole set in two orders.
        every = self.modules + self.natives
        plain = [(ledger.private_y(m), ledger.data_literals(m, False), ledger.data_literals(m, True)) for m in every]
        bank = [ledger.curve_bank_claims(every), ledger.curve_bank_claims(every[::-1])]
        self.assertTrue(any(bank[0]), bank[0])
        with gate.memoised():
            for _ in range(2):
                self.assertEqual([(ledger.private_y(m), ledger.data_literals(m, False), ledger.data_literals(m, True))
                                  for m in every], plain)
                self.assertEqual([ledger.curve_bank_claims(every), ledger.curve_bank_claims(every[::-1])], bank)
        for name in ('private_y', 'data_literals', 'curve_bank_claims'):  # octabam's own again once a run is over
            self.assertEqual((getattr(ledger, name).__module__, getattr(ledger, name).__name__), ('remix.ledger', name))
        self.assertIsNone(gate._MEMO)

    def test_findings_that_touch_a_changed_module_are_the_same_in_both_scopes(self):
        # The modules of #2806 and #2792, sets that meet the native clashes, and a planted clash.
        n = len(self.natives)
        for changed in ({'euclid', 'scat-johnson', 'tapeecho'}, {'songbook'}, {'synth'}, {'vector', 'quantizer', 'songbook'},
                        {'plant-a', 'songbook'}):
            with self.subTest(changed=sorted(changed)):
                with units() as counted:
                    scoped = gate.check(self.natives, **self.native_inputs, scope=changed)
                self.assertEqual(touching(scoped, changed), touching(self.library, changed))
                k = len(changed & {m.name for m in self.natives})
                self.assertEqual(counted['pairs'], k * (n - 1) - k * (k - 1) // 2)
        # The planted pair's detours, its stock effect's id and its DSP words.
        routes = {p['route'] for p in touching(self.library, {'plant-a'})}
        self.assertTrue({'event', 'row', 'other'} <= routes, routes)

    def test_a_duplicated_module_under_a_new_id_gives_the_same_clash_in_both_scopes(self):
        # plant-b is the planted duplicate; tapeecho's twin, while it is active, duplicates what it declares today.
        modules = self.modules + self.plants + [replace(m, name='tapeecho-twin', key='TAPE TWIN') for m in self.modules
                                                if m.name == 'tapeecho']
        library = gate.check(modules, **self.inputs)
        self.assertTrue({'event', 'row'} <= {p['route'] for p in touching(library, {'plant-b'})}, library)
        # An id to report on compares only its pairs and gives what the whole run gives for it.
        for name in ('plant-b', 'tapeecho-twin', 'tapeecho', 'songbook'):
            self.assertEqual(touching(gate.check(modules, **self.inputs, scope={name}), {name}), touching(library, {name}))


class ScopeTests(unittest.TestCase):
    def test_pairs_are_the_combinations_with_a_scoped_name_in_their_order(self):
        names = [f'm{i:02}' for i in range(12)]
        for scope in (set(), {'m00'}, {'m11'}, {'m03', 'm07'}, set(names), {'unknown'}):
            self.assertEqual(list(gate.pairs(names, scope)),
                             [p for p in itertools.combinations(names, 2) if scope & set(p)])
        self.assertEqual(list(gate.pairs(names)), list(itertools.combinations(names, 2)))
        # The byte and UI loops walk only those pairs too.
        ui = {n: dict(uiClaims=['screen:TEMPO'], conflicts=[]) for n in 'abc'}
        self.assertEqual([(a, b) for a, _, b, _ in gate.ui_clashes(ui, {'c'})], [('a', 'c'), ('b', 'c')])
        owners = {n: [('detour', SITE, 8, n)] for n in 'abc'}
        self.assertEqual([(a, b) for a, _, b, *_ in gate.overlaps(owners, {'c'})], [('a', 'c'), ('b', 'c')])

    def test_clashes_of_two_modules_outside_the_scope_are_not_judged(self):
        modules = [module('a', SITE), module('b', SITE), module('c', 0x40001000)]
        ui = {n: dict(uiClaims=[] if n == 'c' else ['screen:TEMPO'], conflicts=[]) for n in 'abc'}
        self.assertEqual(sorted(p['route'] for p in gate.check(modules, manifests=ui)), ['event', 'ui'])
        self.assertEqual(gate.check(modules, manifests=ui, scope={'c'}), [])

    def test_the_memoised_curve_bank_joins_its_answers_module_by_module(self):
        tables, hard = {'a', 'c'}, {'b', 'c'}
        def bank(selected):
            return [m.name for m in selected if m.name in tables], [m.name for m in selected if m.name in hard]
        modules = [module(n) for n in 'abcd']
        with mock.patch.object(ledger, 'curve_bank_claims', bank):
            with gate.memoised():
                for selected in (modules, modules[::-1], modules[1:3], modules[1:3]):
                    self.assertEqual(ledger.curve_bank_claims(selected), bank(selected))
            self.assertIs(ledger.curve_bank_claims, bank)

    def test_a_stale_relation_is_judged_whatever_the_scope(self):
        def relation(*sites):
            return dict(modules=['a', 'b'], kind='group-owned', owner='a', reason='synthetic review',
                        sites=[f'0x{s:08x}' for s in sites])
        meeting = [module('a', SITE), module('b', SITE), module('c', 0x40001000)]
        apart = [module('a', SITE), module('b', 0x40001008), module('c', 0x40001000)]
        for modules, entry, expected in ((meeting, relation(SITE), []),
                                         (apart, relation(SITE), ['nothing meets at 0x40002318']),
                                         (apart, dict(relation(SITE), modules=['a', 'gone']), ['no longer an active module'])):
            for scope in (None, {'c'}):
                with self.subTest(expected=expected, scope=scope):
                    problems = gate.check(modules, relations=[entry], scope=scope)
                    self.assertEqual(len(problems), len(expected))
                    for problem, text in zip(problems, expected):
                        self.assertIn(text, problem['text'])

    def test_a_whole_set_finding_that_names_the_scope_walks_every_pair(self):
        # A fake ledger: two modules clash as a pair; the whole set adds a finding of all three.
        def findings(selected, platform):
            names = {m.name for m in selected}
            return ([f'fx2 id: {x} and {y} both claim 0x0f'] if {x, y} <= names else []) + \
                (['arena: a, b and c need more pages than the unit has'] if len(names) == 3 and three else [])
        modules = [module('a', 0x40001000), module('b', 0x40001010), module('c', 0x40001020)]
        with mock.patch.object(gate, 'ledger_findings', findings):
            # a and c: a walked pair explains the whole set's finding, so no other pair is walked.
            for (x, y), three, walked in ((('a', 'b'), False, 2), (('a', 'b'), True, 2 + 3), (('a', 'c'), False, 2)):
                with self.subTest(pair=x + y, three=three):
                    library = gate.check(modules)
                    with units() as counted:
                        scoped = gate.check(modules, scope={'c'})
                    self.assertEqual(counted['pairs'], walked)
                    self.assertEqual(touching(scoped, {'c'}), touching(library, {'c'}))
                    # The pair's own finding: in its own words when its pair was walked, as the whole set's otherwise.
                    clash = f'fx2 id: {x} and {y} both claim 0x0f'
                    self.assertIn(clash if three or y == 'c' else 'whole set: ' + clash, [p['text'] for p in scoped])


class MainTests(unittest.TestCase):
    """main() on four synthetic modules, a and b clashing, with the changed set's command replaced."""
    modules = [module('a', SITE), module('b', SITE + 4), module('c', 0x40001000), module('d', 0x40001010)]

    def run_main(self, argv, answer=None, scope='library', inputs=None, loaded=()):
        """scope None reads the policy file; inputs go to check(), loaded are repository_inputs' own problems."""
        calls = []
        def run(args, **kwargs):
            calls.append((args, kwargs.get('cwd')))
            if isinstance(answer, BaseException):
                raise answer
            return answer if isinstance(answer, subprocess.CompletedProcess) else \
                subprocess.CompletedProcess(args, 0, stdout=json.dumps(answer), stderr='')
        stdout, stderr = io.TextIOWrapper(io.BytesIO(), encoding='utf-8', newline='\n'), io.StringIO()
        policy = mock.patch.object(gate, 'policy_scope', return_value=scope) if scope else contextlib.nullcontext()
        with mock.patch.object(gate, 'repository_inputs',
                               return_value=(['a', 'b', 'c', 'd'], self.modules, inputs or {}, [dict(p) for p in loaded])), \
                mock.patch.object(gate.subprocess, 'run', run), policy, \
                units() as counted, contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = gate.main(argv)
        stdout.flush()
        return code, stdout.buffer.getvalue().decode('utf-8'), stderr.getvalue(), counted, calls

    def changed(self, *ids, machine='octatrack'):
        return dict(all=False, reason=None, modules=[dict(machine=machine, id=i, folder='x/' + i) for i in ids], behind=False)

    def test_without_a_base_every_pair_is_compared_and_nothing_is_asked(self):
        code, out, err, counted, calls = self.run_main([])
        self.assertEqual((code, err, calls, counted), (1, '', [], {'pairs': 6}))
        self.assertIn('a (detour hook', out)

    def test_library_compares_every_pair_and_marks_what_is_outside_the_change(self):
        code, out, err, counted, calls = self.run_main(['--base', 'abc123'], self.changed('c'))
        self.assertEqual(calls, [(['node', 'scripts/changed-modules.mjs', '--base', 'abc123', '--json'], gate.APP)])
        self.assertEqual((code, counted), (1, {'pairs': 6, 'scopeShadow': 1}))
        self.assertIn('0x4000231c' + SUFFIX + '\n', out)
        self.assertEqual(err, 'scope shadow: differs (a+b outside the change)\n')
        self.assertIn('Cross-compatibility: 4 active Octatrack modules, 6 pairs and the whole set', out)
        # A change that reaches no Octatrack module (documentation, another machine's module) leaves every problem outside.
        code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed())
        self.assertEqual((code, counted), (1, {'pairs': 6, 'scopeShadow': 1}))
        self.assertIn(SUFFIX, out)
        # The clash involves the change: no suffix and no shadow line. The commit is not an id to report on.
        code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed('a'))
        self.assertEqual((code, err, counted), (1, '', {'pairs': 6}))
        self.assertNotIn('not from your change', out)
        self.assertNotIn('abc123', out)

    def test_changed_compares_the_pairs_with_a_changed_module(self):
        code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed('c'), 'changed')
        self.assertEqual((code, err, counted), (0, '', {'pairs': 3}))
        self.assertIn('4 active Octatrack modules, 3 pairs and the whole set', out)
        code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed('c', 'a'), 'changed')
        self.assertEqual((code, counted), (1, {'pairs': 5}))
        self.assertNotIn('not from your change', out)
        # --also widens the set; a module of another machine does not reach this gate.
        code, out, err, counted, _ = self.run_main(['--base', 'abc123', '--also', 'octatrack/b'], self.changed('c'), 'changed')
        self.assertEqual((code, counted), (1, {'pairs': 5}))
        code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed('c', machine='digitakt'), 'changed')
        self.assertEqual((code, counted), (0, {'pairs': 0}))

    def test_a_changed_set_that_cannot_be_had_compares_every_pair(self):
        # A change that reaches the whole library (a stale relation edited in compatibility.json, say), a failed call, a
        # timeout, no Node and an unreadable answer.
        for answer in (dict(self.changed('c'), all=True, reason='sdk/machines/octatrack/compatibility.json'),
                       subprocess.CompletedProcess([], 1, stdout=json.dumps(self.changed('c')), stderr='boom'),
                       subprocess.CompletedProcess([], 0, stdout='not json', stderr=''),
                       subprocess.CompletedProcess([], 0, stdout='[]', stderr=''),
                       dict(all=False, modules=[None]), dict(all=False), dict(all=False, modules={}),
                       dict(all=False, modules='c'), dict(all=False, modules=[dict(id='c')]),
                       dict(all=False, modules=[dict(machine='octatrack', id=3)]),
                       subprocess.TimeoutExpired(['node'], 120), FileNotFoundError('node')):
            with self.subTest(answer=repr(answer)[:80]):
                code, out, err, counted, _ = self.run_main(['--base', 'abc123'], answer, 'changed')
                self.assertEqual((code, err, counted), (1, '', {'pairs': 6}))
                self.assertIn('6 pairs and the whole set', out)

    def test_the_policy_is_read_from_its_file(self):
        # As shipped (checks.test.mjs holds the file at the conservative default): every pair, and the suffix.
        code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed('c'), None)
        self.assertEqual((code, counted), (1, {'pairs': 6, 'scopeShadow': 1}))
        self.assertIn(SUFFIX, out)
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(gate, 'POLICY', os.path.join(folder, 'policy.json')):
            Path(gate.POLICY).write_text(json.dumps(dict(scope='changed')))
            code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed('c'), None)
            self.assertEqual((code, err, counted), (0, '', {'pairs': 3}))
            for policy in (dict(scope='module'), {}):
                Path(gate.POLICY).write_text(json.dumps(policy))
                with self.subTest(policy=policy), self.assertRaises(SystemExit) as raised:
                    self.run_main(['--base', 'abc123'], self.changed('c'), None)
                self.assertIn('it takes "library" or "changed". Restore it from main: git checkout origin/main -- ',
                              str(raised.exception))

    def test_an_id_to_report_on_and_with_are_judged_whole(self):
        # Under "changed", an id outside the changed set still gets every finding it has (marked: the change did not make it).
        code, out, err, counted, _ = self.run_main(['--base', 'abc123', 'a'], self.changed('c'), 'changed')
        self.assertEqual((code, counted), (1, {'pairs': 3, 'scopeShadow': 1}))
        self.assertIn('0x4000231c' + SUFFIX + '\n', out)
        # A --with module is part of the change: its own clashes carry no suffix.
        code, out, err, counted, _ = self.run_main(['--base', 'abc123', '--with', 'a'], self.changed('c'))
        self.assertEqual((code, err), (1, ''))
        self.assertIn('a (detour hook', out)
        self.assertNotIn(SUFFIX, out)

    def test_the_suffix_goes_only_on_a_problem_of_modules_outside_the_change(self):
        # A problem that names no module is nobody's.
        code, out, err, counted, _ = self.run_main(['--base', 'abc123'], self.changed('c'),
                                                   loaded=[dict(modules=[], text='registry: refused', route='other')])
        self.assertIn('✗ registry: refused\n', out)
        self.assertEqual(err, 'scope shadow: differs (a+b outside the change)\n')
        # The change took gone out of the catalogue: the relation that still names it is the change's problem, though gone
        # is no longer active and so not among the problem's modules.
        for entry in (dict(modules=['a', 'gone'], owner='a'), dict(modules=['c', 'd'], owner='gone')):
            relation = dict(entry, kind='group-owned', reason='synthetic review', sites=['0x40001000'])
            with self.subTest(entry=entry):
                code, out, err, counted, _ = self.run_main(['--base', 'abc123', '--json'], self.changed('gone'),
                                                           inputs=dict(relations=[relation]))
                stale = [p for p in json.loads(out)['problems'] if 'no longer an active module' in p['text']]
                self.assertEqual([(sorted(p), p['text'].endswith('remove the entry')) for p in stale],
                                 [(['fix', 'guide', 'modules', 'route', 'text'], True)])
                self.assertEqual(err, 'scope shadow: differs (a+b outside the change)\n')

    def test_base_and_also_need_their_value(self):
        for argv in (['--base'], ['--also'], ['--base', '--json'], ['--base', 'abc123', '--also']):
            with self.subTest(argv=argv), self.assertRaises(SystemExit) as raised:
                self.run_main(argv, self.changed('c'))
            self.assertIn('--base takes a commit', str(raised.exception))


if __name__ == '__main__':
    unittest.main()
