#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# The SDK suite's ColdFire cases skip themselves without m68k-elf-gcc on PATH, and the suite jobs have none. This runs the
# suite's test files that name the m68k-elf tools or hold a listed case in the pinned toolchain image, from tracked sources
# only, with no network and no firmware: once with the tools hidden, once with them. Every case in scripts/coldfire-cases.json
# must pass with them (a renamed or removed one fails too), and nothing in those files may fail only with them, a class or
# module fixture included, as sdk:check would with them on PATH. A case that runs only with them and is not listed fails until it is listed.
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
import json, os, re, subprocess, sys, tempfile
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
# sdk:check's test files (scripts/sdk-check.mjs, scripts/module-tests.mjs; sdk/octabam/modules is the mirror) that name the tools.
# shortcut: a file that finds them only through code elsewhere runs here once it holds a listed case; run every suite file when that matters.
SUITE = re.compile(r'sdk/tests/test[^/]*\.py|sdk/(?!octabam/)[^/]+/modules/[^_./][^/]*/(?:[^./][^/]*/)*test_[^/]*\.py')
named = {path for folder, _, names in os.walk('sdk') for path in (folder + '/' + name for name in names) if SUITE.fullmatch(path) and 'm68k-elf' in open(path).read()}
files = sorted({case.split('::')[0] for case in listed} | named)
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
    done = subprocess.run([sys.executable, '-X', 'utf8', '-B', *args, '-v'], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    return done.returncode, done.stdout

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
    print('::group::' + file + ' with the ColdFire toolchain\n' + output[('with', file)][1].rstrip('\n') + '\n::endgroup::')
without, toolchain = outcomes('without'), outcomes('with')
ours = lambda case: case.split('::')[0] in files
wrong = [(case, toolchain.get(case)) for case in listed if toolchain.get(case) != 'passed']
for case, outcome in wrong:
    if outcome is None:
        print('::error::' + case + ' did not run: it was renamed or removed, or its file, class or module did not load. Fix the test, or take it out of ' + LIST + '.')
    else:
        print('::error::' + case + ' ' + ('was skipped' if outcome == 'skipped' else 'failed') + ' with the ColdFire toolchain. Run its file with m68k-elf-gcc 16 on PATH and fix it.')
# Red only with the toolchain, listed or not: a case, a subtest, a branch in a test's body, a class or module fixture.
broken = sorted(case for case, outcome in toolchain.items() if outcome == 'failed' and without.get(case) != 'failed' and case not in listed and ours(case))
for case in broken:
    print('::error::' + case + ' failed with the ColdFire toolchain only. Run its file with m68k-elf-gcc 16 on PATH and fix it.')
# A file that exits red only with the toolchain while no case above says why: it crashed outside unittest's records.
said = {case.split('::')[0] for case in broken + [case for case, _ in wrong]}
crashed = [file for file in files if output[('with', file)][0] and not output[('without', file)][0] and file not in said]
for file in crashed:
    print('::error::%s exited %d with the ColdFire toolchain and 0 without it: run it with m68k-elf-gcc 16 on PATH and fix it.' % (file, output[('with', file)][0]))
# Red too: otherwise taking a case out of the list would drop it from the gate unseen. One with no record without the toolchain sat in a class or module that skipped.
new = sorted(case for case, outcome in toolchain.items() if outcome == 'passed' and without.get(case) in (None, 'skipped') and case not in listed and ours(case))
for case in new:
    print('::error::%s runs only with the ColdFire toolchain and is not listed: add it to %s.' % (case, LIST))
print('ColdFire cases: %d files, %d listed, %d passed with the toolchain, %d other failures only with it, %d unlisted ones reported.'
      % (len(files), len(listed), len(listed) - len(wrong), len(broken) + len(crashed), len(new)))
sys.exit(1 if wrong or broken or crashed or new else 0)
PY
)
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --read-only \
  --user "$(id -u):$(id -g)" --cpus 4 --memory 8g --pids-limit 512 --tmpfs /tmp:rw,exec,nosuid,nodev,size=2g \
  --mount "type=bind,source=$scratch/source,target=/source,readonly" \
  --mount "type=bind,source=$scratch/source/sdk/octabam/out,target=/source/sdk/octabam/out" \
  --env HOME=/tmp --env PYTHONDONTWRITEBYTECODE=1 --env PYTHONUTF8=1 \
  "$image" python3 -B -c "$runner"
