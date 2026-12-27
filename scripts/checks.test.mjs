// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { touchesBaseSize } from './base-size.mjs'
import { classifyChanges } from './change-scope.mjs'
import { CONSERVATIVE, parsePolicy, policy } from './check-policy.mjs'
import { CHECKS, DRAFT_DOCTOR_STEP, ENTRY_MEMORY_MB, ENTRY_POINTS, GATE_INPUTS, MAIN_ONLY, QUADRATIC_WAIVED, VERDICT_FILES, check, checksCovering, covered, measuredText, runSteps } from './checks.mjs'
import { runNeed, stepMb } from './machine-slots.mjs'
import { planPrChecks, plannedSteps } from './pr-check-plan.mjs'
import { gateEdits } from './pr-ready.mjs'
import { evaluate, parseFormula } from './work-units.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = path => readFileSync(resolve(root, path), 'utf8')
const scripts = JSON.parse(read('package.json')).scripts
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean)
const ids = CHECKS.map(row => row.id)
const CLASSES = ['pr', 'owed', 'release', 'library', 'report'], SCALING = ['1', 'changed', 'N', 'N^2'], SCOPES = ['library', 'changed']
// Steps of scripts/check.mjs that are a function call there, not an npm script, each with the call that stands for it.
const IN_PROCESS = { 'base:size': 'checkBaseSize(', 'base:bound': 'checkBaseBound(', 'base:sources': 'checkBaseSources(', 'changelog:modules': 'checkModuleChangelogs(',
  'changelog:app': 'checkChangelog(', docs: 'checkDocs(', 'module-scope': 'moduleScopeProblems(', 'selection-shadow': 'selectionShadow(' }
/** How a count grows when the library doubles twice, with one changed module: 1, N or N^2. */
function growth(expression, constants) {
  const at = N => evaluate(expression, { N, changed: 1, referrers: 2, changedSleeves: 1, ...constants })
  const ratio = at(400) / at(100)
  return ratio < 1.5 ? '1' : ratio < 6 ? 'N' : 'N^2'
}
const order = value => SCALING.indexOf(value === 'changed' ? '1' : value)

// How the twin test reads a workflow. A path counts from the repository root, written plainly or after the workspace
// ($GITHUB_WORKSPACE/, "$GITHUB_WORKSPACE"/, ${{ github.workspace }}/; any variable counts there).
const WORKSPACE = String.raw`(?:\$\w+|\$\{\w+\}|\$\{\{\s*github\.workspace\s*\}\})"?/`
const START = String.raw`(?:^|[;&|(]|\b(?:then|do|else)\b)[ \t]*`
// A script runs through node, bash, sh or python (flags may come first), or by its path: ./scripts/x anywhere, a workspace
// path where a command starts. A workspace path elsewhere is data (source=$GITHUB_WORKSPACE/sdk/x) and not read at all.
const SCRIPT = new RegExp(String.raw`(?:\b(?:node|bash|sh|python3?)\s+(?:-[\w-]+\s+)*"?(?:${WORKSPACE})?|${START}"?${WORKSPACE}|(?<![\w/$.-])\.\/)((?:scripts|sdk)\/[\w./-]+)`, 'gm')
const NAMED = /(?<![\w/$.-])(?:\.\/)?((?:scripts|sdk)\/[\w./-]+)/g
const CD = new RegExp(String.raw`${START}(?:cd|pushd)[ \t]+([^\s;&|)]+)`, 'gm')
/** The commands the run steps of a workflow start, and what the patterns cannot read: a path that is no command, and a step
 * that leaves the repository root (cd, working-directory), after which no path is read from the root. */
function workflowCommands(file, text) {
  const workflow = parse(text), commands = [], unread = []
  for (const [job, { steps = [], defaults }] of Object.entries(workflow.jobs)) for (const step of steps) {
    if (typeof step.run !== 'string') continue
    const where = file + ' job ' + job
    for (const folder of [workflow.defaults?.run?.['working-directory'], defaults?.run?.['working-directory'], step['working-directory']]) if (folder !== undefined) unread.push(where + ' runs in ' + folder)
    for (const [, folder] of step.run.matchAll(CD)) unread.push(where + ' changes to ' + folder)
    const scripts = [...step.run.matchAll(SCRIPT)].map(match => match[1])
    for (const [, path] of step.run.matchAll(NAMED)) if (!scripts.includes(path)) unread.push(where + ' names ' + path)
    commands.push(
      ...[...step.run.matchAll(/\bnpm run ([\w:-]+)/g)].map(match => ({ job, kind: 'npm', name: match[1] })),
      ...scripts.map(name => ({ job, kind: 'script', name })),
      ...[...step.run.matchAll(/\bnpx\s+(?:-[\w-]+\s+)*([\w@./:-]+)/g)].map(match => ({ job, kind: 'npx', name: 'npx ' + match[1] })),
    )
  }
  return { commands, unread }
}
// Main's commands need a twin on pull requests: a row of class pr or owed, or a row whose twinOf names one.
const onPulls = row => !!row && (['pr', 'owed'].includes(row.class) || !!row.twinOf && ['pr', 'owed'].includes(check(row.twinOf)?.class))
/** Whether rows know a command (`known`), and whether one that runs on pull requests does (`twinned`). A script or an npx
 * program is known by a row's `commands`. */
function commandRows(rows) {
  const commandsOf = list => new Set(list.flatMap(row => row.commands ?? []))
  const anyRow = commandsOf(rows), pullRows = commandsOf(rows.filter(onPulls)), rowIds = rows.map(row => row.id)
  return {
    known: ({ kind, name }) => kind === 'npm' ? rowIds.includes(name) || ENTRY_POINTS.includes(name) : anyRow.has(name),
    twinned: ({ kind, name }) => kind === 'npm' ? onPulls(rows.find(row => row.id === name)) || ENTRY_POINTS.includes(name) : pullRows.has(name),
  }
}

describe('the table of checks', () => {
  it('holds well-formed rows', () => {
    expect(new Set(ids).size).toBe(ids.length)
    for (const row of CHECKS) {
      expect(Object.keys(row).filter(key => !['id', 'class', 'covers', 'scaling', 'units', 'perUnit', 'memoryMb', 'memoryPerWorkerMb', 'memoryPerJob', 'twinOf', 'gateTest', 'constants', 'commands'].includes(key)), row.id + ' holds unknown fields').toEqual([])
      expect(row.id, 'id').toMatch(/^[a-z][a-z0-9:-]*$/)
      expect(CLASSES, row.id + ' class').toContain(row.class)
      expect(Array.isArray(row.covers) && row.covers.length > 0 && row.covers.every(glob => typeof glob === 'string' && /^!?[\w.*/-]+$/.test(glob)), row.id + ' covers').toBe(true)
      expect(row.covers[0].startsWith('!'), row.id + ' covers start with a path it takes').toBe(false)
      expect(Object.keys(row.scaling).sort(), row.id + ' scaling').toEqual(['changed', 'library'])
      for (const scope of SCOPES) expect(SCALING, row.id + ' scaling.' + scope).toContain(row.scaling[scope])
      // Judging fewer modules never costs more.
      expect(order(row.scaling.changed), row.id + ' grows faster when it judges less').toBeLessThanOrEqual(order(row.scaling.library))
      const constants = Object.fromEntries(Object.keys(row.constants ?? {}).map(name => [name, 5]))
      for (const [unit, formulas] of Object.entries(row.units ?? {})) {
        expect(unit, row.id + ' unit name').toMatch(/^[a-z][A-Za-z]*$/)
        expect(Object.keys(formulas).sort(), row.id + '.' + unit).toEqual(['changed', 'library'])
        for (const scope of SCOPES) {
          const { expression } = parseFormula(formulas[scope])
          expect(Number.isFinite(evaluate(expression, { N: 80, changed: 1, referrers: 2, changedSleeves: 1, ...constants })), row.id + '.' + unit + '.' + scope + ' evaluates').toBe(true)
          // A count never grows faster than the row says the step does.
          expect(order(growth(expression, constants)), row.id + '.' + unit + '.' + scope + ' grows faster than scaling.' + scope + ' declares').toBeLessThanOrEqual(order(row.scaling[scope]))
        }
      }
      for (const [unit, price] of Object.entries(row.perUnit ?? {})) {
        expect(Object.keys(row.units ?? {}), row.id + ' prices a unit it does not count').toContain(unit)
        expect(price.cpuMs, row.id + '.' + unit + ' cpuMs').toBeGreaterThan(0)
        for (const cap of typeof price.capCpuMs === 'number' ? [price.capCpuMs] : [price.capCpuMs.local, price.capCpuMs.ci]) expect(cap, row.id + '.' + unit + ' cap').toBeGreaterThanOrEqual(price.cpuMs)
      }
      if (row.memoryMb !== undefined) expect(Number.isInteger(row.memoryMb) && row.memoryMb > 0, row.id + ' memoryMb').toBe(true)
      if (row.memoryPerWorkerMb !== undefined) expect(Number.isInteger(row.memoryPerWorkerMb) && row.memoryPerWorkerMb > 0, row.id + ' memoryPerWorkerMb').toBe(true)
      if (row.memoryPerJob !== undefined) expect(row.memoryPerJob, row.id + ' memoryPerJob names the rule that prices a job').toBe('sdkJobReserve')
      if (row.twinOf !== undefined) { expect(ids, row.id + ' twinOf').toContain(row.twinOf); expect(row.twinOf).not.toBe(row.id) }
      if (row.gateTest !== undefined) expect(existsSync(resolve(root, row.gateTest)), row.id + ' gateTest ' + row.gateTest).toBe(true)
      // A script by its path from the repository root, or a package's program as `npx <program>`.
      for (const command of row.commands ?? []) expect(command.startsWith('npx ') ? /^npx [\w@./:-]+$/.test(command) : existsSync(resolve(root, command)), row.id + ' command ' + command).toBe(true)
    }
    expect(check('modules:check').units.gitSpawns).toEqual({ library: '<= 30', changed: '<= 30' })
    expect(check('no-such-step')).toBeUndefined()
  })

  it('has a row for every step the entry point runs', () => {
    const source = read('scripts/check.mjs')
    const started = [...new Set([...source.matchAll(/\brun\('([a-z:-]+)'/g)].map(match => match[1]))]
    expect(started.length).toBeGreaterThan(12)
    for (const name of started) expect(ids, 'scripts/check.mjs runs ' + name + ': give it a row in scripts/checks.mjs').toContain(name)
    for (const [id, call] of Object.entries(IN_PROCESS)) { expect(ids).toContain(id); expect(source, id).toContain(call) }
    // Every other row is an npm script, a job of module-pr.yml or a gate test.
    const jobs = parse(read('.github/workflows/module-pr.yml')).jobs
    for (const row of CHECKS) {
      if (IN_PROCESS[row.id]) continue
      if (row.id.startsWith('ci:')) expect(Object.keys(jobs), row.id).toContain(row.id.slice(3))
      else if (row.gateTest) expect(row.id.startsWith('test:') && row.twinOf === 'test', row.id).toBe(true)
      else expect(Object.keys(scripts), row.id + ' is not an npm script').toContain(row.id)
    }
  })

  it('declares memory for every step the entry point starts, as an upper bound of what was measured', () => {
    const source = read('scripts/check.mjs'), measured = JSON.parse(read('scripts/check-measured.json'))
    const started = [...new Set([...source.matchAll(/\brun\('([a-z:-]+)'/g)].map(match => match[1]))]
    for (const name of started) expect(stepMb(name, { workers: 2, jobs: 2 }), 'scripts/check.mjs starts ' + name + ': give its row memoryMb in scripts/checks.mjs').toBeGreaterThan(0)
    // Steps that run inside the entry process declare none: ENTRY_MEMORY_MB covers them.
    for (const id of Object.keys(IN_PROCESS).filter(id => id !== 'selection-shadow')) expect(check(id).memoryMb, id).toBeUndefined()
    // The phase-1 peaks (scripts/check-measured.json, mb) plus 25 %, rounded up to 100 MB; Vitest and the SDK at 2 workers and jobs.
    for (const [id, mb] of Object.entries({ lint: 1700, typecheck: 2400, 'build:bundle': 1800, 'licenses:check': 600, test: 3200, 'sdk:check': 2148 })) expect(stepMb(id, { workers: 2, jobs: 2 }), id).toBe(mb)
    for (const [id, row] of Object.entries(measured)) if (typeof row.mb === 'number' && check(id).memoryMb !== undefined) expect(Math.ceil(row.mb * 1.25 / 100) * 100, id).toBeLessThanOrEqual(stepMb(id, { workers: 2, jobs: 2 }))
    expect(ENTRY_MEMORY_MB).toBe(200)
  })

  it('lists the steps a run starts and the memory they need, for a site contract part, a whole module check and a build', () => {
    const lists = JSON.parse(read('scripts/pr-file-lists.json')).main
    const scope = files => ({ ...classifyChanges(files.map(path => ({ path, before: null, after: '', regular: true }))), files, base: files.some(touchesBaseSize) })
    const site = runSteps(planPrChecks(scope(lists['2794'])), { part: 'contract', base: 'B' }), whole = runSteps(planPrChecks(scope(lists['2806'])), { base: 'B' })
    const build = runSteps(planPrChecks(null), { build: true })
    expect(site).toEqual({ serial: ['prepare', 'licenses:check', 'licenses:generate', 'machines:generate', 'modules:generate', 'board'], lanes: [['lint'], ['typecheck', 'build:bundle'], ['test']] })
    expect(whole).toEqual({ serial: ['prepare', 'licenses:check', 'machines:check', 'modules:check', 'elekloader:check', 'modules:compat', 'licenses:generate', 'machines:generate', 'modules:generate', 'board', DRAFT_DOCTOR_STEP],
      lanes: [['typecheck', 'build:bundle'], ['test', 'sdk:check']] })
    expect(build).toEqual({ serial: ['prepare', 'licenses:generate', 'machines:generate', 'modules:generate'], lanes: [['typecheck', 'build:bundle']] })
    // [workers and jobs, in series, in parallel] in MB, the entry process included.
    const table = { site: [[1, 2600, 6200], [2, 3400, 7500], [4, 6000, 10100]], whole: [[1, 2600, 4500], [2, 3400, 5800], [4, 6000, 8400]], build: [[1, 2600, 2600], [2, 2600, 2600], [4, 2600, 2600]] }
    for (const [name, steps] of Object.entries({ site, whole, build })) for (const [n, series, parallel] of table[name]) {
      expect([runNeed(steps, { workers: n, jobs: n }), runNeed(steps, { workers: n, jobs: n, parallel: true })], name + ' at ' + n).toEqual([series, parallel])
    }
    // A finished step leaves the need; the draft doctor is a test on one worker until the end.
    expect(runNeed(whole, { workers: 4, jobs: 4, done: new Set(['test']) })).toBe(ENTRY_MEMORY_MB + stepMb('sdk:check', { jobs: 4 }))
    expect(runNeed(whole, { workers: 4, jobs: 4, done: new Set(['test', 'sdk:check', 'typecheck', 'build:bundle']) })).toBe(ENTRY_MEMORY_MB + stepMb('test', { workers: 1 }))
    // The SDK's jobs are priced by the rule: the heaviest of those given, or 1 GiB each for jobs nothing is known of.
    expect(stepMb('sdk:check', { jobs: 2, jobBytes: [512 * 1024 ** 2, 1024 ** 3, 512 * 1024 ** 2] })).toBe(100 + 1024 + 512)
    // Suite parts and the documentation path run one suite.
    expect(runSteps(planPrChecks(null), { part: 'sdk:1/2' }).lanes).toEqual([['sdk:check']])
    expect(runSteps(planPrChecks(null), { part: 'test:2/2' }).lanes).toEqual([['test']])
    expect(runSteps(planPrChecks(scope(['docs/CHECKS.md'])), { base: 'B' })).toMatchObject({ lanes: [] })
  })

  it('reads the commands of a run step, and refuses what it cannot read', () => {
    const step = (run, more = {}) => workflowCommands('w.yml', JSON.stringify({ jobs: { j: { steps: [{ run, ...more }] } } }))
    const names = run => { const { commands, unread } = step(run); return [commands.map(command => command.kind === 'npx' ? command.name : command.kind + ' ' + command.name), unread] }
    expect(names('python3 -B scripts/a.py')).toEqual([['script scripts/a.py'], []])
    expect(names('./scripts/b.sh')).toEqual([['script scripts/b.sh'], []])
    expect(names('node --flag scripts/c.mjs sdk/d.json')).toEqual([['script scripts/c.mjs'], ['w.yml job j names sdk/d.json']])
    // A path after the workspace is a command where a command starts, and data anywhere else.
    expect(names('bash "$GITHUB_WORKSPACE/scripts/e.sh"')).toEqual([['script scripts/e.sh'], []])
    expect(names('node ${{ github.workspace }}/scripts/f.mjs')).toEqual([['script scripts/f.mjs'], []])
    expect(names('npm ci && "$GITHUB_WORKSPACE"/sdk/g.sh --flag')).toEqual([['script sdk/g.sh'], []])
    expect(names('if true; then ${GITHUB_WORKSPACE}/scripts/h.sh; fi')).toEqual([['script scripts/h.sh'], []])
    expect(names('source=$W/sdk/i\ndocker run --mount "type=bind,source=$GITHUB_WORKSPACE/sdk/j,target=/source" image')).toEqual([[], []])
    // After a change of folder no path is read from the repository root.
    expect(names('cd sdk && python3 -m pytest tests/test_k.py')).toEqual([[], ['w.yml job j changes to sdk']])
    expect(names('(cd "$RUNNER_TEMP" && make)')).toEqual([[], ['w.yml job j changes to "$RUNNER_TEMP"']])
    expect(step('python3 -m pytest tests/test_l.py', { 'working-directory': 'sdk' }).unread).toEqual(['w.yml job j runs in sdk'])
    expect(names('npx -y playwright install chromium && npm run lint')).toEqual([['npm lint', 'npx playwright'], []])
    // A row's commands entry makes a script or an npx program known, and twinned when the row runs on pull requests.
    const rows = commandRows([{ id: 'ci:x', class: 'pr', commands: ['npx playwright', 'scripts/m.mjs'] }, { id: 'y', class: 'release', commands: ['scripts/n.mjs'] }])
    for (const [kind, name, known, twinned] of [['npx', 'npx playwright', true, true], ['script', 'scripts/m.mjs', true, true], ['script', 'scripts/n.mjs', true, false], ['npx', 'npx other', false, false], ['npm', 'y', true, false], ['npm', 'check', true, true]]) {
      expect([rows.known({ kind, name }), rows.twinned({ kind, name })], kind + ' ' + name).toEqual([known, twinned])
    }
  })

  // The twin test: what main runs before a deploy must also run on the pull request, or say why it cannot.
  it('has a row, or a reason why only main runs it, for every command of pages.yml and module-pr.yml', () => {
    const { known, twinned } = commandRows(CHECKS)
    const pullRead = workflowCommands('module-pr.yml', read('.github/workflows/module-pr.yml')), mainRead = workflowCommands('pages.yml', read('.github/workflows/pages.yml'))
    const pull = pullRead.commands, main = mainRead.commands
    expect(pull.length).toBeGreaterThan(5)
    expect(main.length).toBeGreaterThan(8)
    // A path the patterns do not read as a command would need neither a row nor a reason: the test refuses it instead.
    expect([...pullRead.unread, ...mainRead.unread], 'run it from the repository root with node, bash, sh or python, or by its path, so this test reads it as a command').toEqual([])
    for (const command of pull) expect(known(command), 'module-pr.yml job ' + command.job + ' runs ' + command.name + ': give it a row (or a row\'s commands entry) in scripts/checks.mjs').toBe(true)
    for (const command of main) expect(twinned(command) || typeof MAIN_ONLY[command.name] === 'string', 'pages.yml job ' + command.job + ' runs ' + command.name
      + ', which no pull request runs: give it a row of class pr in scripts/checks.mjs (or a twinOf one) and plan it, or a reason in MAIN_ONLY').toBe(true)
    // A reason stays only while main still runs the command and no pull request does.
    for (const [name, reason] of Object.entries(MAIN_ONLY)) {
      expect(reason.length, name + ' needs a reason').toBeGreaterThan(30)
      expect(main.map(command => command.name), name + ' is no longer run by pages.yml: remove its reason').toContain(name)
      expect(pull.map(command => command.name), name + ' runs on pull requests now: give it a row instead of a reason').not.toContain(name)
    }
    for (const name of ENTRY_POINTS) expect(scripts[name]).toContain('scripts/check.mjs')
    expect(scripts.build).toContain('scripts/check.mjs')
  })

  it('waives every count that grows with the square of the library, and nothing else', () => {
    const quadratic = CHECKS.flatMap(row => SCOPES.filter(scope => row.scaling[scope] === 'N^2').map(scope => row.id + ' ' + scope))
    expect([...new Set(QUADRATIC_WAIVED.map(item => item.step + ' ' + item.scope))].sort()).toEqual(quadratic.sort())
    for (const item of QUADRATIC_WAIVED) {
      expect(item.until, 'the decision that ends the waiver').toMatch(/^D\d+$/)
      const row = check(item.step)
      if (item.unit !== null) expect(growth(parseFormula(row.units[item.unit][item.scope]).expression, { K: 5 }), item.step + '.' + item.unit).toBe('N^2')
    }
    const keys = QUADRATIC_WAIVED.map(item => item.step + ' ' + item.scope)
    expect([...keys].sort()).toEqual(keys)
    // The list only shrinks (docs/CHECKS.md): a new quadratic count needs the owner, not a new line here.
    expect(QUADRATIC_WAIVED.length).toBeLessThanOrEqual(5)
    // Under "changed" the gates themselves are linear; what stays quadratic there is a suite's own all-pairs tests.
    expect(check('modules:compat').scaling.changed).toBe('N')
    expect(check('modules:check').scaling.changed).toBe('N')
  })

  it('matches paths the way its globs say', () => {
    expect(covered(['sdk/**'], 'sdk/catalog.json')).toBe(true)
    expect(covered(['sdk/*'], 'sdk/octatrack/modules/x.json')).toBe(false)
    expect(covered(['sdk/*/modules/**'], 'sdk/octatrack/modules/euclid/manifest.py')).toBe(true)
    expect(covered(['**/*.md'], 'README.md')).toBe(true)
    expect(covered(['**/*.md'], 'docs/guides/a.md')).toBe(true)
    expect(covered(['**/*.md', '!changelog/*.md'], 'changelog/2026-12-08-checks.md')).toBe(false)
    expect(covered(['**', '!docs/**', 'docs/CHECKS.md'], 'docs/CHECKS.md')).toBe(true)
    expect(covered(['scripts/module**'], 'scripts/module-doctor.mjs')).toBe(true)
    expect(covered(['scripts/module.mjs'], 'scripts/modulexmjs')).toBe(false)
    expect(covered(['public/module-*.json'], 'public/module-a/b.json')).toBe(false)
    expect(checksCovering(['changelog/2026-12-08-checks.md'])).toEqual(expect.arrayContaining(['prepare', 'changelog:app', 'board']))
    expect(checksCovering(['changelog/2026-12-08-checks.md'])).not.toContain('modules:check')
    expect(checksCovering(['sdk/octatrack/modules/euclid/manifest.py'])).toEqual(expect.arrayContaining(['modules:check', 'modules:compat', 'sdk:check', 'ci:octatrack-source']))
    expect(checksCovering(['src/components/Shell.tsx'])).toEqual(expect.arrayContaining(['lint', 'typecheck', 'build:bundle', 'test']))
    expect(checksCovering(['src/components/Shell.tsx'])).not.toContain('modules:compat')
  })

  it('covers every path the planner selects a step for today', () => {
    // The planner (scripts/pr-check-plan.mjs) decides what runs. Until it reads this table, the table must never say less:
    // for each tracked file, a step scripts/check.mjs or module-pr.yml runs for that file alone is a step whose globs hold it.
    // The scope is built as readChangeScope builds it, with the file read as added (before: null), the widest reading of a
    // manifest or catalogue, and as edited (before: ''), which can count as documentation instead.
    const PLANNED = {
      'licenses:check': plan => plan.metadata, 'machines:check': plan => plan.metadata, 'modules:check': plan => plan.metadata, 'changelog:modules': plan => plan.metadata,
      'elekloader:check': plan => plan.native, 'modules:compat': plan => plan.native,
      'base:size': (plan, scope) => !plan.docs && scope.base, 'base:bound': (plan, scope) => !plan.docs && scope.base, 'base:sources': plan => !plan.docs,
      'licenses:generate': plan => plan.metadata || plan.bundle, 'machines:generate': plan => plan.metadata || plan.bundle, 'modules:generate': plan => plan.metadata || plan.bundle,
      'sdk:imports:check': plan => plan.docContracts && !plan.sdk, docs: plan => plan.guides, lint: plan => plan.lint, typecheck: plan => plan.types, 'build:bundle': plan => plan.bundle,
      'sdk:check': plan => plan.sdk, 'module:doctor': plan => plan.doctor, 'test:module-doctor': plan => plan.doctor,
      // module-pr.yml's jobs, on the scope outputs their `if` reads.
      'ci:elemod-source': (plan, scope) => scope.elemod, 'ci:octatrack-source': (plan, scope) => scope.modules, 'ci:core-logger-host': (plan, scope) => scope.logger,
    }
    expect(Object.keys(PLANNED).filter(id => !ids.includes(id))).toEqual([])
    const missed = new Set(), unread = []
    for (const path of tracked) {
      // An empty manifest is no JSON, so the edited reading of a manifest throws; the added one never may.
      const readings = [null, ''].flatMap(before => { try { return [classifyChanges([{ path, before, after: '', regular: true }])] } catch { return [] } })
      if (!readings.length) unread.push(path)
      for (const flags of readings) {
        const scope = { ...flags, base: touchesBaseSize(path), files: [path] }, plan = planPrChecks(scope)
        if (plan.full) continue
        for (const [id, selects] of Object.entries(PLANNED)) if (selects(plan, scope) && !covered(check(id).covers, path)) missed.add(id + ' ' + path)
      }
    }
    expect(unread).toEqual([])
    expect([...missed].slice(0, 20)).toEqual([])
  })
})

describe('the files that decide a verdict', () => {
  const paths = VERDICT_FILES.map(item => item.path)
  // Named by pr-ready's pattern for a script and its test that are not written yet.
  const RESERVED = ['scripts/module-pairs.py', 'sdk/tests/test_module_pairs.py']
  const holds = (flag, path) => VERDICT_FILES.some(item => item[flag] && (item.path.endsWith('/') ? path.startsWith(item.path) : item.path === path))

  it('are listed once each, sorted, and exist', () => {
    expect([...paths].sort()).toEqual(paths)
    expect(new Set(paths).size).toBe(paths.length)
    for (const item of VERDICT_FILES) {
      expect(Object.keys(item).filter(key => !['path', 'full', 'gate'].includes(key))).toEqual([])
      expect(item.full === true || item.gate === true, item.path + ' has a role').toBe(true)
      if (!RESERVED.includes(item.path)) expect(existsSync(resolve(root, item.path)), item.path).toBe(true)
    }
    // One entry per line, so two pull requests that each add a file do not meet on a line.
    for (const path of paths) expect(read('scripts/checks.mjs').split('\n').filter(line => line.includes('path: \'' + path + '\'')), path).toHaveLength(1)
    expect(Array.isArray(GATE_INPUTS) && GATE_INPUTS.every(path => typeof path === 'string')).toBe(true)
    expect([...GATE_INPUTS].sort()).toEqual(GATE_INPUTS)
  })

  it('hold the selection shadow as the one report row: it prints and records, and no plan runs it', () => {
    expect(CHECKS.filter(row => row.class === 'report').map(row => row.id)).toEqual(['selection-shadow'])
    expect(check('selection-shadow')).toMatchObject({ covers: ['**'], scaling: { library: '1', changed: '1' }, memoryMb: 150,
      units: { gitSpawns: { library: '<= 30', changed: '<= 30' }, graphBuilds: { library: '<= 1', changed: '<= 1' } } })
    for (const files of [['package.json'], ['sdk/octatrack/modules/euclid/src/euclid.c']]) expect(plannedSteps(planPrChecks({ files }), { files })).not.toContain('selection-shadow')
  })

  it('name every file the planner plans a full run for as a checker, and only files it plans one for', () => {
    for (const path of ['scripts/check.mjs', 'scripts/pr-ready.mjs', 'scripts/change-scope.mjs', 'scripts/pr-check-plan.mjs', 'scripts/machine-slots.mjs']) expect(holds('full', path), path).toBe(true)
    for (const item of VERDICT_FILES.filter(item => item.full)) expect(planPrChecks({ files: [item.path.endsWith('/') ? item.path + 'x.yml' : item.path] }).full, item.path).toBe(true)
  })

  it('name every file a module pull request may not edit today, plus the files added with this table', () => {
    // scripts/pr-ready.mjs's hand-written pattern before GATE was generated from this list (8 December 2026), kept to compare.
    const LEGACY = /^(?:\.github\/workflows\/|sdk\/machines\/octatrack\/compatibility\.json$|sdk\/tests\/test_(?:module_compat|module_pairs|dsp_source_gates|dsp_register_contract)\.py$|scripts\/(?:modules|module-doctor|module-cpu-price|module-qualification|module-changelogs|perf-audit(?:-analysis)?|check|pr-ready|pr-check-plan|change-scope|machine-folders|author-update-git|pr-triage)\.mjs$|scripts\/(?:module-compat|module-pairs|dsp-source-gates|dsp-register-contract|octatrack-qualify)\.py$)/
    const refusedToday = path => LEGACY.test(path)
    for (const path of tracked) if (refusedToday(path)) expect(holds('gate', path), path + ' is a gate file for scripts/pr-ready.mjs and missing from VERDICT_FILES').toBe(true)
    const added = VERDICT_FILES.filter(item => item.gate && !item.path.endsWith('/') && !refusedToday(item.path)).map(item => item.path)
    // machine-modules.mjs and base-snapshot.mjs judge modules (base-snapshot.mjs since the batched Git reads) and were missing;
    // test_module_compat_scope.py holds the compatibility gate's scope as test_module_compat.py holds its findings.
    expect(added).toEqual(['scripts/aggregate-rows.mjs', 'scripts/base-snapshot.mjs', 'scripts/changed-modules.mjs', 'scripts/check-entry.mjs', 'scripts/check-measured.json', 'scripts/check-policy.json', 'scripts/check-policy.mjs',
      'scripts/checks.mjs', 'scripts/diff-entries.mjs', 'scripts/machine-modules.mjs', 'scripts/owed.mjs', 'scripts/sdk-reach.json', 'scripts/test-selection.mjs', 'scripts/work-units.mjs', 'scripts/work_units.py', 'sdk/tests/test_module_compat_scope.py'])
    // pr-ready's generated pattern refuses exactly what the hand-written one did, and the added files.
    const refused = path => gateEdits(['sdk/octatrack/modules/euclid/manifest.py', path]).includes(path)
    expect(tracked.filter(refused)).toEqual(tracked.filter(path => refusedToday(path) || added.includes(path)))
    for (const path of ['.github/workflows/new.yml', 'scripts/modules.mjs', 'scripts/module-pairs.py']) expect(refused(path), path).toBe(true)
    for (const path of ['scripts/modulesXmjs', 'scripts/modules.mjs.orig', 'scripts/machine-slots.mjs', 'x/scripts/modules.mjs', '.github/workflows']) expect(refused(path), path).toBe(false)
  })
})

describe('measured seconds', () => {
  it('are kept one step per line, sorted, for steps the table knows', () => {
    const text = read('scripts/check-measured.json'), table = JSON.parse(text)
    expect(measuredText(table)).toBe(text)
    expect(Object.keys(table).length).toBeGreaterThan(10)
    for (const [step, seconds] of Object.entries(table)) {
      expect(ids, step + ' is not a row of scripts/checks.mjs').toContain(step)
      expect(Object.keys(seconds)).toEqual(['ci', 'local', 'cpu', 'mb'])
      for (const value of Object.values(seconds)) expect(value === null || typeof value === 'number' && value >= 0, step).toBe(true)
    }
    expect(text.split('\n').filter(line => line.startsWith('  "'))).toHaveLength(Object.keys(table).length)
    expect(measuredText({ b: { ci: 1, local: 2.5, cpu: null, mb: 300 }, a: { ci: null, local: 0.2, cpu: 0.3 } })).toBe('{\n  "a": { "ci": null, "local": 0.2, "cpu": 0.3, "mb": null },\n  "b": { "ci": 1, "local": 2.5, "cpu": null, "mb": 300 }\n}\n')
  })
})

describe('the policy', () => {
  it('ships with switches this file knows', () => {
    expect(Object.keys(policy()).sort()).toEqual(Object.keys(CONSERVATIVE).sort())
    expect(parsePolicy(JSON.parse(read('scripts/check-policy.json')))).toEqual(policy())
    expect(parsePolicy({ scope: 'changed', draftOwed: true, hostTestCap: 'fail', sleevePrice: 'fail', budget: 'fail', selectionShadow: 'report', sessions: 'shared' })).toEqual({ scope: 'changed', draftOwed: true, hostTestCap: 'fail', sleevePrice: 'fail', budget: 'fail', selectionShadow: 'report', sessions: 'shared' })
    expect(Object.isFrozen(policy())).toBe(true)
  })

  it('ships every switch at its conservative value', () => {
    // Flipping a switch is the owner's decision: the pull request that flips it changes this line together with the JSON.
    expect(policy()).toEqual(CONSERVATIVE)
    expect(CONSERVATIVE).toEqual({ scope: 'library', draftOwed: false, hostTestCap: 'report', sleevePrice: 'report', budget: 'report', selectionShadow: 'off', sessions: 'slots' })
  })

  it.each([
    ['an unknown key', { ...CONSERVATIVE, scopes: 'changed' }, /unknown key "scopes"/],
    ['a missing key', { scope: 'library', draftOwed: false }, /missing hostTestCap/],
    ['a missing price switch', { scope: 'library', draftOwed: false, hostTestCap: 'report' }, /missing sleevePrice\. Set it to "report"/],
    ['an unknown scope', { ...CONSERVATIVE, scope: 'module' }, /scope is "module"; it takes "library" or "changed"/],
    ['a string for a switch', { ...CONSERVATIVE, draftOwed: 'true' }, /draftOwed is "true"/],
    ['an unknown cap', { ...CONSERVATIVE, hostTestCap: 'off' }, /hostTestCap is "off"/],
    ['an unknown price switch', { ...CONSERVATIVE, sleevePrice: 'warn' }, /sleevePrice is "warn"; it takes "report" or "fail"/],
    ['a missing budget switch', { scope: 'library', draftOwed: false, hostTestCap: 'report', sleevePrice: 'report' }, /missing budget\. Set it to "report"/],
    ['an unknown budget switch', { ...CONSERVATIVE, budget: 'warn' }, /budget is "warn"; it takes "report" or "fail"/],
    ['a missing selection shadow switch', { scope: 'library', draftOwed: false, hostTestCap: 'report', sleevePrice: 'report', budget: 'report' }, /missing selectionShadow\. Set it to "off"/],
    // The narrowing values come with the pull request that flips a decision (D2, D3, D9), not before.
    ...['direct', 'reach', 'own', 'on'].map(value => ['the selection value ' + value, { ...CONSERVATIVE, selectionShadow: value }, new RegExp('selectionShadow is "' + value + '"; it takes "off" or "report"')]),
    ['a missing sessions switch', { scope: 'library', draftOwed: false, hostTestCap: 'report', sleevePrice: 'report', budget: 'report', selectionShadow: 'off' }, /missing sessions\. Set it to "slots"/],
    ...['memory', 'leases', true].map(value => ['the sessions value ' + value, { ...CONSERVATIVE, sessions: value }, new RegExp('sessions is ' + JSON.stringify(JSON.stringify(value)).slice(1, -1) + '; it takes "slots" or "shared"')]),
    ['a list', [], /expected an object/],
    ['nothing', null, /expected an object/],
  ])('refuses %s', (_, value, message) => {
    expect(() => parsePolicy(value)).toThrow(message)
  })

  it('reads the policy of the checkout it is asked about, and fails without one', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'modwerk-policy-'))
    try {
      expect(() => policy(scratch)).toThrow(/cannot read it/)
      mkdirSync(join(scratch, 'scripts'))
      writeFileSync(join(scratch, 'scripts/check-policy.json'), JSON.stringify({ ...CONSERVATIVE, scope: 'changed' }))
      expect(policy(scratch).scope).toBe('changed')
      const broken = mkdtempSync(join(tmpdir(), 'modwerk-policy-'))
      mkdirSync(join(broken, 'scripts'))
      writeFileSync(join(broken, 'scripts/check-policy.json'), '{ "scope": ')
      expect(() => policy(broken)).toThrow(/not JSON/)
      rmSync(broken, { recursive: true, force: true })
    } finally { rmSync(scratch, { recursive: true, force: true }) }
  })
})
