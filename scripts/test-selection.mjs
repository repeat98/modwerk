// SPDX-License-Identifier: GPL-3.0-or-later
// Test selection in shadow mode: the narrower selections of decisions D2 (Vitest), D3 (SDK jobs) and D9 (a release that
// replaces its own package), computed beside a check run from the same diff and compared with what the run's own steps did.
// It runs only under "selectionShadow": "report" (scripts/check-policy.json, shipped "off") and changes nothing that blocks:
// the plan, the steps, the verdict, the exit code and the rerun record are the same with it on or off. It prints one summary
// line and one line per test or job a decision would have skipped that failed here, and keeps a record for --report, the
// evidence a flip of D2, D3 or D9 needs (docs/CHECKS.md). Only scripts/check.mjs and its test import this file.
//
//   node scripts/test-selection.mjs --base <commit> [--head <commit>] --list   what each decision would select and skip
//   node scripts/test-selection.mjs --report --since <YYYY-MM-DD> [--local]    the records, from CI's annotations or this clone
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, posix, relative, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { AGGREGATES } from './aggregate-rows.mjs'
import { readChangeScope, reachesSdkSuite } from './change-scope.mjs'
import { changedModules } from './changed-modules.mjs'
import { GATE_INPUTS, VERDICT_FILES } from './checks.mjs'
import { diffEntries } from './diff-entries.mjs'
import { affectedTests, planPrChecks, testCandidates } from './pr-check-plan.mjs'
import { count, readWorkUnits } from './work-units.mjs'

export const ANNOTATION = 'Selection shadow'
export const RECORD_PREFIX = 'record v1 '
/** The local record, under the clone's common Git directory, so every work tree of the clone adds to one file. */
export const RECORD_FILE = 'modwerk-cache/selection-shadow.jsonl'
export const REACH_PATH = 'scripts/sdk-reach.json'
const RECORD_BYTES = 2048, MISSED_KEPT = 50, ANNOTATIONS = 5
// filesScanned is printed as headroom at 70 % of this, never judged: library growth never fails a run.
const SCAN_CAP = 5000

// --- What reads the library ----------------------------------------------------------------------------------------------------

/** The catalogue files: the Octatrack catalogue, the generated lists and every aggregate scripts/aggregate-rows.mjs splits by row. */
const CATALOGUE = [...new Set(['sdk/catalog.json', 'module-documents.json', 'machine-modules.json', 'module-changelogs.json',
  ...AGGREGATES.filter(path => path !== 'sdk/catalog.json').map(path => basename(path))])]
const TREE = /sdk\/(?:[a-z0-9-]+|\$\{[^}]*\})\/modules\b|sdk\/drafts\b|\bmoduleFolders\(|\blistedModuleTests\(/
// What a release publishes is module data too: its packages, effect files, sleeves and media (widened 9 Dec 2026: the SDK reach
// seed found a test that reads published packages by path).
const PUBLISHED = /public\/(?:octatrack-modules|zoom-effects|module-sleeves|module-media)\b|['"`](?:octatrack-modules|zoom-effects|module-sleeves|module-media)['"`/]/
const globPatterns = text => [...text.matchAll(/import\.meta\.glob(?:<[^>]*>)?\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*"|`[^`]*`)/g)].map(match => match[1])
/** What a source names of the library, or null: a catalogue file, a module tree, published module data, or an import.meta.glob
 * over module folders. */
export function libraryName(text) {
  const named = CATALOGUE.find(name => text.includes(name)) ?? TREE.exec(text)?.[0] ?? PUBLISHED.exec(text)?.[0] ?? (globPatterns(text).some(pattern => pattern.includes('/modules/')) ? 'import.meta.glob over /modules/' : null)
  return named ?? null
}
/** The same for a Python file, which builds a tree's path from quoted segments ('sdk' / 'octatrack' / 'modules'). */
const pythonLibraryName = text => libraryName(text) ?? /["'](?:modules|drafts)["'/]/.exec(text)?.[0] ?? /\b(?:octamod|modwerk)\.module\.json\b/.exec(text)?.[0] ?? null

/** The scripts whose verdict is a gate (scripts/checks.mjs VERDICT_FILES with gate, and GATE_INPUTS). */
const GATE_SCRIPTS = [...VERDICT_FILES.filter(item => item.gate).map(item => item.path), ...GATE_INPUTS]
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Whether a text names a path: a folder by its path, a file by its name after a slash, a quote or a space. */
const namesPath = (text, path) => path.endsWith('/') ? text.includes(path.slice(0, -1)) : new RegExp('(?:^|[/\'"`\\s])' + escape(basename(path)) + '(?![\\w.-])').test(text)
const gateScriptName = text => GATE_SCRIPTS.find(path => namesPath(text, path)) ?? null
/** The npm scripts of package.json whose command runs a gate script. */
export const gateNpmScripts = scripts => Object.entries(scripts ?? {}).filter(([, command]) => gateScriptName(command)).map(([name]) => name).sort()

// --- D2: the Vitest files that read the catalogue directly or name the module ----------------------------------------------------

const CODE_IN_MODULE = /^sdk\/(?:[a-z0-9-]+\/modules|drafts)\/.+\.(?:[cm]?js|tsx?)$/
/** Why D2 does not apply to a change, or null when it does. */
export function d2Why(changed, files) {
  if (changed.all) return changed.reason ?? 'the whole library changed'
  const other = (changed.inert ?? []).find(path => !/^changelog\/[^/]+\.md$/.test(path))
  if (other) return other + ' is no module path and no release note'
  const code = files.find(path => CODE_IN_MODULE.test(path))
  return code ? code + ' is code in a module folder' : null
}

const IMPORT = /\bfrom\s*(['"])([^'"]+)\1|\bimport\s*\(\s*(['"])([^'"]+)\3\s*\)|\bimport\s+(['"])([^'"]+)\5/g
const EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '.cjs', '.json', '/index.ts', '/index.tsx', '/index.js']
/** The files a relative import may name, from the importing file's folder (Vite's and TypeScript's resolution, without aliases). */
export function importTargets(from, specifier) {
  if (!specifier.startsWith('.')) return []
  const target = posix.normalize(posix.join(posix.dirname(from), specifier.split('?')[0]))
  const stems = /\.[cm]?js$/.test(target) ? [target, target.replace(/\.([cm]?)js$/, '.$1ts'), target.replace(/\.js$/, '.tsx')] : [target]
  return stems.flatMap(stem => EXTENSIONS.map(extension => stem + extension))
}
const imports = (file, text) => [...text.matchAll(IMPORT)].flatMap(match => importTargets(file, match[2] ?? match[4] ?? match[6]))

/** The hubs: sources under src/ and scripts/ that read the library (libraryName). `read` returns a file's text or null. */
export const findHubs = (sources, read) => sources.filter(path => { const text = read(path); return text !== null && libraryName(text) !== null }).sort()

/**
 * D2's selection: { selected, skipped }, both sorted. A candidate is selected when it (a) imports a hub (one hop), (b) reads the
 * library itself, (c) names a gate script or an npm script that runs one, (d) names a changed module's id, its folder or a changed
 * path, or (e) is a gate test (scripts/checks.mjs gateTest, through the planner).
 */
export function d2Selection({ candidates, read, hubs, gateTests, npmGates, modules, files }) {
  const hubSet = new Set(hubs), gates = new Set(gateTests)
  const ids = modules.map(module => new RegExp('[\'"`/]' + escape(module.id) + '[\'"`/]'))
  const scripts = npmGates.map(name => new RegExp('[\'"`\\s]' + escape(name) + '[\'"`\\s]'))
  const selected = [], skipped = []
  for (const file of candidates) {
    const text = read(file) ?? ''
    const take = gates.has(file) || imports(file, text).some(target => hubSet.has(target)) || libraryName(text) !== null || gateScriptName(text) !== null
      || scripts.some(pattern => pattern.test(text)) || ids.some(pattern => pattern.test(text))
      || modules.some(module => text.includes(module.folder)) || files.some(path => text.includes(path))
    ;(take ? selected : skipped).push(file)
  }
  return { selected: selected.sort(), skipped: skipped.sort() }
}

// --- D3: the SDK jobs declared to read the library, and the changed modules' own host tests ---------------------------------------

/** Why D3 does not apply, or null when it does: every changed path the SDK suite reads belongs to a changed module. */
export function d3Why(changed) {
  if (changed.all) return changed.reason ?? 'the whole library changed'
  const reaching = (changed.inert ?? []).find(reachesSdkSuite)
  return reaching ? reaching + ' reaches the SDK suite and belongs to no module' : null
}

const HOST = /^(sdk\/[a-z0-9-]+\/modules\/[^/]+)\//
const MODULE_CODE = /^sdk\/(?:[a-z0-9-]+\/modules|drafts)\//
const jobFile = name => name.includes('/') ? name : 'sdk/tests/' + name
const PY_IMPORT = /^[ \t]*(?:from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#]+)|import[ \t]+([^\n#]+))/gm
const PY_FILE = /['"]([^'"\n]*\.py)['"]/g
const PY_DYNAMIC = /\b(?:import_module|__import__|run_path|load_source|exec)\s*\(/
const PY_PROCESS = /\bsubprocess\b|\bPopen\b|\bos\.(?:system|popen|exec\w*|spawn\w*|fork)\b|\bpty\.spawn\b|\bmultiprocessing\b/
/** The paths a Python file may load, as path suffixes: each imported module and its submodules ('a/b' for `import a.b`, under
 * whatever folder sys.path holds), and each file it names for importlib (spec_from_file_location). */
function pythonLoads(text) {
  const loads = []
  for (const match of text.matchAll(PY_IMPORT)) {
    const from = match[1]?.replace(/^\.+/, '').split('.').filter(Boolean) ?? null
    const names = (match[2] ?? match[3]).replace(/[()]/g, '').split(',').map(item => item.trim().split(/\s+/)[0]).filter(item => /^[\w.]+$/.test(item))
    for (const name of from ? names.map(item => [...from, item]) : names.map(item => item.split('.')))
      for (let depth = 1; depth <= name.length; depth++) loads.push(...[name.slice(0, depth).join('/') + '.py', name.slice(0, depth).join('/') + '/__init__.py'])
  }
  for (const match of text.matchAll(PY_FILE)) loads.push(match[1].replace(/^(?:\.\.?\/)+/, ''))
  return loads
}
/** A Python job's own file and every tracked file it may load, at any depth: a suffix matches wherever it lives, so a closure is
 * wider than Python's and selects more, never less. `pythonFiles` are the checkout's .py paths. */
function pythonClosure(name, read, pythonFiles) {
  const byName = new Map()
  for (const path of pythonFiles) byName.set(basename(path), [...byName.get(basename(path)) ?? [], path])
  const seen = new Set(), queue = [jobFile(name)]
  while (queue.length) {
    const path = queue.pop()
    if (seen.has(path)) continue
    const text = read(path)
    if (text === null) continue
    seen.add(path)
    if (!path.endsWith('.py')) continue
    for (const suffix of pythonLoads(text)) queue.push(...(byName.get(basename(suffix)) ?? []).filter(file => file === suffix || file.endsWith('/' + suffix)))
  }
  return [...seen]
}
/**
 * Why a row of scripts/sdk-reach.json is not honoured, or null: checked on every run, never trusted from the last one. A row is not
 * honoured when the job or any file it may load names the library, a gate script or module code, loads code by a name this cannot
 * follow, or starts a process (whose reads cannot be seen) and the row's reason is the seeding scan's (`why` starts "static scan").
 */
export function rowProblem(name, read, { why = '', pythonFiles = [] } = {}) {
  if (GATE_SCRIPTS.includes(jobFile(name))) return 'it is a gate (scripts/checks.mjs VERDICT_FILES)'
  const files = pythonClosure(name, read, pythonFiles)
  if (!files.length) return 'its file cannot be read'
  for (const file of files) {
    const text = read(file), who = file === jobFile(name) ? 'it' : file, named = pythonLibraryName(text) ?? gateScriptName(text)
    if (MODULE_CODE.test(file)) return 'it may load module code ' + file
    if (named) return who + ' names ' + named
    if (PY_DYNAMIC.test(text) || (/spec_from_file_location/.test(text) && !text.match(PY_FILE))) return who + ' loads code by a name this check cannot follow'
    if (PY_PROCESS.test(text) && /^static scan\b/.test(why)) return who + ' starts a process, and the row has no reason written by hand'
  }
  return null
}

/**
 * D3's selection over `jobs`: { selected, skipped, ignored } (ignored: the rows not honoured, each with its reason). A job without
 * an honoured row is selected; a module host test is selected when it is a changed module's own, or names a changed module's
 * folder or a catalogue file; the other host tests and the honoured rows are skipped.
 */
export function d3Selection({ jobs, rows, read, modules, pythonFiles }) {
  const folders = modules.map(module => module.folder), selected = [], skipped = [], ignored = []
  for (const job of jobs) {
    const host = HOST.exec(job)?.[1]
    let take
    if (host) {
      const text = read(job) ?? ''
      take = folders.includes(host) || folders.some(folder => text.includes(folder)) || CATALOGUE.some(name => text.includes(name))
    } else if (!Object.hasOwn(rows, job)) take = true
    else {
      const problem = rowProblem(job, read, { why: rows[job], pythonFiles })
      if (problem) ignored.push({ job, why: problem })
      take = !!problem
    }
    ;(take ? selected : skipped).push(job)
  }
  return { selected: selected.sort(), skipped: skipped.sort(), ignored }
}

// --- D9: a release that deletes only its own previous package ----------------------------------------------------------------

/** Why scripts/change-scope.mjs readChangeScope sets `wide`, one reason per path: a deletion, a symbolic link or submodule, and for a
 * diff against the working tree (`nonRegular`) a path that is no regular file on disk. */
export function wideReasons(entries, nonRegular = []) {
  const odd = new Set(nonRegular)
  return entries.flatMap(entry => entry.status === 'D' ? [{ path: entry.path, reason: 'deleted' }]
    : [entry.oldMode, entry.newMode].some(mode => mode === '120000' || mode === '160000') ? [{ path: entry.path, reason: 'a symbolic link or submodule' }]
      : odd.has(entry.path) ? [{ path: entry.path, reason: 'not a regular file' }] : [])
}

const PACKAGE = /^public\/octatrack-modules\/([^/]+)\/([^/]+\.mwrm)$/
/** The ways a file names a package `<id>/<name>.mwrm`: that path, with Windows separators (one backslash, or two as a string literal
 * writes it), and in `parts`, the file name alone in quotes, which names it in a file that also names the id, as a path built from
 * parts does (join(dir, 'alpha', '0.1.0.mwrm')). Another module's package of the same version names it nowhere. */
const spellings = name => { const [id, file] = name.split('/'); return { id, whole: [name, id + '\\' + file, id + '\\\\' + file], parts: ['\'', '"', '`'].map(quote => quote + file) } }
/**
 * Whether D9 applies: { applies, why, deleted, plan }. Every wide reason must be a deleted Octatrack package replaced in the same
 * diff, of a module whose manifest exists at the head, that no file at the head names (`references`: spelling -> files, for
 * each of its `spellings`) but Markdown and the module's own evidence; and the plan without the deletions must not be full. `plan`
 * is that plan, the arm's.
 */
export function d9Decision({ entries, nonRegular, scope, headHas, references }) {
  const reasons = wideReasons(entries, nonRegular), no = why => ({ applies: false, why, deleted: [] })
  if (!reasons.length) return no('no deleted package')
  const added = entries.filter(entry => entry.status === 'A').map(entry => entry.path)
  for (const { path, reason } of reasons) {
    const match = reason === 'deleted' && PACKAGE.exec(path)
    if (!match) return no(path + ' (' + reason + ') stays wide')
    if (!added.some(file => PACKAGE.exec(file)?.[1] === match[1])) return no(path + ': no new package in the same folder')
    if (!headHas('sdk/octatrack/modules/' + match[1] + '/octamod.module.json')) return no(path + ': the module has no manifest at the head')
  }
  const names = reasons.map(({ path }) => PACKAGE.exec(path).slice(1).join('/')), named = references([...new Set(names.flatMap(name => Object.values(spellings(name)).flat()))])
  for (const name of names) {
    const { id, whole, parts } = spellings(name), withId = new Set(named.get(id) ?? []), at = spelling => named.get(spelling) ?? []
    const file = [...whole.flatMap(at), ...parts.flatMap(at).filter(path => withId.has(path))]
      .find(path => !/\.md$/i.test(path) && !path.startsWith('sdk/octatrack/modules/' + id + '/evidence/'))
    if (file) return no(file + ' names ' + name)
  }
  const plan = planPrChecks({ ...scope, wide: false })
  if (plan.full) return no('the plan is full without the deletions')
  return { applies: true, why: null, deleted: reasons.map(({ path }) => path), plan }
}

/** The steps a flag of the plan starts, for a flag only the full plan sets. The draft doctor's flags start no step of their own: its
 * run is judged by d9Misses from its output. */
const DROPPED = { types: ['typecheck'], bundle: ['build:bundle'], sdk: ['sdk:check'], licenses: ['licenses:check'], metadata: ['machines:check', 'modules:check'],
  native: ['elekloader:check', 'modules:compat'], docContracts: ['sdk:imports:check'], doctor: [], doctorTooling: [] }
/** What the arm runs less of than the full plan: lint (its lintFiles, or none), test (the import graph) and every flag only the full plan sets. */
export const narrowed = (full, arm) => [...full.lint ? ['lint'] : [], 'test', ...Object.keys(DROPPED).filter(flag => full[flag] && !arm[flag])]

/** The files an ESLint run names with an error, relative to `root`: its stylish output starts each file with the absolute path, then
 * one line per problem ("  1:1  error  …"). A file with warnings only failed nothing. */
export function eslintFiles(output, root) {
  const files = new Set()
  let file = null
  for (const line of stripVTControlCharacters(output).split('\n')) {
    if (/^(?:\/|[A-Za-z]:[\\/])\S/.test(line)) file = relative(root, line.trim()).split('\\').join('/')
    else if (file && /^\s+\d+:\d+\s+error\s/.test(line)) files.add(file)
  }
  return [...files]
}

// --- Misses --------------------------------------------------------------------------------------------------------------------

/** A Vitest run judged against a selection: the failed files outside it (`flaky`: those that passed alone), and whether a red run
 * named no file (`unattributed`, a miss for an arm that skips any file). */
export function vitestMisses({ passed, failed = [], flaky = [], selection, skipsAny }) {
  const missed = failed.filter(file => !selection.has(file))
  return { missed, flaky: missed.filter(file => flaky.includes(file)), unattributed: passed === false && !failed.length && skipsAny }
}

/** An SDK run judged against a selection: its failed jobs outside it. A red run with no failed job failed before or outside its
 * jobs (a preflight), which no selection decides. */
export function jobMisses({ passed, results, selection }) {
  if (passed === false && !results.some(result => !result.ok)) return { notComputed: 'sdk:check failed before or outside its jobs' }
  return { missed: results.filter(result => !result.ok && !selection.has(result.job)).map(result => result.job), flaky: [], unattributed: false }
}

/** D9's misses: a dropped step that failed, a red draft doctor the arm runs less of, a red lint naming a file outside lintFiles, a red
 * test outside the arm's import graph (built only then: `graph()`). `doctor` is the draft doctor's run { passed, output }. */
export async function d9Misses({ narrowed: steps, arm, failedSteps, lint, test, doctor, graph }) {
  const missed = [], flaky = []
  let unattributed = false
  for (const flag of steps) for (const step of DROPPED[flag] ?? []) if (failedSteps.includes(step) && !missed.includes(step + ' (dropped)')) missed.push(step + ' (dropped)')
  // An arm without `doctor` runs no draft doctor; one that keeps it runs its library tests only (scripts/check-entry.mjs draftDoctorFilter).
  if (doctor?.passed === false && !arm.doctor && steps.some(flag => flag === 'doctor' || flag === 'doctorTooling')) missed.push('draft doctor (dropped)')
  else if (doctor?.passed === false && steps.includes('doctorTooling')) {
    const kinds = [...stripVTControlCharacters(doctor.output ?? '').matchAll(/^\s*(?:FAIL|×)\s.*?\bdraft doctor \((library|tooling)\): /gm)].map(match => match[1])
    if (!kinds.length) unattributed = true
    else if (kinds.includes('tooling')) missed.push('draft doctor (tooling): a test the arm does not run')
  }
  if (lint?.passed === false) {
    const files = eslintFiles(lint.output ?? '', lint.root)
    if (!files.length) unattributed = true
    for (const file of files) if (!(arm.lint ? arm.lintFiles : []).includes(file)) missed.push('lint: ' + file)
  }
  if (test?.passed === false) {
    if (!test.failed.length) unattributed = true
    else {
      const result = vitestMisses({ ...test, selection: new Set(await graph()), skipsAny: true })
      missed.push(...result.missed)
      flaky.push(...result.flaky)
    }
  }
  return { missed, flaky, unattributed }
}

// --- The record and the lines ----------------------------------------------------------------------------------------------------

export const selectionHash = list => createHash('sha256').update([...list].sort().join('\n')).digest('hex')
const LEAD = 'selection shadow (report only; the full run is the verdict): '

/** The record cut to RECORD_BYTES: the longest list of misses loses entries first, then the module list. */
export function fitRecord(record) {
  const fitted = structuredClone(record), size = () => Buffer.byteLength(JSON.stringify(fitted))
  while (size() > RECORD_BYTES) {
    const arm = ['d2', 'd3', 'd9'].map(name => fitted[name]).filter(item => item?.missed?.length).sort((a, b) => b.missed.length - a.missed.length)[0]
    if (arm) { arm.missed.pop(); arm.truncated = true; continue }
    if (fitted.changed?.modules?.length) { fitted.changed.modules.pop(); fitted.changed.truncated = true; continue }
    if (fitted.ignored?.length) { fitted.ignored.pop(); continue }
    fitted.notComputed = String(fitted.notComputed ?? '').slice(0, 200)
    break
  }
  return fitted
}

const plural = (n, word, words = word + 's') => n + ' ' + (n === 1 ? word : words)
function armText(name, arm, what) {
  if (!arm) return name + ' not computed'
  if (arm.notComputed) return name + ' not computed (' + arm.notComputed + ')'
  if (arm.applies === false) return name + ' does not apply (' + arm.why + ')'
  if (name === 'D9') return 'D9 would narrow ' + arm.narrowed.join(', ') + ' (' + plural(arm.deleted.length, 'deleted package') + ')' + (arm.why ? ', ' + arm.why : '')
  if (arm.why) return name + ' applies, not judged here (' + arm.why + ')'
  return name + ' would run ' + arm.selected + ' of ' + (arm.candidates ?? arm.ran) + ' ' + what
}
/** Every miss of a record, as the lines that say so. */
export function missLines(record) {
  const lines = []
  for (const [name, arm] of [['D2', record.d2], ['D3', record.d3], ['D9', record.d9]]) {
    for (const item of arm?.missed ?? []) lines.push('selection shadow: ' + name + ' would have missed ' + item + ' (failed here' + (arm.flaky?.includes(item) ? ', passed alone' : '') + ')')
    if (arm?.unattributed) lines.push('selection shadow: ' + name + ' would have missed a failure that names no file (a red step it narrows)')
  }
  return lines
}
/** The summary line, then the misses; in CI a notice that carries the record and at most four warnings. */
export function shadowLines(record, { ci = false } = {}) {
  const misses = missLines(record)
  const summary = LEAD + (record.notComputed ? 'not computed (' + record.notComputed + ').'
    : [armText('D2', record.d2, 'Vitest files'), armText('D3', record.d3, 'SDK jobs'), armText('D9', record.d9)].join(', ')
      + (misses.length ? '; ' + plural(misses.length, 'miss', 'misses') + ' below.' : '; none of the skipped failed.'))
  const ignored = (record.ignored ?? []).map(({ job, why }) => 'sdk-reach: row ' + job + ' ignored: ' + why)
  const headroom = record.cost?.filesScanned >= 0.7 * SCAN_CAP ? ['Headroom: selection-shadow scanned ' + record.cost.filesScanned + ' files of ' + SCAN_CAP + ' (' + Math.round(100 * record.cost.filesScanned / SCAN_CAP) + ' %); see docs/CHECKS.md'] : []
  if (!ci) return [summary, ...misses, ...ignored, ...headroom]
  // Workflow commands end at a line break, and % starts an escape.
  const message = text => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  const warnings = misses.length + ignored.length > ANNOTATIONS - 1 ? [...[...misses, ...ignored].slice(0, ANNOTATIONS - 2), 'and ' + (misses.length + ignored.length - ANNOTATIONS + 2) + ' more'] : [...misses, ...ignored]
  return ['::notice title=' + ANNOTATION + '::' + message(summary + ' ' + RECORD_PREFIX + JSON.stringify(fitRecord(record))),
    ...warnings.map(line => '::warning title=' + ANNOTATION + '::' + message(line)), ...headroom]
}

// --- The shadow of one check run ----------------------------------------------------------------------------------------------

function git(root, args, input) {
  count('gitSpawns')
  return execFileSync('git', args, { cwd: root, input, encoding: 'utf8', stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 })
}
/** The files at the head (null: the working tree) that name each pattern, from one `git grep` over the whole tree. */
function referencesAt(root, head) {
  return patterns => {
    const found = new Map(patterns.map(pattern => [pattern, []]))
    if (!patterns.length) return found
    count('gitSpawns')
    const result = spawnSync('git', ['grep', '-I', '-o', '-F', '--null', ...head ? [] : ['--untracked'], ...patterns.flatMap(pattern => ['-e', pattern]), ...head ? [head] : [], '--'],
      { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
    if (result.status > 1 || result.error) throw new Error('git grep failed: ' + (result.error?.message ?? result.stderr.trim()))
    for (const line of result.stdout.split('\n').filter(Boolean)) {
      const [name, match] = line.split('\0'), path = head ? name.slice(head.length + 1) : name
      if (found.has(match) && !found.get(match).includes(path)) found.get(match).push(path)
    }
    return found
  }
}
/** A reader of the checkout's files that counts what it read and keeps each text. */
function reader(root) {
  const texts = new Map()
  const read = path => {
    if (!texts.has(path)) {
      let text = null
      try { text = readFileSync(join(root, path), 'utf8') } catch { /* no such file */ }
      texts.set(path, text)
    }
    return texts.get(path)
  }
  return { read, scanned: () => [...texts.values()].filter(text => text !== null).length }
}
/** The checkout's Python files, which a job may load from any folder it adds to sys.path. */
const pythonSources = root => git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.py']).split('\0').filter(Boolean)
export const hubSources = root => git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'src', 'scripts']).split('\0')
  .filter(path => /\.(?:[cm]?[jt]s|tsx)$/.test(path) && !/\.test\.[cm]?[jt]sx?$/.test(path) && existsSync(join(root, path)))
const readRows = read => { const text = read(REACH_PATH); return text === null ? {} : JSON.parse(text) }
const packageScripts = read => { try { return JSON.parse(read('package.json') ?? '{}').scripts ?? {} } catch { return {} } }
/** The first line of what was thrown, an Error or not. */
const firstLine = error => String(error?.message ?? error).split('\n')[0]
const arm = async work => { try { return await work() } catch (error) { return { notComputed: firstLine(error) } } }

/** The facts every arm shares: the changed set, the diff's entries, and what is not a regular file on disk. */
function changeFacts(root, base, head) {
  const changed = changedModules({ root, base, head, warn: () => {} })
  const { commit, entries, head: headCommit } = diffEntries({ root, base, head, warn: () => {} })
  const nonRegular = headCommit ? [] : entries.filter(entry => { try { return !lstatSync(join(root, entry.path)).isFile() } catch { return true } }).map(entry => entry.path)
  return { changed, commit, entries, nonRegular, headCommit }
}
const headHasAt = (root, head) => path => {
  if (!head) return existsSync(join(root, path))
  count('gitSpawns')
  return spawnSync('git', ['cat-file', '-e', head + ':' + path], { cwd: root, stdio: 'ignore' }).status === 0
}

/**
 * One check run's shadow: prints its lines and keeps its record. `skip` is why it computes nothing (no base, a documentation-only
 * plan, carried steps, an interrupted run, suites that never started). `test` { key, passed, failed, flaky }, `lint`
 * { passed, output }, `sdk` { passed, results (the file sdk-check.mjs wrote under MODWERK_JOB_RESULTS) }, `doctor` the draft
 * doctor's run { passed, output }, `failedSteps` the names of the other red steps. It never throws: an error is the record's reason.
 */
export async function selectionShadow({ root, base, head, scope, plan, part, tree, skip, verdict, test, lint, sdk, doctor, failedSteps = [], env = process.env, log = console.log }) {
  const started = performance.now(), cpu = process.cpuUsage(), files = reader(root)
  const record = { v: 1, at: new Date().toISOString(), where: env.GITHUB_ACTIONS ? 'ci' : 'local', run: env.GITHUB_RUN_ID ?? null, job: part ?? 'whole', pr: pullNumber(env),
    base: null, head: null, verdict: verdict ? 'passed' : 'failed', changed: null, d2: null, d3: null, d9: null, notComputed: skip ?? null }
  try {
    if (!skip) Object.assign(record, await judgeShadow({ root, base, head, scope, plan, read: files.read, test, lint, sdk, doctor, failedSteps }))
  } catch (error) { record.notComputed = firstLine(error) } finally {
    // Both units are declared for the step (scripts/checks.mjs): a run that spawned nothing or built no graph still says so.
    count('gitSpawns', 0)
    count('graphBuilds', 0)
  }
  if (!record.head && tree) record.head = 'tree:' + tree
  try {
    const used = process.cpuUsage(cpu)
    const spawns = env.MODWERK_WORK_UNITS ? readWorkUnits(env.MODWERK_WORK_UNITS).filter(item => item.step === env.MODWERK_WORK_STEP && item.unit === 'gitSpawns').reduce((sum, item) => sum + item.n, 0) : null
    record.cost = { ms: Math.round(performance.now() - started), cpuMs: Math.round((used.user + used.system) / 1000), gitSpawns: spawns, filesScanned: files.scanned() }
    for (const line of shadowLines(record, { ci: !!env.GITHUB_ACTIONS })) log(line)
    if (!env.GITHUB_ACTIONS) {
      const common = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim(), path = join(common, RECORD_FILE)
      mkdirSync(dirname(path), { recursive: true })
      appendFileSync(path, JSON.stringify(fitRecord(record)) + '\n')
    }
  } catch (error) { log(LEAD + 'its record was not kept (' + firstLine(error) + ').') }
  return record
}
function pullNumber(env) {
  try { return JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request?.number ?? null } catch { return null }
}

/** The record's change, arms and base and head commits, without printing or keeping anything. */
export async function judgeShadow({ root, base, head, scope, plan, read = reader(root).read, test = null, lint = null, sdk = null, doctor = null, failedSteps = [] }) {
  const facts = changeFacts(root, base, head), { changed } = facts, files = scope?.files ?? facts.entries.map(entry => entry.path)
  const out = { base: facts.commit, head: facts.headCommit }
  out.changed = { all: changed.all, modules: changed.modules.map(module => (module.machine ?? '?') + '/' + module.id), inert: (changed.inert ?? []).length }
  out.d2 = await arm(async () => {
    const why = d2Why(changed, files)
    if (why) return { applies: false, why }
    if (!test) return { applies: true, why: 'no Vitest run in this part' }
    const candidates = testCandidates(root)
    count('gitSpawns')
    const hubs = findHubs(hubSources(root), read)
    const { selected, skipped } = d2Selection({ candidates, read, hubs, gateTests: planPrChecks({ files }).gateTests, npmGates: gateNpmScripts(packageScripts(read)), modules: changed.modules, files })
    const misses = vitestMisses({ ...test, selection: new Set(selected), skipsAny: skipped.length > 0 })
    return { applies: true, why: null, candidates: candidates.length, selected: selected.length, selection: selectionHash(selected), ...cut(misses) }
  })
  out.d3 = await arm(async () => {
    const why = d3Why(changed)
    if (why) return { applies: false, why }
    if (!sdk) return { applies: true, why: 'no SDK job ran in this part' }
    const results = readJobResults(sdk.results), jobs = results.map(result => result.job)
    const { selected, ignored } = d3Selection({ jobs, rows: readRows(read), read, modules: changed.modules, pythonFiles: pythonSources(root) })
    out.ignored = ignored
    const misses = jobMisses({ passed: sdk.passed, results, selection: new Set(selected) })
    if (misses.notComputed) return misses
    return { applies: true, why: null, ran: jobs.length, selected: selected.length, selection: selectionHash(selected), ...cut(misses) }
  })
  out.d9 = await arm(async () => {
    const decision = d9Decision({ entries: facts.entries, nonRegular: facts.nonRegular, scope, headHas: headHasAt(root, facts.headCommit), references: referencesAt(root, facts.headCommit) })
    if (!decision.applies) return { applies: false, why: decision.why }
    const steps = narrowed(plan, decision.plan)
    const misses = await d9Misses({ narrowed: steps, arm: decision.plan, failedSteps, lint: lint && { ...lint, root }, test, doctor, graph: async () => {
      count('graphBuilds')
      count('gitSpawns')
      return affectedTests(root, { ...scope, wide: false }, decision.plan)
    } })
    return { applies: true, why: null, deleted: decision.deleted, narrowed: steps, ...cut(misses) }
  })
  return out
}
const cut = misses => ({ ...misses, missed: misses.missed.slice(0, MISSED_KEPT) })
function readJobResults(path) {
  let text = ''
  try { text = readFileSync(path, 'utf8') } catch { /* no job ran */ }
  return text.split('\n').filter(Boolean).map(line => JSON.parse(line))
}

// --- The commands ---------------------------------------------------------------------------------------------------------------

/** The records in a job's annotations: the notices titled ANNOTATION that carry one, each with the job's link. */
export function annotationRecords(annotations, link = null) {
  return annotations.filter(item => item.title === ANNOTATION && item.message?.includes(RECORD_PREFIX)).flatMap(item => {
    try { return [{ ...JSON.parse(item.message.slice(item.message.indexOf(RECORD_PREFIX) + RECORD_PREFIX.length)), link }] } catch { return [] }
  })
}

const median = values => { const sorted = [...values].sort((a, b) => a - b); return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null }
/** What --report prints: per place (CI, local) and decision, where it applied, how often it was not computed, the median skipped,
 * every red run where it applied with whether its failure was inside the selection, and every miss. One record per PR head and
 * job counts, the newest winning. */
export function reportLines(records) {
  const newest = new Map()
  for (const record of records) {
    const key = [record.where, record.pr, record.head, record.job].join('|')
    if (!newest.has(key) || newest.get(key).at < record.at) newest.set(key, record)
  }
  const lines = []
  for (const where of ['ci', 'local']) {
    const mine = [...newest.values()].filter(record => record.where === where)
    lines.push((where === 'ci' ? 'CI' : 'Local') + ': ' + plural(mine.length, 'record') + ', ' + mine.filter(record => record.notComputed).length + ' not computed as a whole')
    for (const name of ['d2', 'd3', 'd9']) {
      const applied = mine.filter(record => record[name]?.applies === true), judged = applied.filter(record => record[name].selected !== undefined || record[name].narrowed)
      const prs = new Set(applied.map(record => record.pr).filter(pr => pr !== null)), heads = new Set(applied.map(record => record.pr + '@' + record.head))
      const machines = new Set(applied.flatMap(record => record.changed?.modules ?? []).map(module => module.split('/')[0]))
      const modulePrs = new Set(applied.filter(record => record.changed?.modules?.length).map(record => record.pr).filter(pr => pr !== null))
      const notComputed = mine.filter(record => record[name]?.notComputed).length
      const skipped = judged.filter(record => record[name].selected !== undefined).map(record => (record[name].candidates ?? record[name].ran) - record[name].selected)
      lines.push('  ' + name.toUpperCase() + ': applied on ' + plural(heads.size, 'head') + ' of ' + plural(prs.size, 'PR') + ' (' + modulePrs.size + ' with module changes; machines: ' + ([...machines].sort().join(', ') || 'none')
        + '), judged in ' + plural(judged.length, 'part run') + ', not computed in ' + notComputed + (skipped.length ? ', median skipped ' + median(skipped) : ''))
      for (const record of judged.filter(item => item.verdict === 'failed')) {
        const arm = record[name], inside = !arm.missed?.length && !arm.unattributed
        lines.push('    red: #' + record.pr + ' ' + record.job + ' ' + (record.link ?? record.at) + ': ' + (inside ? 'failure inside the selection' : 'MISSED'))
      }
      for (const record of judged) for (const item of record[name].missed ?? []) lines.push('    miss: #' + record.pr + ' ' + record.job + ' ' + item + (record[name].flaky?.includes(item) ? ' (flaky)' : '') + ' ' + (record.link ?? record.at))
      for (const record of judged.filter(item => item[name].unattributed)) lines.push('    miss: #' + record.pr + ' ' + record.job + ' a red step that names no file ' + (record.link ?? record.at))
    }
  }
  return lines
}

function ghLines(args) {
  return execFileSync('gh', ['api', '--paginate', ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).split('\n').filter(Boolean).map(line => JSON.parse(line))
}
/** module-pr.yml's pull-request runs since a date, their check jobs and each job's annotations, read with gh. */
function ciRecords(since) {
  const records = []
  for (const run of ghLines(['repos/{owner}/{repo}/actions/workflows/module-pr.yml/runs?event=pull_request&per_page=100&created=%3E%3D' + since, '--jq', '.workflow_runs[] | {id}'])) {
    for (const job of ghLines(['repos/{owner}/{repo}/actions/runs/' + run.id + '/jobs?per_page=100', '--jq', '.jobs[] | {id, name, html_url}'])) {
      if (!/^module-(?:contract|suites)\b/.test(job.name)) continue
      records.push(...annotationRecords(ghLines(['repos/{owner}/{repo}/check-runs/' + job.id + '/annotations?per_page=100', '--jq', '.[] | {title, message}']), job.html_url))
    }
  }
  return records
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), option = name => { const index = args.indexOf(name); return index < 0 ? null : args[index + 1] ?? null }
  const root = fileURLToPath(new URL('..', import.meta.url))
  try {
    if (args.includes('--report')) {
      const since = option('--since')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(since ?? '')) throw new Error('--report needs --since <YYYY-MM-DD>: node scripts/test-selection.mjs --report --since 2026-12-09')
      const local = () => {
        const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim()
        try { return readFileSync(join(common, RECORD_FILE), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) } catch { return [] }
      }
      const records = (args.includes('--local') ? local() : ciRecords(since)).filter(record => record.at >= since)
      for (const line of reportLines(records)) console.log(line)
    } else if (args.includes('--list') && option('--base')) {
      const base = option('--base'), head = option('--head'), { read } = reader(root)
      const scope = readChangeScope({ root, base, head, includeFiles: true, warn: message => console.error(message) })
      const { changed, entries, nonRegular, headCommit } = changeFacts(root, base, head)
      console.log('changed: ' + (changed.all ? 'all (' + changed.reason + ')' : changed.modules.map(module => module.machine + '/' + module.id).join(', ') + '; inert: ' + (changed.inert.join(', ') || 'none')))
      const show = (name, why, selected, skipped) => {
        if (why) return console.log(name + ' does not apply: ' + why)
        console.log(name + ' selects ' + selected.length + ' of ' + (selected.length + skipped.length) + ':')
        for (const item of selected) console.log('  + ' + item)
        for (const item of skipped) console.log('  - ' + item)
      }
      const d2 = d2Why(changed, scope.files)
      const two = d2 ? { selected: [], skipped: [] } : d2Selection({ candidates: testCandidates(root), read, hubs: findHubs(hubSources(root), read), gateTests: planPrChecks({ files: scope.files }).gateTests,
        npmGates: gateNpmScripts(packageScripts(read)), modules: changed.modules, files: scope.files })
      show('D2', d2, two.selected, two.skipped)
      const d3 = d3Why(changed)
      // The jobs as sdk-check.mjs lists them, the own-builder tests included.
      const env = { ...process.env }
      delete env.MODWERK_SKIP_OWN_BUILDER
      const jobs = d3 ? [] : execFileSync(process.execPath, ['scripts/sdk-check.mjs', '--list'], { cwd: root, env, encoding: 'utf8' }).split('\n').filter(Boolean)
      const three = d3 ? { selected: [], skipped: [], ignored: [] } : d3Selection({ jobs, rows: readRows(read), read, modules: changed.modules, pythonFiles: pythonSources(root) })
      show('D3', d3, three.selected, three.skipped)
      for (const { job, why } of three.ignored) console.log('sdk-reach: row ' + job + ' ignored: ' + why)
      const nine = d9Decision({ entries, nonRegular, scope, headHas: headHasAt(root, headCommit), references: referencesAt(root, headCommit) })
      console.log(nine.applies ? 'D9 applies: deletes ' + nine.deleted.join(', ') + '; narrows ' + narrowed(planPrChecks(scope), nine.plan).join(', ') : 'D9 does not apply: ' + nine.why)
    } else {
      console.error('Pass --base <commit> [--head <commit>] --list, or --report --since <YYYY-MM-DD> [--local]')
      process.exit(2)
    }
  } catch (error) { console.error(error.message); process.exit(1) }
}
