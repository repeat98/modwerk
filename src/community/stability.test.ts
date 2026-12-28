import { afterEach, describe, expect, it } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testDatabase, testServer } from './test-server'
import worker from '../../worker'
import { cleanupOctatrackDiagnostics } from '../../server/octatrack-diagnostics'
import { digest } from '../../server/security'
import { computeStability, readStability, runStability, shownCells, STABILITY_ATTEMPTS, STABILITY_HOURS_PER_RUN } from '../../server/stability'
import { machineStability, runMachineStability } from '../../server/machine-stability'
import { DIAGNOSTIC_LOG_MACHINES, DT2_STATUS_VERSION, OCTATRACK_DIAGNOSTICS_VERSION as version } from './octatrack-diagnostics-contract'
import { STABILITY_DAYS, STABILITY_MIN_SHARERS, type PublicStability, type StabilityDay } from './stability-contract'
import baseVersions from '../../sdk/machines/octatrack/base-versions.json'
import authors from '../../.github/module-authors.json'

const databases: DatabaseSync[] = []
afterEach(() => databases.splice(0).forEach(db => db.close()))
const HOUR = 3600000, DAY = 86400000
const NOW = Date.parse('2026-11-30T12:30:00.000Z')
const published = baseVersions.bases.at(-1)!, older = baseVersions.bases[0]
const unknownBase = 'd'.repeat(64)
type Load = { cpu?: number; dsp?: [number, number]; samples?: number; frameGap?: number }
const window = (seq: number, { cpu = 300, dsp = [200, 250], samples = 600, frameGap }: Load = {}, boot = 1) =>
  ({ seq, boot, minute: seq * 5, cpu: [cpu, cpu], dsp1to4: [dsp[0], dsp[0]], dsp5to8: [dsp[1], dsp[1]], samples, playing: samples, ...(frameGap === undefined ? {} : { frameGap, tickGap: 46 }) })
const incident = (seq: number, kind: string, boot = 1, a = 0) => ({ seq, boot, second: 1, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0), fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false })
/** The BASE incident right after a start: the first four bytes of the base's identity (diag.h). */
const start = (boot: number, identity: string) => incident(1000000 + boot, 'base', boot, parseInt(identity.slice(0, 8), 16))
type Member = { verified?: number; suspended?: number; enabled?: number; role?: string; admin?: number; github?: string; maintains?: boolean }

async function fixture() {
  const server = await testServer(); databases.push(server.db)
  const { db } = server, time = (ms: number) => new Date(ms).toISOString()
  let n = 0
  /** A member or, for an id starting with `guest`, a visitor; `username` is kept out of every answer. */
  function sharer(id: string, { verified = 1, suspended = 0, enabled = 1, role = 'user', admin = 0, github, maintains }: Member = {}) {
    const consented = time(NOW - 10 * DAY)
    if (id.startsWith('guest')) db.prepare('INSERT INTO octatrack_guest_diagnostic_consent(guest_id,enabled,version,changed_at) VALUES(?,?,?,?)').run(id, enabled, version, consented)
    else {
      db.prepare('INSERT INTO users(id,display_name,username,email_verified,suspended,role,is_admin,github_id,github_login) VALUES(?,?,?,?,?,?,?,?,?)').run(id, id, 'user_' + id, verified, suspended, role, admin, github ?? null, github ? 'gh' + github : null)
      db.prepare('INSERT INTO octatrack_diagnostic_consent(user_id,enabled,version,changed_at) VALUES(?,?,?,?)').run(id, enabled, version, consented)
      if (maintains) db.prepare("INSERT INTO module_maintainers(module_id,user_id,github_login) VALUES('some-module',?,?)").run(id, 'gh' + github)
    }
    const event = (data: Record<string, unknown>, at: number, consent: string = version) => id.startsWith('guest')
      ? db.prepare('INSERT INTO octatrack_guest_diagnostic_events(guest_id,event_id,consent_version,data_json,created_at) VALUES(?,?,?,?,?)').run(id, 'e' + ++n, consent, JSON.stringify(data), time(at))
      : db.prepare('INSERT INTO octatrack_diagnostic_events(user_id,event_id,consent_version,data_json,created_at) VALUES(?,?,?,?,?)').run(id, 'e' + ++n, consent, JSON.stringify(data), time(at))
    return {
      id, event,
      /** A report running `base`; unless `starts` is false, with each of its boots' BASE incident naming `base`. */
      log: (at: number, loads: ReturnType<typeof window>[], incidents: ReturnType<typeof incident>[] = [], base = published.identities[0], starts = true) => {
        const boots = starts ? [...new Set([...loads, ...incidents].map(record => record.boot))].map(boot => start(boot, base)) : []
        return event({ event: 'device_log', phase: 'ready', base, log: { loads, incidents: [...incidents, ...boots] } }, at)
      },
    }
  }
  /** Processes hours from `hour` on: the cursor is set to the hour before it, so a test needs no 30-day backfill. */
  const startAt = (hour: string) => db.prepare('INSERT INTO stability_hours(hour,done_at) VALUES(?,?)').run(hourBefore(hour), time(NOW))
  /** Runs the cron step at `now` until nothing is left to process. */
  const catchUp = async (now = NOW) => { let runs = 0; while (await runStability(server.env, now)) runs++; return runs }
  const answer = (now = NOW) => computeStability(server.env.DB!, new Date(now))
  const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
  return { ...server, sharer, startAt, catchUp, answer, count }
}
const hourBefore = (hour: string) => new Date(Date.parse(hour + ':00:00Z') - HOUR).toISOString().slice(0, 13)
const at = (iso: string) => Date.parse(iso)
const crowd = (make: Awaited<ReturnType<typeof fixture>>['sharer'], count: number, prefix = 'p', options?: Member) =>
  Array.from({ length: count }, (_, index) => make(prefix + index, options))
const dayOf = (data: PublicStability, day: string) => data.daily.find(bucket => bucket.start === day)!
const EMPTY = { shown: false, hours: null, problems: null, warnings: null, cpuMean: null, cpuP95: null, dspMean: null, dspP95: null, dropoutShare: null }

describe('Set-based machine stability', () => {
  const dt2 = 'digitakt-ii'
  const report = (machine: string, seq = 1, crc = 123456, gap = 1500) => ({
    event: 'device_log', phase: 'ready', machine, set: { crc, bytes: 42 },
    log: { loads: [{ ...window(seq, { samples: machine === dt2 ? 9000 : 600, frameGap: 0 }), tickGap: gap }],
      incidents: [incident(seq + 1, 'freeze'), incident(seq + 2, 'hot')] },
  })
  async function setup() {
    const server = await fixture(), { db, env } = server
    const start = at('2026-11-30T09:00:00Z')
    db.prepare('INSERT INTO stability_machine_hours(hour,attempts,done_at) VALUES(?,0,?)').run('2026-11-30T08', 'done')
    const read = async (machine: typeof DIAGNOSTIC_LOG_MACHINES[number] = dt2) => (await machineStability(env.DB!, machine, NOW)).daily.at(-1)!
    return { ...server, start, read, run: (n: number) => runMachineStability(env, start + n * HOUR + 120000) }
  }

  it('separates all four logs even at identical boot and sequence numbers, and deduplicates each set', async () => {
    const { env, startAt, sharer, start, run, read, answer } = await setup()
    startAt('2026-11-30T09')
    crowd(sharer, 5).forEach(p => {
      p.log(start, [window(4)])
      for (const machine of DIAGNOSTIC_LOG_MACHINES) p.event(report(machine), start)
      p.event(report(dt2), start + HOUR)
      p.event(report(dt2, 1, 654321, 1499), start + HOUR)
      p.event(report(dt2, 1, 654321, 42), start + 2 * HOUR)
    })
    expect(await run(3)).toBe(3)
    expect(await run(3)).toBe(0)
    expect(await read()).toMatchObject({ log: { windows: 15, freezes: 10, hot: null, cpuMean: null }, timing: { windows: 15, slow: 5 }, readings: null })
    for (const machine of ['analog-rytm-mkii', 'model-cycles'] as const)
      expect(await read(machine)).toMatchObject({ log: { windows: 5, freezes: 5, hot: 5, cpuMean: 300 }, timing: { windows: 5, slow: 5 } })
    await runStability(env, NOW)
    expect((await answer()).totals).toMatchObject({ hours: 0.4, problems: { freeze: 0 }, warnings: { hot: 0 } })
  })

  it('backfills independently in bounded batches and recovers after a failed hour', async () => {
    const { env, db, count } = await fixture()
    expect(await runMachineStability(env, NOW)).toBe(STABILITY_HOURS_PER_RUN)
    expect(count('stability_hours')).toBe(0)
    expect((await machineStability(env.DB!, dt2, NOW)).through).toBe('2026-11-01T03:00:00.000Z')
    db.prepare('INSERT INTO stability_machine_hours(hour,attempts) VALUES(?,?)').run('2026-11-01T03', STABILITY_ATTEMPTS)
    expect(await runMachineStability(env, NOW)).toBe(STABILITY_HOURS_PER_RUN)
    expect((await machineStability(env.DB!, dt2, NOW)).through).toBe('2026-11-01T06:00:00.000Z')
  })

  it('holds each batch separately, drops withdrawals, excludes developers and guests cannot reach five', async () => {
    const { env, db, sharer, start, run, read, count } = await setup()
    const four = crowd(sharer, 4)
    for (const p of [...four, sharer('guest-wait'), sharer('author', { role: 'developer' }), sharer('off', { enabled: 0 })])
      p.event(report(dt2), start)
    sharer('elsewhere').event(report('model-cycles'), start)
    await run(1)
    expect((await read()).log).toBeNull()
    db.prepare("UPDATE octatrack_diagnostic_consent SET enabled=0 WHERE user_id='p0'").run()
    sharer('next').event(report(dt2), start + HOUR)
    await run(2)
    expect((await read()).timing).toBeNull()
    sharer('enough').event(report(dt2), start + 2 * HOUR)
    await run(3)
    expect((await read()).log?.windows).toBe(6)
    four[1].event(report(dt2, 9), start + 3 * HOUR)
    while (await run(15)) { /* close the day */ }
    expect(await read()).toMatchObject({ closed: true, log: { windows: 6 } })
    expect((await read('model-cycles')).log).toBeNull()
    expect(count('stability_machine_work')).toBe(0)
    for (const table of ['stability_machine_seen', 'stability_machine_days'])
      expect(JSON.stringify(db.prepare('SELECT * FROM ' + table).all())).not.toMatch(/guest-wait|p0|123456|keys|username/)
    await cleanupOctatrackDiagnostics(env.DB!, new Date(NOW + 32 * DAY))
    expect(count('stability_machine_seen') + count('stability_machine_days') + count('stability_machine_hours')).toBe(0)
  })

  it('never lets an untimed window unlock a smaller group’s timing', async () => {
    const { sharer, start, run, read } = await setup()
    crowd(sharer, 4).forEach(p => p.event(report(dt2), start))
    const fifth = sharer('fifth')
    fifth.event({ ...report(dt2), log: { loads: [window(1)], incidents: [] } }, start)
    await run(1)
    expect(await read()).toMatchObject({ log: { windows: 5 }, timing: null })
    fifth.event(report(dt2, 2), start + HOUR)
    await run(2)
    expect(await read()).toMatchObject({ log: { windows: 5 }, timing: { windows: 5, slow: 5 } })
  })

  it('counts only complete, fresh, separately consented status pairs and never adds them to hours', async () => {
    const { db, sharer, start, run, read } = await setup()
    const people = crowd(sharer, 6)
    db.prepare('UPDATE octatrack_diagnostic_consent SET version=?').run(DT2_STATUS_VERSION)
    const status = (id: string, signal = 'sample', measured = 750) => ({
      event: 'dt2_status', machine: dt2, id, set: { crc: 11, bytes: 20 },
      dt2: { ageSeconds: 0, signal, cpu: { mean: 410, peak: 700 }, dsp: { measured, mean: 320, peak: 490 } },
    })
    people.forEach((p, index) => {
      p.event(status('no-consent'), start)
      p.event(status('stale', 'missing'), start, DT2_STATUS_VERSION)
      p.event(status('partial', 'connected', 300), start, DT2_STATUS_VERSION)
      if (index < 4) p.event(status('ok'), start, DT2_STATUS_VERSION)
    })
    await run(1)
    expect((await read()).readings).toBeNull()
    db.prepare("UPDATE octatrack_diagnostic_consent SET version=? WHERE user_id='p0'").run(version)
    people[4].event(status('extra'), start + HOUR, DT2_STATUS_VERSION)
    await run(2)
    expect((await read()).readings).toBeNull()
    people[5].event(status('final'), start + 2 * HOUR, DT2_STATUS_VERSION)
    await run(3)
    expect(await read()).toMatchObject({ log: null, timing: null, readings: { count: 5, cpuMean: 410, dspMean: 320 } })
  })
})

describe('Stability snapshots', () => {
  it('fills the 30 days a few finished hours a run, oldest first', async () => {
    const { env, count, db } = await fixture()
    expect(await runStability(env, NOW)).toBe(STABILITY_HOURS_PER_RUN)
    expect(db.prepare('SELECT hour FROM stability_hours ORDER BY hour').all().map(row => row.hour)).toEqual(['2026-11-01T00', '2026-11-01T01', '2026-11-01T02'])
    expect(await runStability(env, NOW)).toBe(STABILITY_HOURS_PER_RUN)
    expect(count('stability_hours')).toBe(2 * STABILITY_HOURS_PER_RUN)
  })

  it('processes only finished hours, and an hour processed again adds nothing', async () => {
    const { sharer, startAt, env, answer, count, db } = await fixture()
    startAt('2026-11-30T10')
    crowd(sharer, 5).forEach(person => person.log(at('2026-11-30T10:20:00Z'), [window(1)], [incident(2, 'stall')]))
    expect(await runStability(env, NOW)).toBe(2) // 10 and 11; 12 is not over
    expect(await runStability(env, NOW)).toBe(0)
    const once = await answer()
    expect(dayOf(once, '2026-11-30')).toMatchObject({ shown: true, hours: 0.4, problems: { stall: 5 } })
    // A second run on the same hour fails on its marker (the batch is one transaction); without the marker, the seen
    // records still keep it from counting twice.
    await expect(env.DB!.prepare('INSERT INTO stability_hours(hour,done_at) VALUES(?,?)').bind('2026-11-30T10', 'x').run()).rejects.toThrow()
    db.prepare("DELETE FROM stability_hours WHERE hour>='2026-11-30T10'").run()
    expect(await runStability(env, NOW)).toBe(2)
    expect(count('stability_work')).toBe(5)
    expect(dayOf(await answer(), '2026-11-30')).toEqual(dayOf(once, '2026-11-30'))
  })

  it('holds an hour back until the day’s waiting hours come from five counting members, guests never counting', async () => {
    const { sharer, startAt, catchUp, answer } = await fixture()
    startAt('2026-11-30T09')
    crowd(sharer, 4).forEach(person => person.log(at('2026-11-30T10:15:00Z'), [window(1)], [incident(2, 'freeze')]))
    crowd(sharer, 3, 'guest').forEach(person => person.log(at('2026-11-30T10:40:00Z'), [window(1)]))
    await catchUp()
    const held = await answer()
    expect(dayOf(held, '2026-11-30')).toEqual({ start: '2026-11-30', closed: false, ...EMPTY })
    expect(held.totals).toMatchObject({ hours: null, problems: null })
    // A fifth member in a later hour releases every waiting hour of the day as one batch.
    sharer('fifth').log(at('2026-11-30T12:10:00Z'), [window(1)])
    await catchUp(at('2026-11-30T13:30:00Z'))
    const shown = await answer(at('2026-11-30T13:30:00Z'))
    expect(dayOf(shown, '2026-11-30')).toMatchObject({ closed: false, shown: true, hours: 0.7, problems: { freeze: 4, crash: 0, stall: 0 }, warnings: { hot: 0, shed: 0 }, cpuMean: 300, dspMean: 250, dropoutShare: null })
    expect(shown.through).toBe('2026-11-30T13:00:00.000Z')
    // One more member alone waits: the next answer does not change by fewer than five people.
    sharer('sixth').log(at('2026-11-30T13:10:00Z'), [window(1)], [incident(2, 'crash')])
    await catchUp(at('2026-11-30T14:30:00Z'))
    expect(dayOf(await answer(at('2026-11-30T14:30:00Z')), '2026-11-30')).toMatchObject({ shown: true, hours: 0.7, problems: { crash: 0 } })
    // Guests alone, however many, never publish anything.
    crowd(sharer, 6, 'guest-flood').forEach(person => person.log(at('2026-11-30T14:10:00Z'), [window(1)], [incident(2, 'stall')]))
    await catchUp(at('2026-11-30T15:30:00Z'))
    expect(dayOf(await answer(at('2026-11-30T15:30:00Z')), '2026-11-30')).toMatchObject({ shown: true, problems: { stall: 0 } })
  })

  it('leaves out developers, administrators, module maintainers and authors, unconsented members and development builds', async () => {
    const { sharer, startAt, catchUp, answer, count } = await fixture()
    startAt('2026-11-30T10')
    const author = String(Object.values(authors.accounts)[0])
    const excluded = [sharer('developer', { role: 'developer' }), sharer('owner', { role: 'owner' }), sharer('admin', { admin: 1 }),
      sharer('maintainer', { github: '424242', maintains: true }), sharer('author', { github: author }),
      sharer('unverified', { verified: 0 }), sharer('suspended', { suspended: 1 }), sharer('withdrawn', { enabled: 0 }), sharer('guest-off', { enabled: 0 })]
    excluded.forEach(person => person.log(at('2026-11-30T10:20:00Z'), [window(1), window(2)], [incident(3, 'crash')]))
    const people = crowd(sharer, 4)
    people.forEach(person => person.log(at('2026-11-30T10:20:00Z'), [window(1)]))
    // A fifth member on a development build counts nowhere either, nor do their records on a published base later.
    sharer('dev-build').log(at('2026-11-30T10:30:00Z'), [window(1)], [incident(2, 'crash')], unknownBase)
    await catchUp()
    expect(dayOf(await answer(), '2026-11-30').shown).toBe(false)
    expect(count('stability_work')).toBe(4)
    sharer('fifth').log(at('2026-11-30T12:20:00Z'), [window(1)])
    await catchUp(at('2026-11-30T13:30:00Z'))
    expect(dayOf(await answer(), '2026-11-30')).toMatchObject({ shown: true, hours: 0.4, problems: { crash: 0 } })
  })

  it('credits each record to its own start’s base; starts on a development build never count, even sent again under a published base', async () => {
    const { sharer, startAt, catchUp, answer, db } = await fixture()
    startAt('2026-11-30T09')
    const guests = [sharer('guest-a'), sharer('guest-b')], now = published.identities[0], old = older.identities[0]
    // Boot 1 ran a development build: a stall and a freeze, uploaded while it ran.
    guests.forEach(guest => guest.log(at('2026-11-30T09:20:00Z'), [window(1)], [incident(2, 'stall'), incident(3, 'freeze')], unknownBase))
    // A member's boot 3 ran the older base: its start was uploaded then, its records only after an update.
    const upgrader = sharer('upgrader')
    upgrader.log(at('2026-11-30T09:30:00Z'), [], [start(3, old)], old, false)
    await catchUp(at('2026-11-30T10:30:00Z'))
    // On a published base the same boot-1 records come again with boot 2's: once with boot 1's start, once without.
    const again = [window(1), window(4, {}, 2)], problems = [incident(2, 'stall'), incident(3, 'freeze')]
    guests[0].log(at('2026-11-30T10:20:00Z'), again, [...problems, start(1, unknownBase), start(2, now)], now, false)
    guests[1].log(at('2026-11-30T10:20:00Z'), again, [...problems, start(2, now)], now, false)
    upgrader.log(at('2026-11-30T10:30:00Z'), [window(5, {}, 3)], [incident(6, 'crash', 3)], now, false)
    // A start whose base never arrived counts nowhere either.
    sharer('no-start').log(at('2026-11-30T10:30:00Z'), [window(1, {}, 7)], [incident(2, 'crash', 7)], now, false)
    crowd(sharer, 5).forEach(person => person.log(at('2026-11-30T10:40:00Z'), [window(1)]))
    await catchUp()
    expect(dayOf(await answer(), '2026-11-30')).toMatchObject({ shown: true, problems: { freeze: 0, crash: 1, stall: 0 } })
    expect(db.prepare('SELECT version,SUM(samples) AS samples,SUM(crash) AS crash,SUM(stall) AS stall FROM stability_work GROUP BY version ORDER BY version').all().map(row => ({ ...row })))
      .toEqual([{ version: older.version, samples: 600, crash: 1, stall: 0 }, { version: published.version, samples: 7 * 600, crash: 0, stall: 0 }])
  })

  it('matches a BASE incident to one published version only', () => {
    const prefixes = new Map<string, string>()
    for (const base of baseVersions.bases) for (const identity of base.identities) {
      expect(prefixes.get(identity.slice(0, 8)) ?? base.version).toBe(base.version)
      prefixes.set(identity.slice(0, 8), base.version)
    }
    expect(prefixes.has(unknownBase.slice(0, 8))).toBe(false)
  })

  it('drops the waiting sums of anyone who stops sharing or deletes their account, so they never publish or open a batch', async () => {
    const { sharer, startAt, catchUp, answer, db, count } = await fixture()
    startAt('2026-11-30T09')
    const [target, leaver, guest] = [sharer('target'), sharer('leaver'), sharer('guest-quit')], others = crowd(sharer, 2)
    ;[target, leaver, guest].forEach(person => person.log(at('2026-11-30T09:10:00Z'), [window(1)], [incident(2, 'crash')]))
    others.forEach(person => person.log(at('2026-11-30T09:20:00Z'), [window(1)]))
    await catchUp(at('2026-11-30T10:30:00Z'))
    expect(dayOf(await answer(at('2026-11-30T10:30:00Z')), '2026-11-30').shown).toBe(false)
    expect(count('stability_work')).toBe(5) // four members and a guest wait
    // What the consent routes and account deletion do: the member's consent off and reports deleted, the guest's
    // consent and reports deleted, the deleted account's reports and consent deleted.
    db.prepare("UPDATE octatrack_diagnostic_consent SET enabled=0 WHERE user_id='target'").run()
    db.prepare("DELETE FROM octatrack_diagnostic_events WHERE user_id IN ('target','leaver')").run()
    db.prepare("DELETE FROM octatrack_diagnostic_consent WHERE user_id='leaver'").run()
    db.prepare("DELETE FROM octatrack_guest_diagnostic_events WHERE guest_id='guest-quit'").run()
    db.prepare("DELETE FROM octatrack_guest_diagnostic_consent WHERE guest_id='guest-quit'").run()
    // A fifth member would open the batch with the leavers' crashes in it; without them three members wait.
    sharer('new').log(at('2026-11-30T10:10:00Z'), [window(1)])
    await catchUp(at('2026-11-30T11:30:00Z'))
    expect(dayOf(await answer(at('2026-11-30T11:30:00Z')), '2026-11-30').shown).toBe(false)
    expect([count('stability_work'), count('stability_work_bins')]).toEqual([3, 6])
    crowd(sharer, 2, 'later').forEach(person => person.log(at('2026-11-30T11:10:00Z'), [window(1)]))
    await catchUp()
    expect(dayOf(await answer(), '2026-11-30')).toMatchObject({ shown: true, hours: 0.4, problems: { crash: 0 } })
  })

  it('passes over an hour that fails three runs in a row, so the hours after it still publish', async () => {
    const { sharer, startAt, env, answer, count, db } = await fixture()
    startAt('2026-11-30T10')
    sharer('broken')
    db.prepare("INSERT INTO octatrack_diagnostic_events(user_id,event_id,consent_version,data_json,created_at) VALUES('broken','bad',?,'{not json',?)").run(version, '2026-11-30T10:10:00.000Z')
    crowd(sharer, 5).forEach(person => person.log(at('2026-11-30T11:10:00Z'), [window(1)], [incident(2, 'freeze')]))
    for (let run = 0; run < STABILITY_ATTEMPTS; run++) await expect(runStability(env, NOW)).rejects.toThrow(/JSON/)
    expect(count('stability_hours')).toBe(1)
    expect(await runStability(env, NOW)).toBe(2)
    expect(dayOf(await answer(), '2026-11-30')).toMatchObject({ shown: true, problems: { freeze: 5 } })
    expect(count('stability_attempts')).toBe(0)
  })

  it('counts a re-uploaded log record once, in the hour the site first received it', async () => {
    const { sharer, startAt, catchUp, answer } = await fixture()
    startAt('2026-11-29T10')
    const people = crowd(sharer, 5)
    people.forEach(person => {
      person.log(at('2026-11-29T10:10:00Z'), [window(1), window(2)], [incident(3, 'hot')])
      person.log(at('2026-11-29T10:50:00Z'), [window(1), window(2)], [incident(3, 'hot')]) // the same hour again
      person.log(at('2026-11-30T09:10:00Z'), [window(1), window(2), window(4)], [incident(3, 'hot'), incident(5, 'shed')]) // the next day, grown
    })
    await catchUp()
    const data = await answer()
    expect(dayOf(data, '2026-11-29')).toMatchObject({ closed: true, shown: true, hours: 0.8, warnings: { hot: 5, shed: 0 } })
    expect(dayOf(data, '2026-11-30')).toMatchObject({ closed: false, shown: true, hours: 0.4, warnings: { hot: 0, shed: 5 } })
    expect(data.totals).toMatchObject({ hours: 1.3, warnings: { hot: 5, shed: 5 }, problems: { freeze: 0, crash: 0, stall: 0 }, problemsPer100h: 0 })
    // 10 warnings in 15 windows of 600 half-seconds (1.25 hours).
    expect(data.totals.warningsPer100h).toBe(800)
  })

  it('freezes a closed day: withdrawals and expiry afterwards leave it as it was', async () => {
    const { sharer, startAt, catchUp, answer, db, env } = await fixture()
    startAt('2026-11-29T20')
    const people = crowd(sharer, 6)
    people.forEach((person, index) => person.log(at('2026-11-29T21:10:00Z'), [window(1, { frameGap: index ? 400 : 900 })], [incident(2, 'crash')]))
    await catchUp()
    const before = dayOf(await answer(), '2026-11-29')
    expect(before).toMatchObject({ closed: true, shown: true, problems: { crash: 6 }, dropoutShare: 0.1667 })
    db.prepare('UPDATE octatrack_diagnostic_consent SET enabled=0').run()
    await cleanupOctatrackDiagnostics(env.DB!, new Date(NOW))
    expect((db.prepare('SELECT COUNT(*) AS n FROM octatrack_diagnostic_events').get() as { n: number }).n).toBe(0)
    expect(dayOf(await answer(), '2026-11-29')).toEqual(before)
  })

  it('drops a closed day’s last batch that never reached five, and deletes the day’s working rows', async () => {
    const { sharer, startAt, catchUp, answer, count } = await fixture()
    startAt('2026-11-29T20')
    crowd(sharer, 5).forEach(person => person.log(at('2026-11-29T21:10:00Z'), [window(1)]))
    crowd(sharer, 2, 'late').forEach(person => person.log(at('2026-11-29T23:10:00Z'), [window(1)], [incident(2, 'freeze')]))
    await catchUp()
    expect(dayOf(await answer(), '2026-11-29')).toMatchObject({ closed: true, shown: true, hours: 0.4, problems: { freeze: 0 } })
    expect(count('stability_work') + count('stability_work_bins')).toBe(0)
    expect(count('stability_seen')).toBe(9) // five windows, and the late pair's window and freeze
  })

  it('weighs every sharer the same in the dropout share, and only on closed days', async () => {
    const { sharer, startAt, catchUp, answer } = await fixture()
    startAt('2026-11-29T21')
    const people = crowd(sharer, 5)
    // One unit with ten bad windows, four with one good window each: pooled that would be 10 of 14.
    people[0].log(at('2026-11-29T21:10:00Z'), Array.from({ length: 10 }, (_, index) => window(index + 1, { frameGap: 900 })))
    people.slice(1).forEach(person => person.log(at('2026-11-29T21:10:00Z'), [window(1, { frameGap: 363 })]))
    people.forEach(person => person.log(at('2026-11-30T09:10:00Z'), [window(20, { frameGap: 900 })]))
    await catchUp()
    const data = await answer()
    expect(dayOf(data, '2026-11-29').dropoutShare).toBe(0.2)
    expect(dayOf(data, '2026-11-30')).toMatchObject({ closed: false, dropoutShare: null })
  })

  it('works out time-weighted means and p95 for the busier DSP core', async () => {
    const { sharer, startAt, catchUp, answer } = await fixture()
    startAt('2026-11-30T10')
    crowd(sharer, 5).forEach((person, index) => person.log(at('2026-11-30T10:10:00Z'), [
      window(1, { cpu: 300, dsp: [100, 300] }), window(2, { cpu: 300, dsp: [300, 100] }), window(3, { cpu: 300, dsp: [300, 200] }), window(4, { cpu: index ? 300 : 900, dsp: [300, 300] }),
    ]))
    await catchUp()
    expect(dayOf(await answer(), '2026-11-30')).toMatchObject({ cpuMean: 330, cpuP95: 320, dspMean: 300, dspP95: 320 })
  })

  it('shows base versions per closed day only with five counting members, hiding the smallest when the rest would be fewer', async () => {
    const { sharer, startAt, catchUp, answer } = await fixture()
    startAt('2026-11-29T21')
    crowd(sharer, 5, 'new').forEach(person => person.log(at('2026-11-29T21:10:00Z'), [window(1)], [incident(2, 'freeze')]))
    const old = crowd(sharer, 2, 'old')
    old.forEach(person => person.log(at('2026-11-29T21:20:00Z'), [window(1), window(2)], [incident(3, 'crash')], older.identities[0]))
    await catchUp()
    let data = await answer()
    // The day shows 7 sharers, but the newest base alone would leave two people's figures as the difference.
    expect(dayOf(data, '2026-11-29')).toMatchObject({ shown: true, problems: { freeze: 5, crash: 2 } })
    expect(data.bases).toEqual([])
    // The next day both bases have five: both show, and the day's base rows are its whole figures.
    old.forEach(person => person.log(at('2026-11-30T15:10:00Z'), [window(5)], [], older.identities[0]))
    crowd(sharer, 3, 'more').forEach(person => person.log(at('2026-11-30T15:10:00Z'), [window(1)], [], older.identities[0]))
    crowd(sharer, 5, 'next').forEach(person => person.log(at('2026-11-30T15:10:00Z'), [window(1)], [incident(2, 'shed')]))
    await catchUp(at('2026-12-01T00:30:00Z'))
    data = await answer(at('2026-12-01T00:30:00Z'))
    expect(dayOf(data, '2026-11-30')).toMatchObject({ closed: true, shown: true })
    expect(JSON.stringify(data)).not.toMatch(/sharers/)
    expect(data.bases).toEqual([
      { version: published.version, label: 'Base ' + published.version, hours: 0.4, problemsPer100h: 0, warningsPer100h: 1200 },
      { version: older.version, label: 'Base ' + older.version, hours: 0.4, problemsPer100h: 0, warningsPer100h: 0 },
    ])
    // Totals are the shown days added up, and the bases the shown cells: each difference is a whole day or empty.
    expect(data.totals.hours).toBe(Math.round(data.daily.reduce((sum, bucket) => sum + (bucket.hours ?? 0), 0) * 10) / 10)
  })

  it('never leaves 1 to 4 counting members outside a closed day’s shown cells (random populations)', async () => {
    const { db, adapter } = testDatabase(); databases.push(db)
    let seed = 7
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const versions = ['0.8.1', '0.8.2', '0.8.3', '0.8.4']
    for (let round = 0; round < 40; round++) {
      const day = `2026-10-${String(round % 28 + 1).padStart(2, '0')}x${round}`
      const rows: { sharer: string; member: number; version: string; samples: number }[] = []
      const people = Math.floor(random() * 30)
      for (let person = 0; person < people; person++) {
        const member = random() < .7 ? 1 : 0, picks = new Set([versions[Math.floor(random() * versions.length)], ...(random() < .2 ? [versions[Math.floor(random() * versions.length)]] : [])])
        for (const version of picks) rows.push({ sharer: 's' + person, member, version, samples: random() < .15 ? 0 : 600 })
      }
      for (const row of rows) db.prepare('INSERT INTO stability_work(day,hour,sharer,member,version,samples,published) VALUES(?,?,?,?,?,?,1)').run(day, '2026-10-01T00', row.sharer, row.member, row.version, row.samples)
      const counting = (list: typeof rows) => new Set(list.filter(row => row.member && row.samples).map(row => row.sharer)).size
      const shown = await shownCells(adapter, day), names = new Set(shown.map(cell => cell.version))
      for (const cell of shown) expect(counting(rows.filter(row => row.version === cell.version))).toBeGreaterThanOrEqual(STABILITY_MIN_SHARERS)
      const rest = rows.filter(row => !names.has(row.version))
      if (shown.length && rest.length) expect(counting(rest)).toBeGreaterThanOrEqual(STABILITY_MIN_SHARERS)
      // Nothing passing is hidden without a reason: with no rest to protect, every passing cell shows.
      const passing = versions.filter(version => counting(rows.filter(row => row.version === version)) >= STABILITY_MIN_SHARERS)
      if (!rows.some(row => !passing.includes(row.version))) expect([...names].sort()).toEqual(passing)
    }
  })

  it('deletes snapshots after 30 days and the digests (seen records, starts) after 31', async () => {
    const { sharer, startAt, catchUp, env, count } = await fixture()
    startAt('2026-11-29T21')
    crowd(sharer, 5).forEach(person => person.log(at('2026-11-29T21:10:00Z'), [window(1)]))
    await catchUp()
    expect([count('stability_days'), count('stability_seen'), count('stability_boots')]).toEqual([1, 5, 5])
    await cleanupOctatrackDiagnostics(env.DB!, new Date(at('2026-12-28T12:00:00Z')))
    expect([count('stability_days'), count('stability_seen'), count('stability_boots')]).toEqual([1, 5, 5])
    await cleanupOctatrackDiagnostics(env.DB!, new Date(at('2026-12-29T12:00:00Z')))
    expect([count('stability_days'), count('stability_seen'), count('stability_boots')]).toEqual([0, 5, 5])
    await cleanupOctatrackDiagnostics(env.DB!, new Date(at('2026-12-31T12:00:00Z')))
    expect([count('stability_seen'), count('stability_boots')]).toEqual([0, 0])
  })

  it('serves the stored answer to administrators only: no public route, not cached, no identifiers, no hours, syncs or other bases', async () => {
    const now = Date.now(), server = await fixture(), hour = Math.floor(now / HOUR) * HOUR
    server.startAt(new Date(hour - 3 * HOUR).toISOString().slice(0, 13))
    const people = crowd(server.sharer, 5)
    people.forEach(person => person.log(hour - 2 * HOUR + 600000, [window(1)], [incident(2, 'hot')]))
    server.sharer('guest-x').log(hour - 2 * HOUR + 600000, [window(1)])
    const jobs: Promise<unknown>[] = []
    worker.scheduled({ cron: '*/5 * * * *' }, server.env, { waitUntil: job => { jobs.push(job) } })
    await Promise.all(jobs)
    expect(server.count('stability_machine_hours')).toBe(STABILITY_HOURS_PER_RUN)
    expect((await server.call('/stability')).status).toBe(404) // no public route
    expect((await server.call('/admin/stability')).status).toBe(403)
    server.db.prepare("INSERT INTO users(id,display_name,username,email_verified) VALUES('member','member','member',1)").run()
    server.db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(await digest('m'.repeat(64)), 'member', Math.floor(Date.now() / 1000) + 600)
    expect((await server.call('/admin/stability', 'GET', undefined, 'm'.repeat(64))).status).toBe(403) // a member who is not an administrator
    const admin = (await (await server.call('/auth/admin', 'POST', { key: 'e'.repeat(64) })).json()).token as string
    const response = await server.call('/admin/stability', 'GET', undefined, '', admin)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    const text = await response.text(), data = JSON.parse(text) as PublicStability
    expect(data.daily).toHaveLength(STABILITY_DAYS)
    expect(data.daily.filter(bucket => bucket.shown)).toHaveLength(1)
    expect(text).not.toMatch(/sharers/)
    expect(Object.keys(data).sort()).toEqual(['bases', 'daily', 'from', 'generatedAt', 'minSharers', 'through', 'to', 'totals'])
    expect(Object.keys(data.daily[0]).sort()).toEqual(Object.keys({ start: 0, closed: 0, ...EMPTY } satisfies Record<keyof StabilityDay, unknown>).sort())
    const stored = server.db.prepare('SELECT body FROM shared_read_cache WHERE key=?').get('stability') as { body: string }
    for (const body of [text, stored.body]) {
      expect(body).not.toMatch(/user_|guest|p[0-9]|@example|"e[0-9]|hourly|live|sync|other|[0-9a-f]{16}/)
      expect(body).not.toContain(unknownBase.slice(0, 8))
    }
    for (const table of ['stability_days', 'stability_cells', 'stability_hours', 'stability_seen', 'stability_boots', 'stability_attempts', 'stability_work', 'stability_work_bins'])
      expect(JSON.stringify(server.db.prepare(`SELECT * FROM ${table}`).all())).not.toMatch(/user_|guest-x|"p[0-9]"/)
    // A stale stored answer is rebuilt from the snapshots, never from reports.
    expect(JSON.parse(await readStability(server.env.DB!, now + 2 * HOUR)).generatedAt).toBe(new Date(now + 2 * HOUR).toISOString())
  })

  it('runs every statement within D1’s five-term compound SELECT limit', async () => {
    const { adapter, db } = testDatabase(); databases.push(db)
    const terms = (count: number) => Array.from({ length: count }, (_, index) => 'SELECT ' + index).join(' UNION ALL ')
    expect((await adapter.prepare(terms(5)).all()).results).toHaveLength(5)
    await expect(adapter.prepare(terms(6)).all()).rejects.toThrow(/D1 allows at most 5 terms in a compound SELECT/)
  })
})
