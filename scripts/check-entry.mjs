// SPDX-License-Identifier: GPL-3.0-or-later
// What `npm run check` (scripts/check.mjs) decides besides starting its steps: which passed steps a --rerun-failed run may
// skip, the work a step may count (scripts/checks.mjs) and the lines that close a run (owed, not run, Budget). Kept apart
// from check.mjs, which runs a check when it is loaded, so scripts/check-entry.test.mjs can hold each rule.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { check, covered } from './checks.mjs'
import { moduleFolders } from './machine-folders.mjs'
import { areaRule } from './pr-check-plan.mjs'
import { parseFormula, verifyWorkUnits } from './work-units.mjs'

/** Why this run refuses MODWERK_GENERATE_ONLY, or null. It writes the generated files without judging the modules, for a CI suite
 * job whose contract job judges the same commit (module-pr.yml); a run that is itself the judge must judge. */
export function generateOnlyProblem(part, env = process.env) {
  if (env.MODWERK_GENERATE_ONLY !== '1' || (part && part !== 'contract')) return null
  return 'MODWERK_GENERATE_ONLY=1 writes the generated files without judging the modules, and ' + (part ? 'the contract part' : 'a check without --part')
    + ' is the run that judges them: unset MODWERK_GENERATE_ONLY and run it again.'
}

// The draft doctor tests of scripts/module-doctor.test.mjs, as Vitest's -t reads them: a regular expression, so the brackets are escaped.
/** The three that judge a draft against the library: whenever the module gates run. */
export const DRAFT_DOCTOR_LIBRARY = 'draft doctor \\(library\\): '
/** All six, the three that scaffold a fresh draft too: when the doctor, scaffold or templates change, and in full plans. */
export const DRAFT_DOCTOR_ALL = 'draft doctor \\('
export const draftDoctorFilter = plan => plan.doctorTooling ? DRAFT_DOCTOR_ALL : plan.doctor ? DRAFT_DOCTOR_LIBRARY : null

// --- The last run's record, for --rerun-failed ---------------------------------------------------------------------------------

/** Steps that write what later steps read: they run in every run, never carried. */
export const WRITES = new Set(['prepare', 'licenses:generate', 'machines:generate', 'modules:generate'])
/** The record's name in the Git directory of the work tree, so each work tree has its own. */
export const RECORD = 'modwerk-check-last.json'

const git = (root, args, env) => execFileSync('git', args, { cwd: root, env: env ?? process.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).trim()
/** This work tree's own Git directory, or null outside a Git checkout. */
export function gitDir(root) { try { return git(root, ['rev-parse', '--absolute-git-dir']) } catch { return null } }

/** The tree of the work tree as it is on disk, untracked files included and ignored ones not, or null. It goes through a copy of
 * the index, so the developer's staging area is left alone. */
export function worktreeTree(root) {
  const dir = gitDir(root)
  if (!dir) return null
  const index = join(tmpdir(), 'modwerk-check-index-' + process.pid + '-' + Date.now())
  try {
    if (existsSync(join(dir, 'index'))) copyFileSync(join(dir, 'index'), index)
    const env = { ...process.env, GIT_INDEX_FILE: index }
    git(root, ['add', '-A'], env)
    return git(root, ['write-tree'], env)
  } catch { return null } finally { rmSync(index, { force: true }) }
}

/** The paths that differ between two trees, or null when Git cannot say (a tree that is gone). */
export const treeChanges = root => (from, to) => {
  try { return git(root, ['diff-tree', '-r', '--no-renames', '--name-only', from, to]).split('\n').filter(Boolean) } catch { return null }
}

/**
 * The steps of the last run that a --rerun-failed run skips: { keys, reason }. A step is carried only when the last run had the
 * same base, named the same way (`ref`, as the earlier rule asked) and resolving to the same commit, the same part and kind (build
 * or check), judged a draft exactly when this one does (scripts/owed.mjs: a draft's gates pass with evidence owed), its tree can
 * be compared with this one, no path changed since then that plans every check, and no path changed since
 * then that the step covers (scripts/checks.mjs). A write step always runs. So a step the change since the last run could reach
 * runs again, which the earlier rule (same base text only) did not ensure.
 */
export function carriedSteps(previous, { base, ref = null, part, build, draft, tree }, changes) {
  const none = reason => ({ keys: new Set(), reason })
  if (!previous || !Array.isArray(previous.passed)) return none('no earlier run in this work tree')
  if (previous.base !== base || (previous.ref ?? null) !== ref || (previous.part ?? null) !== (part ?? null) || previous.build !== build
    || previous.draft !== draft) return none('the last run had another base, part, kind or draft setting')
  if (!tree || !previous.tree) return none('the tree of the work tree cannot be read')
  const paths = previous.tree === tree ? [] : changes(previous.tree, tree)
  if (!paths) return none('the last run\'s tree is gone')
  const wide = paths.find(path => (areaRule(path) ?? 'full') === 'full')
  if (wide) return none(wide + ' changed since, which plans every check')
  return {
    keys: new Set(previous.passed.filter(key => {
      const id = key.split(' ')[0], row = check(id)
      return !!row && !WRITES.has(id) && !paths.some(path => covered(row.covers, path))
    })),
    reason: null,
  }
}

// --- Work units ----------------------------------------------------------------------------------------------------------------

/** The two numbers the formulas call N: module folders on every machine (what scripts/modules.mjs judges) and active Octatrack
 * modules (what scripts/module-compat.py pairs: catalogue entries not paused, or paused and in the beta). Read from the tree, never
 * from a step's own counts. */
export function libraryCounts(root) {
  let folders = 0
  for (const machine of moduleFolders()) {
    let entries
    try { entries = readdirSync(join(root, 'sdk', machine, 'modules'), { withFileTypes: true }) } catch { continue }
    for (const entry of entries) if (entry.isDirectory() && ['octamod.module.json', 'modwerk.module.json'].some(name => existsSync(join(root, 'sdk', machine, 'modules', entry.name, name)))) folders++
  }
  let octatrack
  try {
    const source = readFileSync(join(root, 'src/catalog/availability.ts'), 'utf8')
    const list = name => new Set([...(new RegExp('export const ' + name + ': readonly string\\[\\] = \\[([^\\]]*)\\]').exec(source)?.[1].matchAll(/'([^']+)'/g) ?? [])].map(match => match[1]))
    const paused = list('PAUSED_MODULE_IDS'), beta = list('BETA_MODULE_IDS')
    octatrack = JSON.parse(readFileSync(join(root, 'sdk/catalog.json'), 'utf8')).modules.filter(row => !paused.has(row.id) || beta.has(row.id)).length
  } catch { octatrack = undefined }
  return { folders, octatrack }
}
/** N for a step's formulas: the pairs of the compatibility gate and of the SDK tests count active Octatrack modules. */
const PAIRED = new Set(['modules:compat', 'module:doctor', 'sdk:check'])
export const stepN = (step, counts) => PAIRED.has(step) ? counts.octatrack : counts.folders

/** A library-wide gate run inside a test: a judgedFolders record (scripts/modules.mjs) of every module folder, or a pairs record
 * (scripts/module-compat.py check()) of every pair of the active Octatrack modules. A gate run on a draft or a fixture is not one. */
const libraryRun = (record, counts) => record.unit === 'judgedFolders' ? record.n >= counts.folders
  : record.unit === 'pairs' && record.n >= counts.octatrack * (counts.octatrack - 1) / 2
/** The units a test step's row declares, worked out from what the gates its tests started counted under that step. */
function inTests(step, records, counts) {
  const units = check(step)?.units ?? {}, own = records.filter(record => record.step === step), derived = []
  if (units.gateRunsInTests) derived.push({ step, unit: 'gateRunsInTests', n: own.filter(record => libraryRun(record, counts)).length })
  if (units.pairsInTests) derived.push({ step, unit: 'pairsInTests', n: own.filter(record => record.unit === 'pairs').reduce((sum, record) => sum + record.n, 0) })
  return derived
}

/**
 * The counts of a run against scripts/checks.mjs: { problems, headroom }, each a list of lines. `judged` are the steps that ran
 * and passed (a red step's counts stop where it failed); each is judged on its own records with its own N. A record under no
 * step is a problem; one under a step that is not judged (a red step, or a name a test gave) is left out; a unit the row does
 * not declare is not judged. `values` holds changedSleeves and, per step, the changed count under scope "changed". A headroom
 * line is printed when a count reaches 70 % of a fixed cap.
 */
export function judgeUnits(records, { judged, scope, counts, changed = {}, changedSleeves }) {
  const problems = [], headroom = []
  for (const record of records) if (typeof record?.step !== 'string') problems.push('Budget: a count with no step (' + JSON.stringify(record) + '): every step the check starts sets MODWERK_WORK_STEP; see docs/CHECKS.md')
  for (const step of judged) {
    const row = check(step)
    if (!row?.units) continue
    const own = [...records.filter(record => record?.step === step), ...inTests(step, records, counts)]
    for (const broken of verifyWorkUnits(own, { ran: [step], scope, N: stepN(step, counts), changed: changed[step], changedSleeves }))
      problems.push('Budget: ' + step + ': ' + broken.problem + (broken.formula ? ' (' + broken.formula + ')' : '') + '; see docs/CHECKS.md')
    for (const [unit, formulas] of Object.entries(row.units)) {
      const { atMost, expression } = parseFormula(formulas[scope])
      const cap = Number(expression), count = own.filter(record => record.unit === unit).reduce((sum, record) => sum + record.n, 0)
      if (atMost && expression.trim() !== '' && Number.isFinite(cap) && cap > 0 && count >= 0.7 * cap && count <= cap)
        headroom.push('Headroom: ' + step + ' counted ' + count + ' ' + unit + ' of at most ' + cap + ' (' + Math.round(100 * count / cap) + ' %); see docs/CHECKS.md')
    }
  }
  return { problems, headroom }
}

/** How many sleeves the check's bundle may render: those without a listed cache entry before the step, joined with the sleeves the
 * diff changed. A new renderer or key space lists nothing, so every sleeve counts then. undefined when the tree cannot say (the
 * Budget line then names changedSleeves). The listing renders nothing and reads no entry. */
export async function changedSleeves(root, files = [], env = process.env) {
  const pages = join(root, 'scripts/module-pages.ts')
  if (!existsSync(pages)) return undefined
  // Vite defaults NODE_ENV to development in this process. Do not pass that on to subsequent steps.
  const previous = process.env.NODE_ENV
  try {
    const { runnerImport } = await import('vite')
    const { module } = await runnerImport(pages)
    const { cacheDir, openSleeves } = await import('./sleeve-cache.mjs')
    const sleeves = openSleeves({ dir: cacheDir(root, env), mode: 'cache', inputs: module.sleeveInputs() })
    const diff = new Set(files.map(file => /^public\/module-sleeves\/([^/]+)\.svg$/.exec(file)?.[1]).filter(Boolean))
    return readdirSync(join(root, 'public/module-sleeves')).filter(name => name.endsWith('.svg')).map(name => name.slice(0, -4))
      .filter(name => diff.has(name) || !sleeves.listed(module.sleeveSvg(name))).length
  } catch { return undefined }
  finally {
    if (previous === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previous
  }
}

// --- The lines that close a run ------------------------------------------------------------------------------------------------

/** What a draft's module gates report as owed (scripts/modules.mjs warnOwed, scripts/owed.mjs printOwed). */
export const OWED_LINE = /^(?:Release evidence still to come \(draft\): |::warning title=Release evidence still to come::)(.+)$/gm
/** The module gates' line when the narrower scope would judge differently (decision D1). */
export const SHADOW_LINE = /^scope shadow: .+$/gm

/** The module-pr.yml jobs a plan runs besides the contract part. */
export function planJobs(plan, scope) {
  return ['module-contract', ...plan.parts.length ? ['module-suites'] : [], ...scope?.windows ? ['module-paths-windows'] : [], ...scope?.logger ? ['core-logger-host'] : [],
    ...scope?.elemod ? ['elemod-source'] : [], ...scope?.modules ? ['octatrack-source'] : [], ...plan.sdk ? ['coldfire-cases'] : []]
}
/** A step this computer does not run: where it runs instead, or that nothing runs it for this pull request. */
export const notRunLine = (step, job, jobs) => jobs.includes(job) ? 'Not run here, runs in CI job ' + job + ': ' + step : 'Not run anywhere for this PR: ' + step

/** The steps a check on this computer cannot run for the plan: CI-only jobs, and the ColdFire cases without the compiler. */
export function notRunHere({ plan, scope, sdkHere, compiler, platform = process.platform }) {
  const jobs = planJobs(plan, scope), lines = []
  if (scope?.modules) lines.push(notRunLine('the Octatrack packages rebuilt from source in the pinned image', 'octatrack-source', jobs))
  if (scope?.elemod) lines.push(notRunLine('the elemod packages rebuilt from source in the pinned image', 'elemod-source', jobs))
  if (scope?.windows && platform !== 'win32') lines.push(notRunLine('the module gates and sdk:check on Windows', 'module-paths-windows', jobs))
  // sdk:check's ColdFire cases skip themselves without m68k-elf-gcc on PATH; CI runs them in coldfire-cases wherever it runs the suite.
  if (sdkHere && !compiler) lines.push(notRunLine('the ColdFire cases of sdk:check (no m68k-elf-gcc on PATH)', 'coldfire-cases', jobs))
  return lines
}

/** The verdict's tail for a passed run: what is owed before ready and what this computer did not run. */
export function passedWith(owed, notRun) {
  const parts = [...owed ? [owed + ' owed before ready'] : [], ...notRun ? [notRun + ' not run here'] : []]
  return parts.length ? ', with ' + parts.join(' and ') : ''
}

/** scripts/check-measured.json with one step's row from this run: its wall and CPU seconds here, and its peak memory where it was
 * sampled (`mb`), or its seconds on CI. */
export function recordMeasured(table, step, { seconds, cpu, ci, mb }) {
  const round = value => value === null || value === undefined ? null : Math.round(value * 10) / 10
  const row = { ci: null, local: null, cpu: null, ...table[step] }
  return { ...table, [step]: ci ? { ...row, ci: round(seconds) } : { ...row, local: round(seconds), cpu: round(cpu), ...mb === undefined ? {} : { mb } } }
}

/** The summed resident memory, in MB, of `pid` and every process under it, from the text of `ps -A -o pid=,ppid=,rss=` (RSS in KiB). */
export function treeRssMb(text, pid) {
  const rss = new Map(), children = new Map()
  for (const line of text.split('\n')) {
    const [id, parent, kib] = line.trim().split(/\s+/).map(Number)
    if (!id) continue
    rss.set(id, kib || 0)
    children.set(parent, [...children.get(parent) ?? [], id])
  }
  let kib = 0
  for (const seen = new Set(), next = [pid]; next.length;) {
    const id = next.pop()
    if (seen.has(id)) continue
    seen.add(id)
    kib += rss.get(id) ?? 0
    next.push(...children.get(id) ?? [])
  }
  return kib / 1024
}
/** Samples the process tree under `pid` once a second (Linux, WSL and macOS); the returned function stops and gives its peak in MB,
 * at least `largest` bytes: the peak of the tree's largest process (RECORD_PARENT), all a step shorter than a sample is seen by. */
export function sampleTree(pid, { every = 1000 } = {}) {
  let peak = 0
  const sample = () => { try { peak = Math.max(peak, treeRssMb(execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss='], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }), pid)) } catch { /* ps missing: no figure */ } }
  sample()
  const timer = setInterval(sample, every)
  return largest => { clearInterval(timer); peak = Math.max(peak, (largest || 0) / 1024 ** 2); return peak ? Math.round(peak) : undefined }
}

/** A Python parent that runs a step, passes signals on, exits as the step did, and writes to descriptor 3 the CPU of the step and
 * everything it waited for (as scripts/sdk-check.mjs measures a host test). */
const PARENT = ['import os, resource, signal, subprocess, sys', 'child = subprocess.Popen(sys.argv[1:])',
  'for number in (signal.SIGINT, signal.SIGTERM): signal.signal(number, lambda n, _: child.send_signal(n))',
  'code = child.wait()', 'usage = resource.getrusage(resource.RUSAGE_CHILDREN)']
export const CPU_PARENT = [...PARENT, "os.write(3, b'%.3f' % (usage.ru_utime + usage.ru_stime))", 'sys.exit(code if code >= 0 else 128 - code)'].join('\n')
/** CPU_PARENT for npm run check -- --record: after the CPU, the peak resident memory of the largest process it waited for, in bytes
 * (ru_maxrss counts KiB on Linux, bytes on macOS). */
export const RECORD_PARENT = [...PARENT, "os.write(3, b'%.3f %d' % (usage.ru_utime + usage.ru_stime, usage.ru_maxrss * (1 if sys.platform == 'darwin' else 1024)))",
  'sys.exit(code if code >= 0 else 128 - code)'].join('\n')
