import { afterEach, describe, expect, it } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import worker from '../../worker'
import { computeStability, readStability, refreshStability } from '../../server/stability'
import { OCTATRACK_DIAGNOSTICS_VERSION as version } from './octatrack-diagnostics-contract'
import { STABILITY_DAYS, STABILITY_HOURS, STABILITY_MIN_SHARERS, STABILITY_PROBLEMS, type PublicStability } from './stability-contract'
import baseVersions from '../../sdk/machines/octatrack/base-versions.json'

const databases: DatabaseSync[] = []
afterEach(() => databases.splice(0).forEach(db => db.close()))
const NOW = new Date('2026-11-30T12:30:00.000Z')
const published = baseVersions.bases.at(-1)!, older = baseVersions.bases[0]
const unknownBase = 'd'.repeat(64)
type Load = { cpu?: number; dsp?: [number, number]; samples?: number; frameGap?: number }
const window = (seq: number, { cpu = 300, dsp = [200, 250], samples = 600, frameGap }: Load = {}, boot = 1) =>
  ({ seq, boot, minute: seq * 5, cpu: [cpu, cpu], dsp1to4: [dsp[0], dsp[0]], dsp5to8: [dsp[1], dsp[1]], samples, playing: samples, ...(frameGap === undefined ? {} : { frameGap, tickGap: 46 }) })
const incident = (seq: number, kind: string, boot = 1) => ({ seq, boot, second: 1, kind, a: 0, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0), fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false })

async function fixture(now = NOW) {
  const server = await testServer(); databases.push(server.db)
  const { db } = server, ago = (ms: number) => new Date(now.getTime() - ms).toISOString()
  let n = 0
  /** A member (`username` is kept out of every answer) or, for an id starting with `guest`, a visitor. */
  function sharer(id: string, { verified = 1, suspended = 0, enabled = 1, consentAge = 86400000 } = {}) {
    if (id.startsWith('guest')) db.prepare('INSERT INTO octatrack_guest_diagnostic_consent(guest_id,enabled,version,changed_at) VALUES(?,?,?,?)').run(id, enabled, version, ago(consentAge))
    else {
      db.prepare('INSERT INTO users(id,display_name,username,email_verified,suspended) VALUES(?,?,?,?,?)').run(id, id, 'user_' + id, verified, suspended)
      db.prepare('INSERT INTO auth_users(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').run(id, id, id + '@example.test', ago(86400000 * 40), ago(86400000 * 40))
      db.prepare('INSERT INTO octatrack_diagnostic_consent(user_id,enabled,version,changed_at) VALUES(?,?,?,?)').run(id, enabled, version, ago(consentAge))
    }
    const event = (data: Record<string, unknown>, age: number) => id.startsWith('guest')
      ? db.prepare('INSERT INTO octatrack_guest_diagnostic_events(guest_id,event_id,consent_version,data_json,created_at) VALUES(?,?,?,?,?)').run(id, 'e' + ++n, version, JSON.stringify(data), ago(age))
      : db.prepare('INSERT INTO octatrack_diagnostic_events(user_id,event_id,consent_version,data_json,created_at) VALUES(?,?,?,?,?)').run(id, 'e' + ++n, version, JSON.stringify(data), ago(age))
    return {
      event,
      log: (age: number, loads: ReturnType<typeof window>[], incidents: ReturnType<typeof incident>[] = [], base = published.identities[0]) => event({ event: 'device_log', phase: 'ready', base, log: { loads, incidents } }, age),
      live: (age: number, cpu: number, dsp: [number, number], samples = 10, base = published.identities[0]) => event({ event: 'load', phase: 'ready', base, live: { samples, cpu: [cpu, cpu + 50], dsp1to4: [dsp[0], dsp[0]], dsp5to8: [dsp[1], dsp[1]] } }, age),
    }
  }
  const compute = () => computeStability(server.env.DB!, now)
  return { ...server, sharer, compute }
}
const crowd = (make: Awaited<ReturnType<typeof fixture>>['sharer'], count: number, prefix = 'p') =>
  Array.from({ length: count }, (_, index) => make(index % 2 ? 'guest-' + prefix + index : prefix + index))
const today = (data: PublicStability) => data.daily.at(-1)!
const HOUR = 3600000

describe('public Stability aggregate', () => {
  it('hides every figure until five distinct sharers stand behind it', async () => {
    const { sharer, compute } = await fixture()
    const people = crowd(sharer, STABILITY_MIN_SHARERS - 1)
    people.forEach(person => { person.log(HOUR, [window(1, { frameGap: 400 })], [incident(2, 'freeze')]); person.live(600000, 400, [200, 300]) })
    const hidden = await compute()
    expect(hidden.daily).toHaveLength(STABILITY_DAYS); expect(hidden.hourly).toHaveLength(STABILITY_HOURS); expect(hidden.syncs).toHaveLength(STABILITY_DAYS)
    expect(today(hidden)).toEqual({ start: '2026-11-30', sharers: null, hours: null, problems: null, cpuMean: null, cpuP95: null, dspMean: null, dspP95: null, dropoutShare: null })
    expect(hidden.hourly.at(-1)).toMatchObject({ start: '2026-11-30T12:00:00Z', sharers: null, hours: null, cpuMean: null })
    expect(hidden.live).toEqual({ sharersLastHour: null, loadLastHour: null })
    expect(hidden.totals).toEqual({ sharers: null, hours: null, problems: null, problemsPer100h: null })
    expect(hidden.bases).toEqual([])
    const fifth = sharer('pfifth')
    fifth.log(HOUR, [window(1, { frameGap: 400 })], [incident(2, 'freeze')]); fifth.live(600000, 400, [200, 300])
    const shown = await compute()
    expect(today(shown)).toMatchObject({ sharers: 5, hours: 0.4, problems: { freeze: 5, crash: 0, stall: 0, hot: 0, shed: 0 }, cpuMean: 300, dspMean: 250, dropoutShare: 0 })
    expect(shown.live.sharersLastHour).toBe(5)
    expect(shown.totals).toMatchObject({ sharers: 5, problems: { freeze: 5 } })
    expect(shown.bases).toEqual([{ version: published.version, label: 'Base ' + published.version, sharers: 5, hours: 0.4, problemsPer100h: 1200, syncs: null }])
  })

  it('leaves out withdrawn, expired, unverified and suspended sharers and reports past 30 days', async () => {
    const { sharer, compute } = await fixture()
    crowd(sharer, 4).forEach(person => person.log(HOUR, [window(1)]))
    const excluded = [sharer('withdrawn', { enabled: 0 }), sharer('expired', { consentAge: 95 * 86400000 }), sharer('guest-expired', { consentAge: 95 * 86400000 }),
      sharer('unverified', { verified: 0 }), sharer('suspended', { suspended: 1 }), sharer('guest-off', { enabled: 0 })]
    excluded.forEach(person => person.log(HOUR, [window(1)], [incident(2, 'crash')]))
    const old = sharer('old'); old.log(31 * 86400000, [window(1)], [incident(2, 'crash')])
    expect(today(await compute()).sharers).toBeNull()
    sharer('pfifth').log(HOUR, [window(1)])
    const data = await compute()
    expect(today(data)).toMatchObject({ sharers: 5, problems: { crash: 0 } })
    expect(data.totals).toMatchObject({ sharers: 5, problems: { crash: 0 } })
  })

  it('counts a re-uploaded log once, at the time it first arrived, and works out hours and problems per 100 hours', async () => {
    const { sharer, compute } = await fixture()
    const people = crowd(sharer, 5)
    // Each log grows and is uploaded again: yesterday's windows and incidents are repeated in today's upload.
    people.forEach(person => {
      person.log(26 * HOUR, [window(1), window(2)], [incident(3, 'freeze')])
      person.log(HOUR, [window(1), window(2), window(4)], [incident(3, 'freeze'), incident(5, 'start')])
    })
    people[0].log(2 * HOUR, [], [incident(6, 'crash'), incident(7, 'stall')])
    const data = await compute()
    const yesterday = data.daily.at(-2)!
    expect(yesterday).toMatchObject({ start: '2026-11-29', sharers: 5, hours: 0.8, problems: { freeze: 5, crash: 0 } })
    // Today: one new window each, and the crash and stall (behind the same five sharers).
    expect(today(data)).toMatchObject({ sharers: 5, hours: 0.4, problems: { freeze: 0, crash: 1, stall: 1 } })
    // 15 windows of 600 half-seconds = 1.25 h; 7 problems ('start' is routine) per 1.25 h.
    expect(data.totals).toMatchObject({ hours: 1.3, problems: { freeze: 5, crash: 1, stall: 1, hot: 0, shed: 0 }, problemsPer100h: 560 })
  })

  it('works out dropout shares, time-weighted means and p95 for the busier DSP core', async () => {
    const { sharer, compute } = await fixture()
    crowd(sharer, 5).forEach((person, index) => person.log(HOUR, [
      window(1, { cpu: 300, dsp: [100, 300], frameGap: 363 }), window(2, { cpu: 300, dsp: [300, 100], frameGap: 363 }),
      window(3, { cpu: 300, dsp: [300, 200], frameGap: index < 2 ? 600 : 363 }), window(4, { cpu: index ? 300 : 900, dsp: [300, 300] }),
    ]))
    const bucket = today(await compute())
    // Twenty windows of equal time: nineteen at 30 %, one at 90 %.
    expect(bucket).toMatchObject({ cpuMean: 330, cpuP95: 320, dspMean: 300, dspP95: 320 })
    // 2 of the 15 windows with a frame gap (log version 2) were past 515 µs; the five without one don't count.
    expect(bucket.dropoutShare).toBe(0.1333)
  })

  it('reads the hourly and last-hour load from the live readings', async () => {
    const { sharer, compute } = await fixture()
    crowd(sharer, 5).forEach((person, index) => { person.live(600000, 400, [200, 300]); person.live(1200000, index ? 400 : 800, [500, 100]); person.live(3 * HOUR, 100, [100, 100]) })
    const data = await compute()
    expect(data.live).toEqual({ sharersLastHour: 5, loadLastHour: { cpuMean: 440, cpuP95: 820, dspMean: 400, dspP95: 520 } })
    // Ten 30-second readings each, ten reports: 100 readings, 50 minutes.
    expect(data.hourly.at(-1)).toEqual({ start: '2026-11-30T12:00:00Z', sharers: 5, hours: 0.8, cpuMean: 440, cpuP95: 820, dspMean: 400, dspP95: 520 })
    expect(data.hourly.at(-4)).toMatchObject({ start: '2026-11-30T09:00:00Z', sharers: 5, cpuMean: 100 })
    expect(data.hourly.at(-2)).toMatchObject({ sharers: null, hours: null })
  })

  it('names bases by published version, pools unknown ones as other and counts syncs', async () => {
    const { sharer, compute, db } = await fixture()
    const current = crowd(sharer, 5)
    current.forEach((person, index) => {
      person.event({ event: 'connected', phase: 'ready', base: older.identities[index] }, 3 * 86400000) // every layout of one version pools
      person.event({ event: 'sync_started', phase: 'ready', base: older.identities[index] }, 3 * 86400000)
      person.event({ event: index ? 'kept' : 'sync_failed', phase: 'ready', base: older.identities[index] }, 3 * 86400000)
      person.event({ event: 'connected', phase: 'ready', base: published.identities[0] }, HOUR)
    })
    const developers = crowd(sharer, 3, 'dev')
    developers.forEach((person, index) => person.event({ event: 'connected', phase: 'ready', base: index ? unknownBase : 'e'.repeat(64) }, HOUR))
    db.prepare("INSERT INTO octatrack_beta_daily(day,event,count) VALUES('2026-11-30','usb_sync_started',4),('2026-11-30','usb_sync_kept',3),('2026-11-29','usb_sync_failed',2),('2026-11-29','usb_sync_undone',1),('2026-10-01','usb_sync_kept',9)").run()
    let data = await compute()
    // Five run the published base now and three a development build: 8 sharers minus 5 would name those three, so
    // the published base's count stays hidden until the rest is five too.
    expect(data.totals.sharers).toBe(8)
    expect(data.bases).toEqual([
      { version: older.version, label: 'Base ' + older.version, sharers: null, hours: null, problemsPer100h: null, syncs: { started: 5, kept: 4, failed: 1 } },
    ])
    expect(data.syncs.at(-1)).toEqual({ day: '2026-11-30', started: 4, kept: 3, failed: 0, undone: 0 })
    expect(data.syncs.at(-2)).toEqual({ day: '2026-11-29', started: 0, kept: 0, failed: 2, undone: 1 })
    expect(data.syncs.reduce((sum, day) => sum + day.kept, 0)).toBe(3)
    crowd(sharer, 2, 'more').forEach(person => person.event({ event: 'connected', phase: 'ready', base: unknownBase }, HOUR))
    data = await compute()
    expect(data.bases).toEqual([
      { version: published.version, label: 'Base ' + published.version, sharers: 5, hours: null, problemsPer100h: null, syncs: null },
      { version: older.version, label: 'Base ' + older.version, sharers: null, hours: null, problemsPer100h: null, syncs: { started: 5, kept: 4, failed: 1 } },
      { version: 'other', label: 'Older or development bases', sharers: 5, hours: null, problemsPer100h: null, syncs: null },
    ])
  })

  it('serves the stored aggregate to anyone without a session, cacheable and free of identifiers', async () => {
    const now = new Date(), server = await fixture(now)
    crowd(server.sharer, 5).forEach(person => { person.log(HOUR, [window(1)], [incident(2, 'hot')], unknownBase); person.live(600000, 400, [200, 300], 10, unknownBase) })
    const response = await server.call('/stability')
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=30')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(response.headers.get('Content-Type')).toContain('application/json')
    const text = await response.text(), data = JSON.parse(text) as PublicStability
    expect(data.totals.sharers).toBe(5)
    expect(data.bases.map(base => base.version)).toEqual(['other'])
    const cached = (server.db.prepare("SELECT body FROM shared_read_cache WHERE key='stability'").get() as { body: string }).body
    expect(cached).toBe(text)
    for (const body of [text, cached]) {
      expect(body).not.toMatch(/user_|guest|p[0-9]|@example|e[0-9]/)
      expect(body).not.toContain(unknownBase.slice(0, 8))
      expect(body).not.toMatch(/[0-9a-f]{16}/)
    }
    // The stored answer stands for 15 minutes; a newer sharer shows at the next cron.
    crowd(server.sharer, 1, 'late').forEach(person => person.log(HOUR, [window(1)], [], unknownBase))
    expect(JSON.parse(await readStability(server.env.DB!, now.getTime() + 60000)).totals.sharers).toBe(5)
    expect(JSON.parse(await readStability(server.env.DB!, now.getTime() + 16 * 60000)).totals.sharers).toBe(6)
    // That GET stored its answer 16 minutes ahead; set it back so the cron's answer (now) is the newer one.
    server.db.prepare("UPDATE shared_read_cache SET computed_at=? WHERE key='stability'").run(now.getTime() - 1000)
    const jobs: Promise<unknown>[] = []
    crowd(server.sharer, 1, 'cron').forEach(person => person.log(HOUR, [window(1)], [], unknownBase))
    worker.scheduled({ cron: '*/5 * * * *' }, server.env, { waitUntil: job => { jobs.push(job) } })
    await Promise.all(jobs)
    expect(JSON.parse(await (await server.call('/stability')).text()).totals.sharers).toBe(7)
  })
  it('never lets a total minus the shown days recover a hidden day', async () => {
    const { sharer, compute } = await fixture()
    crowd(sharer, 5, 'today').forEach(person => person.log(HOUR, [window(1)]))
    sharer('guest-alone').log(10 * 86400000, [window(1), window(2)], [incident(3, 'crash')])
    const data = await compute()
    expect(data.daily.find(bucket => bucket.start === '2026-11-20')).toMatchObject({ sharers: null, hours: null, problems: null })
    const shownSamples = data.daily.reduce((total, bucket) => total + (bucket.hours ?? 0), 0)
    expect(data.totals.hours).toBe(Math.round(shownSamples * 10) / 10)
    for (const kind of STABILITY_PROBLEMS) expect(data.totals.problems![kind]).toBe(data.daily.reduce((total, bucket) => total + (bucket.problems?.[kind] ?? 0), 0))
    expect(data.totals).toMatchObject({ sharers: 6, hours: 0.4, problems: { crash: 0 }, problemsPer100h: 0 })
    // The base row holds the shown days only, so it cannot be subtracted from the totals either.
    expect(data.bases).toEqual([{ version: published.version, label: 'Base ' + published.version, sharers: 6, hours: 0.4, problemsPer100h: 0, syncs: null }])
  })

  it('publishes no hourly problems or dropouts that a day could be subtracted from', async () => {
    const { sharer, compute } = await fixture()
    crowd(sharer, 5, 'busy').forEach(person => person.log(HOUR, [window(1, { frameGap: 400 })]))
    sharer('guest-alone').log(9 * HOUR, [window(1, { frameGap: 900 })], [incident(2, 'stall')])
    const data = await compute()
    expect(today(data)).toMatchObject({ sharers: 6, problems: { stall: 1 } })
    for (const bucket of data.hourly) { expect(bucket).not.toHaveProperty('problems'); expect(bucket).not.toHaveProperty('dropoutShare') }
  })

  it('hides a base figure while fewer than five sharers would be left outside the shown bases', async () => {
    const { sharer, compute } = await fixture()
    crowd(sharer, 5).forEach(person => person.log(HOUR, [window(1)]))
    const developer = 'f'.repeat(64)
    sharer('guest-dev').log(HOUR, [window(1), window(2), window(3), window(4)], [incident(5, 'freeze'), incident(6, 'freeze')], developer)
    let data = await compute()
    expect(data.totals).toMatchObject({ sharers: 6, hours: 0.8, problems: { freeze: 2 } })
    // 0.8 hours and two freezes minus the published base's figures would be the one developer's.
    expect(data.bases).toEqual([])
    crowd(sharer, 4, 'dev').forEach(person => person.log(HOUR, [window(1)], [], developer))
    data = await compute()
    expect(data.bases).toEqual([
      { version: published.version, label: 'Base ' + published.version, sharers: 5, hours: 0.4, problemsPer100h: 0, syncs: null },
      { version: 'other', label: 'Older or development bases', sharers: 5, hours: 0.7, problemsPer100h: 300, syncs: null },
    ])
    expect(data.totals).toMatchObject({ sharers: 10, hours: 1.1 })
  })

  it('leaves out the partial 31st day the reports still reach into, also when a record is uploaded again', async () => {
    const { sharer, compute } = await fixture()
    const people = crowd(sharer, 5)
    people.forEach(person => person.log(29 * 86400000 + 13 * HOUR, [window(1)], [incident(2, 'hot')]))
    let data = await compute()
    expect(data.from).toBe('2026-11-01')
    expect(data.totals).toEqual({ sharers: null, hours: null, problems: null, problemsPer100h: null })
    expect(data.bases).toEqual([])
    people.forEach(person => person.log(HOUR, [window(1)], [incident(2, 'hot')]))
    data = await compute()
    // The same records, first received before the first shown day, are not placed again today.
    expect(today(data)).toMatchObject({ sharers: null, hours: null, problems: null })
    expect(data.totals).toMatchObject({ sharers: 5, hours: null, problems: null })
  })

  it('keeps the newest stored answer when an older computation finishes last', async () => {
    const { db, env } = await fixture()
    await refreshStability(env.DB!, NOW.getTime())
    await refreshStability(env.DB!, NOW.getTime() - 60000)
    expect((db.prepare("SELECT computed_at FROM shared_read_cache WHERE key='stability'").get() as { computed_at: number }).computed_at).toBe(NOW.getTime())
  })
})
