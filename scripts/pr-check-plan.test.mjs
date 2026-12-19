import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { touchesBaseSize } from './base-size.mjs'
import { classifyChanges, readChangeScope } from './change-scope.mjs'
import { CHECKS, GATE_INPUTS, VERDICT_FILES, covered } from './checks.mjs'
import { UNCONDITIONAL, affectedTests, areaRule, emptyPlanProblem, filesForShard, planPrChecks, plannedSteps } from './pr-check-plan.mjs'
import { gateEdits } from './pr-ready.mjs'

function plan(...files) {
  const changes = files.map(path => ({ path, before: '', after: '' }))
  return planPrChecks({ ...classifyChanges(changes), files })
}

it('runs a site bundle and inline tests for a stylesheet with its release note', () => {
  expect(plan('src/navigation.css', 'changelog/2026-11-19-navigation.md')).toMatchObject({
    full: false, parts: [], inline: true, bundle: true, types: false, lint: false, metadata: false, sdk: false, doctor: false,
  })
})

it.each([
  ['src/community/AccountMenu.tsx', true, true, true, false],
  ['server/account-confirmation.ts', false, true, true, false],
  ['migrations/0101_message_read_cursor.sql', false, false, false, false],
  ['desktop/src/main.mjs', false, false, true, false],
  ['scripts/agent-board.mjs', false, false, true, false],
  ['scripts/module-pages.ts', true, true, true, false],
  ['sdk/octatrack/modules/demo/src/demo.c', false, false, false, true],
  ['server/module-update-catchup-content.json', false, true, false, false],
  ['public/zoom-effects/demo/1.0.0/Demo.ZDL', true, true, false, true],
  ['public/favicon.svg', true, false, false, false],
  ['src/engine/rom-package.ts', true, true, true, true],
  ['scripts/changelog.test.mjs', false, false, true, false],
])('selects the checks for %s', (file, bundle, types, lint, sdk) => {
  expect(plan(file)).toMatchObject({ full: false, bundle, types, lint, sdk, lintFiles: lint ? [file] : [] })
})

it('combines the checks for mixed changes and keeps module checks on code changes', () => {
  expect(plan('src/navigation.css', 'server/accounts.ts', 'docs/ADD_A_MODULE.md')).toMatchObject({
    bundle: true, types: true, lint: true, docContracts: true, metadata: true, parts: ['test:1/2', 'test:2/2'],
  })
  expect(plan('sdk/octatrack/modules/demo/src/demo.c', 'src/components/Card.tsx')).toMatchObject({
    doctor: true, metadata: true, sdk: true, parts: ['test:1/2', 'test:2/2', 'sdk'],
  })
  expect(plan('scripts/module-doctor.test.mjs').doctor).toBe(true)
  expect(plan('README.md')).toMatchObject({ docs: true, parts: [], metadata: true })
  expect(plan('changelog/2026-11-19-entry.md')).toMatchObject({ docs: false, metadata: false, parts: [] })
})

it.each([[], ['unclassified/input.toml'], ['package-lock.json'], ['vitest.config.ts'], ['.github/workflows/module-pr.yml'], ['scripts/pr-check-plan.mjs']])('uses all suites for shared inputs or an unavailable scope (%s)', (...files) => {
  expect(plan(...files)).toMatchObject({ full: true, sdk: true, types: true, lint: true, bundle: true, metadata: true, parts: ['test:1/2', 'test:2/2', 'sdk'] })
})

it('protects the selector in module PRs', () => {
  expect(gateEdits(['sdk/octatrack/modules/demo/src/demo.c', 'scripts/pr-check-plan.mjs'])).toEqual(['scripts/pr-check-plan.mjs'])
})

it('reads staged and unstaged changes locally, detects renames, and compares only committed trees in CI', () => {
  const root = mkdtempSync(join(tmpdir(), 'modwerk-plan-'))
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe', encoding: 'utf8' }).trim()
  const scope = (head = null) => readChangeScope({ root, base: 'HEAD', head, includeFiles: true })
  try {
    git('init')
    git('config', 'user.name', 'Test')
    git('config', 'user.email', 'test@example.org')
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'src/nav.css'), 'a{}')
    git('add', '.')
    git('commit', '-m', 'base')
    writeFileSync(join(root, 'src/nav.css'), 'b{}')
    git('add', 'src/nav.css')
    writeFileSync(join(root, 'src/new.ts'), 'export const x = 1')
    expect(scope()).toMatchObject({ files: ['src/nav.css', 'src/new.ts'], wide: false })
    expect(scope('HEAD').files).toEqual([])
    renameSync(join(root, 'src/nav.css'), join(root, 'src/new.css'))
    expect(planPrChecks(scope()).full).toBe(true)
    git('add', '.')
    git('commit', '-m', 'rename')
    expect(readChangeScope({ root, base: 'HEAD~1', head: 'HEAD', includeFiles: true }).wide).toBe(true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('selects a transitive importer, a raw stylesheet reader and a changed test in a scratch project', async () => {
  const root = mkdtempSync(join(tmpdir(), 'modwerk-related-'))
  try {
    execFileSync('git', ['init'], { cwd: root, stdio: 'pipe' })
    mkdirSync(join(root, 'src'))
    for (const [name, source] of Object.entries({
      'nav.css': 'a {}', 'model.ts': 'export const a = 1', 'bridge.ts': "export { a } from './model'",
      'reader.test.ts': "new URL('./nav.css', import.meta.url)", 'model.test.ts': "import './bridge'",
      'new.test.ts': '', 'other.test.ts': '',
    })) writeFileSync(join(root, 'src', name), source)
    const files = ['src/model.ts', 'src/nav.css', 'src/new.test.ts']
    expect(await affectedTests(root, { files }, plan(...files))).toEqual(['src/model.test.ts', 'src/new.test.ts', 'src/reader.test.ts'])
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 20_000)

it('assigns each affected test to one CI job, including a single-file selection', () => {
  expect(filesForShard(['a'], 'test:1/2')).toEqual(['a'])
  expect(filesForShard(['a'], 'test:2/2')).toEqual([])
  expect(filesForShard(['a', 'b', 'c'], 'test:1/2')).toEqual(['a', 'c'])
  expect(filesForShard(['a', 'b', 'c'], 'test:2/2')).toEqual(['b'])
})

it('starts the workflow’s scope command as a fresh Node process', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const workflow = readFileSync(join(root, '.github/workflows/module-pr.yml'), 'utf8')
  const command = workflow.match(/run: node (scripts\/[\w.-]+) --sdk-shards 2 --base "\$OCTAMOD_PR_BASE" --head HEAD >> "\$GITHUB_OUTPUT"/)
  expect(command).toBeTruthy()
  // The base is the merge commit's parent, which the two-commit checkout holds; the event's base.sha may not be in it.
  expect(workflow).toMatch(/- id: scope\n {8}env:\n(?: {10}#.*\n)* {10}OCTAMOD_PR_BASE: HEAD\^1\n/)
  // Every later check compares against the same parent: none takes the event's base.sha.
  expect(workflow).not.toMatch(/pull_request\.base\.sha \}\}\n/)
  expect(workflow.match(/--base "\$\(git rev-parse HEAD\^1\)"/g)).toHaveLength(3)
  const output = execFileSync(process.execPath, [command[1], '--base', 'HEAD', '--head', 'HEAD'], { cwd: root, encoding: 'utf8' })
  expect(output.trim().split('\n')).toEqual([
    'parts=["test:1/2","test:2/2","sdk"]', 'modules=false', 'windows=false', 'elemod=false', 'logger=false',
  ])
})

// The paths each recorded pull request changed (phase 1 of the checks work, 3-8 Dec 2026): 135 into main and #2752 into the base.
const recorded = JSON.parse(readFileSync(new URL('./pr-file-lists.json', import.meta.url), 'utf8'))
const lists = { ...recorded.main, ...recorded.base }
/** The scope of a path list read as added files: a manifest or catalogue then counts as code, the widest reading. */
const listScope = files => ({ ...classifyChanges(files.map(path => ({ path, before: null, after: '', regular: true }))), files, base: files.some(touchesBaseSize) })

it('holds the 136 recorded path lists', () => {
  expect(Object.keys(recorded.main)).toHaveLength(135)
  expect(Object.keys(recorded.base)).toEqual(['2752'])
  for (const files of Object.values(lists)) expect(files.length > 0 && files.every(path => typeof path === 'string' && !path.startsWith('/'))).toBe(true)
})

it('runs the module gates for a file they import that no area sends there', () => {
  expect(GATE_INPUTS).toContain('src/release/author-updates.ts')
  for (const path of GATE_INPUTS) expect(plan(path), path).toMatchObject({ full: false, metadata: true, licenses: true })
  // The same areas without the gate input: no gate.
  expect(plan('src/release/release-notes.ts').metadata).toBe(false)
})

it('plans every check for each file the table of checks names as the checker, and no other gate file', () => {
  for (const item of VERDICT_FILES) {
    const path = item.path.endsWith('/') ? item.path + 'x.yml' : item.path
    expect(plan(path).full, path).toBe(!!item.full)
  }
})

it('gives the two device tools the tooling area, and keeps the sleeve cache full until the owner moves it', () => {
  for (const path of ['scripts/device.mjs', 'scripts/test-procedure.mjs']) expect(plan(path)).toMatchObject({ full: false, areas: ['tooling'], native: true, sdk: true })
  for (const path of ['scripts/sleeve-cache.mjs', 'scripts/sleeve-cache.d.mts']) expect(areaRule(path)).toBe('full')
  expect(areaRule('scripts/brand-new-tool.mjs')).toBeNull()
  expect(plan('scripts/brand-new-tool.mjs').full).toBe(true)
})

it('plans the licence check for the #2132 file list and for a new backend dependency, not for a stylesheet', () => {
  // #2132 made a repository tool import a pipeline file: main's licenses:check went red, the pull request had not run it.
  const files = ['changelog/2026-11-24-diagnostics-stability-per-base.md', 'scripts/diagnostics-pull.mjs', 'scripts/diagnostics-pull.test.mjs']
  const scope = listScope(files), planned = planPrChecks(scope)
  expect(planned).toMatchObject({ metadata: false, licenses: true })
  expect(plannedSteps(planned, scope)).toContain('licenses:check')
  for (const path of ['src/community/member-hash.ts', 'server/accounts.ts', 'worker.ts', 'scripts/new-tool.py']) expect(plan(path).licenses, path).toBe(true)
  for (const path of ['src/navigation.css', 'changelog/2026-12-08-x.md', 'public/favicon.svg']) expect(plan(path).licenses, path).toBe(false)
})

it('adds a gate test to the plan whenever its paths change, and runs the stamp check\'s twins for its inputs', () => {
  expect(plan('src/catalog/modules.ts').gateTests).toEqual(expect.arrayContaining(['src/catalog/module-publication.test.ts', 'scripts/gate-closure.test.mjs', 'scripts/module-pages.test.mjs']))
  expect(plan('src/navigation.css').gateTests).toEqual([])
  for (const path of ['scripts/build-utility-packages.py', 'src/engine/assets/module-build.json', 'scripts/release-approval.mjs']) {
    expect(plan(path).gateTests, path).toEqual(expect.arrayContaining(['scripts/module-source.test.mjs', 'scripts/utility-releases.test.mjs']))
  }
  expect(plan('package.json').gateTests).toEqual(CHECKS.filter(row => row.gateTest).map(row => row.gateTest).sort())
})

it('selects a gate test whatever the import graph says', async () => {
  const root = mkdtempSync(join(tmpdir(), 'modwerk-gate-test-'))
  try {
    execFileSync('git', ['init'], { cwd: root, stdio: 'pipe' })
    mkdirSync(join(root, 'scripts')); mkdirSync(join(root, 'sdk'))
    // Neither test imports or names the changed file.
    writeFileSync(join(root, 'scripts/module-source.test.mjs'), '')
    writeFileSync(join(root, 'scripts/other.test.mjs'), '')
    writeFileSync(join(root, 'sdk/notes.txt'), 'a')
    const files = ['sdk/notes.txt'], scope = { files }
    expect(await affectedTests(root, scope, { ...planPrChecks(scope), areas: [] })).toEqual(['scripts/module-source.test.mjs'])
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 20_000)

it('runs the draft doctor tests that scaffold a draft when the doctor, the scaffold or a template changes, and in full plans', () => {
  for (const path of ['sdk/templates/coldfire/main.c', 'scripts/module-doctor.mjs', 'scripts/module-doctor.test.mjs']) expect(plan(path).doctorTooling, path).toBe(true)
  for (const path of ['sdk/octatrack/modules/demo/src/demo.c', 'src/catalog/modules.ts']) expect(plan(path), path).toMatchObject({ doctor: true, doctorTooling: false })
  expect(plan('package.json').doctorTooling).toBe(true)
  expect(plan('src/navigation.css').doctorTooling).toBe(false)
})

it('splits the SDK part only when asked, and keeps the part names check.mjs and module-pr.yml read today otherwise', () => {
  const scope = { ...classifyChanges([{ path: 'sdk/octatrack/modules/demo/src/demo.c', before: '', after: '' }]), files: ['sdk/octatrack/modules/demo/src/demo.c'] }
  expect(planPrChecks(scope).parts).toEqual(['test:1/2', 'test:2/2', 'sdk'])
  expect(planPrChecks(scope, { sdkShards: 2 }).parts).toEqual(['test:1/2', 'test:2/2', 'sdk:1/2', 'sdk:2/2'])
  expect(planPrChecks({ files: ['src/navigation.css'] }, { sdkShards: 2 }).parts).toEqual([])
  for (const sdkShards of [0, 1.5, '2']) expect(() => planPrChecks(scope, { sdkShards }), String(sdkShards)).toThrow(/sdkShards/)
})

it('never plans nothing for a change, and says so if it ever does', () => {
  for (const [pr, files] of Object.entries(lists)) {
    const scope = listScope(files)
    expect(emptyPlanProblem(scope, planPrChecks(scope)), '#' + pr).toBeNull()
  }
  for (const path of [...new Set(Object.values(lists).flat())]) expect(emptyPlanProblem({ files: [path] }, planPrChecks(listScope([path]))), path).toBeNull()
  expect(emptyPlanProblem({ files: [] }, planPrChecks({ files: [] }))).toBeNull()
  // A planner edit that dropped every step.
  const nothing = { docs: true, metadata: false, native: false, licenses: false, bundle: false, guides: false, docContracts: false, sdk: false, lint: false, types: false, doctor: false, gateTests: [] }
  const scope = { files: ['src/a.ts'], base: false }
  expect(plannedSteps(nothing, scope)).toEqual(UNCONDITIONAL)
  expect(emptyPlanProblem(scope, nothing)).toMatch(/^The plan runs no check for 1 changed file \(src\/a\.ts\): the planner is broken\. Fix scripts\/pr-check-plan\.mjs/)
})

// Today's planner (c19125398) on the path lists of the three profiled pull requests. The plan is unchanged; what is new is the
// split SDK part (only with sdkShards: 2) and the fields doctorTooling, licenses and gateTests.
const TODAY = {
  2806: { areas: ['module'], full: false, docs: false, docContracts: true, metadata: true, native: true, sdk: true, inline: false, parts: ['test:1/2', 'test:2/2', 'sdk'], bundle: true, lint: false, lintFiles: [], types: true, doctor: true, guides: true },
  2794: { areas: ['frontend', 'release note', 'styles', 'tests'], full: false, docs: false, docContracts: false, metadata: false, native: false, sdk: false, inline: true, parts: [], bundle: true, lint: true,
    lintFiles: ['src/App.tsx', 'src/components/MobileMenu.tsx', 'src/components/SheetFocus.test.ts'], types: true, doctor: false, guides: false },
  2752: { areas: ['full', 'module', 'release note'], full: true, docs: false, docContracts: true, metadata: true, native: true, sdk: true, inline: false, parts: ['test:1/2', 'test:2/2', 'sdk'], bundle: true, lint: true, lintFiles: [], types: true, doctor: true, guides: true },
}
const NEW = {
  2806: { doctorTooling: false, licenses: true },
  2794: { doctorTooling: false, licenses: true, gateTests: [] },
  2752: { doctorTooling: true, licenses: true },
}
it.each(Object.keys(TODAY))('plans #%s as today, but for the split SDK part and the new fields', pr => {
  const scope = listScope(lists[pr])
  const { doctorTooling, licenses, gateTests, ...plan } = planPrChecks(scope)
  expect(plan).toEqual(TODAY[pr])
  expect({ doctorTooling, licenses, gateTests }).toMatchObject(NEW[pr])
  const split = planPrChecks(scope, { sdkShards: 2 })
  expect(split.parts).toEqual(TODAY[pr].parts.flatMap(part => part === 'sdk' ? ['sdk:1/2', 'sdk:2/2'] : [part]))
  expect({ ...split, parts: TODAY[pr].parts }).toEqual(planPrChecks(scope))
})

// The planner decides some steps from the whole change (documentation alone runs fewer steps; the SDK suite runs the imports
// check itself), from file contents (a manifest's build fields, the base's size) or from areas a glob cannot follow. For those
// the globs in scripts/checks.mjs are an upper bound; for every other step they are exact.
const UPPER_BOUND = {
  'base:size': 'planned when the change touches the base (scripts/base-size.mjs), which a path glob cannot say',
  'base:bound': 'planned with base:size',
  'base:sources': 'skipped for a change that is documentation alone',
  'build:bundle': 'skipped for test files, which the globs of the site folders hold',
  'ci:coldfire-cases': 'planned with sdk:check, whose ColdFire cases it runs',
  'ci:elemod-source': 'planned when a manifest\'s firmware fields change (scripts/change-scope.mjs), not for its prose',
  'ci:octatrack-source': 'planned when a manifest\'s build fields change (scripts/change-scope.mjs), not for its prose',
  docs: 'skipped for test files under the tooling scripts',
  'elekloader:check': 'skipped for a change that is documentation alone',
  'licenses:generate': 'skipped for documentation alone and for test files',
  'machines:generate': 'skipped for documentation alone and for test files',
  'modules:generate': 'skipped for documentation alone and for test files',
  'modules:compat': 'skipped for a change that is documentation alone',
  'module:doctor': 'skipped for a change that is documentation alone',
  'sdk:check': 'skipped when every path that reaches the suite is in an area it never reads (tests, site, documentation)',
  'sdk:imports:check': 'part of the SDK suite: planned alone only when the suite is not',
  typecheck: 'skipped for test files under the tooling scripts',
}
it('plans a step exactly when its globs match a recorded change, and never beyond them', () => {
  // Release rows run on main, report rows by the policy (scripts/check-policy.json): neither by a plan.
  const rows = CHECKS.filter(row => !['release', 'report'].includes(row.class)), seen = new Set(), beyond = []
  expect(Object.keys(UPPER_BOUND).filter(id => !rows.some(row => row.id === id))).toEqual([])
  let scoped = 0
  for (const [pr, files] of Object.entries(lists)) {
    const scope = listScope(files), planned = planPrChecks(scope)
    // A full plan runs every step, whatever the globs say.
    if (planned.full) continue
    scoped++
    const steps = plannedSteps(planned, scope)
    for (const row of rows) {
      const matches = files.some(path => covered(row.covers, path))
      if (steps.includes(row.id) && !matches) beyond.push('#' + pr + ' plans ' + row.id + ' for no path its globs hold')
      if (!steps.includes(row.id) && matches && !UPPER_BOUND[row.id]) beyond.push('#' + pr + ' matches the globs of ' + row.id + ' and does not plan it')
      if (steps.includes(row.id)) seen.add(row.id)
    }
  }
  expect(scoped).toBeGreaterThan(100)
  expect(beyond, 'make the globs in scripts/checks.mjs say what the planner does').toEqual([])
  // The recorded changes planned every exact step at least once, so each was seen both ways; none touched the logger.
  expect(rows.filter(row => !UPPER_BOUND[row.id] && !seen.has(row.id)).map(row => row.id)).toEqual(['ci:core-logger-host'])
})
