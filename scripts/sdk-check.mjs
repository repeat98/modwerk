import { spawn } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism, setPriority } from 'node:os'
import { performance } from 'node:perf_hooks'
import { skipsOf, skipReport } from './sdk-skips.mjs'
import { listedModuleTests, moduleTestCommand } from './module-tests.mjs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { availableMemory, takeSlot } from './machine-slots.mjs'
import { mirrorOctatrackModules } from './mirror-octatrack-modules.mjs'
import { asanToolchain } from './asan-preflight.mjs'
import { hostCompilerEnv } from './host-compiler.mjs'
import { m68kToolchainProblem } from './m68k-preflight.mjs'
import { HOST_TEST_CAP } from './checks.mjs'
import { policy } from './check-policy.mjs'
import { jobFile, memoryPlan, parseShard, planRun, readWeights, runAdmitted } from './sdk-shards.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// --shard i/n runs one shard of a partition every shard computes whole (scripts/sdk-shards.mjs); --list prints the jobs, runs none.
let shard, list = false
try {
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i]
    if (arg === '--list') list = true
    else if (arg === '--shard') shard = parseShard(process.argv[++i])
    else if (arg.startsWith('--shard=')) shard = parseShard(arg.slice('--shard='.length))
    else throw new Error('Unknown argument ' + JSON.stringify(arg) + ': sdk:check takes --shard i/n and --list, such as npm run sdk:check -- --shard 1/2')
  }
} catch (error) { console.error(error.message); process.exit(2) }
// octabam's tools read the untracked mirror of sdk/octatrack/modules; make it current first.
if (!list) mirrorOctatrackModules(root)
const python = pythonCommand()
// Repository text is UTF-8, including on Windows hosts with an ANSI locale.
const unittest = { PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' }
// One unittest process per test file, up to four at once: in one process, the suite took minutes.
// npm run check sets MODWERK_SKIP_OWN_BUILDER when the change cannot reach the own-builder parity tests; alone, every file runs.
// They are left out of the run, never out of the partition, so every shard splits the same whatever the variable says.
const ownBuilder = file => process.env.MODWERK_SKIP_OWN_BUILDER === '1' && file.startsWith('test_own_builder_')
const jobs = readdirSync(resolve(root, 'sdk/tests')).filter(file => /^test.*\.py$/.test(file))
  .map(file => ({ name: file, command: python, args: ['-X', 'utf8', '-B', '-m', 'unittest', 'discover', '-s', 'sdk/tests', '-p', file, '-v'], env: unittest }))
// Each listed module's host tests (scripts/module-tests.mjs), so a shared-SDK change that breaks one fails itself. They compile with
// the host's C compiler, as the host checks below do.
if (process.platform !== 'win32') jobs.push(...listedModuleTests(root).map(file => ({ name: file, ...moduleTestCommand(file), hostTest: true })))
// Shared Octatrack host checks (no firmware, a few seconds): here, on every pull request, so a change that breaks them
// fails itself instead of every later module pull request (they ran only in module-pr.yml's octatrack-source before).
if (process.platform !== 'win32') jobs.push(
  { name: 'sdk/runtime/upload/tests/run_host.sh', command: 'sh', args: ['sdk/runtime/upload/tests/run_host.sh'], env: {} },
  { name: 'sdk/machines/octatrack/elekloader/test_recipe.py', command: python, args: ['-B', 'sdk/machines/octatrack/elekloader/test_recipe.py', '-v'], env: { PYTHONDONTWRITEBYTECODE: '1' } })
// The slowest jobs of the last run start first, so none starts last; a job without a time is new and starts before them.
const record = resolve(root, 'node_modules/.cache/sdk-check-times.json')
let times = {}
try { times = JSON.parse(readFileSync(record, 'utf8')) } catch { /* no earlier run */ }
const names = jobs.map(job => job.name)
let weights, plan
try {
  weights = readWeights(root)
  plan = planRun({ names, weights, times, shard })
} catch (error) { console.error('SDK checks FAILED before any job: ' + error.message); process.exit(1) }
const byName = new Map(jobs.map(job => [job.name, job])), queue = plan.run.filter(name => !ownBuilder(name)).map(name => byName.get(name))
if (plan.line) console.log(plan.line)
if (list) {
  for (const job of queue) console.log(job.name)
  process.exit(0)
}

const children = new Set()
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  for (const child of children) child.kill(signal)
  process.exit(signal === 'SIGINT' ? 130 : 143)
})
// Alone it takes a slot (scripts/machine-slots.mjs), or under "sessions": "shared" leases the memory its jobs reserve; inside npm run
// check, which holds one, it takes none.
const reserves = available => memoryPlan(queue.map(job => job.name), { weights, text: name => readFileSync(resolve(root, jobFile(name)), 'utf8'), available, most: Math.min(4, availableParallelism()) })
const sessions = (() => { try { return policy(root).sessions } catch { return 'slots' } })()
const slot = await takeSlot('npm run sdk:check', { sessions, steps: { serial: ['sdk:check'], lanes: [] }, jobBytes: () => [...reserves(0).reserves.values()].map(reserve => reserve.bytes) })
// Before any job: a compiler without its binutils would fail every ColdFire test, one file at a time (scripts/m68k-preflight.mjs).
const m68k = m68kToolchainProblem()
if (m68k) { console.error('SDK checks FAILED before any job: ' + m68k); process.exit(1) }
// Before any job: on macOS, tools whose AddressSanitizer programs hang would keep this from ever finishing (scripts/asan-preflight.mjs).
let toolchain
try { toolchain = asanToolchain() } catch (error) { console.error('SDK checks FAILED before any job: ' + error.message); process.exit(1) }
if (toolchain.note) console.log(toolchain.note)
// On Windows, MSYS2's cc when PATH has none, or a note that every host C test will skip (scripts/host-compiler.mjs).
const hostCompiler = hostCompilerEnv()
if (hostCompiler.note) console.log(hostCompiler.note)
// Up to four jobs at once, while their reserves fit in the free memory (scripts/sdk-shards.mjs, memoryPlan): 512 MiB for a job
// with a recorded peak below 400 MB, 1 GiB for one whose test file names an emulator, one seen above 400 MB and one never measured.
const memory = reserves(availableMemory())
// MODWERK_SDK_JOBS caps them: npm run check sets it to the jobs its lease was priced at (and --record sdk:check to 2), a lease of this
// run's own the same. Only "sessions": "shared" refuses a value that is no whole number; under "slots" one is ignored, as before.
const jobsSet = process.env.MODWERK_SDK_JOBS ?? '', jobsWhole = /^[1-9]\d*$/.test(jobsSet)
if (jobsSet && !jobsWhole && sessions === 'shared') { console.error('SDK checks FAILED before any job: MODWERK_SDK_JOBS is ' + JSON.stringify(jobsSet) + '; set a whole number of 1 or more, or unset it to size the jobs by memory.'); process.exit(1) }
const ceiling = slot?.lease?.jobs ?? (jobsWhole ? Number(jobsSet) : Infinity)
const workers = Math.min(memory.workers, ceiling)
console.log(memory.line + (workers < memory.workers ? ` At most ${workers} at a time here (MODWERK_SDK_JOBS${slot?.lease ? ', this run\'s memory lease' : ''}).` : ''))
// A module host test runs under this Python parent: it passes signals on, exits as the test did, and writes to descriptor 3 the CPU
// time of the test and of everything it waited for, compilers included (decision D10, scripts/checks.mjs HOST_TEST_CAP).
const CPU_PARENT = ['import os, resource, signal, subprocess, sys', 'child = subprocess.Popen(sys.argv[1:])',
  'for number in (signal.SIGINT, signal.SIGTERM): signal.signal(number, lambda n, _: child.send_signal(n))',
  'code = child.wait()', 'usage = resource.getrusage(resource.RUSAGE_CHILDREN)',
  "os.write(3, b'%.3f' % (usage.ru_utime + usage.ru_stime))", 'sys.exit(code if code >= 0 else 128 - code)'].join('\n')
const started = performance.now(), failed = [], count = queue.length, taken = {}, cpu = {}
let executed = 0
const skips = []
async function runJob(job) {
  const output = [], begun = performance.now()
  let cpuText = ''
  const code = await new Promise(done => {
    const child = job.hostTest
      ? spawn(python, ['-B', '-c', CPU_PARENT, job.command, ...job.args], { cwd: root, env: { ...process.env, ...toolchain.env, ...hostCompiler.env, ...job.env }, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] })
      : spawn(job.command, job.args, { cwd: root, env: { ...process.env, ...toolchain.env, ...hostCompiler.env, ...job.env } })
    children.add(child)
    // Below normal priority (the compilers and emulators a test starts inherit it), so Vitest's five-second tests, from another
    // worktree's check too, get the cores first. Alone, these processes still take every free core.
    try { setPriority(child.pid, 10) } catch { /* already exited */ }
    child.stdout.on('data', chunk => output.push(chunk))
    child.stderr.on('data', chunk => output.push(chunk))
    child.stdio[3]?.on('data', chunk => { cpuText += chunk })
    child.on('error', error => { output.push(Buffer.from(error.message + '\n')); done(1) })
    child.on('close', code => { children.delete(child); done(code) })
  })
  taken[job.name] = Math.round(performance.now() - begun) / 1000
  if (cpuText) cpu[job.name] = Number(cpuText)
  // Each job's output whole, so concurrent results stay readable. A test may run unittest itself: its own count is the last.
  const text = Buffer.concat(output).toString()
  process.stdout.write(text)
  const total = Number([...text.matchAll(/^Ran (\d+) tests? in /gm)].at(-1)?.[1] ?? 0)
  const skipped = skipsOf(text)
  // unittest counts fixture skips separately from the individual cases in "Ran N tests".
  const skippedFixtures = [...text.matchAll(/^(?:setUp|tearDown)(?:Class|Module) .*? \.\.\. skipped /gm)].length
  executed += Math.max(0, total - skipped.length + skippedFixtures)
  skips.push(...skipped.map(reason => ({ job: job.name, reason })))
  if (code !== 0) failed.push(job.name)
  // npm run check under "selectionShadow": "report" names a file for each job's result (scripts/test-selection.mjs); it never changes the verdict.
  if (process.env.MODWERK_JOB_RESULTS) try { appendFileSync(process.env.MODWERK_JOB_RESULTS, JSON.stringify({ job: job.name, ok: code === 0, seconds: taken[job.name] }) + '\n') } catch { /* report only */ }
}
await runAdmitted(queue, { workers, budget: memory.budget, reserve: job => memory.reserves.get(job.name).bytes, run: runJob })
try {
  mkdirSync(dirname(record), { recursive: true })
  // Merged, never replaced: a shard keeps the other shards' times; a job that is no longer listed drops out.
  const others = Object.fromEntries(Object.entries(times).filter(([name]) => names.includes(name) && !Object.hasOwn(taken, name)))
  writeFileSync(record, JSON.stringify({ ...others, ...taken }) + '\n')
} catch { /* the record only orders the next run */ }
for (const line of skipReport(skips).lines) console.log(line)
if (process.env.MODWERK_SKIP_OWN_BUILDER === '1') console.log('Left out: sdk/tests/test_own_builder_*.py (no change to sdk/firmware_builder or to them). npm run sdk:check runs them.')
// Decision D10: a module host test over its CPU cap is reported, and fails only while scripts/check-policy.json says "fail".
const cap = HOST_TEST_CAP.capCpuMs[process.env.CI ? 'ci' : 'local'] / 1000, measured = Object.entries(cpu).sort((a, b) => b[1] - a[1])
if (measured.length) {
  const heavy = measured.filter(([, seconds]) => seconds >= 1).map(([name, seconds]) => name + ' ' + seconds.toFixed(1))
  console.log(`Module host tests: ${measured.length}, ${measured.reduce((sum, [, seconds]) => sum + seconds, 0).toFixed(1)} CPU-seconds, cap ${cap} each${heavy.length ? '; 1 or more: ' + heavy.join(', ') : ''}.`)
}
const over = measured.filter(([name, seconds]) => seconds > cap && !HOST_TEST_CAP.exceptions.includes(name))
if (over.length) {
  const fail = policy(root).hostTestCap === 'fail'
  for (const [name, seconds] of over) console.log(`${name} took ${seconds.toFixed(1)} CPU-seconds, over the ${cap} a module host test may take${fail ? '' : ' (reported only)'}. Make it cheaper, then time it: ${python} -B ${name}`)
  if (fail) failed.push(...over.map(([name]) => name))
}
console.log(`SDK checks: ${executed} unittest cases executed, ${skips.length} skips in ${count} jobs, ${workers} at a time, in ${((performance.now() - started) / 1000).toFixed(1)}s`)
if (failed.length) {
  console.error('SDK checks FAILED: ' + failed.join(', '))
  process.exitCode = 1
}
