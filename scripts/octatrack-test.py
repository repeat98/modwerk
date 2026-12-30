#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The agent's test of one module on the unit, without saving changes (/modwerk-test-on-unit, stage 1).

  npm run device:test -- [--seconds 30] [--soak SECONDS] [--hold SECONDS] [--share SOCKET] [--testing-entry FILE] PKG.mwrm

The run of `npm run device:qualify` (the module alone on T1 and T5 with the load meters, an effect in its FX slot and a
machine through SRC SETUP's machine list with its sequenced peak and its triggered mean cost against its CPU price, then on every track while the
pattern plays, its knobs swept, the Parts and a bank switched, an optional soak, the Part restored, the loader, crash
and stall counters compared), with these differences:
- The package goes in as a test in RAM through `npm run device -- test` on the session's shared socket, without
  saving, and SIGINT rolls it back at the end. Nothing is kept: the card's set and the flashed base's modules stay
  as they were, so no --writes-ok.
- It reads the self-test with the package installed, and checks that the inventory at the end equals the one before.
- The test's own verdict, from the unit's log, fails the run too: a crash, DSP stall, frozen UI or skipped track logged
  during it (scripts/device.mjs, src/dev/transfer-verdict.ts). Its notes, such as a hot CPU, do not.
- One package a run (bases without whole-set tests take one change), and no crash test (a restart ends the test
  outside the run).
- The CF card stays in. A development twin loads no set another base wrote (`do saved` reads card set 4, FOREIGN), and
  the run fails if the card set reads differently after the rollback than before the install: nothing reached the card.

Start the session with `npm run device -- serve --share /tmp/modwerk-share.sock`, on a development base, transport
stopped, on a bank and Part whose working copy equals its saved one (docs/OCTATRACK_DRIVING.md); for a machine, one
with trigs on T1 and T5, since it renders only on trigs. --testing-entry FILE
writes what the run saw, and what it leaves to the developer at the unit, as a TESTING.md entry. Prints one JSON
summary; exit status 1 on a failure. If this process dies mid-test, unplug USB: the base rolls back what was not kept."""
import argparse, importlib.util, os, pathlib, shutil, signal, subprocess, sys, threading

ROOT = pathlib.Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location('octatrack_qualify', ROOT / 'scripts/octatrack-qualify.py')
qualify = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(qualify)

SHARE = os.environ.get('MODWERK_SHARE_SOCKET', '/tmp/modwerk-share.sock')
LEFT_FOR_THE_DEVELOPER = ('listening (how it sounds and plays, timing by ear)', 'MIDI, scenes and recording',
                          'the module beside the other modules installed on the unit', 'installation, the power cycle and what survives it')
NOTE = 'Tested in RAM and rolled back at the end without saving'


def check_command(path, seconds, share):
    """`npm run device -- test`: rolled back when its time ends or on SIGINT (scripts/device.mjs)."""
    return [shutil.which('node') or 'node', 'scripts/device.mjs', 'test', path, '--seconds', str(seconds), '--socket', share], share


class HardwareCheck:
    """The test process, its output collected as it comes."""

    def __init__(self, command, share=SHARE):
        self.share = share
        self.lines, self.started = [], threading.Event()
        self.proc = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()

    def _read(self):
        for line in self.proc.stdout:
            line = line.rstrip()
            self.lines.append(line)
            qualify.log('  test |', line)
            if self.running(): self.started.set()
        self.started.set()  # it ended: wake the waiter

    def running(self):
        return any(l.startswith('test:') and l.endswith('running') for l in self.lines)

    def wait_started(self, seconds=60):
        self.started.wait(seconds)
        if not self.running(): raise RuntimeError('the test did not start: ' + ' / '.join(self.lines[-5:] or ['no output']))

    def faults(self):
        """The FAIL lines of the test's verdict: `verdict: ` and the indented lines after it (scripts/device.mjs). A note
        (a hot CPU) is not one."""
        found, inside = [], False
        for line in self.lines:
            if line.startswith('verdict: '): inside, line = True, line[len('verdict: '):]
            elif not line.startswith('  '): inside = False
            if inside and line.strip().startswith('FAIL'): found.append(line.strip())
        return found

    def end(self, failures):
        """Roll the test back (SIGINT, as Ctrl-C does) and check that it says so."""
        # Windows cannot SIGINT a child (ValueError). Terminate it, then recover rolls
        # the test back — same pattern as scripts/octatrack-price.mjs on win32.
        if self.proc.poll() is None:
            if sys.platform == 'win32':
                self.proc.terminate()
            else:
                self.proc.send_signal(signal.SIGINT)
        try:
            self.proc.wait(60)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            failures.append('the test did not end within 60 s of SIGINT: unplug USB, the base rolls back what was not kept')
            return
        self.reader.join(5)
        self.proc.stdout.close()
        rolled = any(l.startswith('rolled back') for l in self.lines) or any(
            l.startswith('recovered from ') for l in self.lines)
        if sys.platform == 'win32' and self.running() and not rolled:
            recover = subprocess.run(
                [shutil.which('node') or 'node', 'scripts/device.mjs', 'recover', '--socket', self.share],
                cwd=ROOT, capture_output=True, text=True, timeout=120)
            for line in (recover.stdout or '').splitlines():
                self.lines.append(line)
                qualify.log('  recover |', line)
            rolled = any(l.startswith('rolled back') for l in self.lines) or any(
                'recovered from' in l for l in self.lines) or any(
                l.startswith('now normal') for l in self.lines)
        if 'accepted' in self.lines or 'saved to the card' in self.lines: failures.append('the test process says accepted: the package was kept')
        elif self.running() and not rolled:
            failures.append('the test did not report its rollback: ' + ' / '.join(self.lines[-3:]))
        failures.extend('the unit logged during the test: ' + fault for fault in self.faults())


def card_set():
    """The card set's result and counts (`npm run device -- do saved`: modset.c's result code, modules saved, live), or None
    on a base that does not answer it."""
    try: return qualify.send('saved').strip().splitlines()[-1]
    except (OSError, RuntimeError, IndexError): return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--seconds', type=int, default=30)
    ap.add_argument('--soak', type=int, default=0, help='seconds of soak with the module placed, playing')
    ap.add_argument('--hold', type=int, default=0, help='the longest the test may last (default: enough for the run)')
    ap.add_argument('--share', default=SHARE, help='the socket `npm run device -- serve --share` shares the unit on')
    ap.add_argument('--testing-entry', metavar='FILE', help='also write what the run saw as a TESTING.md entry to FILE')
    ap.add_argument('packages', nargs='+')
    args = ap.parse_args()
    if len(args.packages) != 1:
        raise SystemExit('One package a run: this check takes one change. Run it once per package.')
    if not args.share.isdigit() and not os.path.exists(args.share):
        raise SystemExit('Nothing shares the unit on %s: start the session with `npm run device -- serve --share %s`.' % (args.share, args.share))
    args.crash = False
    hold = args.hold or min(3600, 300 + 2 * args.seconds + 2 * args.soak)
    # The whole run is one turn on the unit: it waits here while another session has it (scripts/unit-queue.mjs).
    turn = importlib.util.spec_from_file_location('unit_turn', ROOT / 'scripts/unit_turn.py')
    unit_turn = importlib.util.module_from_spec(turn)
    turn.loader.exec_module(unit_turn)
    unit_turn.take_turn(__file__, 'device:test ' + os.path.basename(args.packages[0]), expect='%ds' % (hold + 120))
    pkgs = [qualify.package(p) for p in args.packages]
    tests, card = [], []

    def install(pkgs):
        card.append(card_set())
        cmd, share = check_command(os.path.abspath(pkgs[0]['path']), hold, args.share)
        tests.append(HardwareCheck(cmd, share))
        tests[0].wait_started()

    def uninstall(pkgs, failures):
        for test in tests: test.end(failures)
        before = card[0] if card else None
        after = card_set() if before else None
        if before and after != before:
            failures.append('the card set reads %r after the run, %r before: the test must leave the card alone' % (after, before))

    result = qualify.run(args, pkgs, install, uninstall, selftest=True, inventory=True)
    if qualify.EMULATOR:  # the same cases on an ot_emu session: labelled as such, never hardware evidence
        qualify.finish(result, args, title='Agent test in the emulator (not hardware evidence)', command='device:test',
                       notes=[NOTE, 'Ran on an ot_emu session (MODWERK_UNIT=emulator), not on a unit'], left=LEFT_FOR_THE_DEVELOPER)
    qualify.finish(result, args, title='Agent test on the unit', command='device:test', notes=[NOTE], left=LEFT_FOR_THE_DEVELOPER)


if __name__ == '__main__':
    main()
