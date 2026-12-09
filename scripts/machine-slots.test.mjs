import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { appStagesFit, availableMemory, holders, sdkJobReserve, slotCount, slotDirectory, takeSlot, vitestWorkerBytes, workersFor } from './machine-slots.mjs'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { runSteps } from './checks.mjs'
import { admission, leases, markSlots, memorySource, parseAvailable, reserveBytes, runNeed, withLock } from './machine-slots.mjs'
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

  it('lets exactly one of several processes break a lock whose owner is gone, and none of them throws', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), lock = join(directory, 'admit.lock'), log = join(directory, 'log'), rounds = 10
    const module = new URL('./machine-slots.mjs', import.meta.url).href
    const script = `import { appendFileSync, existsSync, rmSync, writeFileSync } from 'node:fs'
      import { withLock } from ${JSON.stringify(module)}
      const directory = ${JSON.stringify(directory)}, inside = directory + '/inside', note = line => appendFileSync(${JSON.stringify(log)}, line + '\\n')
      for (let round = 0; round < ${rounds}; round++) {
        while (!existsSync(directory + '/go-' + round)) await new Promise(done => setTimeout(done, 1))
        try {
          withLock(directory, () => {
            if (existsSync(inside)) note('overlap')
            writeFileSync(inside, '')
            for (const until = Date.now() + 2; Date.now() < until;) { /* hold the lock a moment */ }
            rmSync(inside)
          })
        } catch (error) { note('threw ' + error.code) }
        note('done ' + round)
      }`
    const env = { ...process.env, CI: '', MODWERK_SLOTS: '', MODWERK_SLOT_HELD: '' }
    const children = Array.from({ length: 8 }, () => spawn(process.execPath, ['--input-type=module', '-e', script], { env, stdio: 'inherit' }))
    const ended = children.map(child => new Promise(done => child.on('exit', done)))
    const lines = () => { try { return readFileSync(log, 'utf8').trim().split('\n') } catch { return [] } }
    for (let round = 0; round < rounds; round++) {
      // A check killed while it held the lock: every waiter finds it at once.
      mkdirSync(lock); writeFileSync(join(lock, 'owner'), String(goneProcess()))
      writeFileSync(join(directory, 'go-' + round), '')
      while (lines().filter(line => line === 'done ' + round).length < children.length) await later(5)
    }
    expect(await Promise.all(ended)).toEqual(Array(children.length).fill(0))
    expect(lines().filter(line => !line.startsWith('done '))).toEqual([])
  }, 30_000)

  it('replaces a marker whole when it hands it over, so a slot-mode run that reads it outside the lock never sees half of it', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), out = join(directory, 'reads'), a = sleeper(), b = sleeper()
    try {
      const lease = pid => ({ pid, what: 'fake', cwd: directory, since: 0, lease: true })
      markSlots(directory, [lease(a.pid)])
      // A slot-mode run reads holder.json with no lock; a torn read of a marker older than 30 s would let it take the slot.
      const reader = spawn(process.execPath, ['-e', `const { readFileSync, writeFileSync } = require('node:fs'); let torn = 0, reads = 0
        for (const end = Date.now() + 400; Date.now() < end; reads++) try { JSON.parse(readFileSync(${JSON.stringify(join(directory, 'slot-0', 'holder.json'))}, 'utf8')) } catch { torn++ }
        writeFileSync(${JSON.stringify(out)}, JSON.stringify({ torn, reads }))`], { stdio: 'inherit' })
      const ended = new Promise(done => reader.on('exit', done))
      for (let i = 0, end = Date.now() + 600; Date.now() < end; i++) {
        markSlots(directory, [lease(i % 2 ? a.pid : b.pid)])
        if (i % 20 === 0) await new Promise(done => setImmediate(done))
      }
      await ended
      const { torn, reads } = JSON.parse(readFileSync(out, 'utf8'))
      expect(reads).toBeGreaterThan(0)
      expect(torn).toBe(0)
      expect(readdirSync(join(directory, 'slot-0'))).toEqual(['holder.json'])
    } finally { a.kill(); b.kill() }
  })

  it('counts a lease of a live process that it cannot read, or whose memory is no number, as the whole computer', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), other = sleeper()
    try {
      for (const text of ['', '{"pid": ', JSON.stringify({ pid: other.pid, what: 'fake', since: Date.now(), mb: null, cores: 1, workers: 1, jobs: 1 })]) {
        const file = join(directory, `lease-${other.pid}-${randomUUID()}.json`)
        writeFileSync(file, text)
        expect(leases(directory)).toMatchObject([{ pid: other.pid, mb: Infinity, cores: Infinity }])
        const lines = [], held = pending(takeSlot('joiner', { ...shared(directory, 64 * GB), steps: TYPECHECK, log: line => lines.push(line) }))
        await later()
        expect(held.done, JSON.stringify(text)).toBe(false)
        expect(lines[0]).toMatch(/a lease cannot be read, so it counts as the whole computer/)
        rmSync(file)
        await later()
        expect(held.done).toBe(true)
        held.value()
      }
    } finally { other.kill() }
  })

  it('runs at once without a lease only when no older waiter is queued: behind one it must fit', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), ticket = join(directory, `wait-${Date.now() - 60000}-${process.pid}-${randomUUID()}`)
    writeFileSync(ticket, JSON.stringify({ what: 'older', need: 2600 }))
    // 2 GiB available is nothing after the 2 GiB reserve of a 16 GB computer: typecheck does not fit, so it waits its turn.
    const held = pending(takeSlot('newer', { ...shared(directory, 2 * GB), steps: TYPECHECK }))
    await later()
    expect(held.done).toBe(false)
    rmSync(ticket)
    await later()
    expect(held.done).toBe(true)
    expect(held.value.lease.mb).toBe(2600)
    held.value()
  })

  it('marks as many slots as slot mode could take on a large computer', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), large = { total: 64 * GB, cores: 48 }, count = slotCount({ memory: large.total, cores: large.cores, env: {} })
    expect(count).toBeGreaterThan(8)
    const mine = await takeSlot('mine', { ...shared(directory, 64 * GB, large), steps: LINT })
    expect(holders(directory).filter(h => h.lease === true)).toHaveLength(count)
    const old = pending(takeSlot('slot mode', { directory, env: { MODWERK_SLOTS: String(count) }, ...quiet }))
    await later()
    expect(old.done).toBe(false)
    mine()
    await later()
    expect(old.done).toBe(true)
    old.value()
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('never throws from shrink or release when the slot directory cannot be written: the lease keeps its size', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-'))
    const release = await takeSlot('read-only', { ...shared(directory, 64 * GB), steps: { serial: ['typecheck'], lanes: [['lint']] } })
    const leased = release.lease.mb
    chmodSync(directory, 0o555)
    try {
      expect(release.shrink(new Set(['typecheck']))).toBe(leased)
      expect(() => release()).not.toThrow()
    } finally { chmodSync(directory, 0o755) }
    expect(leases(directory).map(lease => lease.mb)).toEqual([leased])
  })

  it('takes no lease in a process started by a leased check, so a nested sdk:check never waits on its own parent', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), env = {}
    const parent = await takeSlot('parent', { ...shared(directory, 64 * GB), env, steps: TYPECHECK })
    expect(env.MODWERK_SLOT_HELD).toBe('1')
    // Beside the parent's lease, 1 GiB fits nothing: a nested run that leased would wait for ever.
    const nested = await takeSlot('nested', { ...shared(directory, GB), env: { ...env }, steps: TYPECHECK })
    expect(nested.lease).toBeUndefined()
    expect(leases(directory)).toHaveLength(1)
    nested()
    parent()
    expect(env.MODWERK_SLOT_HELD).toBeUndefined()
  })

  it('withdraws an admission when a slot-mode run takes a slot before the markers are made', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), slot = join(directory, 'slot-3')
    let made = false
    // The slot-mode run takes slot-3 while this run holds the lock, after it looked for one and before it marks.
    const source = () => {
      if (!made && existsSync(join(directory, 'admit.lock'))) {
        made = true
        mkdirSync(slot)
        writeFileSync(join(slot, 'holder.json'), JSON.stringify({ pid: process.pid, what: 'slot mode', since: Date.now() }))
      }
      return { bytes: 64 * GB, source: 'test' }
    }
    const taken = pending(takeSlot('withdrawn', { ...shared(directory, 64 * GB), source, steps: LINT }))
    await later()
    expect(made).toBe(true)
    expect(taken.done).toBe(false)
    expect(leases(directory)).toEqual([])
    expect(holders(directory).map(h => [h.slot, h.what])).toEqual([['slot-3', 'slot mode']])
    rmSync(slot, { recursive: true })
    await later()
    expect(taken.done).toBe(true)
    taken.value()
  })

  it('lets a leased process exit by itself, and takes its lease and markers with it', () => {
    const directory = mkdtempSync(join(tmpdir(), 'slots-')), module = new URL('./machine-slots.mjs', import.meta.url).href
    const script = `import { takeSlot } from ${JSON.stringify(module)}
      await takeSlot('never released', { directory: ${JSON.stringify(directory)}, env: {}, poll: 10, log: () => {}, sessions: 'shared',
        source: () => ({ bytes: ${64 * GB} }), total: ${16 * GB}, cores: 8, heartbeat: 20, steps: { serial: ['lint'], lanes: [] } })`
    const env = { ...process.env, CI: '', MODWERK_SLOTS: '', MODWERK_SLOT_HELD: '' }
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env, encoding: 'utf8', timeout: 10_000, killSignal: 'SIGKILL' })
    expect(run.error).toBeUndefined()
    expect(run.status, run.stderr).toBe(0)
    expect(readdirSync(directory).filter(name => name.startsWith('lease-') || name.startsWith('slot-'))).toEqual([])
  }, 20_000)

  // sdk:check under "slots" never reads MODWERK_SDK_JOBS's validity, as before shared sessions; under "shared" it refuses a bad one.
  it.skipIf(process.platform === 'win32')('refuses a MODWERK_SDK_JOBS that is no whole number only under "sessions": "shared"', () => {
    const dir = mkdtempSync(join(tmpdir(), 'modwerk-sdk-jobs-'))
    try {
      cpSync(new URL('./', import.meta.url), join(dir, 'scripts'), { recursive: true })
      const write = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
      write('scripts/sdk-weights.json', '{}\n')
      write('src/devices/machines.generated.json', '[]')
      mkdirSync(join(dir, 'sdk/octatrack/modules'), { recursive: true })
      write('sdk/tests/test_passes.py', 'import unittest\nclass T(unittest.TestCase):\n    def test_it(self):\n        pass\n')
      write('sdk/runtime/upload/tests/run_host.sh', 'exit 0\n')
      write('sdk/machines/octatrack/elekloader/test_recipe.py', 'print("ok")\n')
      const env = { ...process.env, CI: '', MODWERK_SLOTS: '0', MODWERK_SDK_JOBS: '0' }
      delete env.MODWERK_SKIP_OWN_BUILDER
      for (const sessions of ['slots', 'shared']) {
        write('scripts/check-policy.json', JSON.stringify({ ...JSON.parse(readFileSync(new URL('./check-policy.json', import.meta.url), 'utf8')), sessions }))
        const run = spawnSync(process.execPath, ['scripts/sdk-check.mjs'], { cwd: dir, env, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' })
        if (sessions === 'slots') expect(run.status, run.stdout + run.stderr).toBe(0)
        else {
          expect(run.status).toBe(1)
          expect(run.stderr).toMatch(/^SDK checks FAILED before any job: MODWERK_SDK_JOBS is "0"/m)
        }
      }
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }, 120_000)
})
