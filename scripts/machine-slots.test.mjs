import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { appStagesFit, availableMemory, holders, sdkJobReserve, slotCount, slotDirectory, takeSlot, vitestWorkerBytes, workersFor } from './machine-slots.mjs'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { runSteps } from './checks.mjs'
import { admission, leases, memorySource, parseAvailable, reserveBytes, runNeed, withLock } from './machine-slots.mjs'
import { planPrChecks } from './pr-check-plan.mjs'

const GB = 1024 ** 3
const goneProcess = () => Number(spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout)
const quiet = { log: () => {}, poll: 10 }

describe('machine slots', () => {
  it('gives a laptop one slot and a large machine more', () => {
    expect(slotCount({ memory: 7.5 * GB, cores: 12, env: {} })).toBe(1)
    expect(slotCount({ memory: 4 * GB, cores: 2, env: {} })).toBe(1)
    expect(slotCount({ memory: 16 * GB, cores: 16, env: {} })).toBe(2)
    expect(slotCount({ memory: 64 * GB, cores: 8, env: {} })).toBe(2)
    expect(slotCount({ memory: 7.5 * GB, cores: 12, env: { MODWERK_SLOTS: '3' } })).toBe(3)
    expect(slotCount({ memory: 7.5 * GB, cores: 12, env: { MODWERK_SLOTS: '0' } })).toBe(0)
    expect(() => slotCount({ env: { MODWERK_SLOTS: 'many' } })).toThrow(/whole number/)
  })

  it('reads the memory Linux can still give, and fits workers to it', () => {
    expect(availableMemory('MemTotal: 7864320 kB\nMemFree: 100 kB\nMemAvailable: 3145728 kB\n')).toBe(3 * GB)
    // macOS: what the cache gives back counts, as vm_stat prints it (16 KB pages).
    expect(availableMemory(null, 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:    4995.\nPages active:    237388.\nPages inactive:    232076.\nPages speculative:    4669.\nPages wired down:    164926.\nPages purgeable:    2952.\n')).toBe(16384 * (4995 + 232076 + 4669 + 2952))
    expect(workersFor({ most: 4, each: GB, keep: GB, available: 3.5 * GB, cores: 12 })).toBe(2)
    expect(workersFor({ most: 4, each: GB, keep: GB, available: 0.5 * GB, cores: 12 })).toBe(1)
    expect(workersFor({ most: 4, each: GB, keep: GB, available: 64 * GB, cores: 2 })).toBe(2)
  })

  it.each([
    [{ peakMb: 282, namesEmulator: false }, 512, 'a recorded peak below 400 MB'],
    [{ peakMb: 399, namesEmulator: false }, 512, 'just below the line'],
    [{ peakMb: 400, namesEmulator: false }, 1024, 'a recorded peak of 400 MB'],
    [{ peakMb: 900, namesEmulator: false }, 1024, 'a recorded peak far above'],
    [{ peakMb: 282, namesEmulator: true }, 1024, 'a file that names an emulator, whatever its record'],
    [{ peakMb: undefined, namesEmulator: false }, 1024, 'no record'],
    [{ peakMb: Number.NaN, namesEmulator: false }, 1024, 'a record that is no number'],
  ])('reserves memory for an SDK job: %o -> %i MiB (%s)', (job, mib) => {
    expect(sdkJobReserve(job)).toBe(mib * 1024 ** 2)
  })

  it('budgets for lint, the build and each simultaneous test worker', () => {
    expect(appStagesFit(1, 3 * GB)).toBe(false)
    expect(appStagesFit(2, 4 * GB + vitestWorkerBytes)).toBe(false)
    expect(appStagesFit(2, 4 * GB + 2 * vitestWorkerBytes)).toBe(true)
    expect(appStagesFit(0, 4 * GB)).toBe(true)
  })

  it('makes a second check wait until the first is done', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), env = { MODWERK_SLOTS: '1' }
    const release = await takeSlot('first', { directory, env, ...quiet })
    expect(env.MODWERK_SLOT_HELD).toBe('1')
    expect(holders(directory).map(h => h.what)).toEqual(['first'])
    const waited = []
    let second = false
    const next = takeSlot('second', { directory, env: { MODWERK_SLOTS: '1' }, poll: 10, log: line => waited.push(line) }).then(done => { second = true; return done })
    await new Promise(done => setTimeout(done, 60))
    expect(second).toBe(false)
    expect(waited[0]).toMatch(/second: waiting for a free slot .*first in /)
    release()
    ;(await next)()
    expect(second).toBe(true)
    expect(holders(directory)).toEqual([])
  })

  it('shows the active check to a separate agent process in a linked worktree', async () => {
    const top = mkdtempSync(join(tmpdir(), 'agent-worktrees-')), first = join(top, 'first'), second = join(top, 'second')
    const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
      '-c', 'commit.gpgsign=false', ...args], { cwd: top, stdio: 'pipe' })
    try {
      git('init', first); git('-C', first, 'commit', '--allow-empty', '-m', 'base')
      git('-C', first, 'worktree', 'add', '--detach', second, 'HEAD')
      const release = await takeSlot('first agent', { directory: slotDirectory(first), env: { MODWERK_SLOTS: '1' } })
      try {
        const module = new URL('./machine-slots.mjs', import.meta.url).href
        const result = execFileSync(process.execPath, ['--input-type=module', '-e',
          `import { holders } from ${JSON.stringify(module)}; console.log(JSON.stringify(holders().map(holder => holder.what)))`],
        { cwd: second, encoding: 'utf8' })
        expect(JSON.parse(result)).toEqual(['first agent'])
      } finally { release() }
    } finally { rmSync(top, { recursive: true, force: true }) }
  })

  it('takes none inside a check that holds one, on CI, or when slots are off', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-'))
    for (const env of [{ MODWERK_SLOT_HELD: '1' }, { CI: 'true' }, { MODWERK_SLOTS: '0' }]) {
      ;(await takeSlot('nested', { directory, env, ...quiet }))()
      expect(holders(directory)).toEqual([])
    }
  })

  it('admits an older waiter before a new arrival that polls sooner, and drops abandoned tickets', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-'))
    const take = (name, poll) => takeSlot(name, { directory, env: { MODWERK_SLOTS: '1' }, poll, log: () => {} })
    writeFileSync(join(directory, `wait-1000000000000-${goneProcess()}-dead`), '')
    const release = await take('running', 1)
    const order = []
    const finish = name => done => { order.push(name); done() }
    // The directory notification wakes this waiter before its next poll, even when the release came from an older runner.
    const first = take('first', 60_000).then(finish('first'))
    await new Promise(done => setTimeout(done, 5))
    release()
    const second = take('second', 1).then(finish('second'))
    await Promise.all([first, second])
    expect(order).toEqual(['first', 'second'])
  })

  it('takes over a slot whose holder is gone, or never wrote itself down', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), env = { MODWERK_SLOTS: '1' }
    mkdirSync(join(directory, 'slot-0'))
    writeFileSync(join(directory, 'slot-0', 'holder.json'), JSON.stringify({ pid: goneProcess(), what: 'crashed', since: 0 }))
    ;(await takeSlot('after a crash', { directory, env, ...quiet }))()
    mkdirSync(join(directory, 'slot-0'))
    const old = (Date.now() - 60000) / 1000
    utimesSync(join(directory, 'slot-0'), old, old)
    ;(await takeSlot('after a half-made slot', { directory, env: { MODWERK_SLOTS: '1' }, ...quiet }))()
    expect(holders(directory)).toEqual([])
  })
})

describe('shared sessions', () => {
  const MB = 1024 ** 2, at = { total: 16 * GB, cores: 8 }
  const shared = (directory, bytes, more = {}) => ({ directory, env: {}, poll: 10, log: () => {}, sessions: 'shared', source: () => ({ bytes, source: 'test' }), ...at, heartbeat: 20, ...more })
  const TYPECHECK = { serial: ['typecheck'], lanes: [] }, LINT = { serial: ['lint'], lanes: [] } // 2600 and 1900 MB with the entry process
  const later = (ms = 80) => new Promise(done => setTimeout(done, ms))
  const sleeper = () => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  const fakeLease = (directory, pid, lease) => writeFileSync(join(directory, `lease-${pid}-${randomUUID()}.json`), JSON.stringify({ pid, what: 'fake', cwd: directory, since: Date.now(), workers: 1, jobs: 1, parallel: false, ...lease }))
  const pending = promise => { const state = { done: false }; promise.then(value => { state.done = true; state.value = value }); return state }

  it('reads the available memory per platform, capped by Node\'s figure, and falls back to slots without one', async () => {
    const meminfo = 'MemTotal: 7864320 kB\nMemAvailable: 3145728 kB\n'
    const vmStat = 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free: 1000.\nPages inactive: 2000.\nPages speculative: 30.\nPages purgeable: 4.\n'
    expect(memorySource({ platform: 'linux', meminfo, node: 8 * GB })).toEqual({ bytes: 3 * GB, source: 'MemAvailable' })
    expect(memorySource({ platform: 'linux', meminfo, node: 2 * GB })).toEqual({ bytes: 2 * GB, source: 'MemAvailable, capped by process.availableMemory()' })
    expect(memorySource({ platform: 'darwin', vmStat, node: 8 * GB })).toEqual({ bytes: 16384 * 3034, source: 'vm_stat' })
    expect(memorySource({ platform: 'win32', free: () => 5 * GB, node: 8 * GB })).toEqual({ bytes: 5 * GB, source: 'os.freemem()' })
    expect(memorySource({ platform: 'aix', node: 8 * GB })).toBeNull()
    expect(memorySource({ platform: 'linux', meminfo: 'MemTotal: 1 kB\n', node: 8 * GB })).toBeNull()
    expect(memorySource({ platform: 'darwin', vmStat: 'nothing here', node: 8 * GB })).toBeNull()
    expect(memorySource({ platform: 'linux', meminfo, node: 0 })).toBeNull()
    // availableMemory keeps its reading and its fallback for slot mode.
    expect(parseAvailable(meminfo, null)).toBe(3 * GB)
    expect(parseAvailable(null, 'nothing')).toBeNull()
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), lines = []
    const release = await takeSlot('unread', { ...shared(directory, 0), source: () => null, steps: TYPECHECK, log: line => lines.push(line) })
    expect(holders(directory).map(h => [h.what, h.lease])).toEqual([['unread', undefined]])
    expect(lines.filter(line => /cannot be read/.test(line))).toHaveLength(1)
    expect(leases(directory)).toEqual([])
    release()
  })

  it('admits a check that is alone at once, sized as in slot mode, even when it needs more than is free', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), steps = runSteps(planPrChecks(null)), available = 3 * GB
    const release = await takeSlot('whole', { ...shared(directory, available), steps })
    const workers = workersFor({ most: 4, each: vitestWorkerBytes, keep: 2 * GB, available, cores: 8 })
    const jobs = workersFor({ most: 4, each: sdkJobReserve({ peakMb: 0 }), keep: GB, available, cores: 8 })
    expect(release.lease).toMatchObject({ workers, jobs, parallel: appStagesFit(workers, available), mb: runNeed(steps, { workers, jobs }) })
    expect(release.lease.mb).toBeGreaterThan((available - reserveBytes(at.total)) / MB)
    expect(leases(directory)).toHaveLength(1)
    expect(holders(directory).map(h => h.lease)).toEqual(Array(8).fill(true))
    release()
    // The last lease takes the markers with it.
    expect(readdirSync(directory).filter(name => name !== '.' && !name.startsWith('wait-'))).toEqual([])
  })

  it('runs a check that fits beside the first, and holds one that does not until the first shrinks or ends', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), options = shared(directory, 8 * GB) // 6144 MB after the reserve
    const first = await takeSlot('first', { ...options, steps: TYPECHECK })
    const beside = await takeSlot('beside', { ...options, env: {}, steps: { serial: ['test'], lanes: [] } })
    expect(beside.beside).toBe(1)
    // 6144 - 2600 leaves 3544 MB: two Vitest workers (200 + 600 + 2 x 1300 = 3400), not three.
    expect(beside.lease).toMatchObject({ workers: 2, mb: 3400 })
    const lines = [], third = pending(takeSlot('third', { ...options, env: {}, steps: LINT, log: line => lines.push(line) }))
    await later()
    expect(third.done).toBe(false)
    expect(lines[0]).toMatch(/^third: waiting to run beside 2 other check\(s\): it needs 1900 MB at one worker, 144 MB is free/)
    expect(beside.shrink(new Set(['test']))).toBe(200)
    await later()
    expect(third.done).toBe(true)
    const fourth = pending(takeSlot('fourth', { ...options, env: {}, steps: TYPECHECK }))
    await later()
    expect(fourth.done).toBe(false)
    first()
    await later()
    expect(fourth.done).toBe(true)
    for (const release of [beside, third.value, fourth.value]) release()
    expect(leases(directory)).toEqual([])
  })

  it('admits one of two processes started together that each fit alone but not together, until it releases', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), go = join(directory, 'go'), log = join(directory, 'log')
    const module = new URL('./machine-slots.mjs', import.meta.url).href
    const script = `import { appendFileSync, existsSync } from 'node:fs'
      import { takeSlot } from ${JSON.stringify(module)}
      while (!existsSync(${JSON.stringify(go)})) await new Promise(done => setTimeout(done, 2))
      const release = await takeSlot('child', { directory: ${JSON.stringify(directory)}, env: {}, poll: 10, log: () => {}, sessions: 'shared',
        source: () => ({ bytes: ${6 * GB} }), total: ${16 * GB}, cores: 8, steps: { serial: ['typecheck'], lanes: [] } })
      appendFileSync(${JSON.stringify(log)}, 'in ' + process.pid + ' ' + Date.now() + '\\n')
      await new Promise(done => setTimeout(done, 300))
      appendFileSync(${JSON.stringify(log)}, 'out ' + process.pid + ' ' + Date.now() + '\\n')
      release()`
    const env = { ...process.env, CI: '', MODWERK_SLOTS: '', MODWERK_SLOT_HELD: '' }
    const children = [0, 1].map(() => spawn(process.execPath, ['--input-type=module', '-e', script], { env, stdio: 'inherit' }))
    const ended = children.map(child => new Promise(done => child.on('exit', done)))
    await later(300)
    writeFileSync(go, '')
    expect(await Promise.all(ended)).toEqual([0, 0])
    const events = readFileSync(log, 'utf8').trim().split('\n').map(line => line.split(' '))
    // In, out, in, out: never two at once.
    expect(events.map(([kind]) => kind)).toEqual(['in', 'out', 'in', 'out'])
    expect(events[0][1]).toBe(events[1][1])
    expect(Number(events[2][2])).toBeGreaterThanOrEqual(Number(events[1][2]))
    expect(leases(directory)).toEqual([])
  }, 20_000)

  it('sleeps while it waits: only a change in the slot directory or the timer wakes a waiting check, not the lock it takes to look', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), first = await takeSlot('first', { ...shared(directory, 6 * GB), steps: TYPECHECK })
    let looks = 0
    const waiting = pending(takeSlot('waiting', { ...shared(directory, 6 * GB), env: {}, poll: 60_000, steps: TYPECHECK, source: () => { looks++; return { bytes: 6 * GB } } }))
    // The directory notices of the first admission may still arrive just after the waiter starts watching (macOS); after them, quiet.
    await later(300)
    const settled = looks
    await later(600)
    expect(waiting.done).toBe(false)
    expect(looks).toBe(settled)
    first()
    await later()
    expect(waiting.done).toBe(true)
    waiting.value()
  })

  it('clears the lease of a process that is gone and a lock whose owner is gone, and breaks a lock older than 30 s', () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), lock = join(directory, 'admit.lock')
    fakeLease(directory, goneProcess(), { mb: 5000, cores: 4 })
    expect(leases(directory)).toEqual([])
    expect(readdirSync(directory)).toEqual([])
    mkdirSync(lock); writeFileSync(join(lock, 'owner'), String(goneProcess()))
    expect(withLock(directory, () => 'ran')).toBe('ran')
    mkdirSync(lock); writeFileSync(join(lock, 'owner'), String(process.pid))
    const old = (Date.now() - 31000) / 1000
    utimesSync(lock, old, old)
    expect(withLock(directory, () => 'ran')).toBe('ran')
    expect(readdirSync(directory)).toEqual([])
  })

  it('waits while a slot is held outside shared mode, as by an older checkout', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-'))
    mkdirSync(join(directory, 'slot-3'))
    writeFileSync(join(directory, 'slot-3', 'holder.json'), JSON.stringify({ pid: process.pid, what: 'older checkout', since: Date.now() }))
    const lines = [], taken = pending(takeSlot('alone', { ...shared(directory, 64 * GB), steps: LINT, log: line => lines.push(line) }))
    await later()
    expect(taken.done).toBe(false)
    expect(lines[0]).toMatch(/a check in slot mode holds the computer/)
    rmSync(join(directory, 'slot-3'), { recursive: true })
    await later()
    expect(taken.done).toBe(true)
    taken.value()
  })

  it('keeps slot-mode runs out with markers while a lease lives: they move on release, go with the last lease and are repaired', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), other = sleeper()
    try {
      const mine = await takeSlot('mine', { ...shared(directory, 64 * GB), steps: LINT })
      fakeLease(directory, other.pid, { mb: 1900, cores: 1, since: Date.now() + 1 })
      const old = pending(takeSlot('slot mode', { directory, env: { MODWERK_SLOTS: '2' }, ...quiet }))
      await later()
      expect(old.done).toBe(false)
      expect(new Set(holders(directory).map(h => h.pid))).toEqual(new Set([process.pid]))
      // A marker whose process is gone is pointed at a live lease again within one heartbeat.
      writeFileSync(join(directory, 'slot-2', 'holder.json'), JSON.stringify({ pid: goneProcess(), what: 'shared checks (npm run slots)', since: 0, lease: true }))
      await later(100)
      expect(holders(directory).find(h => h.slot === 'slot-2')?.pid).toBe(process.pid)
      mine()
      expect(new Set(holders(directory).map(h => h.pid))).toEqual(new Set([other.pid]))
      await later()
      expect(old.done).toBe(false)
      // The other run ends as a release does (its lease goes): the next heartbeat hands the markers to the last live lease.
      const last = await takeSlot('last', { ...shared(directory, 64 * GB), steps: LINT })
      for (const name of readdirSync(directory).filter(name => name.startsWith(`lease-${other.pid}-`))) rmSync(join(directory, name))
      await later(100)
      expect(new Set(holders(directory).map(h => h.pid))).toEqual(new Set([process.pid]))
      expect(old.done).toBe(false)
      // With the last lease the markers go, and the slot-mode run gets its slot.
      last()
      await later()
      expect(old.done).toBe(true)
      expect(holders(directory).map(h => h.what)).toEqual(['slot mode'])
      old.value()
    } finally { other.kill() }
  })

  it('lets a check pass an older waiter only while that one has waited under 10 minutes', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), other = sleeper(), start = 1_800_000_000_000
    try {
      fakeLease(directory, other.pid, { mb: 2000, cores: 2 })
      writeFileSync(join(directory, `wait-${start}-${process.pid}-${randomUUID()}`), JSON.stringify({ what: 'older', need: 9000 }))
      const passed = await takeSlot('passes', { ...shared(directory, 16 * GB), steps: LINT, now: () => start + 9 * 60000 })
      passed()
      const held = pending(takeSlot('held', { ...shared(directory, 16 * GB), steps: LINT, now: () => start + 10 * 60000 }))
      await later()
      expect(held.done).toBe(false)
      for (const name of readdirSync(directory).filter(name => name.startsWith(`wait-${start}-`))) rmSync(join(directory, name))
      await later()
      expect(held.done).toBe(true)
      held.value()
    } finally { other.kill() }
  })

  it('never leases more cores than the computer has, and never grows a lease', async () => {
    const steps = runSteps(planPrChecks(null)), plenty = 64 * GB, others = []
    for (let i = 0; i < 6; i++) {
      const choice = admission({ steps, others, available: plenty, ...at })
      if (!choice) break
      others.push(choice)
      if (others.length > 1) expect(others.reduce((sum, lease) => sum + lease.cores, 0)).toBeLessThanOrEqual(at.cores)
    }
    expect(others.length).toBeGreaterThan(1)
    expect(admission({ steps, others: [{ mb: 0, cores: 8 }], available: plenty, ...at })).toBeNull()
    expect(admission({ steps, others: [{ mb: 0, cores: 6 }], available: plenty, ...at })).toMatchObject({ workers: 2, jobs: 2, parallel: false, cores: 2 })
    const directory = mkdtempSync(join(tmpdir(), 'slots-'))
    const release = await takeSlot('shrinks', { ...shared(directory, plenty), steps: { serial: ['typecheck'], lanes: [['lint']] } })
    expect(release.shrink(new Set(['typecheck']))).toBe(1900)
    expect(release.shrink(new Set())).toBe(1900)
    expect(leases(directory)[0].mb).toBe(1900)
    release()
  })
})
