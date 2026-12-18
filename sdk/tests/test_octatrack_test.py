"""scripts/octatrack-test.py's parts that never touch a unit: it keeps nothing, takes one package, and writes its entry."""
import importlib.util
import pathlib
import sys
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('octatrack_test', ROOT / 'scripts/octatrack-test.py')
octatest = importlib.util.module_from_spec(spec)
spec.loader.exec_module(octatest)

# A stand-in for `npm run device -- test`: says it runs, then rolls back on SIGINT, or says accepted when told to.
FAKE_CHECK = '''
import signal, sys, time
# The handler only notes the interrupt: the test sends it as soon as it reads "running", which can be while that
# line is still being written, and printing from the handler then fails with a reentrant write.
stop = []
signal.signal(signal.SIGINT, lambda *a: stop.append(1))
print('test: 0123456789abcdef… running', flush=True)
deadline = time.monotonic() + 30
while not stop and time.monotonic() < deadline:
    time.sleep(0.01)
print(sys.argv[1], flush=True)
'''


class DeviceTest(unittest.TestCase):
    def test_the_test_is_never_accepted(self):
        command, share = octatest.check_command('/x/e.mwrm', 300, '/tmp/s.sock')
        self.assertEqual(command[1:4], ['scripts/device.mjs', 'test', '/x/e.mwrm'])
        self.assertEqual(share, '/tmp/s.sock')
        self.assertNotIn('--accept', command)

    def test_it_takes_one_package_before_reaching_the_unit(self):
        with mock.patch.object(sys, 'argv', ['octatrack-test.py', 'a.mwrm', 'b.mwrm']), \
                mock.patch.object(octatest.qualify, 'send', side_effect=AssertionError('reached the unit')):
            with self.assertRaises(SystemExit) as c: octatest.main()
        self.assertIn('One package a run', str(c.exception))

    def test_it_installs_and_removes_only_through_the_test(self):
        seen = {}

        class FakeHardwareCheck:
            def __init__(self, command, share=None):
                seen['command'] = command
                seen['share'] = share
            def wait_started(self): seen['started'] = True
            def end(self, failures): seen['ended'] = True

        def run(args, pkgs, install, uninstall, **kw):
            failures = []
            install(pkgs); uninstall(pkgs, failures)
            seen['kw'], seen['failures'] = kw, failures
            return dict(failures=failures)

        def main(card_sets):
            # The only request the run itself makes is the read-only card set read, before the install and after the rollback.
            def send(sequence):
                if sequence != 'saved': raise AssertionError('the session\'s install and remove save changes')
                return card_sets.pop(0) + '\n'
            with mock.patch.object(sys, 'argv', ['octatrack-test.py', '--share', '9', 'e.mwrm']), \
                    mock.patch.object(octatest, 'HardwareCheck', FakeHardwareCheck), \
                    mock.patch.object(octatest.qualify, 'package', return_value=dict(path='e.mwrm')), \
                    mock.patch.object(octatest.qualify, 'send', send), \
                    mock.patch.object(octatest.qualify, 'run', run), \
                    mock.patch.object(octatest.qualify, 'finish') as finish:
                octatest.main()
            return finish

        finish = main(['card set 4, 0 modules saved, 0 live', 'card set 4, 0 modules saved, 0 live'])
        self.assertNotIn('--accept', seen['command'])
        self.assertTrue(seen['started'] and seen['ended'])
        self.assertEqual(seen['kw'], dict(selftest=True, inventory=True))
        self.assertEqual(seen['failures'], [])
        self.assertEqual(finish.call_args.kwargs['command'], 'device:test')
        # A card set that reads differently afterwards (here: saved) means the run reached the card, with the card left in.
        main(['card set 4, 0 modules saved, 0 live', 'card set 7, 1 modules saved, 1 live'])
        self.assertEqual(len(seen['failures']), 1)
        self.assertIn('the test must leave the card alone', seen['failures'][0])

    @unittest.skipIf(sys.platform == 'win32', 'the test is ended with SIGINT, which a Windows child process cannot be sent')
    def test_the_test_is_rolled_back_and_checked(self):
        test = octatest.HardwareCheck([sys.executable, '-c', FAKE_CHECK, 'rolled back'])
        test.wait_started(10)
        failures = []
        test.end(failures)
        self.assertEqual(failures, [])
        kept = octatest.HardwareCheck([sys.executable, '-c', FAKE_CHECK, 'accepted'])
        kept.wait_started(10)
        kept.end(failures)
        self.assertEqual(failures, ['the test process says accepted: the package was kept'])
        faulted = octatest.HardwareCheck([sys.executable, '-c', FAKE_CHECK, 'verdict: FAIL (boot 7 +313s) the frame guard skipped tracks T1, '
                                  '2 skips since the start\n  note (boot 7 +326s) the CPU meter over its limit\n'
                                  'rolled back: the test logged a fault (above), so it is not kept'])
        faulted.wait_started(10)
        failures = []
        faulted.end(failures)
        self.assertEqual(failures, ['the unit logged during the test: FAIL (boot 7 +313s) the frame guard skipped tracks T1, 2 skips since the start'])

    def test_only_the_verdicts_fail_lines_are_faults(self):
        test = octatest.HardwareCheck.__new__(octatest.HardwareCheck)
        test.lines = ['test: 0123 running', '  12s: ticks 1, refusals 0 FAIL', 'verdict: note (boot 6 +31872s) the CPU meter over its limit',
                       '  FAIL (boot 6 +31873s) DSP stall (eDMA refused a transfer)', '  npm run device -- do diaglog prints the whole log',
                       'rolled back: the test logged a fault (above), so it is not kept', '  FAIL not part of the verdict']
        self.assertEqual(test.faults(), ['FAIL (boot 6 +31873s) DSP stall (eDMA refused a transfer)'])
        test.lines = ['test: 0123 running', 'verdict: no fault logged', 'rolled back']
        self.assertEqual(test.faults(), [])

    def test_the_entry_says_nothing_was_kept_and_what_is_left(self):
        result = dict(args=['e.mwrm'], crash=False, failures=[], packages=[dict(file='e.mwrm', name='E-Verb', sha256='5f' * 32)],
                      modules=[], together=None, selftest='selftest passed; modules 1/1 intact', inventory='unchanged')
        entry = octatest.qualify.testing_entry(result, '2026-11-12', title='Agent test on the unit', command='device:test',
                                               notes=[octatest.NOTE], left=octatest.LEFT_FOR_THE_DEVELOPER)
        self.assertIn('### Agent test on the unit, 2026-11-12', entry)
        self.assertIn('Command: `npm run device:test -- e.mwrm`', entry)
        self.assertIn('- Tested in RAM and rolled back at the end without saving', entry)
        self.assertIn('- Self-test with the package installed: selftest passed', entry)
        self.assertIn('- Inventory at the end: the same as before the run', entry)
        self.assertIn('Left for the developer at the unit: listening', entry)
        self.assertNotIn('Not covered by this run', entry)


if __name__ == '__main__':
    unittest.main()
