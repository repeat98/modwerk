import { spawnSync, execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { expect, it } from 'vitest'

const runner = new URL('../../scripts/check.mjs', import.meta.url)
// The runner's own modules, which have no type declarations: loaded by a computed name, so they type as any.
const script = (name: string) => import(new URL('../../scripts/' + name, import.meta.url).href)
const [{ readChangeScope }, { DRAFT_DOCTOR_STEP, runSteps }, { planPrChecks }] = await Promise.all(['change-scope.mjs', 'checks.mjs', 'pr-check-plan.mjs'].map(script))
const generators = ['licenses:generate', 'machines:generate', 'modules:generate']
const preflight = ['prepare', 'licenses:check', 'machines:check', 'modules:check', 'elekloader:check', 'modules:compat', ...generators]
const appChecks = ['lint', 'typecheck', 'build:bundle']
// scripts/check-policy.json at the values it ships with; a test overrides one switch at a time.
const CONSERVATIVE = { scope: 'library', draftOwed: false, hostTestCap: 'report', sleevePrice: 'report', budget: 'report', selectionShadow: 'off', sessions: 'slots' }

// The real runner takes its root from import.meta.url. Keep its fixture, policy and last-run record
// in the scratch repository while importing the same check implementations as the CLI.
function writeRunner(folder: string, policy: Record<string, unknown> = {}) {
  const scripts = join(folder, 'scripts')
  mkdirSync(scripts)
  const path = join(scripts, 'check.mjs')
  const source = readFileSync(runner, 'utf8').replace(/from '(\.\/[^']+)'/g, (_, specifier: string) =>
    'from ' + JSON.stringify(new URL(specifier, runner).href))
  writeFileSync(path, source)
  writeFileSync(join(scripts, 'check-policy.json'), JSON.stringify({ ...CONSERVATIVE, ...policy }))
  return path
}

// The runner looks for the ColdFire tools on PATH; these tests run it as on a computer that has none, whatever this one has.
// Homebrew keeps them in the folder that also holds the Python the runner requires, so that one command stays reachable.
const hasCompiler = (dir: string) => existsSync(join(dir, 'm68k-elf-gcc')) || existsSync(join(dir, 'm68k-elf-gcc.exe'))
const folders = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
const python = folders.find(dir => existsSync(join(dir, 'python3')))
const reachable = folders.filter(dir => !hasCompiler(dir))
if (python && hasCompiler(python) && process.platform !== 'win32') {
  const shim = mkdtempSync(join(tmpdir(), 'octamod-check-python.'))
  symlinkSync(join(python, 'python3'), join(shim, 'python3'))
  reachable.unshift(shim)
}
const PATH = reachable.join(delimiter)

/** The npm scripts a run of scripts/check.mjs in `root` may start: its steps by scripts/checks.mjs runSteps, which a shared-mode
 * lease prices, so a step started outside that list would run on memory nobody leased. The draft doctor is a Vitest run. */
function plannedScripts(root: string, args: string[], buildOnly = false) {
  const at = (flag: string) => args.indexOf(flag) < 0 ? null : args[args.indexOf(flag) + 1]
  const base = at('--base'), part = at('--part')
  const { serial, lanes } = runSteps(planPrChecks(!buildOnly && base ? readChangeScope({ root, base, head: null, includeFiles: true, warn: () => {} }) : null), { part, build: buildOnly, base })
  return new Set([...serial, ...lanes.flat()].map((step: string) => step === DRAFT_DOCTOR_STEP ? 'test' : step))
}

// A run that never ends (a timer that keeps the runner alive) fails its test instead of hanging Vitest: spawnSync blocks the timeout.
const hang = { timeout: 60_000, killSignal: 'SIGKILL' as const }

type Seen = { name: string, sleeves: string | null, generateOnly: string | null, workers: string | null, jobs: string | null }
type Run = { failure?: string, buildOnly?: boolean, args?: string[], env?: Record<string, string>, cwd?: string }

/** A scratch checkout for the runner; `repo` makes it a Git repository with a base commit and one commit on top. The fake npm and
 * its logs sit beside it, so they never change the tree a --rerun-failed run compares. */
function fixture({ repo = false, policy = {} }: { repo?: boolean, policy?: Record<string, unknown> } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'octamod-check-test.'))
  const tools = mkdtempSync(join(tmpdir(), 'octamod-check-tools.'))
  const log = join(tools, 'scripts.log')
  const npm = join(tools, 'npm.mjs')
  writeFileSync(npm, `
    import { appendFileSync } from 'node:fs'
    const name = process.argv[3]
    appendFileSync(process.env.CHECK_TEST_LOG, JSON.stringify(process.argv.slice(3)) + '\\n')
    // What each step saw of the variables the runner sets for one step only.
    appendFileSync(process.env.CHECK_TEST_LOG + '.env', JSON.stringify({ name, sleeves: process.env.MODWERK_SLEEVES ?? null, generateOnly: process.env.MODWERK_GENERATE_ONLY ?? null,
      workers: process.env.MODWERK_TEST_WORKERS ?? null, jobs: process.env.MODWERK_SDK_JOBS ?? null }) + '\\n')
    process.exitCode = process.env.CHECK_TEST_FAIL === name ? 1 : 0
    // CHECK_TEST_ALLOCATE: this step holds 300 MB for a moment and ends well within a second.
    if (process.env.CHECK_TEST_ALLOCATE === name) Buffer.alloc(300 * 1024 * 1024, 1)
    // A failed check prints its error far above the verdict, with a passing test's expected error after it.
    if (process.exitCode && name === 'sdk:check') console.log('test_a ... ok\\nSDK checks FAILED: test_base_bound.py\\nError: an expected error a passing test printed')
    if (process.exitCode && name === 'lint') console.log('/repo/src/a.ts\\n  12:3  error  Unexpected any  no-explicit-any')
    // CHECK_TEST_FLAKY: the full Vitest run fails one file; rerun alone, it passes ('alone') or fails again.
    const args = process.argv.slice(5)
    if (name === 'test' && process.env.CHECK_TEST_FLAKY && !args.includes('-t')) {
      if (args.includes('src/a.test.ts')) process.exitCode = process.env.CHECK_TEST_FLAKY === 'alone' && process.env.MODWERK_TEST_WORKERS === '1' ? 0 : 1
      else { console.log('\\x1b[41m FAIL \\x1b[49m src/a.test.ts > waits out a reply timer'); process.exitCode = 1 }
    }
  `)
  const remove = () => { for (const dir of [folder, tools]) rmSync(dir, { recursive: true, force: true }) }
  try {
    const entry = writeRunner(folder, policy)
    mkdirSync(join(folder, 'src/catalog'), { recursive: true })
    mkdirSync(join(folder, 'src/community/module-changelogs'), { recursive: true })
    for (const file of ['module-documents.json', 'machine-modules.json']) {
      writeFileSync(join(folder, 'src/catalog', file), JSON.stringify({ modules: [] }))
    }
    const machine = 'sdk/machines/octatrack/'
    mkdirSync(join(folder, machine, 'elekloader'), { recursive: true })
    for (const file of ['base-sizes.json', 'base-binding.json', 'base-versions.json', 'elekloader/flash.h', 'elekloader/build_core.py']) {
      copyFileSync(new URL('../' + machine + file, runner), join(folder, machine, file))
    }
    // The base-bound check reads the package manifest beside the base binding (scripts/base-bound.mjs).
    const packages = 'src/engine/assets/octatrack-module-packages.json'
    mkdirSync(join(folder, 'src/engine/assets'), { recursive: true })
    copyFileSync(new URL('../' + packages, runner), join(folder, packages))
    const git = (...args: string[]) => execFileSync('git', args, { cwd: folder, encoding: 'utf8', stdio: 'pipe' }).trim()
    if (repo) {
      git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
      // The checkout's own ignore rules: the in-process changelog step writes the combined module changelog, never committed.
      copyFileSync(new URL('../.gitignore', runner), join(folder, '.gitignore'))
      writeFileSync(join(folder, 'package.json'), '{}\n')
      git('add', '.'); git('commit', '-qm', 'base')
      // A package.json change plans every check.
      writeFileSync(join(folder, 'package.json'), '{ "private": true }\n')
      git('commit', '-qam', 'change')
    }
    const run = ({ failure = '', buildOnly = false, args = [], env = {}, cwd }: Run = {}) => {
      rmSync(log, { force: true }); rmSync(log + '.env', { force: true })
      // Read before the run, as the runner does: the files a run writes are not part of the change it checks.
      const planned = plannedScripts(folder, args, buildOnly)
      const result = spawnSync(process.execPath, [entry, ...(buildOnly ? ['--build'] : []), ...args], {
        encoding: 'utf8', cwd, ...hang,
        env: { ...process.env, PATH, npm_execpath: npm, CHECK_TEST_LOG: log, CHECK_TEST_FAIL: failure, MODWERK_SLOTS: '0', ...env },
      })
      if (result.error) throw result.error
      const lines = (file: string) => readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line))
      const calls: string[][] = lines(log), seen: Seen[] = lines(log + '.env'), scripts = calls.map(([name]) => name)
      expect(scripts.filter(name => !planned.has(name)), 'scripts started that runSteps (scripts/checks.mjs) does not list').toEqual([])
      return { ...result, calls, seen, scripts }
    }
    return { git, run, remove, folder }
  } catch (error) { remove(); throw error }
}

function check(failure = '', buildOnly = false, args: string[] = [], env: Record<string, string> = {}) {
  const scratch = fixture()
  try { return scratch.run({ failure, buildOnly, args, env }) } finally { scratch.remove() }
}

it('writes the uncommitted module list and changelog before anything reads them', () => {
  const result = check('prepare')
  expect(result.status).toBe(1)
  expect(result.scripts).toEqual(['prepare'])
})

it('rejects a stale catalog before generation or any dependent check can run', () => {
  const result = check('modules:check')
  expect(result.status).toBe(1)
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check'])
  // Release-note problems are reported in the same run, not one push later.
  expect(result.stdout).toContain('Module changelogs:')
})

it('refuses a cross-compatibility clash before generation or any dependent check can run', () => {
  const result = check('modules:compat')
  expect(result.status).toBe(1)
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'elekloader:check', 'modules:compat'])
})

it.each(['sdk:check', 'lint', 'test', 'build:bundle', ''])('keeps every independent check mandatory and waits for all results (failure: %s)', failure => {
  const result = check(failure)
  expect(result.status).toBe(failure ? 1 : 0)
  expect(result.scripts.slice(0, preflight.length)).toEqual(preflight)
  expect(result.scripts.slice(preflight.length, -1).sort()).toEqual([...appChecks, 'sdk:check', 'test'].sort())
  expect(result.scripts.indexOf('build:bundle')).toBeGreaterThan(result.scripts.indexOf('typecheck'))
  expect(result.scripts.indexOf('sdk:check')).toBeGreaterThan(result.scripts.indexOf('test'))
  // The module doctor's draft test copies a draft under sdk/octatrack/modules/, so it runs alone once the parallel stage is done.
  expect(result.scripts.at(-1)).toBe('test')
})

it('names what failed, and each one\'s first error, in the last lines of the run', () => {
  // This test also runs inside GitHub Actions, where the runner writes annotations instead: ask for each form by name.
  const plain = { GITHUB_ACTIONS: '' }
  const sdk = check('sdk:check', false, [], plain).stdout.trim().split('\n').slice(-3)
  expect(sdk[0]).toMatch(/^Check FAILED in /)
  expect(sdk.slice(1)).toEqual(['Failed: sdk:check', '  sdk:check: SDK checks FAILED: test_base_bound.py'])
  expect(check('lint', false, [], plain).stdout.trim().split('\n').at(-1)).toBe('  lint: 12:3 error Unexpected any no-explicit-any')
  // The draft doctor's test passes after the suite failed: the suite is still named.
  expect(check('', false, [], { ...plain, CHECK_TEST_FLAKY: 'again' }).stdout).toMatch(/\nFailed: test\n {2}test: .*FAIL.* src\/a\.test\.ts > waits out a reply timer\n/)
  expect(check('', false, [], plain).stdout).not.toContain('Failed:')
  expect(check('', false, [], { ...plain, CHECK_TEST_FLAKY: 'alone' }).stdout).not.toContain('Failed:')
  // On GitHub Actions each failure is an error annotation, which the pull request's checks page shows.
  expect(check('sdk:check', false, [], { GITHUB_ACTIONS: 'true' }).stdout.trim().split('\n').slice(-2))
    .toEqual(['Failed: sdk:check', '::error title=sdk:check failed::SDK checks FAILED: test_base_bound.py'])
}, 20_000) // Six runs of the runner: over the default 5 s on a busy computer.

it('stops in its first stage on a ColdFire compiler without its binutils, before the suites that sdk:check runs after', () => {
  const shims = mkdtempSync(join(tmpdir(), 'octamod-check-shims.'))
  try {
    writeFileSync(join(shims, 'm68k-elf-gcc'), '')
    const result = check('', false, [], { GITHUB_ACTIONS: '', PATH: shims + delimiter + PATH })
    expect(result.status).toBe(1)
    expect(result.scripts).toEqual(['prepare'])
    expect(result.stderr).toContain('m68k-elf-gcc is on PATH (' + shims + ') but m68k-elf-as')
    expect(result.stdout.trim().split('\n').at(-2)).toBe('Failed: ColdFire toolchain')
    // CI's parts and a build run no SDK suite here, so they do not look.
    expect(check('', false, ['--part', 'contract'], { PATH: shims + delimiter + PATH }).status).toBe(0)
    expect(check('', true, [], { PATH: shims + delimiter + PATH }).status).toBe(0)
  } finally { rmSync(shims, { recursive: true, force: true }) }
}, 20_000)

it.each([['alone', 0], ['again', 1]])('reruns a failed test file alone on one worker and passes only when it passes there (%s)', (mode, status) => {
  const result = check('', false, [], { CHECK_TEST_FLAKY: mode })
  expect(result.status).toBe(status)
  expect(result.calls).toContainEqual(['test', '--', 'src/a.test.ts'])
  if (status === 0) expect(result.stdout).toMatch(/passed alone, so they did not fail the check: src\/a\.test\.ts/)
})

it('runs as CI\'s contract part with the draft doctor last', () => {
  const result = check('', false, ['--part', 'contract'])
  expect(result.status).toBe(0)
  expect(result.scripts.slice(0, preflight.length)).toEqual(preflight)
  expect(result.scripts.slice(preflight.length, -1).sort()).toEqual([...appChecks].sort())
  expect(result.calls.at(-1)).toEqual(['test', '--', 'scripts/module-doctor.test.mjs', '-t', 'draft doctor \\('])
  // The check's bundle reads the sleeve cache; a build renders every sleeve fresh (below).
  expect(result.seen.filter(step => step.name === 'build:bundle').map(step => step.sleeves)).toEqual(['cache'])
}, 15_000) // The contract launches 13 npm subprocesses, even with the recording fixture.

it.each(['test:1/2', 'sdk:1/2'])('passes MODWERK_GENERATE_ONLY to modules:generate alone in CI\'s %s part, never to a step that judges', part => {
  const result = check('', false, ['--part', part], { MODWERK_GENERATE_ONLY: '1' })
  expect(result.status).toBe(0)
  expect(result.seen.filter(step => step.generateOnly !== null).map(step => [step.name, step.generateOnly])).toEqual([['modules:generate', '1']])
})

// The runs below compare their last-run record, which needs a Git checkout; GitHub's variables would change their plan and lines.
const plain = { GITHUB_ACTIONS: '', GITHUB_EVENT_PATH: '', MODWERK_EVIDENCE_PENDING: '' }
const NOTHING_CARRIED = 'Nothing to carry from the last run (the last run had another base, part, kind or draft setting)'

it('carries a passed step only to a rerun of the same base name, part and draft setting, and still regenerates', () => {
  const repo = fixture({ repo: true })
  try {
    const rerun = (args: string[]) => repo.run({ args: [...args, '--rerun-failed'], env: plain })
    // A draft's run, whose gates may pass with release evidence still owed: a ready run judges them again.
    expect(repo.run({ failure: 'lint', args: ['--base', 'HEAD~1'], env: { ...plain, MODWERK_EVIDENCE_PENDING: '1' } }).status).toBe(1)
    const afterDraft = rerun(['--base', 'HEAD~1'])
    expect(afterDraft.stdout).toContain(NOTHING_CARRIED)
    expect(afterDraft.scripts).toContain('modules:check')
    // The same run again carries the gates, and the generators still write the files the carried modules:check did not sync.
    const same = rerun(['--base', 'HEAD~1'])
    expect(same.status).toBe(0)
    expect(same.stdout).toContain('modules:check: skipped (passed in the last run)')
    expect(same.scripts).toEqual(['prepare', ...generators])
    // The same commit named another way, then another part.
    const sha = repo.git('rev-parse', 'HEAD~1')
    for (const args of [['--base', sha], ['--base', sha, '--part', 'contract']]) {
      const result = rerun(args)
      expect(result.stdout, args.join(' ')).toContain(NOTHING_CARRIED)
      expect(result.scripts, args.join(' ')).toContain('modules:check')
    }
  } finally { repo.remove() }
}, 40_000) // Four full runs of the runner.

it('fails on a Budget line under "budget": "fail", and a rerun counts again', () => {
  const repo = fixture({ repo: true, policy: { budget: 'fail' } })
  try {
    // The fake steps count nothing, so modules:check breaks its formulas.
    const first = repo.run({ args: ['--base', 'HEAD~1'], env: plain })
    expect(first.status).toBe(1)
    expect(first.stdout).toContain('Budget: modules:check: the step ran and counted no gitSpawns')
    expect(first.stdout).toMatch(/\nFailed: Budget\n/)
    const rerun = repo.run({ args: ['--base', 'HEAD~1', '--rerun-failed'], env: plain })
    expect(rerun.status).toBe(1)
    expect(rerun.scripts).toContain('modules:check')
  } finally { repo.remove() }
}, 20_000)

it('counts nothing outside a step under "scope": "changed"', () => {
  const repo = fixture({ repo: true, policy: { scope: 'changed' } })
  try {
    const result = repo.run({ args: ['--base', 'HEAD~1'], env: plain })
    expect(result.stdout).toContain('Budget lines are reported, not failed')
    expect(result.stdout).not.toContain('a count with no step')
  } finally { repo.remove() }
}, 15_000)

it.each([['sdk', 'sdk:check'], ['sdk:1/2', 'sdk:check'], ['test:1/2', 'test'], ['test:2/2', 'test']])('runs as CI\'s %s part', (part, suite) => {
  const result = check('', false, ['--part', part])
  expect(result.status).toBe(0)
  expect(result.scripts).toEqual(['prepare', ...generators, suite])
  if (suite === 'test') expect(result.calls.at(-1)).toEqual(['test', '--', '--shard=' + part.slice('test:'.length)])
  if (part.startsWith('sdk:')) expect(result.calls.at(-1)).toEqual(['sdk:check', '--', '--shard', part.slice('sdk:'.length)])
})

it('prevents bundling on a type error while finishing the other checks', () => {
  const result = check('typecheck')
  expect(result.status).toBe(1)
  expect(result.scripts).not.toContain('build:bundle')
  expect(result.scripts).toContain('test')
  expect(result.scripts).toContain('lint')
  expect(result.scripts).toContain('sdk:check')
})

it('builds through the same generation, typecheck and bundling gates', () => {
  const result = check('', true)
  expect(result.status).toBe(0)
  expect(result.scripts).toEqual(['prepare', 'licenses:generate', 'machines:generate', 'modules:generate', 'typecheck', 'build:bundle'])
  // What a build publishes never depends on the sleeve cache, whatever the environment says.
  expect(check('', true, [], { MODWERK_SLEEVES: 'cache' }).seen.filter(step => step.name === 'build:bundle').map(step => step.sleeves)).toEqual([''])
  const failure = check('modules:generate', true)
  expect(failure.status).toBe(1)
  expect(failure.scripts).toEqual(['prepare', 'licenses:generate', 'machines:generate', 'modules:generate'])
})

it('rejects stale licence notices before generation can overwrite them', () => {
  const result = check('licenses:check')
  expect(result.status).toBe(1)
  // The stage's other checks still run, so one PR run names every stale file.
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check'])
  const failure = check('licenses:generate', true)
  expect(failure.status).toBe(1)
  expect(failure.scripts).toEqual(['prepare', 'licenses:generate'])
})


function documentationCheck(missingNotes = false, failure = '', changelogEntry = '') {
  const folder = mkdtempSync(join(tmpdir(), 'modwerk-doc-check.'))
  const entry = writeRunner(folder), log = join(folder, 'scripts.log'), npm = join(folder, 'npm.mjs')
  writeFileSync(npm, `import { appendFileSync } from 'node:fs'; appendFileSync(process.env.CHECK_TEST_LOG, process.argv[3] + '\\n'); process.exitCode = process.env.CHECK_TEST_FAIL === process.argv[3] ? 1 : 0`)
  mkdirSync(join(folder, 'src/catalog'), { recursive: true })
  mkdirSync(join(folder, 'src/community/module-changelogs'), { recursive: true })
  writeFileSync(join(folder, 'src/catalog/module-documents.json'), JSON.stringify({ modules: [{ id: 'euclid', version: '1.0.0' }] }))
  writeFileSync(join(folder, 'src/catalog/machine-modules.json'), JSON.stringify({ modules: [] }))
  if (!missingNotes) writeFileSync(join(folder, 'src/community/module-changelogs/euclid.json'), JSON.stringify([{ version: '1.0.0', date: '2026-10-07', changes: ['Correct the clock reset during playback.'] }]))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: folder, stdio: 'pipe' })
  try {
    git('init'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
    writeFileSync(join(folder, 'README.md'), 'Old'); writeFileSync(join(folder, 'CHANGELOG.md'), '# Application changelog\n\n## 22 October 2026\n\n- Old.\n')
    git('add', '.'); git('commit', '-m', 'base')
    writeFileSync(join(folder, 'README.md'), 'Better')
    if (changelogEntry) writeFileSync(join(folder, 'CHANGELOG.md'), '# Application changelog\n\n## 23 October 2026\n\n- ' + changelogEntry + '\n\n## 22 October 2026\n\n- Old.\n')
    if (!missingNotes) {
      const notesPath = join(folder, 'src/community/module-changelogs/euclid.json')
      writeFileSync(notesPath, readFileSync(notesPath, 'utf8').replace('Correct the clock reset during playback.', 'Documentation-only: clarify the playback reset guide.'))
    }
    const planned = plannedScripts(folder, ['--base', 'HEAD'])
    const result = spawnSync(process.execPath, [entry, '--base', 'HEAD'], {
      encoding: 'utf8', ...hang, env: { ...process.env, npm_execpath: npm, CHECK_TEST_LOG: log, CHECK_TEST_FAIL: failure, MODWERK_SLOTS: '0' },
    })
    const scripts = readFileSync(log, 'utf8').trim().split('\n')
    expect(scripts.filter(name => !planned.has(name)), 'scripts started that runSteps (scripts/checks.mjs) does not list').toEqual([])
    return { ...result, scripts }
  } finally { rmSync(folder, { recursive: true, force: true }) }
}

it('checks documentation without starting the full application suite, build or generators', () => {
  const result = documentationCheck()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain('Documentation check passed')
  expect(result.stdout).toContain('Module changelogs: 1 modules, 1 releases')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'board', 'sdk:imports:check', 'test'])
})

it('catches imported-source drift before a documentation PR can reach publication', () => {
  const result = documentationCheck(false, 'sdk:imports:check')
  expect(result.status).toBe(1)
  expect(result.stdout).toContain('Documentation check FAILED')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'board', 'sdk:imports:check'])
})

it('runs the catalogue tests that read Markdown, so a prose-only change cannot break main unseen', () => {
  const result = documentationCheck(false, 'test')
  expect(result.status).toBe(1)
  expect(result.stdout).toContain('Documentation check FAILED')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check', 'board', 'sdk:imports:check', 'test'])
})

it('requires current-version release notes even on the documentation-only validation path', () => {
  const result = documentationCheck(true)
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Missing release notes for euclid v1.0.0')
  expect(result.scripts).toEqual(['prepare', 'licenses:check', 'machines:check', 'modules:check'])
})

it('sends a new application changelog entry to its own file instead of CHANGELOG.md', () => {
  const result = documentationCheck(false, '', 'A fix.')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('changelog/<YYYY-MM-DD>-<topic>.md')
})

// Outside CI and without MODWERK_SLOTS, with the slot directory in the scratch repository's own Git directory (the run's cwd).
const local = { ...plain, CI: '', MODWERK_SLOTS: '', MODWERK_SLOT_HELD: '' }
// What this test process was given, as by a check of its own that runs it: the runner passes it on and sets none of its own.
const outerJobs = process.env.MODWERK_SDK_JOBS ?? null

it('leases memory under "sessions": "shared", and every step runs at the leased workers and SDK jobs', () => {
  const repo = fixture({ repo: true, policy: { sessions: 'shared' } })
  try {
    const result = repo.run({ args: ['--base', 'HEAD~1'], env: { ...local, MODWERK_TEST_WORKERS: '7' }, cwd: repo.folder })
    expect(result.status, result.stdout + result.stderr).toBe(0)
    const leased = result.stdout.match(/^Memory: leased (\d+) MB \((\d+) workers, (\d+) SDK jobs, stages in (series|parallel)\) beside 0 other check\(s\)\.$/m)
    expect(leased, result.stdout).not.toBeNull()
    const [, , workers, jobs, stages] = leased!
    // The leased SDK jobs reach sdk:check alone; every other step keeps what this process had.
    expect(result.seen.map(step => [step.name, step.workers, step.jobs])).toEqual(result.seen.map(step => [step.name, workers, step.name === 'sdk:check' ? jobs : outerJobs]))
    expect(result.scripts).toContain('sdk:check')
    expect(result.stdout.includes('Running the app check stages one at a time to fit available memory.')).toBe(stages === 'series')
    // Each step's line carries what it declared; the lease is gone with the run.
    expect(result.stdout).toMatch(/^ {2}lint: \d+\.\ds, [^,]+, declared 1700 MB$/m)
    expect(readdirSync(join(repo.folder, '.git/modwerk-slots')).filter(name => name.startsWith('lease-') || name.startsWith('slot-'))).toEqual([])
  } finally { repo.remove() }
}, 30_000)

it('takes a slot as before under "sessions": "slots": no lease, no SDK job cap, the workers as given', () => {
  const repo = fixture({ repo: true })
  try {
    const result = repo.run({ args: ['--base', 'HEAD~1'], env: { ...local, MODWERK_TEST_WORKERS: '3' }, cwd: repo.folder })
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).not.toMatch(/^Memory: leased/m)
    expect(result.stdout).not.toMatch(/declared \d+ MB/)
    expect(result.seen.map(step => [step.workers, step.jobs])).toEqual(result.seen.map(() => ['3', outerJobs]))
    expect(readdirSync(join(repo.folder, '.git/modwerk-slots')).filter(name => name.startsWith('lease-'))).toEqual([])
  } finally { repo.remove() }
}, 30_000)

it('prices a lease at the counts --record runs its step at, and records the peak of a step shorter than a second', () => {
  const repo = fixture({ repo: true, policy: { sessions: 'shared' } })
  try {
    writeFileSync(join(repo.folder, 'scripts/check-measured.json'), '{}\n')
    const result = repo.run({ args: ['--base', 'HEAD~1', '--record', 'test'], env: { ...local, MODWERK_TEST_WORKERS: '3', CHECK_TEST_ALLOCATE: 'test' }, cwd: repo.folder })
    expect(result.status, result.stdout + result.stderr).toBe(0)
    // --record test runs Vitest at 2 workers, so the lease holds the memory of 2, not of the 3 given.
    expect(result.stdout).toMatch(/^Memory: leased \d+ MB \(2 workers, /m)
    expect([...new Set(result.seen.filter(step => step.name === 'test').map(step => step.workers))]).toEqual(['2'])
    // Sampled once a second, a step that ends sooner is seen only as it starts: its largest process counts too.
    const { test } = JSON.parse(readFileSync(join(repo.folder, 'scripts/check-measured.json'), 'utf8'))
    if (process.platform !== 'win32') expect(test.mb).toBeGreaterThanOrEqual(300)
  } finally { repo.remove() }
}, 30_000)

it('passes a MODWERK_TEST_WORKERS that is no whole number on under "sessions": "shared", so Vitest refuses it as under "slots"', () => {
  const repo = fixture({ repo: true, policy: { sessions: 'shared' } })
  try {
    const result = repo.run({ args: ['--base', 'HEAD~1'], env: { ...local, MODWERK_TEST_WORKERS: '0' }, cwd: repo.folder })
    expect(result.stdout).toMatch(/^Memory: leased /m)
    expect([...new Set(result.seen.map(step => step.workers))]).toEqual(['0'])
  } finally { repo.remove() }
}, 30_000)
