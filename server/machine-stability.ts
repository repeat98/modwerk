// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Database, Env, Statement } from './platform'
import { digest } from './security'
import { DAY, HOUR, STABILITY_HOURS_PER_RUN, STABILITY_ATTEMPTS, SETTLE_MS, dayOf, hourOf, iso, reportParams, stabilityReports, stabilitySharers } from './stability-source'
import { DIAGNOSTIC_LOG_MACHINES, DT2_STATUS_VERSION, type DiagnosticLogMachine, type OctatrackDiagnostic } from '../src/community/octatrack-diagnostics-contract'
import { STABILITY_DAYS, STABILITY_MIN_SHARERS, type MachineDay, type MachineStability } from '../src/community/stability-contract'

// Rytm MKII, Model:Cycles and Digitakt II logs live in RAM. Each starts again at boot=1.
// Their set CRCs are not Octatrack BASE records. Each completed window is five minutes,
// even on DT2 where samples counts UI ticks and the offline meters are placeholders.
const DT2 = 'digitakt-ii'
const BLOCKS_PER_SECOND = 48000 / 32
const REPORTS = stabilityReports(`json_extract(e.data_json,'$.machine') IS NOT NULL AND (
  json_extract(e.data_json,'$.event')='device_log' OR
  (json_extract(e.data_json,'$.event')='dt2_status' AND e.consent_version='${DT2_STATUS_VERSION}' AND c.version='${DT2_STATUS_VERSION}'))`)

type Stream = 'log' | 'timing' | 'readings'
type Sums = { n: number; freezes: number; slow: number; cpu: number; dsp: number; hot: number }
type Bucket = { machine: DiagnosticLogMachine; stream: Stream; sums: string }
type Pending = Bucket & { sharer: string; member: number }
const empty = (): Sums => ({ n: 0, freezes: 0, slow: 0, cpu: 0, dsp: 0, hot: 0 })
function add(into: Sums, part: Partial<Sums>) {
  for (const key of Object.keys(part) as (keyof Sums)[]) into[key] += part[key] ?? 0
}

type Entry = { machine: DiagnosticLogMachine; sharer: string; member: number; stream: Stream; part: Partial<Sums> }
type RecordGroup = { key: string; entries: Entry[] }

/** A record can come back in a differently grouped upload. Never persist its contents.
 * Include the set and measured fields so a new boot at the same sequence can count.
 * Identical records from indistinguishable starts count once, as in diagnostics:pull. */
async function records(data: OctatrackDiagnostic, sharer: string, member: number): Promise<RecordGroup[]> {
  const { machine, set, log, dt2 } = data
  if (!machine || !DIAGNOSTIC_LOG_MACHINES.includes(machine)) return []
  const group = async (id: unknown[], stream: Stream, part: Partial<Sums>, timing?: number) => {
    const key = await digest(JSON.stringify([sharer, machine, set?.crc, set?.bytes, ...id]))
    const entries: Entry[] = [{ machine, sharer, member, stream, part }]
    if (timing !== undefined) entries.push({ machine, sharer, member, stream: 'timing', part: { n: 1, slow: Number(timing >= BLOCKS_PER_SECOND) } })
    return { key, entries }
  }
  if (data.event === 'dt2_status') {
    // A disconnect or a missed reply reuses an older sample. Only complete, fresh pairs
    // enter this separate series. They never add device hours or imply a crash.
    if (machine !== DT2 || !dt2 || dt2.ageSeconds !== 0 || !dt2.cpu || dt2.dsp?.measured !== 750 || dt2.dsp.mean === undefined
      || ['missing', 'disconnected', 'before-reset', 'meter-stalled'].includes(dt2.signal)) return []
    return [await group(['status', data.id], 'readings', { n: 1, cpu: dt2.cpu.mean, dsp: dt2.dsp.mean })]
  }
  if (!log) return []
  const loads = log.loads.filter(r => r.samples > 0).map(r =>
    group(['load', r.boot, r.seq, r.minute, r.samples, r.cpu, r.tickGap, r.frameGap, r.playing], 'log',
      { n: 1, cpu: machine === DT2 ? 0 : r.cpu[0] }, r.tickGap))
  const incidents = log.incidents.filter(r => r.kind === 'freeze' || (r.kind === 'hot' && machine !== DT2)).map(r =>
    group([r.kind, r.boot, r.seq, r.second, r.a], 'log', r.kind === 'freeze' ? { freezes: 1 } : { hot: 1 }))
  return Promise.all([...loads, ...incidents])
}

// Bound JSON inputs to D1. A page may contain many more records than reports.
function chunks<T>(items: T[], size = 250) {
  const groups: T[][] = []
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size))
  return groups
}

async function processHour(db: Database, secret: string, start: number, now: number, skip: boolean) {
  const day = dayOf(start), hour = hourOf(start), close = dayOf(start + HOUR) !== day
  // The unique marker and all changes commit together. A concurrent worker that
  // already committed this hour causes the INSERT to fail and rolls this batch back.
  const statements: Statement[] = [
    db.prepare('DELETE FROM stability_machine_hours WHERE hour=? AND done_at IS NULL').bind(hour),
    db.prepare('INSERT INTO stability_machine_hours(hour,attempts,done_at) VALUES(?,0,?)').bind(hour, iso(now)),
    db.prepare('DELETE FROM stability_machine_work WHERE day<?').bind(day),
  ]
  const pending = (await db.prepare('SELECT * FROM stability_machine_work WHERE day=?').bind(day).all<Pending>()).results
  const reports = skip ? [] : (await db.prepare(`WITH ${REPORTS} SELECT who,d FROM r`)
    .bind(...reportParams(start, start + HOUR, now)).all<{ who: string; d: string }>()).results
  if (!reports.length && !pending.length) return db.batch(statements)

  const people = await stabilitySharers(db, secret, Date.parse(day + 'T00:00:00Z'), start + HOUR, now)
  const byWho = new Map(people.map(person => [person.who, person]))
  const eligible = new Map(people.map(person => [person.sharer, person.version]))
  const groups = new Map<string, Entry[]>()
  for (const row of reports) {
    const person = byWho.get(row.who)
    if (!person) continue
    for (const group of await records(JSON.parse(row.d), person.sharer, Number(row.who.startsWith('m:'))))
      groups.set(group.key, group.entries)
  }
  for (const keys of chunks([...groups.keys()])) {
    const seen = await db.prepare('SELECT digest FROM stability_machine_seen WHERE digest IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).all<{ digest: string }>()
    for (const { digest } of seen.results) groups.delete(digest)
  }
  for (const keys of chunks([...groups.keys()]))
    statements.push(db.prepare('INSERT INTO stability_machine_seen(digest,day) SELECT value,? FROM json_each(?)').bind(day, JSON.stringify(keys)))

  // Apply the five-member rule independently to each machine AND stream. A log
  // without timing cannot unlock gaps, nor can offline hours unlock live meters.
  const waiting = new Map<string, Map<string, Entry & { part: Sums }>>()
  function collect(entry: Entry) {
    const key = entry.machine + '/' + entry.stream
    let bucket = waiting.get(key)
    if (!bucket) waiting.set(key, bucket = new Map())
    const prior = bucket.get(entry.sharer)
    if (prior) add(prior.part, entry.part)
    else bucket.set(entry.sharer, { ...entry, part: { ...empty(), ...entry.part } })
  }
  for (const row of pending) {
    if (!eligible.has(row.sharer) || (row.stream === 'readings' && eligible.get(row.sharer) !== DT2_STATUS_VERSION)) continue
    collect({ ...row, part: JSON.parse(row.sums) })
  }
  for (const entries of groups.values()) for (const entry of entries) collect(entry)
  const published = (await db.prepare('SELECT machine,stream,sums FROM stability_machine_days WHERE day=?').bind(day).all<Bucket>()).results
  const keep: unknown[][] = []
  statements.push(db.prepare('DELETE FROM stability_machine_work WHERE day=?').bind(day))
  for (const bucket of waiting.values()) {
    const rows = [...bucket.values()], { machine, stream } = rows[0]
    if (rows.filter(r => r.member && r.part.n).length < STABILITY_MIN_SHARERS) {
      if (!close) for (const r of rows) keep.push([machine, stream, r.sharer, r.member, r.part])
      continue
    }
    const previous = published.find(r => r.machine === machine && r.stream === stream)
    const sums: Sums = previous ? JSON.parse(previous.sums) : empty()
    for (const row of rows) add(sums, row.part)
    statements.push(db.prepare(`INSERT INTO stability_machine_days(machine,day,stream,sums) VALUES(?,?,?,?)
      ON CONFLICT(machine,day,stream) DO UPDATE SET sums=excluded.sums`).bind(machine, day, stream, JSON.stringify(sums)))
  }
  for (const rows of chunks(keep)) statements.push(db.prepare(`INSERT INTO stability_machine_work(day,machine,stream,sharer,member,sums)
    SELECT ?,value->>0,value->>1,value->>2,value->>3,value->>4 FROM json_each(?)`).bind(day, JSON.stringify(rows)))
  return db.batch(statements)
}

/** A separate cursor lets the new streams backfill without touching frozen Octatrack days. */
export async function runMachineStability(env: Env, now = Date.now()) {
  const db = env.DB!, secret = env.ADMIN_KEY_SHA256?.trim().toLowerCase() ?? ''
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Missing Stability digest key.')
  const last = await db.prepare('SELECT MAX(hour) AS hour FROM stability_machine_hours WHERE done_at IS NOT NULL').first<{ hour: string | null }>()
  const first = Date.parse(dayOf(now - (STABILITY_DAYS - 1) * DAY) + 'T00:00:00Z')
  let next = Math.max(last?.hour ? Date.parse(last.hour + ':00:00Z') + HOUR : first, first), done = 0
  for (; done < STABILITY_HOURS_PER_RUN && next + HOUR + SETTLE_MS <= now; done++, next += HOUR) {
    const hour = hourOf(next)
    const attempt = await db.prepare(`INSERT INTO stability_machine_hours(hour,attempts) VALUES(?,1)
      ON CONFLICT(hour) DO UPDATE SET attempts=attempts+1 WHERE done_at IS NULL RETURNING attempts`).bind(hour).first<{ attempts: number }>()
    if (!attempt) break
    const skip = attempt.attempts > STABILITY_ATTEMPTS
    if (skip) console.error('Skipping a failed machine stability hour', hour)
    await processHour(db, secret, next, now, skip)
  }
  return done
}

/** One bounded snapshot read. No report lookup, member count, account or device identity reaches a viewer. */
export async function machineStability(db: Database, machine: DiagnosticLogMachine, now: number): Promise<MachineStability> {
  const from = dayOf(now - (STABILITY_DAYS - 1) * DAY), to = dayOf(now)
  const rows = (await db.prepare(`SELECT last.hour,d.day,d.stream,d.sums FROM
    (SELECT MAX(hour) AS hour FROM stability_machine_hours WHERE done_at IS NOT NULL) last
    LEFT JOIN stability_machine_days d ON d.machine=? AND d.day BETWEEN ? AND ?`)
    .bind(machine, from, to).all<Bucket & { day: string; hour: string | null }>()).results
  const last = rows[0]?.hour, through = last ? iso(Date.parse(last + ':00:00Z') + HOUR) : null
  const daily: MachineDay[] = Array.from({ length: STABILITY_DAYS }, (_, index) => {
    const start = dayOf(now - (STABILITY_DAYS - 1 - index) * DAY)
    return { start, closed: !!through && start < through.slice(0, 10), log: null, timing: null, readings: null }
  })
  for (const row of rows) {
    const day = daily.find(d => d.start === row.day)
    if (!day) continue
    const s: Sums = JSON.parse(row.sums), mean = (sum: number) => Math.round(sum / s.n)
    if (row.stream === 'log') day.log = { windows: s.n, freezes: s.freezes, cpuMean: machine === DT2 ? null : mean(s.cpu), hot: machine === DT2 ? null : s.hot }
    if (row.stream === 'timing') day.timing = { windows: s.n, slow: s.slow }
    if (row.stream === 'readings') day.readings = { count: s.n, cpuMean: mean(s.cpu), dspMean: mean(s.dsp) }
  }
  return { machine, generatedAt: iso(now), through, minSharers: STABILITY_MIN_SHARERS, from, to, daily }
}
