// SPDX-License-Identifier: GPL-3.0-or-later
// The budget of the checks in scripts/checks.mjs, held by scripts/check-budget.test.mjs when a check, the table, the policy or a
// budget changes (the paths are the covers of its row, test:check-budget):
//
//   static  every run of the test, a fraction of a second: each pull-request shape of scripts/check-budgets.json adds up the
//           seconds scripts/check-measured.json holds for the steps its plan runs, within its budget, and the budget is within
//           its target; a planned step without a figure is named; a count that grows with the square of the library is waived
//           in QUADRATIC_WAIVED (and named) or a problem; QUADRATIC_WAIVED and HOST_TEST_CAP.exceptions hold nothing the base
//           did not (both lists only shrink); every file the module gates import plans this test.
//   probe   when one of those paths or a file the gates import changed against the base: a scratch work tree of this one, a
//           change no gate judges under "changed" and under "library", then a release-shaped change to one module and, apart, a
//           documentation-only change under "changed", with scripts/observe-units.mjs (node --import), scripts/observe_units.py
//           (an audit hook) and a git first on PATH that notes each Git process. What the gates really open and start must meet
//           the formulas of scripts/checks.mjs (where a row declares none, at most 30 Git processes and under "changed" no folder
//           opened beyond the change no gate judges but the changed modules' and those that name them): the module folders
//           opened for judging, the Git processes and the pairs, and never more than the gate counted itself.
//           scripts/changed-modules.mjs must not answer "all", and a gate's CPU per module on the whole library stays within
//           three times what scripts/check-measured.json declares for this kind of computer.
//
// What it finds is a Budget line, and fails only while scripts/check-policy.json sets "budget" to "fail" (docs/CHECKS.md).
//
//   node scripts/check-budget.mjs [--base <commit>] [--json]   the static findings
//   node scripts/check-budget.mjs --probe [--json]             the probe's findings
//   node scripts/check-budget.mjs --report                     unit prices and headroom, for the maintenance pass
import { execFileSync, spawnSync } from 'node:child_process'
import { accessSync, appendFileSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, posix, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { touchesBaseSize } from './base-size.mjs'
import { classifyChanges, readChangeScope } from './change-scope.mjs'
import { CPU_PARENT, judgeUnits, libraryCounts, stepN, worktreeTree } from './check-entry.mjs'
import { POLICY_PATH, policy } from './check-policy.mjs'
import { CHECKS, HOST_TEST_CAP, QUADRATIC_WAIVED, check, covered } from './checks.mjs'
import { diffEntries } from './diff-entries.mjs'
import { moduleFolders } from './machine-folders.mjs'
import { markDraft } from './owed.mjs'
import { planPrChecks, plannedSteps } from './pr-check-plan.mjs'
import { findPython } from './python.mjs'
import { evaluate, parseFormula } from './work-units.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const BUDGETS_PATH = 'scripts/check-budgets.json'
const MEASURED_PATH = 'scripts/check-measured.json'
const readJson = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const round = value => Math.round(value * 10) / 10

/** scripts/check-budgets.json as text: one shape per line, sorted, as scripts/check-measured.json keeps its steps. */
export function budgetsText(table) {
  return '{\n' + Object.keys(table).sort().map(name => '  ' + JSON.stringify(name) + ': ' + JSON.stringify(table[name], null, 1).replace(/\n\s*/g, ' ')).join(',\n') + '\n}\n'
}

/** The scope of a recorded path list read as added files, the widest reading (as scripts/pr-check-plan.test.mjs reads them). */
export const listScope = files => ({ ...classifyChanges(files.map(path => ({ path, before: null, after: '', regular: true }))), files, base: files.some(touchesBaseSize) })

// Steps that are CI jobs of their own (module-pr.yml): the suite parts, and every ci: row.
const SUITES = new Set(['test', 'sdk:check'])
/**
 * What a shape costs by scripts/check-measured.json: { seconds, cpu, steps, left, unmeasured }. `steps` are the rows the plan of
 * the path list runs that the shape's part and place run; `left` the planned rows they do not, each with the reason; `unmeasured`
 * the steps without a figure for the place, counted as nothing. Locally the steps run one after another, so their seconds add up;
 * on CI the contract job, each suite part and each ci: job run side by side after the scope job, so the slowest decides.
 * Two optional fields of a shape say what the recorded list cannot: `removed`, the paths of the list the pull request deleted (a
 * deletion plans the full check, as scripts/change-scope.mjs reads it), and `selected`, the Vitest files its plan selects with the
 * seconds and CPU of that run on this computer, which prices the test step of a local shape instead of the whole suite.
 */
export function shapeCost(shape, files, measured) {
  const scope = { ...listScope(files), wide: (shape.removed ?? []).length > 0 }, plan = planPrChecks(scope), left = [], unmeasured = []
  const picked = shape.place === 'local' ? shape.selected : null
  if (picked) measured = { ...measured, test: { ...measured.test, local: picked.seconds, cpu: picked.cpu } }
  const steps = plannedSteps(plan, scope).filter(id => {
    const why = id === 'module:doctor' ? 'the entry point runs the draft doctor (test:module-doctor), not module:doctor'
      : id.startsWith('ci:') && shape.place === 'local' ? 'a CI job'
        : shape.part === 'contract' && (id === 'sdk:check' || (id === 'test' && !plan.inline)) ? 'a suite part of its own'
          : id === 'test' && !plan.full && !picked ? 'a selection of the suite, and scripts/check-measured.json holds the whole suite'
            : check(id).gateTest && id !== 'test:module-doctor' ? 'a file of the test step' : null
    if (why) left.push(id + ': ' + why)
    return !why
  })
  const figure = (id, key) => { const value = measured[id]?.[key]; if (typeof value === 'number') return value; unmeasured.push(id); return 0 }
  if (shape.place === 'local') {
    const seconds = steps.reduce((sum, id) => sum + figure(id, 'local'), 0)
    const cpu = steps.every(id => typeof measured[id]?.cpu === 'number' || unmeasured.includes(id)) ? steps.reduce((sum, id) => sum + (measured[id]?.cpu ?? 0), 0) : null
    return { seconds: round(seconds), cpu: cpu === null ? null : round(cpu), steps, left, unmeasured }
  }
  const own = id => id.startsWith('ci:') || SUITES.has(id)
  const contract = steps.filter(id => !own(id)).reduce((sum, id) => sum + figure(id, 'ci'), 0)
  return { seconds: round(Math.max(contract, ...steps.filter(own).map(id => figure(id, 'ci')))), cpu: null, steps, left, unmeasured }
}

/** How a count grows when the library doubles twice, with one changed module: '1', 'N' or 'N^2' (as scripts/checks.test.mjs reads it). */
export function growth(expression, constants = {}) {
  const at = N => evaluate(expression, { N, changed: 1, referrers: 2, changedSleeves: 1, K: 5, ...constants })
  const ratio = at(400) / at(100)
  return ratio < 1.5 ? '1' : ratio < 6 ? 'N' : 'N^2'
}
/** Every (step, unit, scope) of the rows that run on pull requests that grows with the square of the library; unit null for the
 * row's own scaling. */
export function quadraticCounts(rows = CHECKS) {
  const found = []
  for (const row of rows.filter(row => row.class !== 'release')) for (const scope of ['library', 'changed']) {
    if (row.scaling[scope] === 'N^2') found.push({ step: row.id, unit: null, scope })
    for (const [unit, formulas] of Object.entries(row.units ?? {})) if (growth(parseFormula(formulas[scope]).expression, row.constants) === 'N^2') found.push({ step: row.id, unit, scope })
  }
  return found
}
/** { problems, notes }: each quadratic count is named with the waiver that holds it until a decision, or is a problem. A row's
 * own scaling is held by any waiver of its step and scope (a waived unit is why it grows); a unit only by a waiver naming it. */
export function waiverFindings(quadratic = quadraticCounts(), waived = QUADRATIC_WAIVED) {
  const problems = [], notes = new Set()
  for (const count of quadratic) {
    const what = count.step + (count.unit ? ' (' + count.unit + ')' : '') + ' grows with the square of the library under "' + count.scope + '"'
    const waiver = waived.find(item => item.step === count.step && item.scope === count.scope && (count.unit === null || item.unit === count.unit))
    if (waiver) notes.add('Waived: ' + what + ', until decision ' + waiver.until + ' (QUADRATIC_WAIVED in scripts/checks.mjs)')
    else problems.push('Budget: ' + what + ' and QUADRATIC_WAIVED does not list it. Make it grow no faster than N; only the owner adds a waiver (docs/CHECKS.md).')
  }
  return { problems, notes: [...notes] }
}
/** What QUADRATIC_WAIVED and HOST_TEST_CAP.exceptions hold that the base's scripts/checks.mjs did not: both lists only shrink. A
 * list the base did not have yet is not compared. */
export function growthProblems(base, head = { QUADRATIC_WAIVED, HOST_TEST_CAP }) {
  const problems = []
  if (Array.isArray(base.QUADRATIC_WAIVED)) {
    const key = item => [item.step, item.unit, item.scope].join(' '), had = new Set(base.QUADRATIC_WAIVED.map(key))
    for (const item of head.QUADRATIC_WAIVED) if (!had.has(key(item))) problems.push('Budget: QUADRATIC_WAIVED in scripts/checks.mjs gained ' + item.step + (item.unit ? ' ' + item.unit : '') + ' under "' + item.scope
      + '" against the base, and the list only shrinks. Take the entry out and make the count grow no faster than N; only the owner adds a waiver.')
  }
  if (Array.isArray(base.HOST_TEST_CAP?.exceptions)) for (const path of head.HOST_TEST_CAP.exceptions) if (!base.HOST_TEST_CAP.exceptions.includes(path))
    problems.push('Budget: HOST_TEST_CAP.exceptions in scripts/checks.mjs gained ' + path + ' against the base, and the list only shrinks. Take it out and make the test faster; only the owner adds an exception.')
  return problems
}

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim()
/** The base a pull request of this work tree is checked against, as pr:ready picks it (scripts/pr-ready.mjs): where it left
 * upstream/main in a fork's checkout, whose origin/main may be stale, else origin/main; null when Git cannot say. */
export function defaultBase(root = ROOT) {
  try { return git(root, ['merge-base', 'HEAD', git(root, ['remote']).split('\n').includes('upstream') ? 'upstream/main' : 'origin/main']) } catch { return null }
}
/** The lists of the base's scripts/checks.mjs; null when the base has none, { unreadable } when its copy does not load alone. */
export async function baseLists(root, base) {
  let text
  try { text = git(root, ['show', base + ':scripts/checks.mjs']) } catch { return null }
  const scratch = mkdtempSync(join(tmpdir(), 'modwerk-budget-base-'))
  try {
    writeFileSync(join(scratch, 'checks.mjs'), text)
    // scripts/checks.mjs imports nothing (staticFindings holds it to that), so the base's copy loads on its own.
    const { QUADRATIC_WAIVED: waived, HOST_TEST_CAP: cap } = await import(pathToFileURL(join(scratch, 'checks.mjs')).href)
    return { QUADRATIC_WAIVED: waived, HOST_TEST_CAP: cap }
  } catch (error) { return { unreadable: error.message.split('\n')[0] } } finally { rmSync(scratch, { recursive: true, force: true }) }
}

// The scripts the gates the probe runs start (package.json modules:check and modules:compat; module-compat.py starts
// changed-modules.mjs). What their Python imports is named in the covers of test:check-budget (scripts/checks.mjs).
const GATE_SCRIPTS = ['scripts/modules.mjs', 'scripts/changed-modules.mjs', 'scripts/mirror-octatrack-modules.mjs']
const TEST_PATH = 'scripts/check-budget.test.mjs'
const CODE = /\.(?:[cm]?js|tsx?)$/
const IMPORT = /\bfrom\s*(['"])(\.[^'"]*)\1|\bimport\s*(['"])(\.[^'"]*)\3|\bimport\s*\(\s*(['"])(\.[^'"]*)\5\s*\)/g
/** The code files `entries` reach through literal relative imports, static or dynamic, sorted. Data files (a catalogue) are not
 * followed: a module's release changes them. shortcut: an import named in a comment counts too (it only widens the closure), and
 * the gates' Python imports are not walked; scripts/gate-closure.test.mjs walks the syntax where it must be exact. */
export function importClosure(root, entries) {
  const isFile = path => { try { return statSync(join(root, path)).isFile() } catch { return false } }
  const seen = new Set(), queue = entries.filter(isFile)
  while (queue.length) {
    const path = queue.pop()
    if (seen.has(path)) continue
    seen.add(path)
    for (const match of readFileSync(join(root, path), 'utf8').matchAll(IMPORT)) {
      const target = posix.normalize(posix.join(posix.dirname(path), match[2] ?? match[4] ?? match[6]))
      const found = [target, target + '.ts', target + '.mjs', target + '.js', target + '/index.ts'].find(isFile)
      if (found && CODE.test(found)) queue.push(found)
    }
  }
  return [...seen].sort()
}

/** What one shape's cost says against its budget: { problems, notes }. A planned step without a figure counts as nothing, so it
 * is a problem until it is measured; the steps the shape leaves out on purpose are named. */
export function shapeFindings(name, shape, cost, measured) {
  const problems = [], notes = []
  const what = 'Budget: shape ' + name + ' (#' + shape.pr + ', ' + shape.part + ', ' + shape.place + ')'
  if (shape.seconds > shape.target) problems.push(what + ': its budget of ' + shape.seconds + ' s is over the target of ' + shape.target + ' s. Lower the budget in ' + BUDGETS_PATH + '; raising a target is the owner\'s decision.')
  if (cost.seconds > shape.seconds) problems.push(what + ': the steps its plan runs take ' + cost.seconds + ' s by ' + MEASURED_PATH + ', over its budget of ' + shape.seconds
    + ' s. Make the slowest of ' + slowest(cost, measured, shape.place) + ' faster, then record it: npm run check -- --base origin/main --record <step>')
  if (shape.cpu !== null && cost.cpu !== null && cost.cpu > shape.cpu) problems.push(what + ': the steps take ' + cost.cpu + ' CPU-s, over its budget of ' + shape.cpu + ' CPU-s. Make the slowest of ' + slowest(cost, measured, 'cpu') + ' cheaper, then record it.')
  if (cost.unmeasured.length) problems.push(what + ': ' + MEASURED_PATH + ' has no ' + (shape.place === 'ci' ? 'CI' : 'local') + ' seconds for ' + [...new Set(cost.unmeasured)].join(', ')
    + ', which its plan runs, so they count as nothing. Record each' + (cost.unmeasured.some(id => id.startsWith('ci:')) ? ' (a ci: job: its job time on CI)' : '') + ': npm run check -- --base origin/main --record <step>')
  if (cost.left.length) notes.push('Shape ' + name + ' leaves out ' + cost.left.join('; '))
  return { problems, notes }
}

/** The static part: { problems, notes, shapes }. */
export async function staticFindings({ root = ROOT, base = defaultBase(root) } = {}) {
  const problems = [], notes = [], shapes = {}
  const budgets = readJson(root, BUDGETS_PATH), measured = readJson(root, MEASURED_PATH), recorded = readJson(root, 'scripts/pr-file-lists.json')
  const lists = { ...recorded.main, ...recorded.base }
  for (const [name, shape] of Object.entries(budgets)) {
    if (!lists[shape.pr]) { problems.push('Budget: shape ' + name + ' names #' + shape.pr + ', which scripts/pr-file-lists.json does not record. Name a recorded pull request in ' + BUDGETS_PATH + '.'); continue }
    const stray = (shape.removed ?? []).filter(path => !lists[shape.pr].includes(path))
    if (stray.length) problems.push('Budget: shape ' + name + ' says #' + shape.pr + ' removed ' + stray.join(', ') + ', which its recorded list does not hold. Name paths of that list in ' + BUDGETS_PATH + '.')
    const found = shapeFindings(name, shape, shapes[name] = shapeCost(shape, lists[shape.pr], measured), measured)
    problems.push(...found.problems)
    notes.push(...found.notes)
  }
  const waivers = waiverFindings()
  problems.push(...waivers.problems)
  notes.push(...waivers.notes)
  // A change to a file the gates import plans this test: through its covers, or through its own imports (Vitest's related files).
  const covers = check('test:check-budget').covers, own = new Set(importClosure(root, [TEST_PATH]))
  const loose = importClosure(root, GATE_SCRIPTS).filter(path => !covered(covers, path) && !own.has(path))
  if (loose.length) problems.push('Budget: the module gates import ' + loose.join(', ') + ', and a change there plans no budget test, so its probe never watches it. Add them to the covers of test:check-budget in scripts/checks.mjs.')
  if (/^\s*(?:import\b|export\b[^\n]*\bfrom\s*['"])/m.test(readFileSync(join(root, 'scripts/checks.mjs'), 'utf8'))) problems.push('Budget: scripts/checks.mjs imports a file, and the budget loads the base\'s copy on its own (baseLists). Keep the table free of imports.')
  const before = base ? await baseLists(root, base) : null
  if (!base) notes.push('No base (upstream/main or origin/main) to compare QUADRATIC_WAIVED and HOST_TEST_CAP.exceptions with.')
  else if (!before) notes.push('The base ' + base.slice(0, 9) + ' has no scripts/checks.mjs: QUADRATIC_WAIVED and HOST_TEST_CAP.exceptions start here.')
  else if (before.unreadable) notes.push('The base ' + base.slice(0, 9) + '\'s scripts/checks.mjs does not load on its own (' + before.unreadable + '): QUADRATIC_WAIVED and HOST_TEST_CAP.exceptions are not compared with it.')
  else problems.push(...growthProblems(before))
  return { problems, notes, shapes }
}
const slowest = (cost, measured, key) => [...cost.steps].sort((a, b) => (measured[b]?.[key] ?? 0) - (measured[a]?.[key] ?? 0)).slice(0, 3).join(', ')

/** Whether the probe is due: { due, reason }. It is when a path of test:check-budget's covers or a file the gates import changed
 * against the base. */
export function probeDue(root = ROOT, base = defaultBase(root)) {
  if (!base) return { due: true, reason: 'no base (upstream/main or origin/main) to compare with, so the probe runs' }
  const covers = check('test:check-budget').covers, gates = new Set(importClosure(root, GATE_SCRIPTS))
  let paths
  try { paths = diffEntries({ root, base, warn: () => {} }).entries.map(entry => entry.path) } catch (error) { return { due: true, reason: 'the change against ' + base.slice(0, 9) + ' cannot be read (' + error.message + '), so the probe runs' } }
  const hit = paths.find(path => covered(covers, path) || gates.has(path))
  return hit ? { due: true, reason: hit + ' changed' } : { due: false, reason: 'no check, table, policy, budget or file the gates import changed against ' + base.slice(0, 9) }
}

// --- The probe ------------------------------------------------------------------------------------------------------------------

// The line comment of each kind of source a module may hold at its top, in the order the probe prefers one.
const SOURCE = { '.c': '// ', '.asm': '; ', '.h': '// ', '.py': '# ' }
const extension = name => /\.[^.]+$/.exec(name)?.[0] ?? ''
/** Every module manifest of the tree: { machine, id, folder, document }. */
function manifests(dir) {
  const found = []
  for (const machine of moduleFolders()) {
    let entries
    try { entries = readdirSync(join(dir, 'sdk', machine, 'modules'), { withFileTypes: true }) } catch { continue }
    for (const entry of entries.filter(entry => entry.isDirectory())) {
      // A folder may hold both names while the rename lasts: the first is its manifest.
      const path = ['octamod.module.json', 'modwerk.module.json'].map(name => join(dir, 'sdk', machine, 'modules', entry.name, name)).find(existsSync)
      if (path) found.push({ machine, id: entry.name, folder: 'sdk/' + machine + '/modules/' + entry.name, path, document: JSON.parse(readFileSync(path, 'utf8')) })
    }
  }
  return found
}
const names = document => [...document.compatibility?.conflicts ?? [], ...document.compatibility?.requires ?? []]
/** The module the probe changes: the first active Octatrack catalogue module, by id, that no other module names, with a README and a
 * source file at its top. */
function pickModule(dir, all) {
  const catalog = new Map(readJson(dir, 'sdk/catalog.json').modules.map(row => [row.id, row.version]))
  // A module the availability lists name is paused or in the beta: compat may not pair it.
  const availability = readFileSync(join(dir, 'src/catalog/availability.ts'), 'utf8')
  for (const module of all.filter(item => item.machine === 'octatrack').sort((a, b) => a.id < b.id ? -1 : 1)) {
    if (catalog.get(module.id) !== module.document.version || availability.includes("'" + module.id + "'") || module.document.tests?.retainedEvidence) continue
    if (all.some(other => other.id !== module.id && names(other.document).includes(module.id))) continue
    const files = readdirSync(join(dir, module.folder))
    const source = Object.keys(SOURCE).map(type => files.sort().find(name => extension(name) === type)).find(Boolean)
    if (source && files.includes('README.md')) return { ...module, source }
  }
  return null
}

/** The environment that loads the observers into every Node and Python process of a step run in `dir`, recording into `file`.
 * Python loads scripts/observe_units.py through a sitecustomize.py written to `scratch`, which then loads the interpreter's own
 * sitecustomize it hides (Homebrew's Python has one). A git first on PATH writes one line ("git <first argument>") to
 * MODWERK_OBSERVE_GIT for each Git process started by name, by whatever route (a shell, env, os.system), then runs Git. */
export function observeEnv({ scratch, dir, file, env = process.env }) {
  const site = join(scratch, 'python'), bin = join(scratch, 'bin')
  mkdirSync(site, { recursive: true })
  writeFileSync(join(site, 'sitecustomize.py'), ['import importlib.util, os, sys', 'here = os.path.dirname(os.path.abspath(__file__))',
    'spec = importlib.util.spec_from_file_location("modwerk_observe_units", ' + JSON.stringify(join(dir, 'scripts/observe_units.py')) + ')',
    'observer = importlib.util.module_from_spec(spec); spec.loader.exec_module(observer); observer.install()',
    'sys.path[:] = [p for p in sys.path if os.path.abspath(p or ".") != here]', 'me = sys.modules.pop("sitecustomize")',
    'try:', '    import sitecustomize', 'except ImportError:', '    sys.modules["sitecustomize"] = me', ''].join('\n'))
  const path = (env.PATH ?? '').split(delimiter).filter(folder => folder && resolve(folder) !== bin)
  const real = path.map(folder => join(folder, 'git')).find(name => { try { accessSync(name, constants.X_OK); return statSync(name).isFile() } catch { return false } })
  if (!real) throw new Error('no git on PATH (' + env.PATH + ')')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'git'), '#!/bin/sh\n[ -n "$MODWERK_OBSERVE_GIT" ] && printf \'git %s\\n\' "${1-}" >> "$MODWERK_OBSERVE_GIT"\nexec \'' + real.replaceAll("'", "'\\''") + '\' "$@"\n', { mode: 0o755 })
  return { MODWERK_OBSERVE: file, MODWERK_OBSERVE_ROOT: dir, MODWERK_OBSERVE_GIT: file + '.git', PATH: [bin, ...path].join(delimiter),
    PYTHONPATH: [site, env.PYTHONPATH].filter(Boolean).join(delimiter),
    NODE_OPTIONS: [env.NODE_OPTIONS, '--import=' + pathToFileURL(join(dir, 'scripts/observe-units.mjs')).href].filter(Boolean).join(' ') }
}

const alive = owner => { try { process.kill(Number(readFileSync(owner, 'utf8')), 0); return true } catch (error) { return error.code === 'EPERM' } }
/** Removes the probe work trees of `root`'s repository whose probe process is gone (a signal skips the probe's own cleanup, and
 * --keep leaves one until the next probe): the scratch folder and the work tree's entry, nothing of another work tree. */
export function removeStaleProbes(root) {
  let entries
  try { entries = join(resolve(root, git(root, ['rev-parse', '--git-common-dir'])), 'worktrees') } catch { return }
  for (const name of existsSync(entries) ? readdirSync(entries) : []) {
    let tree
    try { tree = dirname(readFileSync(join(entries, name, 'gitdir'), 'utf8').trim()) } catch { continue }
    if (!/[\\/]modwerk-budget-probe-[^\\/]+[\\/]tree$/.test(tree) || alive(join(dirname(tree), 'owner'))) continue
    rmSync(dirname(tree), { recursive: true, force: true })
    rmSync(join(entries, name), { recursive: true, force: true })
  }
}

// What a gate the probe runs is held to where its row declares nothing: a fixed number of Git processes, and under "changed" no
// module folder opened beyond a change no gate judges but the changed modules' and those that name them.
const IMPLICIT = { library: { gitSpawns: '<= 30' }, changed: { gitSpawns: '<= 30', judgedFolders: 'changed + referrers' } }
const lines = path => existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []
/** How many of a run's module folders it opened a file or folder of that `reference` did not. */
const beyond = (run, reference) => [...run.folders].filter(([folder, entries]) => [...entries].some(entry => !reference.folders.get(folder)?.has(entry))).length

/** The probe: { problems, notes }. It marks this process a draft (scripts/owed.mjs) and takes it out of a check's counts
 * (scripts/work-units.mjs), so run it in its own process (the CLI). */
export function probe({ root = ROOT, keep = false } = {}) {
  const problems = [], notes = [], began = performance.now()
  if (process.platform === 'win32') return { problems, notes: ['The probe runs the gates through sh, so not on Windows.'] }
  if (!existsSync(join(root, 'node_modules'))) return { problems: ['Budget: the probe needs node_modules. Install them: npm ci'], notes }
  const python = findPython().command
  if (!python) return { problems: ['Budget: the probe needs Python 3.12 or newer for the gates. Install it, or set MODWERK_PYTHON.'], notes }
  removeStaleProbes(root)
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'modwerk-budget-probe-'))), dir = join(scratch, 'tree')
  writeFileSync(join(scratch, 'owner'), String(process.pid))
  // The probe's scratch work is no step of a check that started it: nothing it reads or runs counts into that check's units. The
  // gates judge its changes as a draft's, which owes its unit evidence, as a release's draft does before its unit run.
  delete process.env.MODWERK_WORK_UNITS
  delete process.env.MODWERK_WORK_STEP
  markDraft()
  const env = { ...process.env, PATH: dirname(process.execPath) + delimiter + process.env.PATH }
  const commit = message => { git(dir, ['-c', 'user.name=Budget probe', '-c', 'user.email=probe@localhost', 'commit', '-q', '--no-verify', '-a', '-m', message]); return git(dir, ['rev-parse', 'HEAD']) }
  let added = false, entry = null
  try {
    // This work tree as it is, untracked files included, is the scratch tree's first commit: the probe watches these gates.
    const tree = worktreeTree(root)
    if (!tree) throw new Error('the tree of ' + root + ' cannot be read')
    git(root, ['worktree', 'add', '--detach', '--quiet', dir, git(root, ['commit-tree', tree, '-p', 'HEAD', '-m', 'budget probe: the work tree'])])
    added = true
    entry = git(dir, ['rev-parse', '--absolute-git-dir'])
    symlinkSync(realpathSync(join(root, 'node_modules')), join(dir, 'node_modules'))
    // The scratch policy, in the base so that no change of it is part of the diff: the gates judge the changed modules, and a draft
    // owes its CPU price, TESTING.md and board claim too.
    const scoped = { ...policy(root), scope: 'changed', draftOwed: true }
    writeFileSync(join(dir, POLICY_PATH), JSON.stringify(scoped, null, 2) + '\n')
    const base = commit('budget probe: scope changed')
    const scripts = readJson(dir, 'package.json').scripts
    const shell = (command, extra = {}) => {
      const run = spawnSync('sh', ['-c', command], { cwd: dir, env: { ...env, ...extra }, encoding: 'utf8', timeout: 300000, maxBuffer: 64 * 1024 * 1024 })
      if (run.status !== 0) throw new Error(command + ' failed: ' + (run.stderr || run.stdout || run.error?.message || '').trim().split('\n').slice(-3).join(' '))
      return run.stdout
    }
    shell(scripts.prepare)
    const all = manifests(dir), known = new Set(all.map(item => item.folder)), counts = libraryCounts(dir), module = pickModule(dir, all)
    if (!module) throw new Error('no active Octatrack module without referrers has a README and a source file to change')
    let serial = 0
    /** One gate run, watched: { ok, output, cpu, git, pairs, folders, counted }. */
    const gate = (step, args) => {
      const label = ++serial + '-' + step.replace(':', '-'), observed = join(scratch, label + '.observed.jsonl'), units = join(scratch, label + '.units.jsonl')
      writeFileSync(observed, ''); writeFileSync(units, '')
      const watch = observeEnv({ scratch, dir, file: observed, env })
      const command = scripts[step] + args.map(arg => " '" + arg + "'").join('')
      const started = performance.now()
      const run = spawnSync(python, ['-B', '-c', CPU_PARENT, 'sh', '-c', command], { cwd: dir, env: { ...env, MODWERK_WORK_UNITS: units, MODWERK_WORK_STEP: step, ...watch }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe', 'pipe'], timeout: 300000, maxBuffer: 64 * 1024 * 1024 })
      const records = readFileSync(observed, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
      const folders = new Map(), direct = []
      for (const record of records) {
        for (const [program, first] of record.started) if (program === 'git') direct.push((record.script ?? '(no script)') + ': git ' + first)
        for (const entry of record.opened) {
          const folder = /^sdk\/(?:[^/]+\/modules|drafts)\/[^/]+/.exec(entry.slice(entry.indexOf(' ') + 1))?.[0]
          if (folder && known.has(folder)) { if (!folders.has(folder)) folders.set(folder, new Set()); folders.get(folder).add(entry) }
        }
      }
      // The git on PATH sees every Git process started by name; the observers also see one started by its full path.
      const named = lines(watch.MODWERK_OBSERVE_GIT)
      const own = readFileSync(units, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)), counted = {}
      for (const record of own) if (record.step === step) counted[record.unit] = (counted[record.unit] ?? 0) + record.n
      return { step, ok: run.status === 0, output: (run.stderr + run.stdout).trim(), cpu: Number(run.output?.[3]) || null, seconds: (performance.now() - started) / 1000,
        git: named.length >= direct.length ? named : direct, folders, counted, own, pairs: records.reduce((sum, record) => sum + (record.pairs ?? 0), 0), records: records.length }
    }
    const changedSet = label => {
      let result
      try { result = JSON.parse(shell('node scripts/changed-modules.mjs --base ' + base + ' --json')) } catch (error) { problems.push('Budget: probe, ' + label + ': scripts/changed-modules.mjs did not answer (' + error.message + ').'); return null }
      return result
    }
    const checkout = () => git(dir, ['checkout', '-q', '-f', '--detach', base])
    /** A run's observed counts against its row's formulas (or IMPLICIT) and against what it counted itself; false when it failed. */
    const judge = (label, run, scope, given, observed) => {
      const where = 'probe, ' + label + ', ' + run.step
      notes.push('Probe, ' + label + ': ' + run.step + ' in ' + run.seconds.toFixed(1) + ' s, ' + (run.cpu === null ? '?' : run.cpu.toFixed(1)) + ' CPU-s (' + (run.cpu === null ? '?' : round(1000 * run.cpu / given.N)) + ' CPU-ms a module), '
        + run.records + ' processes watched')
      if (!run.ok) { problems.push('Budget: ' + where + ' failed, so its counts say nothing: ' + run.output.split('\n').filter(Boolean).slice(-2).join(' ')); return false }
      for (const [unit, seen] of Object.entries(observed)) {
        const declared = check(run.step).units?.[unit]?.[scope], formula = declared ?? IMPLICIT[scope][unit], counted = run.counted[unit]
        const { atMost, expression } = parseFormula(formula), allowed = evaluate(expression, { ...check(run.step).constants, ...given })
        const how = (atMost ? 'at most ' : 'exactly ') + allowed + ' allowed (' + formula + (declared ? '' : ', as for every gate'), which = unit === 'gitSpawns' ? ': ' + tally(run.git) : ''
        notes.push('Probe, ' + label + ': ' + run.step + ' ' + unit + ': observed ' + seen + ', counted ' + (counted ?? 'none') + ', ' + how + ')')
        if (atMost ? seen > allowed : seen !== allowed) problems.push('Budget: ' + where + ': observed ' + seen + ' ' + unit + ', ' + how + ' with ' + JSON.stringify(given) + ')' + which
          + '. Find what does it once per module: node scripts/check-budget.mjs --probe')
        // A gate that does more than it counts hides it from npm run check's own judgement (scripts/work-units.mjs).
        if (counted !== undefined && seen > counted) problems.push('Budget: ' + where + ' counted ' + counted + ' ' + unit + ' and was seen doing ' + seen + which + '. Count each where it happens (scripts/work-units.mjs), then: node scripts/check-budget.mjs --probe')
        else if (counted !== undefined && seen < counted) notes.push('Differs: ' + run.step + ' counted ' + counted + ' ' + unit + ' and was seen doing ' + seen)
      }
      return true
    }
    const N = { 'modules:check': stepN('modules:check', counts), 'modules:compat': stepN('modules:compat', counts) }
    const checkArgs = ['--base', base, '--sync-media']

    // The baselines: a change no gate judges, under "changed" (judged: nothing) and under "library" (judged: every module).
    writeFileSync(join(dir, 'src/budget-probe.ts'), '// A change the module gates do not judge.\nexport {}\n')
    git(dir, ['add', 'src/budget-probe.ts'])
    commit('budget probe: a change no gate judges')
    const inert = changedSet('a change no gate judges')
    if (inert && (inert.all || inert.modules.length)) problems.push('Budget: probe: scripts/changed-modules.mjs answers ' + JSON.stringify(inert) + ' for src/budget-probe.ts alone, a path no gate judges.')
    const baseline = gate('modules:check', checkArgs), compatBaseline = gate('modules:compat', ['--base', base])
    if (!baseline.ok) throw new Error('modules:check on a change no gate judges failed: ' + baseline.output.split('\n').slice(-3).join(' '))
    writeFileSync(join(dir, POLICY_PATH), JSON.stringify({ ...scoped, scope: 'library' }, null, 2) + '\n')
    const library = [gate('modules:check', checkArgs), gate('modules:compat', ['--base', base])]
    const none = { changed: 0, referrers: 0 }, inertLabel = 'a change no gate judges'
    // What "library" opens beyond "changed" in a folder is its judging: a folder without any was judged under "changed" as well.
    judge(inertLabel, baseline, 'changed', { N: N['modules:check'], ...none }, { gitSpawns: baseline.git.length, ...library[0].ok ? { judgedFolders: N['modules:check'] - beyond(library[0], baseline) } : {} })
    judge(inertLabel, compatBaseline, 'changed', { N: N['modules:compat'], ...none }, { gitSpawns: compatBaseline.git.length, pairs: compatBaseline.pairs })
    const measured = readJson(root, MEASURED_PATH), place = process.env.CI ? 'ci' : 'local'
    for (const run of library) {
      if (!judge('the whole library', run, 'library', { N: N[run.step] }, { gitSpawns: run.git.length, ...run.step === 'modules:compat' ? { pairs: run.pairs } : {} })) continue
      // The price of a module on the whole library, as scripts/check-measured.json declares it: within three times, here.
      const declared = place === 'local' ? measured[run.step]?.cpu : null
      if (typeof declared !== 'number' || run.cpu === null) notes.push('Probe: ' + run.step + ' has no declared CPU ' + (place === 'ci' ? 'on CI' : 'here') + ' in ' + MEASURED_PATH + ': its price per module is not judged.')
      else if (run.cpu > 3 * declared) problems.push('Budget: probe, the whole library, ' + run.step + ': ' + round(1000 * run.cpu / N[run.step]) + ' CPU-ms a module, over three times the ' + round(1000 * declared / N[run.step]) + ' CPU-ms '
        + MEASURED_PATH + ' declares. Make it cheaper, or record it once it is the new price: npm run check -- --base origin/main --record ' + run.step)
    }

    const shapes = [
      ['a release of ' + module.id, () => {
        // Release-shaped: a source line, a version bump, the catalogue pin and the generated rows, as one module's update has them.
        const path = join(dir, module.folder, module.source)
        appendFileSync(path, '\n' + SOURCE[extension(module.source)] + 'budget probe\n')
        const document = JSON.parse(readFileSync(module.path, 'utf8')), version = document.version.replace(/^(\d+)\.(\d+)\.(\d+)/, (_, a, b, c) => a + '.' + b + '.' + (Number(c) + 1))
        writeFileSync(module.path, JSON.stringify({ ...document, version }, null, 2) + '\n')
        const catalog = readJson(dir, 'sdk/catalog.json')
        writeFileSync(join(dir, 'sdk/catalog.json'), JSON.stringify({ ...catalog, modules: catalog.modules.map(row => row.id === module.id ? { ...row, version } : row) }, null, 2) + '\n')
        shell(scripts['modules:generate'], { MODWERK_GENERATE_ONLY: '1' })
      }],
      ['a documentation change of ' + module.id, () => appendFileSync(join(dir, module.folder, 'README.md'), '\nBudget probe.\n')],
    ]
    for (const [label, change] of shapes) {
      checkout()
      change()
      commit('budget probe: ' + label)
      const changes = changedSet(label)
      if (changes && (changes.all || changes.modules.map(item => item.folder).join() !== module.folder)) problems.push('Budget: probe, ' + label + ': scripts/changed-modules.mjs answers ' + JSON.stringify({ all: changes.all, reason: changes.reason, modules: changes.modules.map(item => item.id) })
        + ', not ' + module.id + ' alone, so the gates judge more than the change. Fix scripts/changed-modules.mjs until npx vitest run scripts/changed-modules.test.mjs passes.')
      // The steps npm run check runs for this change, with its arguments (scripts/check.mjs).
      const plan = planPrChecks(readChangeScope({ root: dir, base, head: 'HEAD', includeFiles: true, warn: () => {} }))
      const runs = [...plan.metadata ? [gate('modules:check', ['--base', base, ...plan.docs ? [] : ['--sync-media']])] : [], ...plan.native ? [gate('modules:compat', ['--base', base])] : []]
      const set = changes && !changes.all ? changes.modules : all
      const given = { changed: set.length, referrers: all.filter(item => !set.some(changed => changed.id === item.id) && names(item.document).some(id => set.some(changed => changed.id === id))).length }
      for (const run of runs) {
        const compat = run.step === 'modules:compat', values = { N: N[run.step], ...given, ...compat ? { changed: set.filter(item => item.machine === 'octatrack').length } : {} }
        // The module folders opened beyond the change no gate judges are the ones judged; for the pairs, also each compared module's.
        if (!judge(label, run, 'changed', values, { gitSpawns: run.git.length, judgedFolders: beyond(run, compat ? compatBaseline : baseline), ...compat ? { pairs: run.pairs } : {} })) continue
        // What npm run check would print from the gates' own counts under "changed".
        for (const line of judgeUnits(run.own, { judged: [run.step], scope: 'changed', counts, changed: { [run.step]: values.changed } }).problems) notes.push('Counted (' + label + '): ' + line)
      }
    }
  } catch (error) {
    problems.push('Budget: the probe did not finish: ' + error.message)
  } finally {
    // Only this probe's own work tree: a global `git worktree prune` would drop the entries of other work trees out of reach now.
    if (added && !keep) { try { git(root, ['worktree', 'remove', '--force', dir]) } catch { if (entry) rmSync(entry, { recursive: true, force: true }) } }
    if (!keep) rmSync(scratch, { recursive: true, force: true })
  }
  notes.push('Probe took ' + ((performance.now() - began) / 1000).toFixed(1) + ' s' + (keep ? '; kept ' + scratch + ' until the next probe' : ''))
  return { problems, notes }
}
const tally = lines => [...lines.reduce((map, line) => map.set(line, (map.get(line) ?? 0) + 1), new Map())].map(([line, n]) => line + (n > 1 ? ' x' + n : '')).join('; ')

// --- The report -----------------------------------------------------------------------------------------------------------------

/** Unit prices and headroom, for the maintenance pass: lines. */
export async function report({ root = ROOT } = {}) {
  const lines = [], budgets = readJson(root, BUDGETS_PATH), measured = readJson(root, MEASURED_PATH), counts = libraryCounts(root)
  const { shapes } = await staticFindings({ root })
  lines.push('Shapes (' + BUDGETS_PATH + ', from ' + MEASURED_PATH + '):')
  for (const [name, cost] of Object.entries(shapes)) {
    const shape = budgets[name], share = Math.round(100 * cost.seconds / shape.seconds)
    lines.push((share >= 70 ? 'Headroom: ' : '  ') + name + ': ' + cost.seconds + ' s of ' + shape.seconds + ' s (' + share + ' %), target ' + shape.target + ' s'
      + (cost.cpu !== null ? ', ' + cost.cpu + ' CPU-s' + (shape.cpu === null ? ' (no CPU budget yet)' : ' of ' + shape.cpu) : '')
      + (cost.unmeasured.length ? '; no figure: ' + [...new Set(cost.unmeasured)].join(', ') : ''))
  }
  lines.push('Unit prices (scripts/checks.mjs perUnit):')
  for (const row of CHECKS) for (const [unit, price] of Object.entries(row.perUnit ?? {}))
    lines.push('  ' + row.id + ': ' + price.cpuMs + ' CPU-ms a unit of ' + unit + ', cap ' + (typeof price.capCpuMs === 'number' ? price.capCpuMs : price.capCpuMs.local + ' here, ' + price.capCpuMs.ci + ' on CI'))
  lines.push('Price per module (' + MEASURED_PATH + ' CPU over N: ' + counts.folders + ' module folders, ' + counts.octatrack + ' active Octatrack modules), and at 1,700 modules:')
  for (const row of CHECKS) {
    const cpu = measured[row.id]?.cpu, scaling = row.scaling.library
    if (typeof cpu !== 'number' || !['N', 'N^2'].includes(scaling)) continue
    const N = stepN(row.id, counts), grow = n => scaling === 'N' ? n : n * n
    lines.push('  ' + row.id + ' (' + scaling + '): ' + round(1000 * cpu / N) + ' CPU-ms a module, ' + cpu + ' CPU-s now, about ' + Math.round(cpu * grow(1700) / grow(N)) + ' CPU-s at 1,700')
  }
  lines.push(...waiverFindings().notes)
  return lines
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--base')
  if (args.includes('--report')) console.log((await report()).join('\n'))
  else {
    const found = args.includes('--probe') ? probe({ keep: args.includes('--keep') }) : await staticFindings(at < 0 ? {} : { base: args[at + 1] })
    if (args.includes('--json')) console.log(JSON.stringify({ problems: found.problems, notes: found.notes }))
    else {
      for (const line of [...found.notes, ...found.problems]) console.log(line)
      console.log(found.problems.length ? found.problems.length + ' Budget line' + (found.problems.length === 1 ? '' : 's') + (policy().budget === 'fail' ? '.' : ', reported, not failed, while scripts/check-policy.json sets "budget" to "report".') : 'Within budget.')
    }
    if (found.problems.length && policy().budget === 'fail') process.exitCode = 1
  }
}
