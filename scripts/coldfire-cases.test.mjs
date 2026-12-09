// SPDX-License-Identifier: GPL-3.0-or-later
// The ColdFire cases CI runs in the pinned toolchain image (module-pr.yml job coldfire-cases, scripts/test-coldfire-cases.sh):
// the committed list, the job, and the script end to end with a stand-in for docker that runs the container's command here.
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { notRunHere } from './check-entry.mjs'
import { planPrChecks, plannedSteps } from './pr-check-plan.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = path => readFileSync(join(root, path), 'utf8')
const LIST = 'scripts/coldfire-cases.json'

describe('the committed list', () => {
  const text = read(LIST), list = JSON.parse(text)

  it('holds one case per line, sorted, each a test file of the SDK suite and a unittest id', () => {
    expect(list.length).toBeGreaterThan(50)
    expect(text).toBe(JSON.stringify([...new Set(list)].sort(), null, 2) + '\n')
    for (const id of list) expect(id, id).toMatch(/^sdk\/[\w./-]+\/test_[\w-]+\.py::[\w.]+\.test_\w+$/)
  })

  it('names files and test methods that exist, so a rename fails here before the job says it did not run', () => {
    const tracked = execFileSync('git', ['ls-files', '-z', 'sdk'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0')
    const sources = tracked.filter(path => path.endsWith('.py')).map(path => read(path)).join('\n')
    for (const id of list) {
      const [file, test] = id.split('::')
      expect(tracked, id).toContain(file)
      expect(sources, id).toContain('def ' + test.split('.').at(-1) + '(')
    }
  })
})

describe('module-pr.yml job coldfire-cases', () => {
  const { jobs } = parse(read('.github/workflows/module-pr.yml')), job = jobs['coldfire-cases']

  it('runs wherever the plan runs the SDK suite, in the image octatrack-source builds, and saves no cache', () => {
    expect(job.needs).toBe('scope')
    expect(job.if).toBe('needs.scope.outputs.sdk == \'true\'')
    expect(job.permissions).toEqual({ contents: 'read' })
    const build = job.steps.find(step => /^docker\/build-push-action@/.test(step.uses ?? ''))
    const theirs = jobs['octatrack-source'].steps.find(step => /^docker\/build-push-action@/.test(step.uses ?? ''))
    expect(build.uses).toBe(theirs.uses)
    const { 'cache-to': saved, ...rest } = theirs.with
    expect(saved).toBeTruthy()
    expect(build.with).toEqual(rest)
    expect(job.steps.filter(step => step.run).map(step => step.run))
      .toEqual(['bash scripts/test-coldfire-cases.sh "$(docker image inspect modwerk-source-tools --format \'{{.Id}}\')"'])
  })

  it('is planned exactly where the SDK suite is', () => {
    for (const file of ['scripts/check.mjs', 'sdk/tests/test_x.py', 'worker.ts', 'docs/x.md']) {
      const scope = { files: [file] }, steps = plannedSteps(planPrChecks(scope), scope)
      expect(steps.includes('ci:coldfire-cases'), file).toBe(steps.includes('sdk:check'))
      expect(steps.includes('sdk:check'), file).toBe(planPrChecks(scope).sdk)
    }
  })

  it('makes the local "not run here" line name it for a plan that runs the SDK suite', () => {
    const line = 'the ColdFire cases of sdk:check (no m68k-elf-gcc on PATH)'
    expect(notRunHere({ plan: planPrChecks({ files: ['sdk/tests/test_x.py'] }), scope: {}, sdkHere: true, compiler: false })).toEqual(['Not run here, runs in CI job coldfire-cases: ' + line])
    expect(notRunHere({ plan: planPrChecks({ files: ['worker.ts'] }), scope: {}, sdkHere: true, compiler: false })).toEqual(['Not run anywhere for this PR: ' + line])
  })
})

// A repository with the script, a list and two test files, run through a docker that runs the container's command here.
describe.skipIf(process.platform === 'win32')('scripts/test-coldfire-cases.sh', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'coldfire-cases-'))
  afterAll(() => rmSync(scratch, { recursive: true, force: true }))
  const bin = join(scratch, 'bin'), repo = join(scratch, 'repo'), args = join(scratch, 'docker-args')
  mkdirSync(bin)
  writeFileSync(join(bin, 'docker'), '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$DOCKER_ARGS"\n'
    + 'while [ $# -gt 0 ]; do case $1 in --mount) case $2 in *,target=/source,*) source=${2#type=bind,source=}; source=${source%%,*} ;; esac; shift 2 ;;\n'
    + '  --env) export "$2"; shift 2 ;; sha256:*) shift; break ;; *) shift ;; esac; done\n'
    + 'cd "$source" && exec "$@"\n')
  writeFileSync(join(bin, 'm68k-elf-gcc'), '#!/bin/sh\n')
  for (const name of ['docker', 'm68k-elf-gcc']) chmodSync(join(bin, name), 0o755)
  const files = {
    'sdk/tests/test_cases.py': ['import shutil, unittest', 'TOOLS = shutil.which("m68k-elf-gcc")', 'class Cases(unittest.TestCase):',
      '    def test_plain(self): pass', '    @unittest.skipUnless(TOOLS, "no ColdFire compiler")', '    def test_compiles(self): pass',
      '    @unittest.skipUnless(TOOLS, "no ColdFire compiler")', '    def test_new(self): pass',
      '    @unittest.skipUnless(False, "needs stock firmware")', '    def test_firmware(self): pass',
      '    @unittest.skipUnless(TOOLS, "no ColdFire compiler")', '    def test_steps(self):',
      '        for step in range(2):', '            with self.subTest(step=step):', '                if step: self.skipTest("no DSP assembler")'],
    'sdk/octatrack/modules/m/test_host.py': ['import shutil, unittest', 'class Host(unittest.TestCase):',
      '    @unittest.skipUnless(shutil.which("m68k-elf-gcc"), "no ColdFire compiler")', '    def test_links(self): pass',
      'if __name__ == "__main__": unittest.main()'],
    'sdk/octabam/README.md': ['The mirror goes here.'],
    'scripts/test-coldfire-cases.sh': [read('scripts/test-coldfire-cases.sh')],
  }
  for (const [path, lines] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true })
    writeFileSync(join(repo, path), lines.join('\n') + '\n')
  }
  const git = (...rest) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...rest], { cwd: repo, stdio: 'pipe' })
  git('init', '-q')
  const CASES = 'sdk/tests/test_cases.py::test_cases.Cases.', HOST = 'sdk/octatrack/modules/m/test_host.py::__main__.Host.test_links'
  // A file red only with the toolchain in every way but a listed case; test_red is red without it too, which the suite jobs judge.
  const RED = 'sdk/tests/test_red.py::test_red.', REDS = {
    'sdk/tests/test_red.py': ['import shutil, unittest', 'TOOLS = shutil.which("m68k-elf-gcc")',
      'def tearDownModule():', '    if TOOLS: raise RuntimeError("module fixture")',
      'class Red(unittest.TestCase):', '    @unittest.skipUnless(TOOLS, "no ColdFire compiler")', '    def test_ok(self): pass',
      '    @unittest.skipUnless(TOOLS, "no ColdFire compiler")', '    def test_broken(self): self.fail("boom")',
      '    @unittest.skipUnless(TOOLS, "no ColdFire compiler")', '    def test_mixed(self):',
      '        for step in range(3):', '            with self.subTest(step=step):', '                if step == 1: self.skipTest("no DSP assembler")',
      '                if step == 2: self.fail("boom")',
      '    def test_branch(self):', '        if TOOLS: self.fail("boom")',
      '    def test_red(self): self.fail("red without the toolchain too")',
      'class Teardown(unittest.TestCase):', '    @classmethod', '    def tearDownClass(cls):', '        if TOOLS: raise RuntimeError("class fixture")',
      '    def test_plain(self): pass'],
  }
  /** The script on a commit whose list holds `listed` and that adds `extra`: its exit status, output and the arguments docker got. */
  function run(listed, { image = 'sha256:' + 'a'.repeat(64), extra = {} } = {}) {
    writeFileSync(join(repo, LIST), JSON.stringify(listed, null, 2) + '\n')
    for (const [path, lines] of Object.entries(extra)) {
      mkdirSync(dirname(join(repo, path)), { recursive: true })
      writeFileSync(join(repo, path), lines.join('\n') + '\n')
    }
    git('add', '-A')
    git('commit', '-q', '--allow-empty', '-m', 'case')
    // The next commit goes without them; git archive reads this one.
    for (const path of Object.keys(extra)) rmSync(join(repo, path))
    writeFileSync(args, '')
    const result = spawnSync('bash', ['scripts/test-coldfire-cases.sh', image], { cwd: repo, encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH, DOCKER_ARGS: args } })
    return { status: result.status, out: result.stdout + result.stderr, docker: readFileSync(args, 'utf8').trim().split('\n') }
  }

  it('runs the image it is given with no network, a read-only root and source, no privileges and no firmware', () => {
    expect(run([CASES + 'test_compiles']).docker).toEqual(expect.arrayContaining(['run', '--network', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
      'sha256:' + 'a'.repeat(64), 'python3', '-B', '-c']))
    const { docker } = run([CASES + 'test_compiles'])
    // The source read-only; only octabam's ignored build folder inside it is writable.
    const mounts = docker.filter((_, i) => docker[i - 1] === '--mount').map(mount => mount.replace(/source=\S+?,/, 'source=…,'))
    expect(mounts).toEqual(['type=bind,source=…,target=/source,readonly', 'type=bind,source=…,target=/source/sdk/octabam/out'])
    expect(docker).toContain('/tmp:rw,exec,nosuid,nodev,size=2g')
    expect(docker.filter((_, i) => docker[i - 1] === '--env')).toEqual(['HOME=/tmp', 'PYTHONDONTWRITEBYTECODE=1', 'PYTHONUTF8=1'])
    for (const image of ['modwerk-source-tools', 'sha256:abc']) expect(run([], { image })).toMatchObject({ status: 2, out: 'usage: test-coldfire-cases.sh image-id\n' })
  })

  it('fails on an unlisted case that runs only with the toolchain, so a case taken out of the list is seen', () => {
    const { status, out } = run([HOST, CASES + 'test_compiles'])
    expect(status, out).toBe(1)
    expect(out).toContain('::error::' + CASES + 'test_new runs only with the ColdFire toolchain and is not listed: add it to scripts/coldfire-cases.json.')
    expect(out).not.toMatch(/::error::.*(?:test_plain|test_firmware|test_steps)/)
    expect(out).toContain('ColdFire cases: 2 files, 2 listed, 2 passed with the toolchain, 0 other failures only with it, 1 unlisted ones reported.')
    expect(out).toContain('::group::sdk/tests/test_cases.py with the ColdFire toolchain')
  })

  it.each([
    ['fails', RED + 'Red.test_broken', 'failed with the ColdFire toolchain'],
    ['is skipped with the toolchain', CASES + 'test_firmware', 'was skipped with the ColdFire toolchain'],
    ['has a subtest skipped with the toolchain', CASES + 'test_steps', 'was skipped with the ColdFire toolchain'],
    ['has one subtest skipped and one failing', RED + 'Red.test_mixed', 'failed with the ColdFire toolchain'],
    ['runs without the toolchain too and passes', CASES + 'test_plain', null],
    ['no longer exists', CASES + 'test_gone', 'did not run: it was renamed or removed, or its file, class or module did not load'],
  ])('judges a listed case that %s', (_, id, error) => {
    // The passing case lists the fixture's two toolchain-only cases as well: an unlisted one fails.
    const { status, out } = run([...new Set([HOST, id, ...(error ? [] : [CASES + 'test_compiles', CASES + 'test_new'])])].sort(), { extra: id.startsWith(RED) ? REDS : {} })
    if (!error) return expect(status, out).toBe(0)
    expect(status, out).toBe(1)
    expect(out).toContain('::error::' + id + ' ' + error + '.')
  })

  it('fails on whatever in its files fails only with the toolchain: a case, a subtest, a branch in a body, a class or module fixture', () => {
    const { status, out } = run([RED + 'Red.test_ok'], { extra: REDS })
    expect(status, out).toBe(1)
    for (const id of ['Red.test_broken', 'Red.test_mixed', 'Red.test_branch', 'tearDownClass (test_red.Teardown)', 'tearDownModule (test_red)']) {
      expect(out).toContain('::error::sdk/tests/test_red.py::' + (id.includes(' ') ? id : 'test_red.' + id) + ' failed with the ColdFire toolchain only.')
    }
    // Red without the toolchain too: the suite jobs judge it. The file's exit status says nothing a case has not said.
    expect(out).not.toMatch(/::error::.*(?:test_red\.Red\.test_red|Teardown\.test_plain|test_ok|exited)/)
    expect(out).toContain('ColdFire cases: 3 files, 1 listed, 1 passed with the toolchain, 5 other failures only with it, 3 unlisted ones reported.')
  })

  it('runs every suite file that names the toolchain, listed or not, and sees a class that skips as a whole and a file that exits red', () => {
    const named = ['import shutil, sys, unittest', 'TOOLS = shutil.which("m68k-elf-gcc")']
    const { status, out } = run([CASES + 'test_compiles'], { extra: {
      'sdk/tests/test_whole.py': [...named, 'class Whole(unittest.TestCase):', '    @classmethod', '    def setUpClass(cls):',
        '        if not TOOLS: raise unittest.SkipTest("no ColdFire compiler")', '    def test_links(self): pass'],
      'sdk/octatrack/modules/n/test_new.py': [...named, 'class New(unittest.TestCase):', '    @unittest.skipUnless(TOOLS, "no ColdFire compiler")',
        '    def test_fails(self): self.fail("boom")', 'if __name__ == "__main__": unittest.main()'],
      'sdk/octatrack/modules/n/tools/test_exit.py': [...named, 'sys.exit(3 if TOOLS else 0)'],
      // Not sdk:check's: a draft's folder, a test that is not a suite file, and the mirror's copies of the files above.
      'sdk/octatrack/modules/_draft/test_draft.py': [...named, 'sys.exit(1)'],
      'sdk/tests/fixtures/test_fixture.py': [...named, 'sys.exit(1)'],
    } })
    expect(status, out).toBe(1)
    expect(out).toContain('::error::sdk/tests/test_whole.py::test_whole.Whole.test_links runs only with the ColdFire toolchain and is not listed')
    expect(out).toContain('::error::sdk/octatrack/modules/n/test_new.py::__main__.New.test_fails failed with the ColdFire toolchain only.')
    expect(out).toContain('::error::sdk/octatrack/modules/n/tools/test_exit.py exited 3 with the ColdFire toolchain and 0 without it')
    expect(out).not.toMatch(/sdk\/octabam\/|_draft|test_fixture/)
    expect(out).toContain('ColdFire cases: 5 files, 1 listed')
  })
})
