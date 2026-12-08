#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# The SDK suite's ColdFire cases skip themselves without m68k-elf-gcc on PATH, and the suite jobs have none. This runs the
# test files that hold them in the pinned toolchain image, from tracked sources only, with no network and no firmware: once
# with the m68k-elf tools hidden, once with them. Every case in scripts/coldfire-cases.json must pass with them (a renamed or
# removed one fails too); a case in those files that runs only with them and is not listed is reported, not failed.
# The list: every case that passes with m68k-elf-gcc 16 on PATH and skips without it, no firmware path set (module-pr.yml job coldfire-cases).
set -euo pipefail
if [[ $# != 1 || ! $1 =~ ^sha256:[a-f0-9]{64}$ ]]; then
  echo 'usage: test-coldfire-cases.sh image-id' >&2
  exit 2
fi
image=$1
root=$(git rev-parse --show-toplevel)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/source"
git -C "$root" archive HEAD | tar -x -C "$scratch/source"
# The mirror sdk:check makes first (scripts/mirror-octatrack-modules.mjs): octabam's tools read the modules there.
cp -R "$scratch/source/sdk/octatrack/modules" "$scratch/source/sdk/octabam/modules"
# octabam's ignored build folder, the one place in the source a case writes (its linker tests): writable, the rest read-only.
mkdir "$scratch/source/sdk/octabam/out"
runner=$(cat <<'PY'
import json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
# Loaded by every Python process the tests start (usercustomize): each unittest outcome as a line [file::test id, outcome],
# the file as sdk:check names its job. A subtest counts for its test.
HOOK = r'''
import json, os, sys
if os.environ.get('COLDFIRE_RECORD'):
    import unittest.result as result
    def note(test, outcome):
        argv = sys.argv
        job = 'sdk/tests/' + argv[argv.index('-p') + 1] if '-p' in argv else argv[0]
        with open(os.environ['COLDFIRE_RECORD'], 'a') as out:
            out.write(json.dumps([job + '::' + getattr(test, 'test_case', test).id(), outcome]) + '\n')
    def wrap(name, outcome):
        original = getattr(result.TestResult, name)
        def patched(self, test, *args):
            note(test, outcome)
            return original(self, test, *args)
        setattr(result.TestResult, name, patched)
    for name, outcome in [('addSuccess', 'passed'), ('addSkip', 'skipped'), ('addFailure', 'failed'), ('addError', 'failed'),
                          ('addExpectedFailure', 'passed'), ('addUnexpectedSuccess', 'failed')]:
        wrap(name, outcome)
    subtest = result.TestResult.addSubTest
    def addSubTest(self, test, sub, err):
        if err is not None: note(test, 'failed')
        return subtest(self, test, sub, err)
    result.TestResult.addSubTest = addSubTest
'''
LIST = 'scripts/coldfire-cases.json'
listed = json.load(open(LIST))
files = sorted({case.split('::')[0] for case in listed})
work = tempfile.mkdtemp()
os.mkdir(work + '/hook')
with open(work + '/hook/usercustomize.py', 'w') as out:
    out.write(HOOK)
# The same PATH without any m68k-elf tool, as the suite jobs have it.
hidden = work + '/hidden'
os.mkdir(hidden)
for folder in os.environ['PATH'].split(os.pathsep):
    for name in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        if not name.startswith('m68k-elf-') and not os.path.lexists(os.path.join(hidden, name)):
            os.symlink(os.path.join(folder, name), os.path.join(hidden, name))

def run(task):
    tools, file = task
    # sdk:check's command for the file (scripts/sdk-check.mjs, scripts/module-tests.mjs).
    args = ['-m', 'unittest', 'discover', '-s', 'sdk/tests', '-p', file[len('sdk/tests/'):]] if file.startswith('sdk/tests/') else [file]
    env = dict(os.environ, PATH=os.environ['PATH'] if tools == 'with' else hidden, PYTHONPATH=work + '/hook', COLDFIRE_RECORD=work + '/' + tools + '.jsonl')
    return subprocess.run([sys.executable, '-X', 'utf8', '-B', *args, '-v'], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True).stdout

def outcomes(tools):
    found, rank = {}, ['passed', 'skipped', 'failed']
    if os.path.exists(work + '/' + tools + '.jsonl'):
        for line in open(work + '/' + tools + '.jsonl'):
            case, outcome = json.loads(line)
            found[case] = max(found.get(case, outcome), outcome, key=rank.index)
    return found

tasks = [(tools, file) for tools in ('without', 'with') for file in files]
with ThreadPoolExecutor(4) as pool:
    output = dict(zip(tasks, pool.map(run, tasks)))
for file in files:
    print('::group::' + file + ' with the ColdFire toolchain\n' + output[('with', file)].rstrip('\n') + '\n::endgroup::')
without, toolchain = outcomes('without'), outcomes('with')
wrong = [(case, toolchain.get(case)) for case in listed if toolchain.get(case) != 'passed']
for case, outcome in wrong:
    if outcome is None:
        print('::error::' + case + ' did not run: it was renamed or removed, or its file, class or module did not load. Fix the test, or take it out of ' + LIST + '.')
    else:
        print('::error::' + case + ' ' + ('was skipped' if outcome == 'skipped' else 'failed') + ' with the ColdFire toolchain. Run its file with m68k-elf-gcc 16 on PATH and fix it.')
# Reported, never failed: a new red for contributors is the owner's call. shortcut: only the listed files run, so a case in a file
# with no listed case is not seen; list one of its cases (or run every suite file here) when that matters.
new = sorted(case for case in toolchain if without.get(case) == 'skipped' and toolchain[case] != 'skipped' and case not in listed and case.split('::')[0] in files)
for case in new:
    print('::warning::%s runs only with the ColdFire toolchain and is not listed (it %s here): add it to %s%s.' % (case, toolchain[case], LIST, '' if toolchain[case] == 'passed' else ' once it passes'))
print('ColdFire cases: %d listed, %d passed with the toolchain, %d unlisted ones reported.' % (len(listed), len(listed) - len(wrong), len(new)))
sys.exit(1 if wrong else 0)
PY
)
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --read-only \
  --user "$(id -u):$(id -g)" --cpus 4 --memory 8g --pids-limit 512 --tmpfs /tmp:rw,exec,nosuid,nodev,size=2g \
  --mount "type=bind,source=$scratch/source,target=/source,readonly" \
  --mount "type=bind,source=$scratch/source/sdk/octabam/out,target=/source/sdk/octabam/out" \
  --env HOME=/tmp --env PYTHONDONTWRITEBYTECODE=1 --env PYTHONUTF8=1 \
  "$image" python3 -B -c "$runner"
