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
from remix.schema import Detour, Kind, Module  # noqa: E402

SITE = 0x40002318
SUFFIX = ' (not from your change: main is broken or the branch is behind)'


def module(name, *sites):
    """A synthetic ColdFire module detouring 8 bytes at each site (placeholder guard bytes, not stock)."""
    return Module(name=name, key=name.upper(), kind=Kind.CF_PATCH, doc='synthetic',
                  detours=tuple(Detour(s, bytes(8), name, 'hook', pad_to=8) for s in sites))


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
    @classmethod
    def setUpClass(cls):
        cls.ids, cls.modules, cls.inputs, problems = gate.repository_inputs()
        assert problems == [], problems
        # The native manifests clash with the base's hooks and tables (the ports are what makes them install): real findings.
        cls.natives = [cls.inputs['natives'][m.name] for m in cls.modules]
        cls.native_inputs = dict(cls.inputs, natives=None)
        cls.library = gate.check(cls.natives, **cls.native_inputs)

    def test_memoised_and_unmemoised_findings_are_the_same_for_the_whole_set(self):
        # Every active module, and twins of two whose DSP sources the ledger scans into findings (data ranges and literals).
        twins = [replace(m, name=m.name + '-twin', key=m.key + ' TWIN') for m in self.modules
                 if m.name in ('output-matrix', 'sidechain-compressor')]
        modules = self.modules + twins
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
        found = {text.split(':', 1)[0] for pair in outputs[0] for text in pair}
        self.assertTrue({'DSP data range overlap', 'DSP data range reference', 'fx2 id'} <= found, found)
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
        # The modules of #2806 and #2792, and sets that meet the native clashes.
        n = len(self.natives)
        for changed in ({'euclid', 'scat-johnson', 'tapeecho'}, {'songbook'}, {'synth'}, {'vector', 'quantizer', 'songbook'}):
            with self.subTest(changed=sorted(changed)):
                with units() as counted:
                    scoped = gate.check(self.natives, **self.native_inputs, scope=changed)
                self.assertEqual(touching(scoped, changed), touching(self.library, changed))
                k = len(changed & set(self.ids))
                self.assertEqual(counted['pairs'], k * (n - 1) - k * (k - 1) // 2)
        self.assertTrue(touching(self.library, {'synth'}))

    def test_a_duplicated_module_under_a_new_id_gives_the_same_clash_in_both_scopes(self):
        tapeecho = next(m for m in self.modules if m.name == 'tapeecho')
        twin = replace(tapeecho, name='tapeecho-twin', key='TAPE TWIN')
        modules = self.modules + [twin]
        library = gate.check(modules, **self.inputs)
        clashes = touching(library, {'tapeecho-twin'})
        self.assertTrue({'event', 'row'} <= {p['route'] for p in clashes}, clashes)  # its detours and its pinned effect id
        self.assertEqual(touching(gate.check(modules, **self.inputs, scope={'tapeecho-twin'}), {'tapeecho-twin'}), clashes)
        # An id to report on compares only its pairs and gives what the whole run gives for it.
        for name in ('tapeecho', 'tapeecho-twin', 'songbook'):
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
        # A fake ledger: a and b clash as a pair; the whole set adds a finding of all three.
        def findings(selected, platform):
            names = {m.name for m in selected}
            return (['fx2 id: a and b both claim 0x0f'] if {'a', 'b'} <= names else []) + \
                (['arena: a, b and c need more pages than the unit has'] if len(names) == 3 and three else [])
        modules = [module('a', 0x40001000), module('b', 0x40001010), module('c', 0x40001020)]
        with mock.patch.object(gate, 'ledger_findings', findings):
            for three, walked in ((False, 2), (True, 2 + 3)):
                with self.subTest(three=three):
                    library = gate.check(modules)
                    with units() as counted:
                        scoped = gate.check(modules, scope={'c'})
                    self.assertEqual(counted['pairs'], walked)
                    self.assertEqual(touching(scoped, {'c'}), touching(library, {'c'}))
                    # The pair's own finding: in its own words when every pair was walked, as the whole set's otherwise.
                    self.assertIn('fx2 id: a and b both claim 0x0f' if three else 'whole set: fx2 id: a and b both claim 0x0f',
                                  [p['text'] for p in scoped])


class MainTests(unittest.TestCase):
    """main() on four synthetic modules, a and b clashing, with the changed set's command replaced."""
    modules = [module('a', SITE), module('b', SITE + 4), module('c', 0x40001000), module('d', 0x40001010)]

    def run_main(self, argv, answer=None, scope='library'):
        calls = []
        def run(args, **kwargs):
            calls.append((args, kwargs.get('cwd')))
            if isinstance(answer, BaseException):
                raise answer
            return answer if isinstance(answer, subprocess.CompletedProcess) else \
                subprocess.CompletedProcess(args, 0, stdout=json.dumps(answer), stderr='')
        stdout, stderr = io.TextIOWrapper(io.BytesIO(), encoding='utf-8'), io.StringIO()
        with mock.patch.object(gate, 'repository_inputs', return_value=(['a', 'b', 'c', 'd'], self.modules, {}, [])), \
                mock.patch.object(gate.subprocess, 'run', run), mock.patch.object(gate, 'policy_scope', return_value=scope), \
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
                       dict(all=False, modules=[None]), dict(all=False),
                       subprocess.TimeoutExpired(['node'], 120), FileNotFoundError('node')):
            with self.subTest(answer=repr(answer)[:80]):
                code, out, err, counted, _ = self.run_main(['--base', 'abc123'], answer, 'changed')
                self.assertEqual((code, err, counted), (1, '', {'pairs': 6}))
                self.assertIn('6 pairs and the whole set', out)

    def test_base_and_also_need_their_value(self):
        for argv in (['--base'], ['--also'], ['--base', '--json'], ['--base', 'abc123', '--also']):
            with self.subTest(argv=argv), self.assertRaises(SystemExit) as raised:
                self.run_main(argv, self.changed('c'))
            self.assertIn('--base takes a commit', str(raised.exception))


if __name__ == '__main__':
    unittest.main()
