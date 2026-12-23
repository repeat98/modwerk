// Does this module fit every Modwerk workflow? Read-only: no firmware, no network; module code runs only as the
// Octatrack manifests' declarations, read by the cross-compatibility gate.
//
//   npm run module:doctor -- <module-id>
//   npm run module:doctor -- --draft <id>  # a draft under sdk/drafts/, copied under sdk/octatrack/modules/ for the run and removed after:
//                                          # its experimental lines (try it, share it), with the release lines listed as still to do
//   npm run module:doctor -- --draft <id> --release  # the same draft judged as a release: every line counts
//   npm run module:doctor -- <id> --base REF  # the module rules against the branch's merge base with REF (default upstream/main
//                                         in a fork's checkout, else origin/main, as pr:body picks it),
//                                         as pr:ready runs them: a new version's publication gates count
//   npm run module:doctor -- --all        # every catalog module and every Digitakt/Digitone module; CI runs this. It ends with
//                                         # the modules due for a re-run on the unit (scripts/retest-queue.mjs), a report only
//
// Each line is a point where a module meets an existing workflow, with the command that fixes it when it fails. Run it until
// it is green, then walk the checklist in docs/module-guides/<category>.md, which covers what a program cannot see.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { availableModules, PAUSED_MODULE_IDS, isBetaModule } from '../src/catalog/availability.ts'
import { CATEGORY_INKS, SLEEVE_INK, SLEEVE_PAPER } from '../src/catalog/module-sleeves.ts'
import { libraryClassification } from '../src/catalog/library-classification.ts'
import { MODULE_V3_CATEGORIES } from '../src/catalog/module-contract-v3.ts'
import { parseModuleDocument } from '../src/catalog/module-contract.ts'
import { mayApprove, readTrustedAuthors } from '../src/release/author-updates.ts'
import { isDocumentationPath, moduleSourceFingerprint } from './module-source.mjs'
import { ANALOG_BD_DSP_COMPANIONS } from '../src/engine/analog-bd-layout.ts'
import { crlfModuleFiles, moduleEarlierPerformanceSourceSha256, moduleNativeSourceSha256, modulePerformanceSourceSha256 } from './module-qualification.mjs'
import { judgeRecord, ownerWaivedPerformanceRow, priceLimits, approvalCoversSource, stampVerdict } from './perf-audit-analysis.mjs'
import { LINK_DEVICES } from '../src/engine/elektron/elemod.ts'
import { dt2RuntimePin } from './digitakt-ii-runtime-pin.mjs'
import { checkModuleKitData } from './module-doctor-kit-data.ts'
import { checkRytmVoiceIdle } from './module-doctor-rytm-voice.mjs'
import { stageDraft } from './draft-stage.mjs'
import { requireZdlBinary, zdlPath } from './zdl-binaries.mjs'
import { moduleCardless } from '../src/catalog/usb-only.ts'
import { controlProblems, widgetProblems } from './module-controls.mjs'
import { mirrorOctatrackModules } from './mirror-octatrack-modules.mjs'
import { BASES, PACKAGES, formatRetestQueue, packageHistory, retestQueue } from './retest-queue.mjs'
import { RELEASE_COST_FROM, atRestStatus, cpuPriceStatus, frameCostStatus, readCpuPricePending, releaseDate } from './module-cpu-price.mjs'
import { moduleTestFiles, passedTestsLine, runModuleTests, stateSeedsLine } from './module-tests.mjs'
import { qualifyProblems } from './module-qualify.mjs'
import { count } from './work-units.mjs'
import { policy } from './check-policy.mjs'
import { localBase } from './pr-body.mjs'

// Modules first listed on or after this day carry a measured performance record (docs/MODULE_PERFORMANCE.md); earlier ones keep their qualification evidence.
const PERFORMANCE_REQUIRED_FROM = '2026-10-07'
// Modules first listed on or after this day, and every draft judged as a release, stamp their performance record with the source it
// was measured on (npm run perf:audit -- check FILE --stamp); earlier records are asked to stamp at their next measurement.
const PERFORMANCE_STAMP_REQUIRED_FROM = '2026-11-18'
// Modules first listed on or after this day declare the key gestures and screens they take (compatibility.uiClaims).
const UI_CLAIMS_REQUIRED_FROM = '2026-10-14'
// Octatrack modules first listed on or after this day, and every draft judged as a release, build a machine page's controls with modwerk_page_control()
// (sdk/machines/octatrack/include/modwerk_page.h), which gives a control stock's widget for its number of values.
const PAGE_CONTROLS_REQUIRED_FROM = '2026-11-11'

/** What keeps a module sleeve SVG from passing src/catalog/module-sleeves.test.ts; [] when clean. */
export function sleeveProblems(svg, category) {
  const problems = [], ink = CATEGORY_INKS[category]
  const allowed = [SLEEVE_PAPER, SLEEVE_INK, ink, '#000', '#fff'].filter(Boolean).map(c => c.toLowerCase())
  for (const colour of svg.match(/#[0-9a-f]{3,8}\b/gi) ?? []) {
    if (!allowed.includes(colour.toLowerCase())) { problems.push('uses disallowed colour ' + colour + ' (allowed: paper, black, ' + (ink ?? 'category ink') + ', #000, #fff)'); break }
  }
  if (ink && !svg.includes(ink)) problems.push('missing category ink ' + ink + ' for ' + category)
  if (!svg.includes('viewBox="-200 -39 700 250"')) problems.push('missing viewBox="-200 -39 700 250"')
  if (!/feTurbulence[^>]*baseFrequency="0\.75"/.test(svg)) problems.push('missing paper grain filter (baseFrequency="0.75")')
  if (/<(text|image|script|foreignObject)\b|href=|url\((?!#)/i.test(svg)) problems.push('contains disallowed text, image, script or external reference')
  return problems
}

// A row a listing writes by hand names the version before npm run octatrack:module-packages builds it, so it has no sha256 yet.
export function unbuiltUsbRow(usbRow, version) {
  return usbRow?.version === version && !usbRow.sha256 ? 'the USB package row is at ' + version + ' but not built yet (no sha256)' : null
}

/** Warns when an Octatrack display name exceeds the 15-char .mwrm header cap without an explicit unitName override. */
export function unitNameProblem(name, usbRow) {
  if (typeof name !== 'string' || name.length <= 15 || usbRow?.unitName) return null
  return 'display name "' + name + '" is ' + name.length + ' chars (>15-char .mwrm cap); module:dev truncates it unless "unitName" is set in src/engine/assets/octatrack-module-packages.json'
}

/** In the test procedure an Octatrack update's record still names the version before it, and modules:check stops there (the
 * Octatrack module's own line says so). That stop is not a fault of a module with the same name on another machine: before
 * 19 December 2026 its line turned red and step 1 failed (Resonator 0.1.1, beside the Digitakt II's Resonator). */
export const waitsOnOctatrackRecord = ({ procedure, octatrack, rulesProblem, id }) => Boolean(procedure && octatrack && rulesProblem.startsWith(id + '.tests.qualification.moduleVersion:'))

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2), all = args.includes('--all'), draft = args.includes('--draft'), release = args.includes('--release')
const ids = args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--base')
// --procedure: test:procedure's step 1 for a listed module's update, whose qualification record that very run writes (npm run module:qualify).
const procedure = args.includes('--procedure')
if ((all && ids.length) || (!all && ids.length !== 1) || (all && draft) || (release && !draft)) throw new Error('Usage: npm run module:doctor -- <module-id>   or   npm run module:doctor -- --draft <id> [--release]   or   npm run module:doctor -- --all')
const json = path => JSON.parse(readFileSync(resolve(root, path), 'utf8'))
const exists = path => existsSync(resolve(root, path))
// A draft is checked where every gate looks: its folder is copied under sdk/octatrack/modules/ for this run and removed when the run ends,
// so nobody copies it by hand and forgets the copy. The listing lines (catalog entry, packages) stay red for a draft.
if (draft) stageDraft(root, ids[0])
// octabam's tools read the untracked mirror of sdk/octatrack/modules; make it current first.
else mirrorOctatrackModules(root)
// Every elemod machine's module folder, from the machine profiles, so a machine added there (the Digitakt II on 13 November 2026) is found.
const ELEMOD_MACHINES = json('src/devices/machines.generated.json').filter(profile => profile.sdk?.platform === 'elemod').map(profile => ({ machine: profile.id, modules: profile.sdk.modules }))
const catalog = json('sdk/catalog.json'), machineModules = ELEMOD_MACHINES.flatMap(({ machine, modules }) => exists(modules) ? readdirSync(resolve(root, modules), { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.name.startsWith('_')).map(entry => ({ id: entry.name, machine, folder: modules + '/' + entry.name })) : [])
// Zoom effects (zdl) share one folder for the pedal family; each names the pedal it is developed on.
if (exists('sdk/zoom/modules')) for (const entry of readdirSync(resolve(root, 'sdk/zoom/modules'), { withFileTypes: true })) if (entry.isDirectory() && !entry.name.startsWith('_')) {
  const folder = 'sdk/zoom/modules/' + entry.name
  machineModules.push({ id: entry.name, machine: exists(folder + '/modwerk.module.json') ? json(folder + '/modwerk.module.json').machine : 'zoom-ms-70cdr', folder, zdl: true })
}
const MODULE_FOLDERS = ['sdk/octatrack/modules', ...ELEMOD_MACHINES.map(item => item.modules)].join(', ') + ' or sdk/zoom/modules'

// An unknown id is answered before any check runs: the rules below take seconds on a large catalogue.
if (!all && !exists('sdk/octatrack/modules/' + ids[0]) && !machineModules.some(item => item.id === ids[0])) { console.error('No module named ' + ids[0] + ' under ' + MODULE_FOLDERS + '.'); process.exit(2) }

// The module and catalog rules every PR already enforces (versions, documentation, qualification, gauges, media): run once,
// against the branch's merge base with main (or --base REF) as pr:ready and CI run them, so a new version's own gates (the
// publication evidence tier, its test procedure record) show here too; without a base they never ran, and doctor said green.
const baseIndex = args.indexOf('--base')
// A fork's origin/main is the fork's own and can carry other modules' problems; CI compares with the repository's main.
const remotes = spawnSync('git', ['remote'], { cwd: root, encoding: 'utf8' }).stdout?.split('\n') ?? []
const baseRef = localBase(baseIndex < 0 ? null : args[baseIndex + 1], remotes)
const mergeBase = spawnSync('git', ['merge-base', 'HEAD', baseRef], { cwd: root, encoding: 'utf8' })
// A draft is judged as a module in the making (no base) unless --release asks for every release gate.
const rulesBase = (!draft || release) && mergeBase.status === 0 && mergeBase.stdout.trim() ? ['--base', mergeBase.stdout.trim()] : []
// With a base, scripts/check-policy.json may narrow the gate to the modules the change reaches: --also adds every module this
// run reports on (--all: each one), so a module the change does not touch is still judged. Without a base it judges them all.
const named = all ? [...catalog.modules.map(item => item.id), ...machineModules.map(item => item.id)] : ids
// Under "changed" the module-rules fix line names the module too, or its command would pass before the module is fixed. A policy
// file that does not parse leaves the line as it is: the gate's own message names that.
const alsoHint = id => { try { return policy(root).scope === 'changed' ? ' --also ' + id : '' } catch { return '' } }
const rules = spawnSync(process.execPath, ['scripts/modules.mjs', ...rulesBase, ...(rulesBase.length ? named.flatMap(id => ['--also', id]) : [])], { cwd: root, encoding: 'utf8' })
count('gateRuns')
// Node prints the thrown message after the source excerpt and before the stack, an error dump and its version trailer: take the message line.
const ruleLines = rules.stderr.trim().split('\n').filter(line => line && !/^\s+at /.test(line) && !/^Node\.js v/.test(line))
const rulesProblem = rules.status === 0 ? '' : (ruleLines.find(line => /^\w*Error: /.test(line))?.replace(/^\w*Error: /, '') ?? ruleLines.at(-1) ?? 'failed')
// Cross-compatibility of every active Octatrack module with every other and the base (scripts/module-compat.py): run once.
// A single run also compares the module asked about when the catalogue does not list it yet (a draft, a new folder) or pauses it.
// It gets no base, so the policy never narrows it: --with compares that module with every other, --all every pair.
const withId = !all && exists('sdk/octatrack/modules/' + ids[0]) ? ['--with', ids[0]] : []
const compat = spawnSync(pythonCommand(), ['-B', 'scripts/module-compat.py', '--json', '--native-params', ...withId],
  // UTF-8 mode: octabam's composition ledger reads module sources with the default encoding, the ANSI code page on Windows.
  { cwd: root, encoding: 'utf8', env: { PYTHONUTF8: '1', ...process.env } })
count('gateRuns')
const compatResult = (() => { try { return JSON.parse(compat.stdout) } catch { return null } })(), compatProblems = compatResult?.problems
// The controls line uses the same native manifests the compatibility check already loaded.
const nativeParams = compatResult?.nativeParams

// The modules listed before every module had to name its CPU price, which wait for a measurement.
const cpuPending = readCpuPricePending(root)
// The qualification source hash is async; compute it once per module before the checks run.
const nativeHashes = new Map(), performanceHashes = new Map(), earlierPerformanceHashes = new Map(), crlfFiles = new Map(), qualifyChecks = new Map()
// The USB package file's Git history, read once and only when a hardware record and the shipped package differ.
let packageRows = null
const retest = documents => retestQueue({ documents, packages: json(PACKAGES).packages, history: (packageRows ??= packageHistory(root)), bases: json(BASES).bases })

function octatrack(id) {
  const lines = []
  const ok = (name, detail) => lines.push({ state: 'ok', name, detail })
  const fail = (name, detail, fix) => lines.push({ state: 'fail', name, detail, fix })
  const info = (name, detail) => lines.push({ state: 'info', name, detail })
  const folder = 'sdk/octatrack/modules/' + id
  const document = parseModuleDocument(json(folder + '/octamod.module.json'))
  const entry = catalog.modules.find(item => item.id === id)

  if (!entry) fail('catalog entry', 'sdk/catalog.json does not list ' + id + ', so the library, the configurator and the packages ignore it', 'add { "id", "version", "addedAt" } to sdk/catalog.json, then npm run modules:generate')
  else if (entry.version !== document.version) fail('catalog entry', 'catalog pins ' + entry.version + ' but the manifest says ' + document.version, 'set the same version in sdk/catalog.json, then npm run modules:generate')
  else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(entry.addedAt ?? '')) fail('catalog entry', 'addedAt is missing or not a UTC time', 'add "addedAt": "2026-10-05T12:00:00Z" (the day it was first listed) to the entry')
  else ok('catalog entry', document.version + ', added ' + entry.addedAt.slice(0, 10))

  const paused = PAUSED_MODULE_IDS.includes(id) && !isBetaModule(id)
  if (paused) info('library', 'paused by the owner (PAUSED_MODULE_IDS in src/catalog/availability.ts): hidden, and not compared until it is reinstated')
  else if (entry && !availableModules(true).some(module => module.id === id)) fail('library', 'the library does not offer it', 'run npm run modules:generate')
  else if (entry) ok('library', isBetaModule(id) ? 'offered to beta testers in the library and configurator' : 'offered in the library and the configurator')

  if (!MODULE_V3_CATEGORIES.includes(document.category)) fail('category guide', 'category ' + document.category + ' is not a manifest category', 'use one of ' + MODULE_V3_CATEGORIES.join(', '))
  else if (!exists('docs/module-guides/' + document.category + '.md')) fail('category guide', 'docs/module-guides/' + document.category + '.md is missing', 'write the guide for this category')
  else ok('category guide', 'walk docs/module-guides/' + document.category + '.md (and sequencing.md if it acts in time)')
  // The knobs the build writes into the instrument (manifest.py) and the ones the site describes (controls[]) are one list.
  const knobs = nativeParams?.[id]
  if (!nativeParams) fail('controls', 'the native knob declarations could not be read: ' + (compat.stderr || compat.error?.message || 'missing compatibility report').trim().split('\n').at(-1).slice(0, 200), 'fix what manifest.py reports, then run this again')
  else if (knobs?.length) {
    const problems = controlProblems(knobs, document.controls)
    if (problems.length) fail('controls', problems.slice(0, 3).join('; ') + (problems.length > 3 ? '; and ' + (problems.length - 3) + ' more' : ''), 'make controls[] in octamod.module.json say what manifest.py declares (name, default, count), then npm run modules:generate')
    else ok('controls', knobs.length + ' knob' + (knobs.length === 1 ? '' : 's') + ' in manifest.py, the same in controls[]')
    const widgets = widgetProblems(knobs), said = widgets.slice(0, 3).join('; ') + (widgets.length > 3 ? '; and ' + (widgets.length - 3) + ' more' : '')
    if (!widgets.length) ok('widgets', 'every knob is drawn as what it holds: a switch for two to five words, a labelled dial for a longer list, a knob for a range')
    else if (draft) fail('widgets', said, 'pick each knob\'s formatter by what it holds: docs/module-guides/effects.md#choose-the-widget')
    else info('widgets', said + ' (fix it in the next release: docs/module-guides/effects.md#choose-the-widget)')
  }
  // Its own host tests (scripts/module-tests.mjs), run as sdk:check runs a listed module's on every pull request.
  const tests = moduleTestFiles(root, folder)
  if (tests.length && all) info('host tests', tests.length + ' test_*.py file' + (tests.length === 1 ? '' : 's') + ': npm run sdk:check runs them, npm run module:doctor -- ' + id + ' too')
  else if (tests.length) {
    const results = runModuleTests(root, tests), failed = results.filter(result => !result.ok)
    if (failed.length) fail('host tests', failed.length + ' of ' + tests.length + ' fail: ' + failed.slice(0, 2).map(result => result.file.slice(folder.length + 1) + ' (' + result.detail + ')').join('; ') + (failed.length > 2 ? '; and ' + (failed.length - 2) + ' more' : ''),
      'python3 -B ' + (draft ? 'sdk/drafts/' + id + failed[0].file.slice(folder.length) : failed[0].file) + ', and fix what it reports. A test_*.py runs with no arguments and no firmware, unit or emulator; rename a script that needs one (docs/ADD_A_MODULE.md, Host tests)')
    else {
      // A skip is not a pass: one for a missing compiler is fine here, any other (firmware, emulator, a checkout) is a line to read.
      const { state, detail } = passedTestsLine(results)
      lines.push({ state, name: 'host tests', detail })
    }
  } else info('host tests', 'none: a test_*.py in the module folder runs here and in npm run sdk:check')
  // Its own scripts under npm run lint's rules, here and not first at pr:ready: an edit made after the evidence was stamped moves
  // the source hashes it names, and the packages' fingerprint with them (25 November 2026: a two-line lint fix cost a rebuild).
  const scripts = all ? [] : readdirSync(resolve(root, folder), { recursive: true }).filter(path => /\.[cm]?[jt]sx?$/.test(path) && !path.split(/[\\/]/).includes('node_modules'))
  if (scripts.length) {
    const lint = spawnSync(process.execPath, ['node_modules/eslint/bin/eslint.js', '--no-cache', '--format', 'json', ...scripts.map(path => folder + '/' + path)], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
    let results = null
    try { results = JSON.parse(lint.stdout) } catch { /* reported below */ }
    const shown = draft ? 'sdk/drafts/' + id : folder
    const errors = (results ?? []).flatMap(file => file.messages.filter(message => message.severity === 2).map(message => file.filePath.slice(resolve(root, folder).length + 1) + ':' + message.line + ' ' + message.message))
    if (!results) fail('lint', 'eslint did not run: ' + ((lint.stderr || lint.error?.message || '').trim().split('\n').pop() || 'no output'), 'npm ci, then run this again')
    else if (errors.length) fail('lint', errors.length + ' error' + (errors.length === 1 ? '' : 's') + ', first: ' + errors[0], 'npx eslint ' + shown + ', and fix them before you measure or stamp anything')
    else ok('lint', scripts.length + ' script' + (scripts.length === 1 ? '' : 's') + ' pass npm run lint\'s rules')
  }
  // No gate can see how an effect sounds, so this only points at the check and says whether TESTING.md already answers it.
  if (document.category === 'effects') {
    const testing = exists(folder + '/TESTING.md') ? readFileSync(resolve(root, folder + '/TESTING.md'), 'utf8') : ''
    info('sound quality', (/alias/i.test(testing) ? 'TESTING.md mentions aliasing' : 'TESTING.md does not mention aliasing') + '. If it processes audio: npm run fx:audit (aliasing, DC, clipping, idle), or write "not tested" (guide: Sound quality)')
    // An effect processes its slot's audio on the DSP; ColdFire audio work means it makes its track's sound (FRACT, #926).
    const record = exists(folder + '/evidence/performance.json') ? json(folder + '/evidence/performance.json') : null
    if (record?.kind === 'coldfire' || record?.coldfire) fail('category', 'its performance record prices audio work on the ColdFire, so it makes or replaces its track\'s sound: that is a machine, not an effect', 'make it a track machine (docs/module-guides/README.md#choose-the-category)')
  }

  // Cycles, a benchmark against stock and a stress run. Required for a module listed from PERFORMANCE_REQUIRED_FROM; older modules are told.
  const approvalPath = 'sdk/approvals/' + id + '-build-approval.json'
  const hardwareApproval = exists(approvalPath) ? json(approvalPath) : null, signer = by => mayApprove(by, document, readTrustedAuthors(root))
  // A release from RELEASE_COST_FROM carries the record whatever day its module was first listed (owner, 23 November 2026:
  // every module goes through the whole cost procedure before a release; Tape Echo, listed 1 October, had none for 0.1.9).
  const released = releaseDate({ root, document }), releaseInProgress = existsSync(resolve(root, 'src/community/module-changelogs', id + '.json')) && (!released || released >= RELEASE_COST_FROM)
  const performanceRequired = entry && ((entry.addedAt ?? '').slice(0, 10) >= PERFORMANCE_REQUIRED_FROM || releaseInProgress)
  if (exists(folder + '/evidence/performance.json')) {
    const record = json(folder + '/evidence/performance.json'), rows = judgeRecord(record, priceLimits(document))
    // An ot_emu stress run stands in for dsp_host only where there is no dispatched instance: code reached through stock hooks.
    // A key-press record has no flood, so a module with a MIDI path or ColdFire sound work cannot take it.
    if (record.trigger === 'key' && ['midi-usb', 'machines'].includes(document.category)) fail('performance', "a key-press record (trigger: 'key') is for a module with no MIDI path and no frame-interrupt work, not a " + document.category + ' module', 'npm run perf:audit -- template coldfire, and measure under the flood')
    if (record.stress?.harness === 'ot_emu' && document.compatibility?.effectId != null) fail('performance', 'stress: an ot_emu run is for code reached only through stock hooks; an effect with id ' + document.compatibility.effectId + ' renders under dsp_host -guard -dirty', 'python3 tools/harness/stress_project.py, then tools/harness/pressure.py render')
    if (record.module !== id || record.version !== document.version) fail('performance', 'evidence/performance.json is for ' + record.module + '@' + record.version + ', not ' + id + '@' + document.version, 'measure again for this version, then npm run perf:audit -- check ' + folder + '/evidence/performance.json')
    else for (const row of rows.filter(item => item.state === 'fail')) {
      if (ownerWaivedPerformanceRow(record, row, hardwareApproval, nativeHashes.get(id), signer)) info('performance exception', row.name + ' evidence is missing and explicitly owner-waived at this exact version/source; limits are in TESTING.md')
      else fail('performance', row.name + ': ' + row.detail, row.fix ?? 'npm run perf:audit -- check ' + folder + '/evidence/performance.json')
    }
    if (!lines.some(line => line.name === 'performance')) ok('performance', rows.filter(item => item.name !== 'record' && !ownerWaivedPerformanceRow(record, item, hardwareApproval, nativeHashes.get(id), signer)).map(item => item.name + ' ' + item.state).join(', ') + ' (npm run perf:audit)')
    // Were these numbers taken on this code? The stamp names the source they were measured on.
    const stamped = stampVerdict(record, performanceHashes.get(id), draft || !entry || (entry.addedAt ?? '').slice(0, 10) >= PERFORMANCE_STAMP_REQUIRED_FROM, (draft ? 'sdk/drafts/' + id : folder) + '/evidence/performance.json', earlierPerformanceHashes.get(id))
    if (stamped.state === 'fail' && !record.sourceSha256 && approvalCoversSource(hardwareApproval, id, document.version, nativeHashes.get(id), signer))
      info('performance stamp', 'not stamped: the owner\'s approval binds this exact source, record included (' + approvalPath + ')')
    else if (stamped.state === 'fail') fail('performance stamp', stamped.detail, stamped.fix)
    else if (stamped.state === 'note') info('performance stamp', stamped.detail)
    else ok('performance stamp', stamped.detail)
  } else if (performanceRequired) fail('performance', 'a new module, and every release from ' + RELEASE_COST_FROM + ', needs ' + folder + '/evidence/performance.json: worst-case cycles, a benchmark against stock and a stress run', 'npm run perf:audit -- template dsp|coldfire, measure (docs/MODULE_PERFORMANCE.md), then npm run perf:audit -- check')
  else info('performance', 'no evidence/performance.json. Not required for a module listed before ' + PERFORMANCE_REQUIRED_FROM + ' until its next release (from ' + RELEASE_COST_FROM + '); npm run perf:audit measures the same three things')

  if (exists('public/module-sleeves/' + id + '.svg')) {
    const problems = sleeveProblems(readFileSync(resolve(root, 'public/module-sleeves/' + id + '.svg'), 'utf8'), libraryClassification('octatrack', document)[0])
    if (problems.length) fail('sleeve', problems[0], 'update public/module-sleeves/' + id + '.svg to docs/MODULE_SLEEVES.md and run npx vitest run src/catalog/module-sleeves.test.ts')
    else ok('sleeve', 'the library card has its cover')
  } else fail('sleeve', 'no public/module-sleeves/' + id + '.svg', 'draw the cover to docs/MODULE_SLEEVES.md')

  // Git stores text with LF (.gitattributes). The evidence hashes read files as Git stores them; the compiled-package fingerprint, here
  // and in the compiler, reads them as they are, so a CRLF file the compiler reads is a different package fingerprint here than in CI.
  const crlf = crlfFiles.get(id) ?? [], compiled = moduleCardless(id) ? [] : crlf.filter(path => !isDocumentationPath('modules/' + id + '/' + path))
  const crlfFix = "sed -i 's/\\r$//' " + crlf.slice(0, 3).map(path => (draft ? 'sdk/drafts/' + id : folder) + '/' + path).join(' ') + (crlf.length > 3 ? ' … (' + crlf.length + ' files)' : '')
  if (compiled.length) fail('line endings', compiled.slice(0, 3).join(', ') + (compiled.length > 3 ? ' and ' + (compiled.length - 3) + ' more' : '') + ' ha' + (compiled.length === 1 ? 's' : 've') + ' CRLF line endings here, Git stores LF, so the package fingerprint here differs from CI\'s', crlfFix)
  else if (crlf.length) info('line endings', crlf.slice(0, 3).join(', ') + (crlf.length > 3 ? ' and ' + (crlf.length - 3) + ' more' : '') + ': CRLF here, LF in Git; the evidence hashes read them as Git stores them. To match: ' + crlfFix)

  // A page descriptor written by hand is where a short list ends up as a knob: the widget word (desc+0x132) beside the count (desc+0xd2).
  const sources = readdirSync(resolve(root, folder), { recursive: true, encoding: 'utf8' }).filter(name => /\.(c|h|py)$/.test(name)).map(name => [name, readFileSync(resolve(root, folder, name), 'utf8')])
  const byHand = sources.filter(([, text]) => !text.includes('modwerk_page.h') && /0x132\b/i.test(text) && /0xd2\b/i.test(text)).map(([name]) => name)
  const pageFix = 'fill each slot with modwerk_page_control() from modwerk_page.h (docs/module-guides/machines.md, "A control with few values is a switch")'
  if (byHand.length && (draft || !entry || (entry.addedAt ?? '').slice(0, 10) >= PAGE_CONTROLS_REQUIRED_FROM)) fail('page controls', byHand.join(', ') + ' writes a page descriptor by hand, so nothing picks stock\'s switch for a control with two to five values', pageFix)
  else if (byHand.length) info('page controls', byHand.join(', ') + ' writes its page descriptor by hand (listed before ' + PAGE_CONTROLS_REQUIRED_FROM + '). At its next page change: ' + pageFix)
  else if (sources.some(([, text]) => text.includes('modwerk_page.h'))) ok('page controls', 'built with modwerk_page_control(): two to five values draw as stock\'s switch, more as a knob')

  // The two DSP source gates (octabam's norep and nolabelprefix, sdk/octabam/docs/TRAPS.md): a label prefix is always refused; a rep is refused in a module listed from 2026-10-23.
  const found = sourceGates.modules?.[id]
  if (!found) fail('dsp sources', 'the gates did not run: ' + (sourceGates.error ?? 'missing module report'), 'python3 -B scripts/dsp-source-gates.py --json ' + id)
  else if (found.errors.length) fail('dsp sources', found.errors[0], 'rewrite it as the message says, then npm run modules:check')
  else if (found.warnings.length) info('dsp sources', found.warnings[0].replace(/^sdk\/octatrack\/modules\/[^/]+\//, '') + '. Not refused in a module listed before 2026-10-23; a new rep is')
  else if (found.files) ok('dsp sources', found.files + ' DSP source' + (found.files === 1 ? '' : 's') + ': no rep, no label that prefixes another')
  else info('dsp sources', 'no .asm source (ColdFire-only module)')
  if (found?.files) lines.push({ name: 'state seeds', ...stateSeedsLine(sources.filter(([name]) => name.endsWith('.py'))) })

  // The register contract of its DSP package's entries, read from the assembled words (scripts/dsp-register-contract.py): a hook entry writes only its
  // site's clobbers, an init keeps r1/n1/m1. Reported until the owner sets REFUSED_FROM there; from then a module listed on or after it is refused.
  const contract = registerContracts.modules?.[id], more = contract?.findings?.length > 1 ? ' (and ' + (contract.findings.length - 1) + ' more)' : ''
  const registersFix = 'keep what the contract names, or widen the site\'s clobbers in a base pull request; python3 -B scripts/dsp-register-contract.py --json ' + id
  if (!contract) fail('dsp registers', 'the check did not run: ' + (registerContracts.error ?? 'missing module report'), 'python3 -B scripts/dsp-register-contract.py --json ' + id)
  else if (contract.skipped) info('dsp registers', 'not checked: ' + contract.skipped)
  else if (contract.findings.length && contract.refused) fail('dsp registers', contract.findings[0] + more, registersFix)
  else if (contract.findings.length) info('dsp registers', contract.findings[0] + more + '. Reported, not refused: the owner sets the date it is refused from')
  else if (contract.entries) ok('dsp registers', contract.entries + ' DSP entr' + (contract.entries === 1 ? 'y writes' : 'ies write') + ' only what their contract allows')

  // Every module names its CPU price; a machine's is also its descriptor's reserved[0] (scripts/module-cpu-price.mjs, docs/MODULE_PERFORMANCE.md).
  const price = cpuPriceStatus({ root, document, pending: cpuPending })
  // In the test procedure an update's price and curve are the version before it's: step 9 measures this one's, and
  // module:qualify -- <id> --procedure DIR --write records both from that run, as it does the qualification record.
  const priceWaits = procedure && document.tests?.qualification?.moduleVersion !== document.version
  const waitsForStep9 = ', waits for this run: step 9 measures it and npm run module:qualify -- ' + id + ' --procedure DIR --base TEXT --write records it'
  if (price.state === 'fail' && price.stale && priceWaits) info('cpu price', price.detail + waitsForStep9)
  else if (price.state === 'fail') fail('cpu price', price.detail, price.fix)
  else if (price.state === 'pending') info('cpu price', price.detail)
  else ok('cpu price', price.detail)
  // What it costs installed and used nowhere (test procedure step 9): above the limit it must rest (answer ev_in_use), unless a machine.
  const rest = atRestStatus({ root, document })
  if (rest.state === 'fail') fail('cost at rest', rest.detail, rest.fix)
  else if (rest.state === 'ok') ok('cost at rest', rest.detail)
  else info('cost at rest', rest.detail + (rest.fix ? '. Fix: ' + rest.fix : ''))
  // What one more instance costs on a Part (base 0.8 admission): a release of an effect or a machine measures its curve on a unit.
  const curve = frameCostStatus({ root, document })
  if (curve.state === 'fail' && curve.stale && priceWaits) info('frame cost', curve.detail + waitsForStep9)
  else if (curve.state === 'fail') fail('frame cost', curve.detail, curve.fix)
  else if (curve.state === 'ok') ok('frame cost', curve.detail)
  else info('frame cost', curve.detail + (curve.fix ? '. Fix: ' + curve.fix : ''))

  // The release record against the source it was tested on, and drafted words nobody has read yet (npm run module:qualify).
  const qualified = qualifyChecks.get(id) ?? []
  // In the test procedure an update's record still names the version before it: the run's own evidence replaces it (Midiverb 0.2.0, 27 November 2026).
  // So does a first release whose code changed after its qualification, before it was published: same version, an earlier source.
  const update = document.tests.qualification?.moduleVersion !== document.version, sourceOnly = qualified.length > 0 && qualified.every(problem => problem.stale)
  const recordWaits = procedure && (update || sourceOnly)
  const waits = 'waits for this run: npm run module:qualify -- ' + id + ' --procedure DIR --base TEXT --write'
  if (qualified.length && recordWaits) info('qualification', (update ? 'the record is ' + document.tests.qualification?.moduleVersion + '\'s, ' : 'the record names an earlier source of this version, ') + waits)
  else if (qualified.length) fail('qualification', qualified.map(problem => problem.detail).join('; '), qualified[0].fix)
  else if (document.tests.qualification) ok('qualification', 'bound to this source, nothing left drafted (npm run module:qualify -- ' + id + ' --check)')

  if (rulesProblem && recordWaits && (rulesProblem.startsWith(id + '.tests.qualification.moduleVersion:') || (!update && rulesProblem.startsWith(id + ': qualification source SHA-256 differs')))) info('module rules', 'npm run modules:check stops at this record, which ' + waits)
  else if (rulesProblem) fail('module rules', 'npm run modules:check fails: ' + rulesProblem.slice(0, 220), 'fix what it names, then run npm run modules:check -- --base ' + baseRef + alsoHint(id))
  else ok('module rules', 'versions, documentation, tutorial, screenshots, qualification, resource gauges (npm run modules:check)')

  const build = json('src/engine/assets/module-build.json'), buildable = document.build?.status !== 'pending'
  // A C runtime module (its USB package row has "sources") or one marked "usbOnly" is not in the source compile: only its
  // USB package is built (src/catalog/usb-only.ts).
  const usbRow = json('src/engine/assets/octatrack-module-packages.json').packages.find(row => row.id === id), cOnly = moduleCardless(id)
  if (cOnly && unbuiltUsbRow(usbRow, document.version)) fail('packages', unbuiltUsbRow(usbRow, document.version), 'npm run octatrack:module-packages, then -- --check')
  else if (cOnly && usbRow.version === document.version) ok('packages', 'USB package at ' + document.version + ' (' + (usbRow.sources ? 'a C runtime' : 'a USB-only') + ' module)')
  else if (cOnly) fail('packages', 'the USB package is ' + usbRow.version + ', not ' + document.version, 'npm run octatrack:module-packages, then -- --check')
  else if (!buildable) info('packages', 'build status is pending, so the packages do not include it yet')
  else if (build.moduleVersions?.[id] !== document.version) fail('packages', 'the committed packages lack ' + id + '@' + document.version, 'rebuild and import the packages (docs/ADD_A_MODULE.md, step 4)')
  else ok('packages', 'compiled into the committed packages at ' + document.version)
  // The package for the Modwerk base is how a module reaches a unit, over USB or in the card file: every module needs one at
  // its version (Track Mutes and Play Start were sent back for it, #931, #947). A paused module waits without one.
  if (!cOnly) {
    if (unbuiltUsbRow(usbRow, document.version)) fail('usb package', unbuiltUsbRow(usbRow, document.version), 'npm run octatrack:module-packages, then -- --check')
    else if (usbRow?.version === document.version) ok('usb package', 'at ' + document.version + ' (npm run octatrack:module-packages -- --check)')
    else if (usbRow?.lagsBehind === document.version) info('usb package', 'kept at ' + usbRow.version + ' by a declared lag: ' + usbRow.lagReason)
    else if (usbRow) fail('usb package', 'the USB package is ' + usbRow.version + ', not ' + document.version, 'npm run octatrack:module-packages, then -- --check')
    else if (paused) info('usb package', 'none: paused until it has one')
    else if (id === 'usb-audio-out-tracks-main-cue') info('usb package', 'none: USB Audio comes with the base, as one of its layouts (src/engine/elekloader/base-variants.ts)')
    else fail('usb package', 'none. An Octatrack module ships as a package for the Modwerk base: install, save verification and removal, tested on a unit', 'build it as docs/ADD_A_MODULE.md#octatrack-base-and-usb-lifecycle describes, then npm run octatrack:module-packages')
  }
  if (!cOnly && !paused && buildable && id !== 'usb-audio-out-tracks-main-cue') {
    const longName = unitNameProblem(document.name, usbRow)
    if (longName) info('unit name', longName)
  }

  // The hardware record against the package that ships. A base relink rebuilds a package without new source, so a mismatch is a line
  // to read, never a red one: run the shipped package, or say in TESTING.md why the earlier run covers it (Bar LED, #1173).
  const hardware = document.tests?.qualification?.hardware
  if (hardware?.status === 'reported' && usbRow?.version === document.version && usbRow.sha256) {
    if (hardware.imageSha256 === usbRow.sha256) ok('tested package', 'the hardware record names the shipped USB package (' + usbRow.sha256.slice(0, 8) + ')')
    else {
      const due = retest([document]).due[0]
      info('tested package', 'the hardware record names ' + hardware.imageSha256.slice(0, 8) + ', the shipped USB package is ' + usbRow.sha256.slice(0, 8) + (due ? ' (' + due.reason + ': ' + due.detail + ')' : '') + ': run the shipped one (npm run device:qualify), or say in TESTING.md why the earlier run covers it')
    }
  }

  const clashes = compatProblems?.filter(problem => problem.modules.includes(id)) ?? []
  const compared = withId.length > 0 || (entry && !paused)
  if (!compatProblems) fail('cross-compatibility', 'the gate did not run: ' + ((compat.stderr || compat.error?.message || '').trim().split('\n').pop() || 'no output'), 'install Python 3.12+, then npm run modules:compat')
  else if (clashes.length) fail('cross-compatibility', clashes.length + ' clash(es), first: ' + clashes[0].text, clashes[0].fix + ' (' + clashes[0].guide + '); npm run modules:compat -- --with ' + id + ' lists every one')
  else if (!compared) info('cross-compatibility', 'compared with every other module once it is listed and not paused (npm run modules:compat)')
  else ok('cross-compatibility', 'installs beside every other active module and the base (npm run modules:compat' + (entry && !paused ? '' : ' -- --with ' + id) + ')')
  for (const pending of compatResult?.summary.pending.filter(row => row.modules.includes(id)) ?? []) info('hook migration', 'still patches the site of ' + pending.event + ', allowed until: ' + pending.until + ' (docs/module-guides/README.md#hooks)')

  const uiClaims = document.compatibility.uiClaims
  if (uiClaims) ok('ui claims', uiClaims.length ? uiClaims.join(', ') : 'none')
  else if (!entry || (entry.addedAt ?? '').slice(0, 10) >= UI_CLAIMS_REQUIRED_FROM) fail('ui claims', 'compatibility.uiClaims is missing', 'list the key gestures and stock screens it takes, or [] for none (docs/module-guides/README.md#ui-claims)')
  else info('ui claims', 'not declared (not required before ' + UI_CLAIMS_REQUIRED_FROM + '), so the gate cannot compare its key gestures and screens')

  const conflicts = document.compatibility.conflicts ?? []
  info('conflicts', (document.compatibility.effectId != null ? 'effect id ' + document.compatibility.effectId + ': ' + (ANALOG_BD_DSP_COMPANIONS.includes(document.id) ? 'reviewed beside Analog BD, subject to DSP space; ' : 'refused beside Analog BD automatically; ') : '') + (conflicts.length ? 'declared: ' + conflicts.join(', ') : 'none declared') + '. Are they complete? (guide: Integrate)')
  return lines
}

function machineModule({ id, machine, folder, zdl = false }) {
  const lines = []
  const rulesWait = waitsOnOctatrackRecord({ procedure, octatrack: exists('sdk/octatrack/modules/' + id), rulesProblem, id })
  const rulesWaitLine = { state: 'info', name: 'module rules', detail: 'npm run modules:check stops at the Octatrack module\'s record, which waits for this run' }
  const manifest = exists(folder + '/modwerk.module.json') ? json(folder + '/modwerk.module.json') : null
  if (!manifest) lines.push({ state: 'fail', name: 'manifest', detail: folder + '/modwerk.module.json is missing', fix: 'npm run module:new -- <id> --machine ' + machine + ' --author <login>' })
  else {
    lines.push({ state: 'ok', name: 'manifest', detail: manifest.version })
    if (!MODULE_V3_CATEGORIES.includes(manifest.category)) lines.push({ state: 'fail', name: 'category guide', detail: 'category ' + manifest.category + ' is not a manifest category', fix: 'use one of ' + MODULE_V3_CATEGORIES.join(', ') })
    else if (!exists('docs/module-guides/' + manifest.category + '.md')) lines.push({ state: 'fail', name: 'category guide', detail: 'docs/module-guides/' + manifest.category + '.md is missing', fix: 'write the guide for this category' })
    else lines.push({ state: 'ok', name: 'category guide', detail: 'walk docs/module-guides/' + manifest.category + '.md' + (zdl ? ' and "Create an effect" in sdk/machines/' + machine + '/README.md' : ', and the Digitakt and Digitone section in it') })
  }
  // A Zoom effect installs from its pinned release file, vendored without Zoom code (npm run zdl:vendor).
  if (zdl) {
    let problem = null
    try { if (manifest) requireZdlBinary(root, folder, manifest) } catch (error) { problem = error.message }
    if (manifest && !problem) lines.push({ state: 'ok', name: 'effect file', detail: zdlPath(manifest) + ' is the pinned release file' })
    else lines.push({ state: 'fail', name: 'effect file', detail: problem ?? 'no manifest', fix: 'npm run zdl:vendor -- ' + id + ' --checker <ZoomMultistompZDL checkout> --stock-dir <your stock blobs> (docs/ZDL_MODULE_CONTRACT.md)' })
    if (rulesWait) lines.push(rulesWaitLine)
    else if (rulesProblem) lines.push({ state: 'fail', name: 'module rules', detail: 'npm run modules:check fails: ' + rulesProblem.slice(0, 220), fix: 'fix what it names' })
    else lines.push({ state: 'ok', name: 'module rules', detail: 'contract v3 (zdl), evidence tier, documentation (npm run modules:check)' })
    return lines
  }
  // The Digitakt II installs its sound engines over USB. A controller .elemod
  // cannot install one, even if it happens to share a name with an effect.
  if (machine === 'digitakt-ii' && (manifest?.category === 'effects' || manifest?.category === 'machines')) {
    try {
      const pin = dt2RuntimePin(root, id, manifest.version, { machine: manifest.category === 'machines' })
      lines.push({ state: 'ok', name: 'USB package', detail: pin.path + ', USB SHA-256 ' + pin.sha256 })
    } catch (error) {
      lines.push({ state: 'fail', name: 'USB package', detail: error.message, fix: 'npm run digitakt-ii:module-packages' })
    }
  } else {
    // The browser builds only from the files elekloader's catalog pins (vendor/elekloader/catalog/catalog.json); a mod's id is its catalog id.
    // elekloader names the Rytm's and the Four's devices analog-rytm-mk2 and analog-four-mk2, which their machine ids do not start with,
    // and the Digitakt II's digitakt-mk2, which the Digitakt's id does: match the link device's key where there is one.
    const device = LINK_DEVICES.find(item => item.machine === machine)?.key
    const pins = json('vendor/elekloader/catalog/catalog.json').mods.filter(mod => mod.id === id && (device ? mod.device === device : mod.device.startsWith(machine)))
    if (pins.length) lines.push({ state: 'ok', name: 'browser builder', detail: 'pinned in the elekloader catalog for OS ' + pins.map(mod => mod.os).join(', ') })
    else lines.push({ state: 'fail', name: 'browser builder', detail: 'no pinned .elemod file for ' + machine + ', so the browser cannot build it', fix: 'npm run elekloader:update -- ... (vendor/elekloader/README.md, Updating; docs/ADD_A_MODULE.md, Digitakt and Digitone)' })
    if ((machine === 'digitakt-ii' || machine === 'digitone-ii') && manifest) for (const pin of pins.filter(pin => pin.version === manifest.version))
      lines.push(checkModuleKitData(resolve(root, 'vendor/elekloader/catalog'), pin, manifest.resources?.kitDataBytes))
  }
  const idle = machine === 'analog-rytm-mkii' && manifest ? checkRytmVoiceIdle(resolve(root, folder), { id, version: manifest.version }) : null
  if (idle) lines.push(idle)
  if (rulesWait) lines.push(rulesWaitLine)
  else if (rulesProblem) lines.push({ state: 'fail', name: 'module rules', detail: 'npm run modules:check fails: ' + rulesProblem.slice(0, 220), fix: 'fix what it names' })
  else lines.push({ state: 'ok', name: 'module rules', detail: 'contract v3, evidence tier, documentation (npm run modules:check)' })
  return lines
}

// Two tiers. A draft is experimental: to try it on your unit and share it with testers, it needs these lines green (it is what it
// says it is, it follows the category's rules and DSP traps, it installs beside every other module and the base, and nobody else
// holds it). Every other line is what listing it needs; for a draft they read as still to do (○) until --release.
const EXPERIMENTAL = new Set(['category guide', 'category', 'sound quality', 'dsp sources', 'state seeds', 'lint', 'cross-compatibility', 'hook migration', 'ui claims', 'conflicts', 'board claim', 'board messages'])
const symbol = { ok: '✓', fail: '✗', info: '·', later: '○' }
const print = line => {
  console.log('  ' + symbol[line.state] + ' ' + line.name.padEnd(20) + line.detail)
  if (line.fix) console.log('    ' + ''.padEnd(20) + 'fix: ' + line.fix)
}
function report(title, lines, tiered = false) {
  console.log('\n' + title)
  if (!tiered) lines.forEach(print)
  else {
    const now = lines.filter(line => EXPERIMENTAL.has(line.name)), later = lines.filter(line => !EXPERIMENTAL.has(line.name))
    console.log('  Experimental: to try it on your unit and share it')
    now.forEach(print)
    print({ state: 'info', name: 'dev build', detail: 'npm run module:dev -- ' + title.split(' ')[0] + ' builds it and tries it on your unit over USB (--watch: on every save)' })
    console.log('  Release: before it is listed (--release judges these too)')
    later.map(line => line.state === 'fail' ? { ...line, state: 'later' } : line).forEach(print)
    return now.every(line => line.state !== 'fail')
  }
  return lines.every(line => line.state !== 'fail')
}

// The agent board (docs/AGENT_BOARD.md): one read per run; the claim line informs and is never red.
// Open questions and findings on the module or its machine are a line to read, never a red one.
const board = await import('./agent-board.mjs'), boardView = await board.boardSnapshot({ kind: 'module' }, { messages: { moduleContext: true } })
const boardLines = (machine, id, folder) => [board.moduleClaimLine({ root, machine, id, folder, ...boardView, pullRequest: () => board.branchPullRequest(root) }), board.moduleMessagesLine({ machine, id, ...boardView })].filter(Boolean)
let green = true
const octatrackIds = all ? catalog.modules.map(item => item.id) : ids.filter(id => exists('sdk/octatrack/modules/' + id))
function dspReports(script) {
  if (!octatrackIds.length) return { modules: {} }
  const result = spawnSync(pythonCommand(), ['-B', script, '--json-modules', ...octatrackIds], {
    cwd: root, encoding: 'utf8', maxBuffer: octatrackIds.length * 1024 * 1024,
  })
  if (result.status === 0) return { modules: JSON.parse(result.stdout) }
  return { error: (result.stderr || result.error?.message || 'missing report').trim().split('\n').pop() }
}
const sourceGates = dspReports('scripts/dsp-source-gates.py')
const registerContracts = dspReports('scripts/dsp-register-contract.py')
for (const id of octatrackIds) {
  const document = parseModuleDocument(json('sdk/octatrack/modules/' + id + '/octamod.module.json'))
  nativeHashes.set(id, await moduleNativeSourceSha256(resolve(root, 'sdk/octatrack/modules', id), document))
  performanceHashes.set(id, await modulePerformanceSourceSha256(resolve(root, 'sdk/octatrack/modules', id), document))
  earlierPerformanceHashes.set(id, await moduleEarlierPerformanceSourceSha256(resolve(root, 'sdk/octatrack/modules', id), document))
  crlfFiles.set(id, await crlfModuleFiles(resolve(root, 'sdk/octatrack/modules', id)))
  qualifyChecks.set(id, await qualifyProblems({ root, folder: resolve(root, 'sdk/octatrack/modules', id), document, nativeSha: nativeHashes.get(id), evidence: false }))
}
// The fingerprint of the compiled packages must match the code too: documentation edits never change it.
const fingerprintOk = !octatrackIds.length || (await moduleSourceFingerprint(root)) === json('src/engine/assets/module-build.json').sourceTreeSha256
for (const id of octatrackIds) {
  const lines = octatrack(id)
  if (!fingerprintOk) lines.push({ state: 'fail', name: 'package fingerprint', detail: 'the committed packages were built from different module code', fix: 'rebuild and import the packages (docs/ADD_A_MODULE.md, step 4)' })
  lines.push(...boardLines('octatrack', id, draft ? 'sdk/drafts/' + id : 'sdk/octatrack/modules/' + id))
  green = report(id + ' (Octatrack)', lines, draft && !release) && green
}
// A draft is an Octatrack draft (sdk/drafts/): another machine's module of the same name is not judged with it, since the draft's
// unlisted record makes npm run modules:check fail on purpose (temp-save and quick-fill-trig-condition are on two machines).
const machineIds = all ? machineModules : draft ? [] : machineModules.filter(item => ids.includes(item.id))
for (const item of machineIds) green = report(item.id + ' (' + item.machine + ')', [...machineModule(item), ...boardLines(item.machine, item.id, item.folder)]) && green
if (!all && !octatrackIds.length && !machineIds.length) { console.error('No module named ' + ids[0] + ' under ' + MODULE_FOLDERS + '.'); process.exit(2) }
if (all) console.log(formatRetestQueue(retest(octatrackIds.map(id => parseModuleDocument(json('sdk/octatrack/modules/' + id + '/octamod.module.json')))), { history: Object.keys(packageRows ?? {}).length > 0 }))
const tiered = draft && !release
if (tiered) console.log(green ? '\nThe experimental lines are green: try it with npm run module:dev, and share the branch; a tester runs the same command on it. The ○ lines are what listing it needs.' : '\nFix the lines marked ✗, then run this again. The ○ lines can wait until you list it.')
else console.log(green ? '\nEvery integration point is green. Now walk the category checklist in docs/module-guides/.' : '\nFix the lines marked ✗, then run this again.')
process.exitCode = green ? 0 : 1
}
