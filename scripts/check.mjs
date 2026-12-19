import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { checkBaseBound } from './base-bound.mjs'
import { checkBaseSources } from './base-sources.mjs'
import { checkBaseSize } from './base-size.mjs'
import { reachesOwnBuilder, readChangeScope } from './change-scope.mjs'
import { affectedTests, filesForShard, planPrChecks } from './pr-check-plan.mjs'
import { changedModules } from './changed-modules.mjs'
import { checkChangelog } from './changelog.mjs'
import { CPU_PARENT, OWED_LINE, RECORD, RECORD_PARENT, SHADOW_LINE, carriedSteps, changedSleeves, draftDoctorFilter, generateOnlyProblem, gitDir, judgeUnits, libraryCounts,
  notRunHere, passedWith, recordMeasured, sampleTree, treeChanges, worktreeTree } from './check-entry.mjs'
import { policy } from './check-policy.mjs'
import { draft } from './owed.mjs'
import { check as checkRow, measuredText, runSteps } from './checks.mjs'
import { checkDocs } from './docs.mjs'
import { appStagesFit, stepMb, takeSlot, vitestWorkerBytes, workersFor } from './machine-slots.mjs'
import { m68kToolchainProblem } from './m68k-preflight.mjs'
import { checkModuleChangelogs } from './module-changelogs.mjs'
import { BASE_NEXT, localPythonProblem, moduleScopeProblems, rerunCommand } from './pr-ready.mjs'
import { findPython } from './python.mjs'
import { selectionShadow } from './test-selection.mjs'
import { readWorkUnits } from './work-units.mjs'
import { nodeProblem } from './require-node.mjs'

const nodeRefusal = await nodeProblem()
if (nodeRefusal) { console.error(nodeRefusal); process.exit(1) }
const root = fileURLToPath(new URL('../', import.meta.url))
const npmCli = process.env.npm_execpath
if (!npmCli) throw new Error('Run this script through npm run check or npm run build.')

const children = new Set()
let interrupted = false
const buildOnly = process.argv.includes('--build')
const requested = performance.now()
const baseIndex = process.argv.indexOf('--base'), base = baseIndex < 0 ? null : process.argv[baseIndex + 1]
if (baseIndex >= 0 && !base) throw new Error('--base requires a Git commit/ref')
// CI runs one check as parallel jobs (module-pr.yml): --part contract is everything but the two long suites, --part test:1/2
// one shard of Vitest, --part sdk the SDK suite (sdk:1/2 one shard of it). Together they run what a run without --part does, as
// every local check is.
const partIndex = process.argv.indexOf('--part'), part = partIndex < 0 ? null : process.argv[partIndex + 1]
if (partIndex >= 0 && !/^(?:contract|sdk(?::\d+\/\d+)?|test:\d+\/\d+)$/.test(part ?? '')) throw new Error('--part is contract, sdk, sdk:<shard>/<shards> or test:<shard>/<shards>')
const suiteOnly = !!part && part !== 'contract'
// --record <step>: this run's seconds for the step go into scripts/check-measured.json (docs/CHECKS.md).
const recordIndex = process.argv.indexOf('--record'), recordStep = recordIndex < 0 ? null : process.argv[recordIndex + 1]
if (recordIndex >= 0 && !checkRow(recordStep ?? '')) throw new Error('--record needs a step of scripts/checks.mjs: npm run check -- --record build:bundle')
const generateOnly = generateOnlyProblem(part)
if (generateOnly) { console.error(generateOnly); process.exit(1) }
// In CI's suite parts it reaches modules:generate alone: a test that runs scripts/modules.mjs --write must still judge.
const generateOnlyEnv = process.env.MODWERK_GENERATE_ONLY === '1' ? { MODWERK_GENERATE_ONLY: '1' } : {}
delete process.env.MODWERK_GENERATE_ONLY
// This run counts into its own file, under each step's name, once that file is named below: until then nothing is counted,
// neither the work that belongs to no step nor into the file of a run that started this one.
delete process.env.MODWERK_WORK_STEP
delete process.env.MODWERK_WORK_UNITS
const head = part && process.env.GITHUB_ACTIONS ? 'HEAD' : null
const scope = !buildOnly && base ? readChangeScope({ root, base, head, includeFiles: true }) : null
const plan = planPrChecks(scope)
const documentationOnly = plan.docs
// The module gates and sdk:check run in Python 3.12+; an older python3 (macOS's own is 3.9) would crash inside them with no word on why.
const pythonProblem = !buildOnly && !suiteOnly && (plan.metadata || plan.native) ? localPythonProblem(root) : null
// sdk:check stops on a compiler without its binutils (scripts/m68k-preflight.mjs), but here it runs last, after the whole test
// suite: say so in the first seconds instead. CI's parts leave it to sdk:check itself.
const toolchainProblem = !buildOnly && !part && !documentationOnly && plan.sdk ? m68kToolchainProblem() : null
// A run these refuse waits for no slot: it stops after writing the module list. Under "sessions": "shared" it leases the memory
// its steps declare instead, sized to what other sessions' checks leave (scripts/machine-slots.mjs); a policy this cannot read
// leaves slot mode, and fails where it did before.
const sessions = (() => { try { return policy(root).sessions } catch { return 'slots' } })()
const steps = runSteps(plan, { part, build: buildOnly, base }), done = new Set()
// The recorded step's memory is measured as its declaration is priced: Vitest at 2 workers, the SDK at 2 jobs; a lease is priced so too.
const RECORDED = { test: { MODWERK_TEST_WORKERS: '2' }, 'sdk:check': { MODWERK_SDK_JOBS: '2' } }[recordStep] ?? {}
const slot = !pythonProblem && !toolchainProblem ? await takeSlot(buildOnly ? 'npm run build' : 'npm run check',
  { sessions, steps, stagesFit: (workers, available) => appStagesFit(part ? 0 : workers, available),
    fixed: { workers: Number(RECORDED.MODWERK_TEST_WORKERS) || undefined, jobs: Number(RECORDED.MODWERK_SDK_JOBS) || undefined } }) : null
const lease = slot?.lease ?? null
const started = performance.now()
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  interrupted = true
  for (const child of children) child.kill(signal)
  process.exitCode = signal === 'SIGINT' ? 130 : 143
})

// What each step counted (scripts/work-units.mjs), judged against scripts/checks.mjs at the end. A build counts nothing.
const gitDirectory = gitDir(root)
const unitsFile = buildOnly ? null : gitDirectory ? join(gitDirectory, 'modwerk-check-units.jsonl') : join(tmpdir(), 'modwerk-check-units-' + process.pid + '.jsonl')
// Under "scope": "changed" the formulas count the changed modules (scripts/changed-modules.mjs); the shipped "library" needs no count.
const changes = !buildOnly && base && policy(root).scope === 'changed' ? (() => { try { return changedModules({ root, base, warn: () => {} }) } catch { return null } })() : null
if (unitsFile) { writeFileSync(unitsFile, ''); process.env.MODWERK_WORK_UNITS = unitsFile }
// Each step's seconds and CPU, the CPU from a Python parent where there is one (not on Windows, whose Python has no resource).
const timed = [], cpuPython = process.platform === 'win32' ? null : findPython().command
const owed = [], shadows = new Set()
// Decisions D2, D3 and D9 beside the run (scripts/test-selection.mjs), only under "selectionShadow": "report"; a policy this cannot
// read leaves it off here and fails where it did before. sdk:check writes each job's result to this file for it.
const shadowOn = !buildOnly && (() => { try { return policy(root).selectionShadow === 'report' } catch { return false } })()
const jobResults = shadowOn ? join(gitDirectory ?? tmpdir(), 'modwerk-check-jobs-' + process.pid + '.jsonl') : null
// A lease's SDK jobs go to sdk:check alone: a Vitest file that starts scripts/sdk-check.mjs must not inherit this run's cap.
// --record sdk:check keeps its 2 jobs (RECORDED above).
const sdkEnv = { ...jobResults ? { MODWERK_JOB_RESULTS: jobResults } : {}, ...lease && recordStep !== 'sdk:check' ? { MODWERK_SDK_JOBS: String(lease.jobs) } : {} }
let suiteKey = null
let peakMb

async function run(name, args = [], env = {}) {
  if (interrupted) return false
  const key = [name, ...args].join(' ')
  if (carried.has(key)) {
    skipped.push(name)
    return skip(name, 'passed in the last run')
  }
  const started = performance.now()
  console.log(`Starting ${name}`)
  return new Promise(resolve => {
    // Use npm's current CLI and Node runtime, preserving each script's flags and lifecycle hooks.
    const command = [process.execPath, npmCli, 'run', name, ...(args.length ? ['--', ...args] : [])]
    const options = { cwd: root, env: { ...process.env, ...unitsFile ? { MODWERK_WORK_STEP: name } : {}, ...name === recordStep ? RECORDED : {}, ...env } }
    const child = cpuPython ? spawn(cpuPython, ['-B', '-c', name === recordStep ? RECORD_PARENT : CPU_PARENT, ...command], { ...options, stdio: ['inherit', 'pipe', 'pipe', 'pipe'] })
      : spawn(command[0], command.slice(1), { ...options, stdio: ['inherit', 'pipe', 'pipe'] })
    children.add(child)
    const output = []
    let cpu = ''
    child.stdout.on('data', chunk => output.push(chunk))
    child.stderr.on('data', chunk => output.push(chunk))
    child.stdio[3]?.on('data', chunk => { cpu += chunk })
    child.on('error', error => output.push(Buffer.from(`${error.message}\n`)))
    // --record <step>: the peak of the step's process tree, Vitest at 2 workers and the SDK at 2 jobs, and at least the peak of its
    // largest process, which the Python parent writes after the CPU (scripts/check-entry.mjs, sampleTree and RECORD_PARENT).
    const sampled = name === recordStep && process.platform !== 'win32' ? sampleTree(child.pid) : null
    child.on('close', code => {
      children.delete(child)
      const [cpuSeconds, largest] = cpu.split(' ').map(Number)
      if (sampled) peakMb = sampled(largest)
      if (code === 0 || name !== 'test') finish(name) // a failed suite may still rerun its files
      // Group each task's diagnostics so concurrent failures remain readable.
      process.stdout.write(Buffer.concat(output))
      const passed = code === 0, seconds = (performance.now() - started) / 1000, text = Buffer.concat(output).toString('utf8')
      console.log(`${name}: ${passed ? 'passed' : 'FAILED'} (${seconds.toFixed(2)}s)`)
      timed.push({ name, seconds, cpu: cpu ? cpuSeconds : null, passed })
      results.set(key, passed)
      if (!passed) failures.set(key, [name, firstCause(name, text)])
      if (name === 'test' || (shadowOn && name === 'lint')) outputs.set(key, text)
      // A draft's owed evidence and the scope shadow (decision D1), repeated at the end where a reader of the verdict sees them.
      if (name === 'modules:check') owed.push(...[...text.matchAll(OWED_LINE)].map(match => match[1]))
      if (name === 'modules:check' || name === 'modules:compat') for (const line of text.match(SHADOW_LINE) ?? []) shadows.add(line)
      resolve(passed)
    })
  })
}

/** A step that runs in this process: what it counts goes under its own name, and its seconds are printed with the others. */
async function inProcess(name, work) {
  const started = performance.now(), cpu = process.cpuUsage()
  if (unitsFile) process.env.MODWERK_WORK_STEP = name
  let passed = false
  try { const value = await work(); passed = true; return value } finally {
    delete process.env.MODWERK_WORK_STEP
    const used = process.cpuUsage(cpu)
    timed.push({ name, seconds: (performance.now() - started) / 1000, cpu: (used.user + used.system) / 1e6, passed })
  }
}

function skip(name, reason) {
  console.log(`${name}: skipped (${reason})`)
  finish(name)
  return true
}
/** A step that will not run again: a shared-mode lease shrinks to what the rest of the run needs. */
function finish(name) {
  done.add(name)
  slot?.shrink?.(done)
}

const productionBundle = sleeves => run('build:bundle', [], { NODE_ENV: 'production', MODWERK_SLEEVES: sleeves })
async function build() {
  // A type error must still prevent bundling, as in the original build command. The build renders every sleeve fresh, whatever
  // the environment says, so what it publishes never depends on a cache.
  return await run('typecheck') && await productionBundle('')
}
// The check's bundle reads the sleeve cache and renders only what has no entry; the bound on its renders is taken before it starts.
let sleeveBound
async function bundle() {
  if (!carried.has('build:bundle')) sleeveBound = await changedSleeves(root, scope?.files ?? [])
  return productionBundle('cache')
}

// A lease fixes the workers its memory was priced at (its SDK jobs: sdkEnv). A value given stays, a whole number being what the lease
// was priced at, so Vitest refuses one that is none as under "sessions": "slots".
if (lease && process.env.MODWERK_TEST_WORKERS === undefined) process.env.MODWERK_TEST_WORKERS = String(lease.workers)
process.env.MODWERK_TEST_WORKERS ??= String(workersFor({ most: 4, each: vitestWorkerBytes, keep: 2 * 1024 ** 3 }))
// --rerun-failed skips the steps that passed in the last run of this work tree against the same base, commit and part, unless
// what changed since reaches them (scripts/check-entry.mjs, carriedSteps). Steps that write files always run, since later steps
// read what they write. A rerun is a shortcut between fixes, never a pass: pr:ready and CI run everything.
const record = gitDirectory ? join(gitDirectory, RECORD) : null
const baseCommit = base ? (() => { try { return execFileSync('git', ['rev-parse', '--verify', base + '^{commit}'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return 'unresolved ' + base } })() : null
const tree = record ? worktreeTree(root) : null
const results = new Map(), skipped = [], outputs = new Map(), flaky = []
// What failed, for the last lines of the run: a failed check's own output can sit thousands of lines above the verdict, behind
// the checks that ran beside it, and a reader of the end of the log (a developer, an agent, a CI summary) saw only "FAILED".
const failures = new Map()
const CAUSE = [/^SDK checks FAILED: .+/m, /^\s*(?:FAIL|×)\s+\S+\.test\.[cm]?[jt]sx?.*/m, /^✗ .+/m, /^.*\berror TS\d+: .+/m, /^\s*\d+:\d+\s+error\s+.+/m,
  /^(?:\w+Error|Error)\b.*: .+/m, /^.*\bError: .+/m]
const oneLine = line => { const text = line.trim().replace(/\s+/g, ' '); return text.length > 240 ? text.slice(0, 239) + '…' : text }
function firstCause(name, text) {
  const plain = stripVTControlCharacters(text)
  const files = name === 'test' ? failedTestFiles(plain) : []
  if (files.length > 1) return `${files.length} test files: ${files.slice(0, 4).join(', ')}${files.length > 4 ? ', …' : ''}`
  return oneLine(CAUSE.map(pattern => plain.match(pattern)?.[0]).find(Boolean) ?? plain.trim().split('\n').at(-1) ?? '')
}
/** A failure outside an npm script (release notes, document sizes, the base): printed where it happens and named at the end. */
function problem(name, message) {
  console.error(message)
  if (!failures.has(name)) failures.set(name, [name, oneLine(message.trim().split('\n')[0].replace(name + ': ', ''))])
}
// A Vitest file that fails in the full run but passes when rerun alone on one worker timed out under load (other sessions' checks
// on this computer) or leans on another file's state: it is reported, not failed (owner, 21 November 2026). A file that fails alone
// too fails the check, and more than RERUN_LIMIT failed files is a real break, so they are not rerun.
const RERUN_LIMIT = 12
const failedTestFiles = text => [...new Set([...stripVTControlCharacters(text).matchAll(/^\s*FAIL\s+(\S+\.test\.[cm]?[jt]sx?)\b/gm)].map(match => match[1]))]
async function rerunAlone(args) {
  const failed = failedTestFiles(outputs.get(['test', ...args].join(' ')) ?? '')
  if (!failed.length || failed.length > RERUN_LIMIT || interrupted) return false
  console.log(`Rerunning the ${failed.length} failed test file(s) alone on one worker: ${failed.join(', ')}`)
  if (!await run('test', failed, { MODWERK_DEFER_DRAFT_DOCTOR: '1', MODWERK_TEST_WORKERS: '1' })) return false
  flaky.push(...failed)
  failures.delete(['test', ...args].join(' '))
  return true
}
let previous = null
try { previous = JSON.parse(readFileSync(record, 'utf8')) } catch { /* no earlier run */ }
const rerun = process.argv.includes('--rerun-failed') ? carriedSteps(previous, { base: baseCommit, ref: base, part, build: buildOnly, draft: draft(), tree }, treeChanges(root)) : null
const carried = rerun?.keys ?? new Set()
if (rerun && !carried.size) console.log('Nothing to carry from the last run (' + (rerun.reason ?? 'no step that passed is untouched since') + '): running every check.')
// sdk:check leaves the own-builder parity tests out unless the builder or the tests changed (scripts/change-scope.mjs).
if (scope?.files.length && !scope.files.some(reachesOwnBuilder)) process.env.MODWERK_SKIP_OWN_BUILDER = '1'
if (scope) console.log('PR check scope: ' + (plan.full ? 'full (shared, removed or unknown inputs)' : plan.areas.join(', ')))
async function changelogs() {
  let passed = true
  try {
    if (plan.metadata) {
      const notes = await inProcess('changelog:modules', () => checkModuleChangelogs(root, base))
      console.log(`Module changelogs: ${notes.modules} modules, ${notes.releases} releases`)
    }
  } catch (error) { problem('Module changelogs', `Module changelogs: ${error.message}`); passed = false }
  try {
    console.log(`Application changelog: ${(await inProcess('changelog:app', () => checkChangelog(root, base))).entries} entries in changelog/`)
  } catch (error) { problem('Application changelog', `Application changelog: ${error.message}`); passed = false }
  try {
    if (plan.guides) console.log(`Documents: ${(await inProcess('docs', () => checkDocs(root, base))).documents} within the size limit, frozen logs unchanged`)
  } catch (error) { problem('Documents', `Documents: ${error.message}`); passed = false }
  return passed
}
// Run every check of a stage even when one fails, so a pull request sees all its problems in one run.
async function all(...steps) {
  const results = []
  for (const step of steps) if (!interrupted) results.push(await step())
  return results.length === steps.length && results.every(Boolean)
}

// The combined module list and changelog are generated, never committed; write them as npm ci does before anything reads them.
let passed = await run('prepare')
if (passed && pythonProblem) { problem('Python', pythonProblem); passed = false }
if (passed && toolchainProblem) { problem('ColdFire toolchain', toolchainProblem); passed = false }
// With a base the module gates also bring public/module-media to what modules:generate writes, so generation skips that pass
// where they ran (scripts/modules.mjs --sync-media). The documentation check generates nothing.
const gateArgs = base ? ['--base', base, ...documentationOnly ? [] : ['--sync-media']] : []
// Reject stale notices/catalog before generation can overwrite the evidence of staleness.
if (!buildOnly && !suiteOnly && passed) {
  // The licence check also reads every script and source for an import of a pipeline file (#2132), so it has its own flag.
  const gates = [...plan.licenses ? [() => run('licenses:check')] : [], ...plan.metadata ? [() => run('machines:check'), () => run('modules:check', gateArgs)] : []]
  if (gates.length) passed = await all(...gates)
  // Report release-note problems with the catalogue's, from the committed catalogue, rather than one push later.
  if (!passed) await changelogs()
}
// Every active Octatrack module must still install beside every other (declarations only, no firmware).
if (!buildOnly && !suiteOnly && plan.native && passed) passed = await all(() => run('elekloader:check'), () => base ? run('modules:compat', ['--base', base]) : run('modules:compat'))
// How full the committed Octatrack base is, against the buffer a base on a unit writes it through (scripts/base-size.mjs), and
// whether its base-bound packages name it (scripts/base-bound.mjs): both follow a base change, so one run names both.
if (!buildOnly && !suiteOnly && !documentationOnly && passed && (!scope || scope.base)) {
  try { console.log(await inProcess('base:size', () => checkBaseSize(root))) } catch (error) { problem('Base size', 'Base size: ' + error.message); passed = false }
  try { console.log(await inProcess('base:bound', () => checkBaseBound(root))) } catch (error) { problem('Base bound', error.message); passed = false }
}
// Whether the committed bases were built from this tree's sources (scripts/base-sources.mjs): an edit to a file a base is built
// from, sdk/runtime's shared loader among them, is a new base for every machine that compiles it, which the tests find late.
if (!buildOnly && !suiteOnly && !documentationOnly && passed) {
  try { console.log(await inProcess('base:sources', () => checkBaseSources(root))) } catch (error) { problem('Base sources', error.message); passed = false }
}
// Finish generated notice/catalog/media writes before lint, tests, typecheck or bundling read them.
// The bundle imports the generated media too, so a frontend-only change needs the writes as much as a module change does.
if (passed && !documentationOnly && (plan.metadata || plan.bundle)) {
  const synced = gateArgs.includes('--sync-media') && results.get(['modules:check', ...gateArgs].join(' ')) === true
  passed = await run('licenses:generate') && await run('machines:generate')
    && (synced ? skip('modules:generate', 'modules:check judged the generated files current and synced public/module-media') : await run('modules:generate', [], generateOnlyEnv))
}
// Every path, including documentation-only checks and release builds, requires current-version notes and documents within their size.
if (passed && !suiteOnly) passed = await changelogs()
// In a pull request's CI run, a contributor's module pull request carries no check that judges modules and no base change;
// pr:ready says the same to everyone before they push.
if (passed && !suiteOnly && base && process.env.GITHUB_EVENT_PATH) {
  const pull = (() => { try { return JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request ?? null } catch { return null } })()
  const files = execFileSync('git', ['diff', '--name-only', '--no-renames', base + '...HEAD'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\n').filter(Boolean)
  const problems = pull ? moduleScopeProblems(files, { author: pull.user?.login, owner: process.env.GITHUB_REPOSITORY_OWNER, openedAt: pull.created_at,
    promotion: pull.base?.ref === 'main' && BASE_NEXT.test(pull.head?.ref ?? '') && pull.head?.repo?.full_name === pull.base?.repo?.full_name }) : []
  for (const line of problems) problem('Module scope', 'Module scope: ' + line)
  if (problems.length) passed = false
}
// The agent board's claims (docs/AGENT_BOARD.md): a module, hook or migration this branch adds that someone else holds fails it;
// an unreachable board only warns, so an outage never blocks a pull request.
if (passed && !suiteOnly && base) passed = await run('board', ['check', '--base', base])
// Documentation uses the same import policy as publication without running firmware gates. The catalogue tests read Markdown
// (the module guides' links, the agent files, the pull request template), so a prose-only change can break them and must run them;
// so does the starter-prompts test, which holds AGENTS.md and the skills to their contributor-protecting rules.
if (passed && !suiteOnly && plan.docContracts && !plan.sdk) passed = await run('sdk:imports:check')
// The test files that are gates (scripts/checks.mjs, gateTest) join them when their paths changed; the draft doctor's tests stay
// deferred here, as in every run.
if (passed && !suiteOnly && documentationOnly) passed = await run('test', [...new Set(['src/catalog', 'src/community/starter-prompts.test.ts', ...plan.gateTests])], { MODWERK_DEFER_DRAFT_DOCTOR: '1' })
// module:doctor --draft copies a draft under sdk/octatrack/modules/ for its run, where the SDK suite, the other test files and the
// build would read it as a listed module. Its tests wait out that parallel stage and run alone after it: the three that judge a draft
// against the library whenever the gates run, all six when the doctor, its scaffold or the templates changed (scripts/check-entry.mjs).
const draftDoctor = draftDoctorFilter(plan), suitesStarted = passed
if (passed && !documentationOnly) {
  const tests = async (args = []) => {
    const files = plan.full ? [] : filesForShard(await affectedTests(root, scope, plan), part)
    if (!plan.full && !files.length) return skip('test', 'no affected Vitest files')
    if (!plan.full) console.log('Affected Vitest files (' + files.length + '): ' + files.join(', '))
    const testArgs = plan.full ? args : files
    suiteKey = ['test', ...testArgs].join(' ')
    const tested = await run('test', testArgs, { MODWERK_DEFER_DRAFT_DOCTOR: '1' }) || await rerunAlone(testArgs)
    finish('test') // a failed suite is done once its files were rerun
    return tested
  }
  const sdk = () => plan.sdk ? run('sdk:check', [], sdkEnv) : skip('sdk:check', 'no changed path reaches it')
  async function appChecks() {
    const steps = []
    if (plan.lint) steps.push(() => run('lint', plan.full ? [] : plan.lintFiles))
    if (plan.types || plan.bundle) steps.push(async () =>
      (!plan.types || await run('typecheck')) && (!plan.bundle || await bundle()))
    if (part === 'contract' && plan.inline) steps.push(() => tests())
    // The SDK runs after Vitest even if a test failed so the check reports both suites' results.
    if (!part) steps.push(async () => {
      const tested = await tests()
      const sdkPassed = await sdk()
      return tested && sdkPassed
    })
    if (!process.env.CI && !(lease ? lease.parallel : appStagesFit(part ? 0 : Number(process.env.MODWERK_TEST_WORKERS)))) {
      console.log('Running the app check stages one at a time to fit available memory.')
      return all(...steps)
    }
    return (await Promise.all(steps.map(step => step()))).every(Boolean)
  }
  const results = buildOnly ? [await build()]
    : part === 'sdk' ? [await run('sdk:check', [], sdkEnv)]
    : part?.startsWith('sdk:') ? [await run('sdk:check', ['--shard', part.slice('sdk:'.length)], sdkEnv)]
    : suiteOnly ? [await tests(['--shard=' + part.slice(5)])]
    : [await appChecks()]
  if (!buildOnly && !suiteOnly && draftDoctor) results.push(await run('test', ['scripts/module-doctor.test.mjs', '-t', draftDoctor]))
  passed = results.every(Boolean) && !interrupted
}
// Printed and recorded, never judged: the verdict below is the full run's.
if (shadowOn) {
  const ran = name => [...results.keys()].find(key => key === name || key.startsWith(name + ' '))
  const doctorKey = draftDoctor && ['test', 'scripts/module-doctor.test.mjs', '-t', draftDoctor].join(' '), lintKey = ran('lint'), sdkKey = ran('sdk:check')
  try {
    await inProcess('selection-shadow', () => selectionShadow({ root, base, head, scope, plan, part, tree, verdict: passed,
      skip: !base ? 'no base' : documentationOnly ? 'a documentation-only plan' : skipped.length ? 'a --rerun-failed run: ' + skipped.join(', ') + ' did not run'
        : interrupted ? 'the run was interrupted' : !suitesStarted ? 'an earlier stage failed, so the suites did not start' : null,
      test: suiteKey && results.has(suiteKey) ? { passed: results.get(suiteKey), failed: failedTestFiles(outputs.get(suiteKey) ?? ''), flaky } : null,
      lint: lintKey ? { passed: results.get(lintKey), output: outputs.get(lintKey) ?? '' } : null,
      sdk: sdkKey ? { passed: results.get(sdkKey), results: jobResults } : null,
      doctor: doctorKey && results.has(doctorKey) ? { passed: results.get(doctorKey), output: outputs.get(doctorKey) ?? '' } : null,
      failedSteps: [...results].filter(([key, ok]) => !ok && key !== doctorKey).map(([key]) => key.split(' ')[0]) }))
  } catch (error) {
    console.log('selection shadow (report only; the full run is the verdict): not computed (' + String(error?.message ?? error).split('\n')[0] + ').')
  } finally { rmSync(jobResults, { force: true }) }
}
// Seconds and CPU per step. They vary with the computer, so they are printed and never judged.
const byStep = new Map()
for (const { name, seconds, cpu, passed: ok } of timed) {
  const step = byStep.get(name) ?? { seconds: 0, cpu: 0, runs: 0, passed: true }
  byStep.set(name, { seconds: step.seconds + seconds, cpu: step.cpu === null || cpu === null ? null : step.cpu + cpu, runs: step.runs + 1, passed: step.passed && ok })
}
if (byStep.size) {
  console.log('Seconds per step (wall, then CPU of the step and every process it waited for):')
  // Under a lease, with the memory each step declares at the leased workers and jobs (scripts/checks.mjs).
  const declared = name => lease && stepMb(name, lease) ? `, declared ${stepMb(name, lease)} MB` : ''
  for (const [name, step] of byStep) console.log(`  ${name}: ${step.seconds.toFixed(1)}s, ${step.cpu === null ? '-' : step.cpu.toFixed(1) + ' CPU-s'}${declared(name)}${step.runs > 1 ? ` (${step.runs} runs)` : ''}`)
}
for (const line of shadows) console.log(line)
// The work each step counted, against scripts/checks.mjs. A broken formula is a Budget problem; it fails the check only while
// scripts/check-policy.json sets "budget" to "fail" (docs/CHECKS.md).
let budgetFailed = false
if (unitsFile && !interrupted) {
  let lines, reported = []
  try {
    const counts = libraryCounts(root), set = changes && !changes.all ? changes.modules : null
    const changed = changes ? { 'modules:check': set ? set.length : counts.folders, 'modules:compat': set ? set.filter(module => module.machine === 'octatrack').length : counts.octatrack } : {}
    const judged = [...byStep].filter(([name, step]) => step.passed && checkRow(name)).map(([name]) => name), records = readWorkUnits(unitsFile)
    const judge = steps => judgeUnits(records, { judged: steps, scope: policy(root).scope, counts, changed, changedSleeves: sleeveBound })
    lines = judge(judged.filter(name => checkRow(name).class !== 'report'))
    // A step of class "report" (the selection shadow) never changes the verdict: its broken counts are printed, never failed.
    reported = judge(judged.filter(name => checkRow(name).class === 'report')).problems
  } catch (error) { lines = { problems: ['Budget: the counts of this run cannot be judged (' + error.message + '); see docs/CHECKS.md'], headroom: [] } }
  for (const line of reported) console.log(line + ' (a report step: never failed)')
  for (const line of lines.headroom) console.log(line)
  if (lines.problems.length && policy(root).budget === 'fail') {
    for (const line of lines.problems) problem('Budget', line)
    passed = false
    budgetFailed = true
  } else if (lines.problems.length) {
    for (const line of lines.problems) console.log(line)
    console.log('Budget lines are reported, not failed, while scripts/check-policy.json sets "budget" to "report".')
  }
  if (!gitDirectory) rmSync(unitsFile, { force: true })
}
// The record of what passed, for --rerun-failed. A run its counts failed carries nothing: a carried step counts nothing, so its
// rerun would pass. A draft's gates pass with evidence owed, so the record says whether this run judged a draft.
const passedNow = budgetFailed ? [] : [...carried, ...[...results].filter(([, ok]) => ok).map(([key]) => key)].filter(key => results.get(key) !== false)
try {
  if (record && tree) writeFileSync(record, JSON.stringify({ base: baseCommit, ref: base, part, build: buildOnly, draft: draft(), tree, passed: [...new Set(passedNow)] }) + '\n')
} catch { /* the record only speeds up a rerun */ }
// What this computer did not run, and where it runs instead.
const compiler = (process.env.PATH ?? '').split(delimiter).some(dir => dir && ['m68k-elf-gcc', 'm68k-elf-gcc.exe'].some(name => existsSync(join(dir, name))))
const notRun = buildOnly || interrupted ? [] : notRunHere({ plan, scope, sdkHere: byStep.has('sdk:check'), compiler })
for (const line of notRun) console.log(line)
if (owed.length) {
  console.log(`Owed before ready (${owed.length}):`)
  for (const line of owed) console.log('  ' + line)
}
// --record <step>: only a step that ran and passed in this run has seconds worth keeping.
if (recordStep && !interrupted) {
  const step = byStep.get(recordStep), path = join(root, 'scripts/check-measured.json')
  if (!step?.passed) {
    problem('Record', `--record ${recordStep}: the step did not run and pass in this check, so nothing was recorded. Run a check that plans it and passes: npm run check -- --base <commit> --record ${recordStep}`)
    passed = false
  } else {
    writeFileSync(path, measuredText(recordMeasured(JSON.parse(readFileSync(path, 'utf8')), recordStep, { seconds: step.seconds, cpu: step.cpu, ci: !!process.env.GITHUB_ACTIONS, mb: peakMb })))
    const memory = process.env.GITHUB_ACTIONS ? '' : peakMb === undefined ? '; its memory was not sampled (Windows, or no ps), so its mb stays as it was' : `, its process tree at most ${peakMb} MB`
    console.log(`Recorded ${recordStep} in scripts/check-measured.json${memory}.`)
  }
}
const hint = rerunCommand({ base, part })
if (!passed && !buildOnly && !interrupted && !process.env.GITHUB_ACTIONS) console.log(`Between fixes, ${hint} reruns what failed and what your change since reaches.`)
const queued = (started - requested) / 1000
console.log(`${buildOnly ? 'Build' : documentationOnly ? 'Documentation check' : 'Check'} ${passed ? 'passed' : 'FAILED'} in ${((performance.now() - requested) / 1000).toFixed(2)}s${queued >= 1 ? ` (including ${queued.toFixed(1)}s waiting for a slot)` : ''}${passed ? passedWith(owed.length, notRun.length) : ''}`)
// The verdict's own lines say what failed and each one's first error; the rest of that check's output is above, under its name.
// Vitest can fail twice (the full run, then its failed files alone): the first run's cause stands for both.
const failed = new Map()
for (const [name, cause] of failures.values()) if (!failed.has(name)) failed.set(name, cause)
if (!passed && failed.size) {
  console.log(`Failed: ${[...failed.keys()].join(', ')}`)
  for (const [name, cause] of failed) console.log(`${process.env.GITHUB_ACTIONS ? `::error title=${name} failed::` : `  ${name}: `}${cause}`)
} else if (!passed && interrupted) console.log('Stopped before it finished: no check failed.')
if (flaky.length) console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=Flaky tests::' : ''}Failed in the full run and passed alone, so they did not fail the check: ${flaky.join(', ')}. A file listed here run after run needs its own fix.`)
if (skipped.length) console.log(`Rerun: ${[...skipped].sort().join(', ')} passed in the last run and did not run now. Run the full check (or pr:ready) before you push.`)
if (passed) {
  if (!process.stdout.isTTY) console.log('Piped output: your shell may report the exit code of tail or head, not check. Use tee or run without a pipe before you trust the status.')
  const elapsed = (performance.now() - requested) / 1000
  if (!buildOnly && !process.argv.includes('--rerun-failed') && elapsed >= 120 && base)
    console.log(`Full check took ${elapsed.toFixed(0)}s. After a small fix, ${hint} skips checks that already passed.`)
}
if (!passed && !process.exitCode) process.exitCode = 1
