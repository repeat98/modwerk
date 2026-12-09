// Heavy local checks share one computer: every worktree and agent session of this clone takes a slot here before it starts
// one (npm run check, pr:ready, sdk:check), so two full checks never run at once on a laptop and run out of memory.
//
//   node scripts/machine-slots.mjs status    # who holds a slot, who waits, how much memory is free
//
// The number of slots follows the computer: one per 6 GB of memory and per 4 cores, at least one. A check that starts also
// sizes its own worker count to the memory that is free then (workersFor). MODWERK_SLOTS sets the number of slots
// (0 turns them off); CI runners are machines of their own and never wait.
//
// Under "sessions": "shared" (scripts/check-policy.json) a check instead leases the memory its steps declare (scripts/checks.mjs,
// runNeed) and runs beside other sessions' checks while that fits in what is free (memorySource) after a reserve; the first one
// always runs, sized as before. While any lease lives, markers in slot-0 up (eight, or more where slotCount gives more) keep older
// checkouts and slot-mode runs out.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, watch, writeFileSync } from 'node:fs'
import { availableParallelism, freemem, tmpdir, totalmem } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { policy } from './check-policy.mjs'
import { DRAFT_DOCTOR_STEP, ENTRY_MEMORY_MB, check as checkRow } from './checks.mjs'

const GB = 1024 ** 3, MB = 1024 ** 2
const HELD = 'MODWERK_SLOT_HELD'

/** How many heavy checks may run at once on a computer with this much memory and this many cores. */
export function slotCount({ memory = totalmem(), cores = availableParallelism(), env = process.env } = {}) {
  if (env.MODWERK_SLOTS !== undefined && env.MODWERK_SLOTS !== '') {
    const set = Number(env.MODWERK_SLOTS)
    if (!Number.isInteger(set) || set < 0) throw new Error('MODWERK_SLOTS must be a whole number (0 turns the slots off).')
    return set
  }
  return Math.max(1, Math.min(Math.floor(memory / (6 * GB)), Math.floor(cores / 4)))
}

/** Memory the system can still give a new process, in bytes: Linux's MemAvailable, and on macOS the pages vm_stat
 * counts as free, inactive, speculative or purgeable. os.freemem() counts no cache: a 16 GB Mac at rest reports about
 * 150 MB, which sized every check to one worker. */
export function availableMemory(meminfo = readMeminfo(), vmStat = meminfo ? null : readVmStat()) {
  return parseAvailable(meminfo, vmStat) ?? freemem()
}
/** availableMemory's reading of /proc/meminfo or vm_stat, in bytes; null when neither parses. */
export function parseAvailable(meminfo, vmStat) {
  const kb = meminfo?.match(/^MemAvailable:\s+(\d+) kB/m)?.[1]
  if (kb) return Number(kb) * 1024
  const page = Number(vmStat?.match(/page size of (\d+) bytes/)?.[1])
  const pages = ['free', 'inactive', 'speculative', 'purgeable'].map(kind => Number(vmStat?.match(new RegExp('^Pages ' + kind + ':\\s+(\\d+)', 'm'))?.[1]))
  return page && pages.every(Number.isFinite) ? page * pages.reduce((sum, n) => sum + n, 0) : null
}
function readMeminfo() { try { return readFileSync('/proc/meminfo', 'utf8') } catch { return null } }
function readVmStat() { try { return execFileSync('vm_stat', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null } }

/** Workers for a parallel stage that needs about `each` bytes per worker beside `keep` bytes for the rest, from 1 to `most`. */
export function workersFor({ most, each, keep = GB, available = availableMemory(), cores = availableParallelism() }) {
  return Math.max(1, Math.min(most, cores, Math.floor((available - keep) / each)))
}

/** The memory one sdk:check job reserves: 512 MiB when its recorded peak is below 400 MB, 1 GiB when its test file names an
 * emulator or nothing was recorded for it. Measured 8 December 2026: 230 to 282 MB a job, against the 1 GiB each reserved before. */
export const sdkJobReserve = ({ peakMb, namesEmulator }) => !namesEmulator && Number.isFinite(peakMb) && peakMb < 400 ? 512 * MB : GB

// Lint and typecheck peaked at 1.1 and 1.3 GiB on a busy WSL host. Reserve room for their children and the system
// before running them alongside Vitest, using the same per-worker estimate as the check runner.
export const vitestWorkerBytes = 700 * MB
export const appStagesFit = (workers, available = availableMemory()) => available >= 4 * GB + workers * vitestWorkerBytes

// --- Shared sessions ("sessions": "shared") -------------------------------------------------------------------------------------

/** What a shared-mode check may count on: { bytes, source }, or null where it cannot be read (another platform, a source that does
 * not parse, no positive figure from Node), and the check then takes a slot. Linux and WSL2: MemAvailable (WSL2's is the VM's,
 * capped by .wslconfig); macOS: vm_stat's free, inactive, speculative and purgeable pages; Windows: os.freemem(), which counts the
 * standby list. Each is capped by process.availableMemory(), which adds a container's limit. Swap never counts. */
export function memorySource({ platform = process.platform, meminfo, vmStat, free = freemem, node = process.availableMemory() } = {}) {
  if (!(node > 0)) return null
  const [bytes, source] = platform === 'linux' ? [parseAvailable(meminfo ?? readMeminfo(), null), 'MemAvailable']
    : platform === 'darwin' ? [parseAvailable(null, vmStat ?? readVmStat()), 'vm_stat']
      : platform === 'win32' ? [free(), 'os.freemem()'] : [null]
  if (!(bytes > 0)) return null
  return bytes > node ? { bytes: node, source: source + ', capped by process.availableMemory()' } : { bytes, source }
}
const NO_SOURCE = 'available memory cannot be read on this computer (' + process.platform + '), so checks take slots as under "sessions": "slots"'

/** What shared mode leaves to everything that is not a check: 1 GiB, or an eighth of the computer where that is more. */
export const reserveBytes = (total = totalmem()) => Math.max(GB, total / 8)

/** A step's declared memory in MB (scripts/checks.mjs) at `workers` Vitest workers and `jobs` SDK jobs. The SDK's jobs are priced by
 * sdkJobReserve: the heaviest `jobs` of `jobBytes`, or the rule's price for a job nothing is known of. */
export function stepMb(id, { workers = 1, jobs = 1, jobBytes } = {}) {
  if (id === DRAFT_DOCTOR_STEP) return stepMb('test', { workers: 1 })
  const row = checkRow(id) ?? {}
  const sdk = row.memoryPerJob ? [...jobBytes ?? Array(jobs).fill(sdkJobReserve({}))].sort((a, b) => b - a).slice(0, jobs).reduce((sum, bytes) => sum + bytes / MB, 0) : 0
  return (row.memoryMb ?? 0) + (row.memoryPerWorkerMb ?? 0) * workers + Math.ceil(sdk)
}

/** The memory a run of `steps` (scripts/checks.mjs, runSteps) needs, in MB: the entry process, and the larger of its largest serial
 * step and its lanes (side by side, the sum of each lane's largest step; one after another, the largest). `done` steps are left out. */
export function runNeed(steps, { workers = 1, jobs = 1, parallel = false, done = new Set(), jobBytes } = {}) {
  const peak = ids => Math.max(0, ...ids.filter(id => !done.has(id)).map(id => stepMb(id, { workers, jobs, jobBytes })))
  const lanes = steps.lanes.map(peak)
  return ENTRY_MEMORY_MB + Math.max(peak(steps.serial), parallel ? lanes.reduce((sum, mb) => sum + mb, 0) : Math.max(0, ...lanes))
}

/**
 * How a run of `steps` is admitted beside the live leases `others`: { workers, jobs, parallel, mb, cores }, or null to wait. Alone
 * (no lease, no older waiter `ahead`, `blocked` false) it runs at once, sized as in slot mode, even above what is free. Otherwise,
 * behind an older waiter on an empty computer too, it runs only where it fits: it takes the most Vitest workers and SDK jobs, from min(4, free cores) down to 1 (only the `fixed` count where the developer set one), whose need in series
 * fits in the memory and cores the others leave; then its stages side by side if that fits too. A run without Vitest or the SDK
 * suite counts one of each. `available` and `total` in bytes.
 */
export function admission({ steps, jobBytes, others = [], ahead = 0, blocked = false, available, total, cores, fixed = {}, stagesFit = appStagesFit }) {
  if (blocked) return null
  const ids = new Set([...steps.serial, ...steps.lanes.flat()])
  const cost = (workers, jobs, parallel) => ({ workers, jobs, parallel, mb: runNeed(steps, { workers, jobs, parallel, jobBytes }), cores: Math.max(workers, jobs) + (parallel ? 2 : 0) })
  if (!others.length && !ahead) {
    const workers = !ids.has('test') ? 1 : fixed.workers ?? workersFor({ most: 4, each: vitestWorkerBytes, keep: 2 * GB, available, cores })
    const jobs = !ids.has('sdk:check') ? 1 : fixed.jobs ?? workersFor({ most: 4, each: sdkJobReserve({ peakMb: 0 }), keep: GB, available, cores })
    return cost(workers, jobs, steps.lanes.length > 1 && stagesFit(workers, available))
  }
  const free = Math.floor((available - reserveBytes(total)) / MB) - others.reduce((sum, lease) => sum + lease.mb, 0)
  const coresFree = cores - others.reduce((sum, lease) => sum + lease.cores, 0)
  const fits = choice => choice.mb <= free && choice.cores <= coresFree
  const counts = (set, used) => !used ? [1] : set !== undefined ? [set] : Array.from({ length: Math.min(4, coresFree) }, (_, i) => Math.min(4, coresFree) - i)
  const workers = counts(fixed.workers, ids.has('test')).find(w => fits(cost(w, 1, false)))
  const jobs = workers && counts(fixed.jobs, ids.has('sdk:check')).find(j => fits(cost(workers, j, false)))
  if (!workers || !jobs) return null
  return cost(workers, jobs, steps.lanes.length > 1 && fits(cost(workers, jobs, true)))
}

/** Which way checks share this computer, and why. `reading` (a function) is asked only when nothing else decides. */
export function sessionMode({ env = process.env, sessions, reading = memorySource }) {
  if (env.CI) return { mode: 'none', why: 'CI: each runner is a computer of its own' }
  if ((env.MODWERK_SLOTS ?? '') !== '') return { mode: 'slots', why: 'MODWERK_SLOTS=' + env.MODWERK_SLOTS + ' sets slot mode whatever the policy' }
  if (sessions !== 'shared') return { mode: 'slots', why: 'scripts/check-policy.json sets "sessions": "slots"' }
  if (!reading()) return { mode: 'slots', why: NO_SOURCE }
  return { mode: 'shared', why: 'scripts/check-policy.json sets "sessions": "shared"' }
}

/** The slot directory, shared by every worktree of this clone (it lives in the clone's common Git directory). */
export function slotDirectory(cwd = process.cwd()) {
  try {
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return join(resolve(cwd, common), 'modwerk-slots')
  } catch {
    return join(tmpdir(), 'modwerk-slots')
  }
}

const alive = pid => {
  if (!Number.isInteger(pid) || pid <= 0) return false // kill(0) would signal our own process group
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}
function holder(slot) {
  try { return JSON.parse(readFileSync(join(slot, 'holder.json'), 'utf8')) } catch { /* not written yet, or never */ }
  // A taker writes its holder right after making the slot; one that died in between left a slot nobody holds.
  try { if (Date.now() - statSync(slot).mtimeMs > 30000) return { pid: 0 } } catch { /* already gone */ }
  return null
}

/** The current holders, one per taken slot, with stale ones (their process is gone) cleared. */
export function holders(directory = slotDirectory()) {
  let names
  try { names = readdirSync(directory).filter(name => /^slot-\d+$/.test(name)) } catch { return [] }
  const found = []
  for (const name of names.sort()) {
    const slot = join(directory, name), who = holder(slot)
    if (who && !alive(who.pid)) { rmSync(slot, { recursive: true, force: true }); continue }
    if (who) found.push({ slot: name, ...who })
  }
  return found
}

function tryTake(directory, count, what) {
  for (let i = 0; i < count; i++) {
    const slot = join(directory, `slot-${i}`)
    try { mkdirSync(slot) } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const who = holder(slot)
      // A slot whose holder is gone is taken over; one just made, whose holder is not written yet, is busy.
      if (who && !alive(who.pid)) { rmSync(slot, { recursive: true, force: true }); i--; }
      continue
    }
    writeFileSync(join(slot, 'holder.json'), JSON.stringify({ pid: process.pid, cwd: process.cwd(), what, since: Date.now() }) + '\n')
    return slot
  }
  return null
}

// All worktrees see the same tickets. A new arrival cannot take the only slot between an older waiter's polls.
// The filename identifies the process even if it dies before writing anything.
function waitingTickets(directory) {
  let entries
  try { entries = readdirSync(directory) } catch (error) { if (error.code === 'ENOENT') return []; throw error }
  return entries.filter(name => {
    const match = /^wait-\d+-(\d+)-[\da-f-]+$/.exec(name)
    if (!match) return false
    if (alive(Number(match[1]))) return true
    rmSync(join(directory, name), { force: true })
    return false
  }).sort()
}

/**
 * Waits for a slot and returns its release function (also called when the process exits). A check started by a check that
 * already holds a slot (sdk:check inside npm run check) takes none, so it never waits on its own parent.
 *
 * Under `sessions` "shared", given its `steps` (scripts/checks.mjs, runSteps), a run leases memory instead (takeLease) where
 * sessionMode allows it; its release function then also holds `lease` and `shrink(done)`. Everything else stays as above.
 */
export async function takeSlot(what, { directory = slotDirectory(), env = process.env, poll = 3000, log = message => console.log(message), sessions = 'slots', steps, ...shared } = {}) {
  if (sessions === 'shared' && steps && !env[HELD]) {
    const { mode, why } = sessionMode({ env, sessions, reading: shared.source ?? memorySource })
    if (mode === 'shared') return takeLease(what, { directory, env, poll, log, steps, ...shared })
    if (why === NO_SOURCE) log(`${what}: ${NO_SOURCE}.`)
  }
  const count = slotCount({ env })
  if (env.CI || env[HELD] || count === 0) return () => {}
  mkdirSync(directory, { recursive: true })
  const since = Date.now(), ticket = `wait-${since}-${process.pid}-${randomUUID()}`
  const leaveQueue = () => rmSync(join(directory, ticket), { force: true })
  writeFileSync(join(directory, ticket), JSON.stringify({ what, cwd: process.cwd() }), { flag: 'wx' })
  process.once('exit', leaveQueue)
  let said = false, watcher, wake
  try {
    // Older runners only remove their slot. Wake on that removal as well as on updated runners leaving the queue.
    // Keep the timer for dead holders (no filesystem event) and filesystems without directory notifications.
    try {
      watcher = watch(directory, { persistent: false }, event => { if (event === 'rename') wake?.() })
      watcher.on('error', () => watcher.close())
    } catch { /* polling still works */ }
    for (;;) {
      const queue = waitingTickets(directory)
      const slot = queue[0] === ticket && tryTake(directory, count, what)
      if (slot) {
        env[HELD] = '1'
        const release = () => rmSync(slot, { recursive: true, force: true })
        process.once('exit', release)
        if (said) log(`${what}: got a slot after ${Math.round((Date.now() - since) / 1000)}s in the queue.`)
        return () => { process.off('exit', release); release(); delete env[HELD] }
      }
      if (!said) {
        said = true
        const busy = holders(directory).map(h => `${h.what} in ${h.cwd} (pid ${h.pid}, ${Math.round((Date.now() - h.since) / 60000)} min)`)
        log(`${what}: waiting for a free slot (${count} on this computer, ${queue.indexOf(ticket)} ahead in the queue). Running: ${busy.join('; ') || 'starting up'}.`)
      }
      await new Promise(done => {
        const timer = setTimeout(done, poll)
        wake = () => { clearTimeout(timer); done() }
      })
    }
  } finally {
    watcher?.close()
    process.off('exit', leaveQueue)
    leaveQueue()
  }
}

const LEASE = /^lease-(\d+)-[\da-f-]+\.json$/
const MARKERS = 8, MARKER = 'shared checks (npm run slots)', OVERTAKE_MS = 10 * 60000
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const whole = text => /^[1-9]\d*$/.test(text ?? '') ? Number(text) : undefined

const ownerOf = lock => { try { return Number(readFileSync(join(lock, 'owner'), 'utf8')) } catch { return 0 } } // 0: not written yet
const stale = (lock, now) => { const owner = ownerOf(lock); try { return (owner > 0 && !alive(owner)) || now() - statSync(lock).mtimeMs > 30000 } catch { return false } }

/** Runs `work` holding admit.lock, a folder in the slot directory that names its owner's pid. A lock whose owner is gone, or that
 * is older than 30 s, is broken. It is held only while leases and markers are read and written. */
export function withLock(directory, work, { now = Date.now } = {}) {
  const lock = join(directory, 'admit.lock'), guard = lock + '.break'
  for (;;) {
    try { mkdirSync(lock) } catch (error) {
      if (error.code !== 'EEXIST') throw error
      if (!stale(lock, now)) { pause(5); continue }
      // Every waiter sees a dead owner at once, and one that broke late would remove the lock another had just made: only the
      // process that makes the guard breaks, after it looked again. A guard whose breaker died goes after 30 s.
      try { mkdirSync(guard) } catch (error) {
        if (error.code !== 'EEXIST') throw error
        try { if (now() - statSync(guard).mtimeMs > 30000) rmSync(guard, { recursive: true, force: true }) } catch { /* gone meanwhile */ }
        pause(5)
        continue
      }
      try { if (stale(lock, now)) rmSync(lock, { recursive: true, force: true }) } catch (error) { if (error.code !== 'ENOTEMPTY') throw error } finally { rmSync(guard, { recursive: true, force: true }) }
      continue
    }
    try { writeFileSync(join(lock, 'owner'), String(process.pid)); break } catch (error) { if (error.code !== 'ENOENT') throw error } // broken meanwhile
  }
  try { return work() } finally {
    if (ownerOf(lock) === process.pid) rmSync(lock, { recursive: true, force: true }) // not a lock broken while this one stood still
  }
}

/** The live leases, oldest first; the lease of a process that is gone is removed. A live process's lease that cannot be read, or
 * whose memory or cores are no number, counts as the whole computer (`unreadable` says why) until that process ends. */
export function leases(directory) {
  let names
  try { names = readdirSync(directory).filter(name => LEASE.test(name)) } catch { return [] }
  const found = []
  for (const name of names) {
    const pid = Number(LEASE.exec(name)[1])
    if (!alive(pid)) { rmSync(join(directory, name), { force: true }); continue }
    let lease, why
    try { lease = JSON.parse(readFileSync(join(directory, name), 'utf8')) } catch (error) { if (error.code === 'ENOENT') continue; why = error.code ?? 'no JSON' } // ENOENT: released meanwhile
    if (!why && !(Number.isFinite(lease?.mb) && Number.isFinite(lease?.cores))) why = 'no memory or cores'
    found.push(why ? { pid, what: `a lease that cannot be read (${why}), counted as the whole computer`, since: 0, mb: Infinity, cores: Infinity, unreadable: why, file: name } : { ...lease, file: name })
  }
  return found.sort((a, b) => a.since - b.since)
}
/** Writes a file whole, as a rename: a reader outside the lock (a slot-mode run reading a marker) sees the old text or the new. */
function writeWhole(path, text) {
  const temporary = join(dirname(path), '.' + basename(path) + '.' + randomUUID())
  writeFileSync(temporary, text)
  renameSync(temporary, path)
}
const writeLease = (directory, { file, ...lease }) => writeWhole(join(directory, file), JSON.stringify(lease) + '\n')

/** Whether a slot is held outside shared mode: by an older checkout or a slot-mode run (no `lease: true`), or by one writing itself down. */
function slotHeld(directory) {
  let names
  try { names = readdirSync(directory).filter(name => /^slot-\d+$/.test(name)) } catch { return false }
  return names.some(name => { const slot = join(directory, name), who = holder(slot); return who ? who.lease !== true && alive(who.pid) : existsSync(slot) })
}

/** Points slot-0 to slot-`count - 1` at a live lease, so an older checkout or a slot-mode run waits while any lease lives; removes
 * them with the last lease. False when a slot is held outside shared mode. Called under the lock; a taker in slot mode only makes a slot. */
export function markSlots(directory, live, count = MARKERS) {
  const pids = new Set(live.map(lease => lease.pid)), keeper = live[0]
  let clear = true
  for (let i = 0; i < count; i++) {
    const slot = join(directory, `slot-${i}`)
    let who = holder(slot)
    if (who && !alive(who.pid)) { rmSync(slot, { recursive: true, force: true }); who = null }
    else if (!who && existsSync(slot)) { clear = false; continue } // a taker is writing itself down
    if (who && who.lease !== true) { clear = false; continue }
    if (!keeper) { if (who) rmSync(slot, { recursive: true, force: true }); continue }
    if (who && pids.has(who.pid)) continue
    // Made the way a taker makes a slot: whoever makes it first holds it.
    if (!who) try { mkdirSync(slot) } catch (error) { if (error.code !== 'EEXIST') throw error; clear = false; continue }
    writeWhole(join(slot, 'holder.json'), JSON.stringify({ pid: keeper.pid, what: MARKER, cwd: keeper.cwd, since: keeper.since, lease: true }) + '\n')
  }
  return clear
}

/** The queue position, need and lease of a shared-mode run: see takeSlot. */
async function takeLease(what, { directory, env, poll, log, steps, jobBytes, stagesFit, source = memorySource, total = totalmem(),
  cores = availableParallelism(), now = Date.now, heartbeat = 3000, fixed: given = {} }) {
  mkdirSync(directory, { recursive: true })
  const bytes = typeof jobBytes === 'function' ? jobBytes() : jobBytes, smallest = runNeed(steps, { jobBytes: bytes })
  // `given`: the counts the caller runs at whatever the variables say (npm run check -- --record).
  const fixed = { workers: given.workers ?? whole(env.MODWERK_TEST_WORKERS), jobs: given.jobs ?? whole(env.MODWERK_SDK_JOBS) }, locked = work => withLock(directory, work, { now })
  // As many markers as slot mode could take here; never fewer than eight, for an older checkout's count.
  const markers = Math.max(MARKERS, slotCount({ memory: total, cores, env: {} }))
  const since = now(), ticket = `wait-${since}-${process.pid}-${randomUUID()}`, file = `lease-${process.pid}-${randomUUID()}.json`
  const leaveQueue = () => rmSync(join(directory, ticket), { force: true })
  writeFileSync(join(directory, ticket), JSON.stringify({ what, cwd: process.cwd(), need: smallest }), { flag: 'wx' })
  process.once('exit', leaveQueue)
  let said = false, watcher, wake, lease, beside
  try {
    // Lease writes, shrinks and releases are renames in this directory: a waiter wakes on each, not on the lock it takes itself to
    // look (that would wake it again at once). The timer covers dead processes.
    try {
      watcher = watch(directory, { persistent: false }, (event, name) => { if (event === 'rename' && !String(name ?? '').startsWith('admit.lock')) wake?.() })
      watcher.on('error', () => watcher.close())
    } catch { /* polling still works */ }
    for (;;) {
      const seen = locked(() => {
        const queue = waitingTickets(directory), ahead = queue.slice(0, Math.max(0, queue.indexOf(ticket)))
        const others = leases(directory), blocked = slotHeld(directory), available = source()?.bytes ?? 0
        const free = Math.floor((available - reserveBytes(total)) / MB) - others.reduce((sum, other) => sum + other.mb, 0)
        // A run may pass older waiters while each has waited under 10 minutes; after that, they go first.
        const late = ahead.find(name => now() - Number(name.split('-')[1]) >= OVERTAKE_MS)
        const choice = !late && admission({ steps, jobBytes: bytes, others, ahead: ahead.length, blocked, available, total, cores, fixed, stagesFit })
        if (choice) {
          const made = { pid: process.pid, what, cwd: process.cwd(), since: now(), ...choice, file }
          writeLease(directory, made)
          if (markSlots(directory, [...others, made], markers)) return { lease: made, beside: others.length }
          rmSync(join(directory, file), { force: true }) // a slot-mode run took a slot meanwhile
          markSlots(directory, others, markers)
        }
        return { others, blocked, free, late, ahead: ahead.length, unreadable: others.some(other => other.unreadable) }
      })
      if (seen.lease) { ({ lease, beside } = seen); break }
      if (!said) {
        said = true
        log(`${what}: waiting to run beside ${seen.others.length} other check(s): it needs ${smallest} MB at one worker, ${Math.max(0, seen.free)} MB is free after the ${Math.round(reserveBytes(total) / MB)} MB reserve`
          + (seen.blocked ? '; a check in slot mode holds the computer' : '') + (seen.unreadable ? '; a lease cannot be read, so it counts as the whole computer' : '') + (seen.late ? '; an older check has waited 10 minutes and goes first' : '') + `. ${seen.ahead} ahead in the queue (npm run slots).`)
      }
      await new Promise(done => {
        const timer = setTimeout(done, poll)
        wake = () => { clearTimeout(timer); done() }
      })
    }
  } finally {
    watcher?.close()
    process.off('exit', leaveQueue)
    leaveQueue()
  }
  env[HELD] = '1'
  if (said) log(`${what}: admitted after ${Math.round((now() - since) / 1000)}s in the queue.`)
  log(`Memory: leased ${lease.mb} MB (${lease.workers} workers, ${lease.jobs} SDK jobs, stages ${lease.parallel ? 'in parallel' : 'in series'}) beside ${beside} other check(s).`)
  // Repairs a marker whose process is gone, so an older checkout cannot take a slot for longer than one beat.
  const beat = setInterval(() => { try { locked(() => markSlots(directory, leases(directory), markers)) } catch { /* the next beat tries again */ } }, heartbeat)
  beat.unref()
  // Neither throws: they run in a step's 'close' and the process's 'exit' handlers, where an error would fail a check that passed. A
  // lease that cannot shrink keeps its larger size; one that cannot be removed is of a process about to end, which the next look clears.
  const release = () => {
    clearInterval(beat)
    try { locked(() => { rmSync(join(directory, file), { force: true }); markSlots(directory, leases(directory), markers) }) } catch { /* see above */ }
  }
  process.once('exit', release)
  /** Lowers the lease to what the steps not yet `done` need; a lease never grows. */
  const shrink = done => {
    const mb = runNeed(steps, { workers: lease.workers, jobs: lease.jobs, parallel: lease.parallel, done, jobBytes: bytes })
    if (mb < lease.mb) try { locked(() => { writeLease(directory, { ...lease, mb }); lease.mb = mb }) } catch { /* see above */ }
    return lease.mb
  }
  return Object.assign(() => { process.off('exit', release); release(); delete env[HELD] }, { lease, beside, shrink })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = process.argv[2] ?? 'status'
  if (command !== 'status') { console.error('Usage: node scripts/machine-slots.mjs status'); process.exit(2) }
  const directory = slotDirectory(), taken = holders(directory), minutes = since => Math.round((Date.now() - since) / 60000)
  console.log(`${slotCount()} slot(s) for heavy checks on this computer; ${Math.round(availableMemory() / MB)} MB memory available. Slots: ${directory}`)
  const sessions = (() => { try { return policy().sessions } catch (error) { return 'unknown (' + error.message + ')' } })()
  const reading = memorySource(), { mode, why } = sessionMode({ sessions, reading: () => reading }), live = leases(directory)
  console.log(`  mode: ${mode}, because ${why}`)
  if (reading) {
    const reserve = Math.round(reserveBytes() / MB), leased = live.reduce((sum, lease) => sum + lease.mb, 0), free = Math.round(reading.bytes / MB) - reserve - leased
    console.log(`  memory: ${Math.round(reading.bytes / MB)} MB available (${reading.source}), ${reserve} MB reserve, ${Number.isFinite(leased) ? leased + ' MB' : 'the whole computer'} leased: ${Number.isFinite(free) ? free + ' MB' : 'nothing'} free for another check; `
      + `${availableParallelism()} cores, ${live.some(lease => lease.unreadable) ? 'all' : live.reduce((sum, lease) => sum + lease.cores, 0)} leased`)
  }
  for (const h of live.filter(h => h.unreadable)) console.log(`  lease  pid ${h.pid}  ${h.what}: ${join(directory, h.file)}`)
  for (const h of live.filter(h => !h.unreadable)) console.log(`  lease  ${minutes(h.since)} min  pid ${h.pid}  ${h.mb} MB, ${h.cores} cores (${h.workers} workers, ${h.jobs} SDK jobs, stages ${h.parallel ? 'in parallel' : 'in series'})  ${h.what}  ${h.cwd}`)
  const marked = taken.filter(h => h.lease === true)
  if (marked.length) console.log(`  markers: ${marked.map(h => h.slot).join(' ')} for pid ${[...new Set(marked.map(h => h.pid))].join(', ')} (older checkouts and slot-mode runs wait)`)
  for (const h of taken.filter(h => h.lease !== true)) console.log(`  ${h.slot}  ${minutes(h.since)} min  pid ${h.pid}  ${h.what}  ${h.cwd}`)
  if (!taken.length && !live.length) console.log('  all free')
  for (const ticket of waitingTickets(directory)) {
    const [, since, pid] = ticket.split('-')
    try {
      const { what, cwd, need } = JSON.parse(readFileSync(join(directory, ticket), 'utf8'))
      console.log(`  waiting  ${minutes(Number(since))} min  pid ${pid}  ${what}  ${cwd}${need ? `  needs ${need} MB at one worker` : ''}`)
    } catch { /* the waiter just joined or took its slot */ }
  }
}
