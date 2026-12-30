// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DRAFT_DOCTOR_ALL, DRAFT_DOCTOR_LIBRARY, OWED_LINE, SHADOW_LINE, WRITES, carriedSteps, draftDoctorFilter, generateOnlyProblem, judgeUnits, notRunHere,
  notRunLine, passedWith, planJobs, recordMeasured, stepN, treeChanges, worktreeTree } from './check-entry.mjs'
import { check } from './checks.mjs'
import { readiness, rerunCommand } from './pr-ready.mjs'
import { readWorkUnits } from './work-units.mjs'

const root = join(import.meta.dirname, '..')

describe('the rerun hint', () => {
  it.each([
    [{}, 'npm run check -- --rerun-failed'],
    [{ base: 'origin/main' }, 'npm run check -- --base origin/main --rerun-failed'],
    [{ base: 'abc123', part: 'contract' }, 'npm run check -- --base abc123 --part contract --rerun-failed'],
    [{ base: 'abc123', part: 'sdk:1/2' }, 'npm run check -- --base abc123 --part sdk:1/2 --rerun-failed'],
    [{ base: 'abc123', part: 'test:2/2' }, 'npm run check -- --base abc123 --part test:2/2 --rerun-failed'],
  ])('names the base and part of the run it repeats (%j)', (run, command) => expect(rerunCommand(run)).toBe(command))

  it('is the command pr:ready names when its check fails', () => {
    expect(readiness({ checkPassed: false, rerun: rerunCommand({ base: 'abc123', part: 'contract' }) }).problems[0])
      .toContain('Between fixes, npm run check -- --base abc123 --part contract --rerun-failed skips what already passed')
    expect(readiness({ checkPassed: false, remote: 'origin' }).problems[0]).toContain('npm run check -- --base origin/main --rerun-failed')
  })
})

describe('the last run\'s record', () => {
  const last = { base: 'b1', ref: 'origin/main', part: 'contract', build: false, draft: false, tree: 't1',
    passed: ['prepare', 'modules:generate', 'lint src/a.ts', 'modules:check --base b1 --sync-media', 'test scripts/module-doctor.test.mjs -t x', 'gone:step'] }
  const run = { base: 'b1', ref: 'origin/main', part: 'contract', build: false, draft: false, tree: 't1' }
  const never = () => { throw new Error('an identical tree is never diffed') }

  it('carries the checks that passed on an identical tree, never a step that writes files or one the table does not know', () => {
    expect([...carriedSteps(last, run, never).keys]).toEqual(['lint src/a.ts', 'modules:check --base b1 --sync-media', 'test scripts/module-doctor.test.mjs -t x'])
    for (const step of WRITES) expect(carriedSteps({ ...last, passed: [step] }, run, never).keys.size).toBe(0)
  })

  it.each([
    ['no earlier run', null, run],
    ['a record without its passed steps', { base: 'b1' }, run],
    ['another base commit', last, { ...run, base: 'b2' }],
    ['the same commit named another way', last, { ...run, ref: 'b1' }],
    ['a record without the base\'s name (written before this rule)', { ...last, ref: undefined }, run],
    ['another part', last, { ...run, part: 'sdk:1/2' }],
    ['no part against a part', last, { ...run, part: null }],
    ['a build against a check', last, { ...run, build: true }],
    ['a draft\'s run against a ready one', { ...last, draft: true }, run],
    ['a ready run against a draft\'s', last, { ...run, draft: true }],
    ['a record without the draft setting (written before this rule)', { ...last, draft: undefined }, run],
    ['an unreadable tree', last, { ...run, tree: null }],
    ['a record without a tree (written before this rule)', { ...last, tree: undefined }, run],
  ])('carries nothing after %s', (_, previous, now) => {
    const result = carriedSteps(previous, now, never)
    expect(result.keys.size).toBe(0)
    expect(result.reason).toBeTruthy()
  })

  it('reruns a step the change since the last run reaches and carries the rest', () => {
    const keys = carriedSteps(last, { ...run, tree: 't2' }, () => ['src/components/App.tsx']).keys
    expect(keys.has('lint src/a.ts')).toBe(false)
    expect(keys.has('test scripts/module-doctor.test.mjs -t x')).toBe(false)
    expect(keys.has('modules:check --base b1 --sync-media')).toBe(true)
  })

  it('carries nothing when a path that plans every check changed, or the last tree is gone', () => {
    expect(carriedSteps(last, { ...run, tree: 't2' }, () => ['src/components/App.tsx', 'package.json'])).toEqual({ keys: new Set(), reason: 'package.json changed since, which plans every check' })
    expect(carriedSteps(last, { ...run, tree: 't2' }, () => null).reason).toBe('the last run\'s tree is gone')
  })

  it('reads the tree on disk with untracked files and leaves the staging area alone', () => {
    const repo = mkdtempSync(join(tmpdir(), 'modwerk-check-entry.'))
    const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
    try {
      git('init', '-q')
      writeFileSync(join(repo, 'a.txt'), 'a\n')
      git('add', 'a.txt')
      git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'a')
      const clean = worktreeTree(repo)
      expect(clean).toBe(git('rev-parse', 'HEAD^{tree}'))
      writeFileSync(join(repo, 'b.txt'), 'b\n')
      const dirty = worktreeTree(repo)
      expect(dirty).not.toBe(clean)
      expect(treeChanges(repo)(clean, dirty)).toEqual(['b.txt'])
      expect(treeChanges(repo)('0'.repeat(40), dirty)).toBeNull()
      expect(git('status', '--porcelain')).toBe('?? b.txt')
    } finally { rmSync(repo, { recursive: true, force: true }) }
    expect(worktreeTree(tmpdir())).toBeNull()
  })
})

describe('the closing lines', () => {
  const plan = { parts: ['sdk', 'test:1/2'] }
  it('says where a step runs instead only when the plan has that job', () => {
    expect(planJobs(plan, { modules: true })).toEqual(['module-contract', 'module-suites', 'octatrack-source'])
    expect(notRunLine('x', 'octatrack-source', ['octatrack-source'])).toBe('Not run here, runs in CI job octatrack-source: x')
    expect(notRunLine('x', 'octatrack-source', ['module-contract'])).toBe('Not run anywhere for this PR: x')
    expect(notRunHere({ plan, scope: { modules: true, windows: true }, sdkHere: true, compiler: false, platform: 'darwin' })).toEqual([
      'Not run here, runs in CI job octatrack-source: the Octatrack packages rebuilt from source in the pinned image',
      'Not run here, runs in CI job module-paths-windows: the module gates and sdk:check on Windows',
      'Not run anywhere for this PR: the ColdFire cases of sdk:check (no m68k-elf-gcc on PATH)',
    ])
    expect(notRunHere({ plan, scope: { windows: true }, sdkHere: true, compiler: true, platform: 'win32' })).toEqual([])
    expect(notRunHere({ plan, scope: null, sdkHere: false, compiler: false })).toEqual([])
  })

  it('ends a passed verdict with what is owed and what did not run here', () => {
    expect(passedWith(0, 0)).toBe('')
    expect(passedWith(2, 0)).toBe(', with 2 owed before ready')
    expect(passedWith(2, 1)).toBe(', with 2 owed before ready and 1 not run here')
  })

  it('picks the owed and scope shadow lines out of a gate\'s output', () => {
    const text = 'x\nRelease evidence still to come (draft): seq 0.2.0: a unit run\n::warning title=Release evidence still to come::poly8: a capture\nscope shadow: differs (a)\n'
    expect([...text.matchAll(OWED_LINE)].map(match => match[1])).toEqual(['seq 0.2.0: a unit run', 'poly8: a capture'])
    expect(text.match(SHADOW_LINE)).toEqual(['scope shadow: differs (a)'])
  })

  it('records one step\'s seconds, here or on CI', () => {
    const table = { lint: { ci: 4.8, local: 7.6, cpu: null } }
    expect(recordMeasured(table, 'lint', { seconds: 6.04, cpu: 11.26, ci: false })).toEqual({ lint: { ci: 4.8, local: 6, cpu: 11.3 } })
    expect(recordMeasured(table, 'lint', { seconds: 5.15, cpu: null, ci: true })).toEqual({ lint: { ci: 5.2, local: 7.6, cpu: null } })
    expect(recordMeasured({}, 'docs', { seconds: 0.44, cpu: 0.3, ci: false })).toEqual({ docs: { ci: null, local: 0.4, cpu: 0.3 } })
  })
})

describe('MODWERK_GENERATE_ONLY', () => {
  it('is refused where the run judges the modules', () => {
    const env = { MODWERK_GENERATE_ONLY: '1' }
    expect(generateOnlyProblem(null, env)).toMatch(/a check without --part is the run that judges them: unset MODWERK_GENERATE_ONLY and run it again\.$/)
    expect(generateOnlyProblem('contract', env)).toMatch(/the contract part is the run that judges them/)
    for (const part of ['sdk', 'sdk:1/2', 'test:1/2']) expect(generateOnlyProblem(part, env)).toBeNull()
    expect(generateOnlyProblem(null, { MODWERK_GENERATE_ONLY: '0' })).toBeNull()
  })

  it.each([[[]], [['--part', 'contract']]])('stops npm run check %j before it takes a slot or runs a step', args => {
    const result = spawnSync(process.execPath, [join(root, 'scripts/check.mjs'), ...args], { cwd: root, encoding: 'utf8',
      env: { ...process.env, npm_execpath: join(tmpdir(), 'no-npm-here.mjs'), MODWERK_GENERATE_ONLY: '1' } })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('unset MODWERK_GENERATE_ONLY and run it again.')
    expect(result.stdout).not.toContain('Starting ')
  })
})

describe('the draft doctor filters', () => {
  const titles = [...readFileSync(join(root, 'scripts/module-doctor.test.mjs'), 'utf8').matchAll(/\)\('(draft doctor [^']*)'/g)].map(match => match[1])
  it('select the three library tests or all six, as Vitest\'s -t reads them', () => {
    expect(titles.filter(title => new RegExp(DRAFT_DOCTOR_LIBRARY).test(title))).toHaveLength(3)
    expect(titles.filter(title => new RegExp(DRAFT_DOCTOR_ALL).test(title))).toHaveLength(6)
    expect(draftDoctorFilter({ doctor: true, doctorTooling: true })).toBe(DRAFT_DOCTOR_ALL)
    expect(draftDoctorFilter({ doctor: true, doctorTooling: false })).toBe(DRAFT_DOCTOR_LIBRARY)
    expect(draftDoctorFilter({ doctor: false, doctorTooling: false })).toBeNull()
  })
})

describe('the work a step counted', () => {
  const counts = { folders: 180, octatrack: 77 }, pairs = 77 * 76 / 2
  const judge = (lines, options = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'modwerk-units.'))
    try {
      writeFileSync(join(dir, 'units.jsonl'), lines.map(line => JSON.stringify(line) + '\n').join(''))
      return judgeUnits(readWorkUnits(join(dir, 'units.jsonl')), { scope: 'library', counts, ...options })
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }

  it('takes N per step: module folders, or active Octatrack modules for the pairs', () => {
    expect(stepN('modules:check', counts)).toBe(180)
    for (const step of ['modules:compat', 'module:doctor', 'sdk:check']) expect(stepN(step, counts)).toBe(77)
  })

  it('passes counts within the table, judging each step on its own records', () => {
    const result = judge([{ step: 'modules:check', unit: 'gitSpawns', n: 3 }, { step: 'modules:check', unit: 'judgedFolders', n: 180 },
      { step: 'modules:check', unit: 'scopeShadow', n: 1 }, { step: 'modules:compat', unit: 'pairs', n: pairs }], { judged: ['modules:check', 'modules:compat'] })
    expect(result).toEqual({ problems: [], headroom: [] })
  })

  it('names a broken formula as a Budget line, and a count with no step', () => {
    const { problems } = judge([{ step: 'modules:compat', unit: 'pairs', n: pairs + 1 }, { step: null, unit: 'gitSpawns', n: 1 }], { judged: ['modules:compat'] })
    expect(problems).toEqual([
      'Budget: a count with no step ({"step":null,"unit":"gitSpawns","n":1}): every step the check starts sets MODWERK_WORK_STEP; see docs/CHECKS.md',
      'Budget: modules:compat: 2927 pairs, exactly 2926 allowed (N * (N - 1) / 2); see docs/CHECKS.md',
    ])
  })

  it('names a step that ran and stopped counting', () => {
    expect(judge([], { judged: ['modules:check'] }).problems).toEqual([
      'Budget: modules:check: the step ran and counted no gitSpawns (<= 30); see docs/CHECKS.md',
      'Budget: modules:check: the step ran and counted no judgedFolders (N); see docs/CHECKS.md',
    ])
  })

  it('leaves out red steps, names no step declares, and units their row does not declare', () => {
    const lines = [{ step: 'modules:compat', unit: 'pairs', n: 1 }, { step: 'src/a.test.ts', unit: 'gitSpawns', n: 99 }, { step: 'lint', unit: 'gitSpawns', n: 9 }]
    expect(judge(lines, { judged: ['lint'] })).toEqual({ problems: [], headroom: [] })
  })

  it('works out the units of a test step from the gates its tests started', () => {
    const K = check('test').constants.K
    const runs = n => Array.from({ length: n }, (_, i) => ({ step: 'test', unit: i % 2 ? 'pairs' : 'judgedFolders', n: i % 2 ? pairs : 180 }))
    // A gate run on a draft or a fixture is no library-wide run.
    const small = [{ step: 'test', unit: 'judgedFolders', n: 1 }, { step: 'test', unit: 'pairs', n: 77 }]
    expect(judge([...runs(K), ...small], { judged: ['test'] }).problems).toEqual([])
    expect(judge(runs(K + 1), { judged: ['test'] }).problems).toEqual(['Budget: test: ' + (K + 1) + ' gateRunsInTests, at most ' + K + ' allowed (<= K); see docs/CHECKS.md'])
    const quadratic = [{ step: 'sdk:check', unit: 'pairs', n: 3 * pairs - 1 }, { step: 'sdk:check', unit: 'pairs', n: 2 }]
    expect(judge(quadratic, { judged: ['sdk:check'] }).problems).toEqual(['Budget: sdk:check: ' + (3 * pairs + 1) + ' pairsInTests, at most ' + 3 * pairs + ' allowed (<= 3 * N * (N - 1) / 2); see docs/CHECKS.md'])
  })

  it('bounds the sleeves rendered by the sleeves that may change, and says when that number is missing', () => {
    const renders = n => [{ step: 'build:bundle', unit: 'sleeveRenders', n }]
    expect(judge(renders(2), { judged: ['build:bundle'], changedSleeves: 3 }).problems).toEqual([])
    expect(judge(renders(4), { judged: ['build:bundle'], changedSleeves: 3 }).problems).toEqual(['Budget: build:bundle: 4 sleeveRenders, at most 3 allowed (<= changedSleeves); see docs/CHECKS.md'])
    expect(judge(renders(0), { judged: ['build:bundle'] }).problems).toEqual(['Budget: build:bundle: cannot work out the allowed count: changedSleeves has no value (<= changedSleeves); see docs/CHECKS.md'])
  })

  it('prints headroom when a count reaches 70 % of a fixed cap', () => {
    const result = judge([{ step: 'modules:check', unit: 'gitSpawns', n: 25 }, { step: 'modules:check', unit: 'judgedFolders', n: 180 }], { judged: ['modules:check'] })
    expect(result).toEqual({ problems: [], headroom: ['Headroom: modules:check counted 25 gitSpawns of at most 30 (83 %); see docs/CHECKS.md'] })
  })
})
