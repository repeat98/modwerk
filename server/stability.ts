// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Database } from './platform'
import baseVersions from '../sdk/machines/octatrack/base-versions.json'
import { DIAGNOSTIC_CONSENT_DAYS, DIAGNOSTIC_RETENTION_DAYS } from '../src/community/octatrack-diagnostics-contract'
import {
  STABILITY_DAYS, STABILITY_DROPOUT_GAP_US, STABILITY_HOURS, STABILITY_LOAD_BIN, STABILITY_MIN_SHARERS, STABILITY_PROBLEMS, STABILITY_STALE_MINUTES,
  type PublicStability, type StabilityBase, type StabilityBucket, type StabilityHour, type StabilityLoad, type StabilityProblems, type StabilitySyncDay,
} from '../src/community/stability-contract'

const BINS = Math.ceil(1000 / STABILITY_LOAD_BIN)
/** A unit log window counts its meters twice a second; the site reads the live meters every 30 s. */
const LOG_SAMPLES_PER_HOUR = 7200, LIVE_READINGS_PER_HOUR = 120
/** Every published base identity and its version, as one bound parameter (D1 refuses more than 100), so SQL pools
 * identities before it counts distinct sharers: counting per identity and adding them up in JS could count one person
 * twice and pass the threshold with fewer than five. Any other identity is `other`. */
const VERSIONS = JSON.stringify(baseVersions.bases.flatMap(base => base.identities.map(identity => [identity, base.version])))
const VERSION_ORDER = baseVersions.bases.map(base => base.version)
const PROBLEM_LIST = STABILITY_PROBLEMS.map(kind => `'${kind}'`).join(',')
const SYNC_COLUMNS: Record<string, keyof Omit<StabilitySyncDay, 'day'>> = { usb_sync_started: 'started', usb_sync_kept: 'kept', usb_sync_undone: 'undone', usb_sync_failed: 'failed' }

/** Shared reports under exactly the admin readers' conditions (admin-octatrack.ts, octatrack-diagnostics.ts): at most
 * 30 days old, consent on and given in the last 90 days, members verified and not suspended. `who` ('m:' or 'g:' and
 * the stored key) only tells sharers apart inside SQL; no statement here returns it. Six parameters. */
const reports = (events = '') => `r AS (SELECT 'm:'||e.user_id AS who,e.created_at AS at,e.data_json AS d FROM octatrack_diagnostic_events e JOIN users u ON u.id=e.user_id JOIN octatrack_diagnostic_consent c ON c.user_id=e.user_id
    WHERE e.created_at>=? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND u.suspended=0 AND u.email_verified=1${events}
  UNION ALL SELECT 'g:'||e.guest_id,e.created_at,e.data_json FROM octatrack_guest_diagnostic_events e JOIN octatrack_guest_diagnostic_consent c ON c.guest_id=e.guest_id
    WHERE e.created_at>=? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=?${events})`
const versions = `versions(identity,version) AS (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?))`
/** A report's base as the page names it: its published version, `other`, or NULL when it named none. */
const version = (base: string) => `CASE WHEN ${base} IS NULL THEN NULL ELSE COALESCE((SELECT version FROM versions WHERE identity=${base}),'other') END`
const HOUR_FROM = '(SELECT hourFrom FROM p)', LAST_HOUR = '(SELECT lastHour FROM p)', FIRST_DAY = '(SELECT firstDay FROM p)'
const MIN = STABILITY_MIN_SHARERS

/** A load series of `source` grouped by `key`: one row with the sharers, the time (`n`, in samples or readings) and
 * the time-weighted sum (`a`) for the mean, then the histogram rows (`g#`, the bin in `sub`, its time in `n`) the
 * p95 is read from. */
const series = (g: string, source: string, key: string, value: string, where = '1') => `
  SELECT '${g}' AS g,${key} AS k,NULL AS sub,COUNT(DISTINCT who) AS s,SUM(w) AS n,SUM(${value}*w) AS a,NULL AS b FROM ${source} WHERE ${value} IS NOT NULL AND w>0 AND ${where} GROUP BY 2
  UNION ALL SELECT '${g}#',${key},MIN(MAX(CAST(${value} AS INTEGER),0)/${STABILITY_LOAD_BIN},${BINS - 1}),NULL,SUM(w),NULL,NULL FROM ${source} WHERE ${value} IS NOT NULL AND w>0 AND ${where} GROUP BY 2,3`
/** The distinct sharers behind a bucket, and with `time` the samples or readings they logged. */
const sharers = (g: string, source: string, key: string, where = '1', time = false) => `
  SELECT '${g}',${key},NULL,COUNT(DISTINCT who),${time ? 'SUM(w)' : 'NULL'},NULL,NULL FROM ${source} WHERE ${where} GROUP BY 2`
const problems = (g: string, key: string, where = '1') => `
  SELECT '${g}',${key},kind,NULL,COUNT(*),NULL,NULL FROM I WHERE kind IN (${PROBLEM_LIST}) AND ${where} GROUP BY 2,3`
const dropouts = (g: string, key: string, where = '1') => `
  SELECT '${g}',${key},NULL,COUNT(DISTINCT who),COUNT(*),SUM(gap>${STABILITY_DROPOUT_GAP_US}),NULL FROM L WHERE gap IS NOT NULL AND ${where} GROUP BY 2`

/** Grouped rows only, never a report: g the figure, k its bucket (day, hour, 'last', 'all' or a version), sub a bin
 * or a problem kind, s the distinct sharers behind it, n/a/b its sums.
 *
 * Nothing published may be subtracted from another published figure to recover a hidden one. So the 30-day figures
 * (totals in JS, bases here) add up only the days whose daily bucket is shown (`hdays` for hours, `pdays` for
 * problems), the hourly buckets carry only the live readings no daily bucket holds, and `rh`/`rp` count the sharers
 * whose hours or problems no shown base holds, for the complementary suppression in computeStability. */
const OBSERVED = `WITH ${reports(" AND json_extract(e.data_json,'$.event') IN ('device_log','load')")},
${versions},
p(hourFrom,lastHour,firstDay) AS (SELECT ?,?,?),
/* A log is uploaded again at later connections until it fills: a unit's boot and sequence number identify a record,
   and each is placed at the time the site first received it (the bare columns come from that MIN(at) row). */
loads AS (SELECT r.who AS who,MIN(r.at) AS at,json_extract(r.d,'$.base') AS base,l.value AS v FROM r,json_each(r.d,'$.log.loads') l
  WHERE json_extract(r.d,'$.event')='device_log' GROUP BY r.who,json_extract(l.value,'$.boot'),json_extract(l.value,'$.seq')),
incidents AS (SELECT r.who AS who,MIN(r.at) AS at,json_extract(r.d,'$.base') AS base,json_extract(i.value,'$.kind') AS kind FROM r,json_each(r.d,'$.log.incidents') i
  WHERE json_extract(r.d,'$.event')='device_log' GROUP BY r.who,json_extract(i.value,'$.boot'),json_extract(i.value,'$.seq')),
/* Log windows: [mean, peak] per mille, weighted by their half-second samples. DSP is the busier core: the higher of
   the two cores' window means (tracks 1-4 run on core 1, 5-8 on core 0). */
L AS (SELECT who,at,substr(at,1,10) AS day,substr(at,1,13) AS hour,${version('base')} AS version,MAX(json_extract(v,'$.samples'),0) AS w,
  MIN(json_extract(v,'$.cpu[0]'),1000) AS cpu,MIN(MAX(json_extract(v,'$.dsp1to4[0]'),json_extract(v,'$.dsp5to8[0]')),1000) AS dsp,json_extract(v,'$.frameGap') AS gap FROM loads
  WHERE at>=${FIRST_DAY}),
I AS (SELECT who,at,substr(at,1,10) AS day,substr(at,1,13) AS hour,${version('base')} AS version,kind FROM incidents WHERE at>=${FIRST_DAY}),
/* Everyone whose log stands behind a bucket's problem count, problems or not. */
A AS (SELECT who,at,day,hour,version FROM L UNION ALL SELECT who,at,day,hour,version FROM I),
/* The days whose hours (the dc group) and problems (the dx group) are shown, and the records behind them. */
hdays AS (SELECT day FROM L WHERE cpu IS NOT NULL AND w>0 GROUP BY day HAVING COUNT(DISTINCT who)>=${MIN}),
pdays AS (SELECT day FROM A GROUP BY day HAVING COUNT(DISTINCT who)>=${MIN}),
LH AS (SELECT who,version,w FROM L WHERE cpu IS NOT NULL AND w>0 AND day IN (SELECT day FROM hdays)),
AP AS (SELECT who,version FROM A WHERE day IN (SELECT day FROM pdays)),
/* The bases whose hours, and whose problems per 100 hours (which need the hours), pass the threshold. */
vh AS (SELECT version FROM LH WHERE version IS NOT NULL GROUP BY version HAVING COUNT(DISTINCT who)>=${MIN}),
vp AS (SELECT version FROM AP WHERE version IN (SELECT version FROM vh) GROUP BY version HAVING COUNT(DISTINCT who)>=${MIN}),
/* Live readings (a 'load' report every ten 30-second readings), weighted by their readings; a core missing from one
   leaves the other. */
V AS (SELECT who,at,substr(at,1,13) AS hour,MAX(json_extract(d,'$.live.samples'),0) AS w,MIN(json_extract(d,'$.live.cpu[0]'),1000) AS cpu,
  MIN(MAX(COALESCE(json_extract(d,'$.live.dsp1to4[0]'),json_extract(d,'$.live.dsp5to8[0]')),COALESCE(json_extract(d,'$.live.dsp5to8[0]'),json_extract(d,'$.live.dsp1to4[0]'))),1000) AS dsp
  FROM r WHERE json_extract(d,'$.event')='load' AND at>=${HOUR_FROM})
${[
    series('dc', 'L', 'day', 'cpu'), series('dd', 'L', 'day', 'dsp'), dropouts('dg', 'day'), sharers('dx', 'A', 'day'), problems('dp', 'day'),
    series('hc', 'V', 'hour', 'cpu'), series('hd', 'V', 'hour', 'dsp'), sharers('hh', 'V', 'hour', 'w>0', true),
    series('lc', 'V', "'last'", 'cpu', `at>=${LAST_HOUR}`), series('ld', 'V', "'last'", 'dsp', `at>=${LAST_HOUR}`), sharers('ls', 'V', "'last'", `at>=${LAST_HOUR}`),
    sharers('bh', 'LH', 'version', 'version IS NOT NULL', true), sharers('bx', 'AP', 'version', 'version IS NOT NULL'),
    problems('bp', 'version', 'version IS NOT NULL AND day IN (SELECT day FROM pdays)'),
    sharers('rh', 'LH', "'all'", 'version IS NULL OR version NOT IN (SELECT version FROM vh)'), sharers('rp', 'AP', "'all'", 'version IS NULL OR version NOT IN (SELECT version FROM vp)'),
  ].map(part => part.trim()).join('\n  UNION ALL ')}`

/** Who shared anything, each sharer's latest base (SQLite takes the bare `base` from the MAX(at) row), and sharers'
 * syncs by the base they ran. */
const BASES = `WITH ${reports()},
${versions},
t AS (SELECT who,at,json_extract(d,'$.event') AS event,json_extract(d,'$.base') AS base FROM r WHERE at>=?),
latest AS (SELECT who,base,MAX(at) AS at FROM t WHERE base IS NOT NULL GROUP BY who)
SELECT 'ts' AS g,'all' AS k,NULL AS sub,COUNT(DISTINCT who) AS s,NULL AS n,NULL AS a,NULL AS b FROM t
UNION ALL SELECT 'bn',${version('base')},NULL,COUNT(*),NULL,NULL,NULL FROM latest GROUP BY 2
UNION ALL SELECT 'bs',${version('base')},NULL,COUNT(DISTINCT who),SUM(event='sync_started'),SUM(event='kept'),SUM(event='sync_failed') FROM t
  WHERE base IS NOT NULL AND event IN ('sync_started','kept','sync_failed') GROUP BY 2`

const PROBLEM_GROUPS = new Set(['dp', 'bp'])
interface Row { g: string; k: string; sub: string | number | null; s: number | null; n: number | null; a: number | null; b: number | null }

const shown = (row?: Row): row is Row & { s: number } => !!row && row.s !== null && row.s >= STABILITY_MIN_SHARERS
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places

/** Works the public aggregate out from the shared reports in three statements; see the contract for every field. */
export async function computeStability(db: Database, now = new Date()): Promise<PublicStability> {
  const iso = now.toISOString(), day = (days: number) => new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10)
  const kept = new Date(now.getTime() - DIAGNOSTIC_RETENTION_DAYS * 86400000).toISOString(), consented = new Date(now.getTime() - DIAGNOSTIC_CONSENT_DAYS * 86400000).toISOString()
  const window = [kept, consented, iso, kept, consented, iso]
  // Reports reach back 30 days, into a 31st partial day no bucket shows: every figure starts with the first shown day.
  const firstDay = day(STABILITY_DAYS - 1)
  const hourStart = Math.floor(now.getTime() / 3600000) * 3600000 - (STABILITY_HOURS - 1) * 3600000
  const [observed, bases, syncDays] = await Promise.all([
    db.prepare(OBSERVED).bind(...window, VERSIONS, new Date(hourStart).toISOString(), new Date(now.getTime() - 3600000).toISOString(), firstDay).all<Row>(),
    db.prepare(BASES).bind(...window, VERSIONS, firstDay).all<Row>(),
    db.prepare('SELECT day,event,count FROM octatrack_beta_daily WHERE day>=? AND day<=?').bind(day(STABILITY_DAYS - 1), day(0)).all<{ day: string; event: string; count: number }>(),
  ])
  const rows = new Map<string, Row>(), bins = new Map<string, number[]>(), kinds = new Map<string, StabilityProblems>()
  for (const row of [...observed.results, ...bases.results]) {
    const at = row.g + '|' + row.k
    if (row.g.endsWith('#')) { const list = bins.get(at) ?? Array<number>(BINS).fill(0); list[Number(row.sub)] += row.n ?? 0; bins.set(at, list) }
    else if (PROBLEM_GROUPS.has(row.g)) { const counts = kinds.get(at) ?? Object.fromEntries(STABILITY_PROBLEMS.map(kind => [kind, 0])) as StabilityProblems; counts[row.sub as keyof StabilityProblems] = row.n ?? 0; kinds.set(at, counts) }
    else rows.set(at, row)
  }
  const row = (g: string, k: string) => rows.get(g + '|' + k)
  const mean = (g: string, k: string) => { const r = row(g, k); return shown(r) && r.n ? Math.round((r.a ?? 0) / r.n) : null }
  const p95 = (g: string, k: string) => {
    const list = bins.get(g + '#|' + k)
    if (!shown(row(g, k)) || !list) return null
    const total = list.reduce((sum, value) => sum + value, 0)
    let seen = 0
    for (let bin = 0; bin < BINS; bin++) if ((seen += list[bin]) * 100 >= total * 95) return Math.min(1000, (bin + 1) * STABILITY_LOAD_BIN)
    return null
  }
  const load = (cpu: string, dsp: string, k: string): StabilityLoad => ({ cpuMean: mean(cpu, k), cpuP95: p95(cpu, k), dspMean: mean(dsp, k), dspP95: p95(dsp, k) })
  const count = (g: string, k: string) => { const r = row(g, k); return shown(r) ? r.s : null }
  const hours = (g: string, k: string, perHour: number) => { const r = row(g, k); return shown(r) ? round((r.n ?? 0) / perHour, 1) : null }
  const problems = (contributors: string, g: string, k: string) => shown(row(contributors, k)) ? kinds.get(g + '|' + k) ?? Object.fromEntries(STABILITY_PROBLEMS.map(kind => [kind, 0])) as StabilityProblems : null
  const dropoutShare = (g: string, k: string) => { const r = row(g, k); return shown(r) && r.n ? round((r.a ?? 0) / r.n, 4) : null }
  const per100h = (contributors: string, problemGroup: string, hoursGroup: string, k: string) => {
    const found = problems(contributors, problemGroup, k), logged = row(hoursGroup, k)
    if (!found || !shown(logged) || !logged.n) return null
    return round(Object.values(found).reduce((sum, value) => sum + value, 0) / (logged.n / LOG_SAMPLES_PER_HOUR) * 100, 2)
  }

  const daily: StabilityBucket[] = Array.from({ length: STABILITY_DAYS }, (_, index) => {
    const k = day(STABILITY_DAYS - 1 - index)
    return { start: k, sharers: count('dx', k), hours: hours('dc', k, LOG_SAMPLES_PER_HOUR), problems: problems('dx', 'dp', k), ...load('dc', 'dd', k), dropoutShare: dropoutShare('dg', k) }
  })
  const hourly: StabilityHour[] = Array.from({ length: STABILITY_HOURS }, (_, index) => {
    const k = new Date(hourStart + index * 3600000).toISOString().slice(0, 13)
    return { start: k + ':00:00Z', sharers: count('hh', k), hours: hours('hh', k, LIVE_READINGS_PER_HOUR), ...load('hc', 'hd', k) }
  })
  // The totals add up the shown daily buckets and nothing else, so subtracting the days from them leaves nothing.
  let samples = 0, logged = false, found: StabilityProblems | null = null
  for (const bucket of daily) {
    if (bucket.hours !== null) { samples += row('dc', bucket.start)?.n ?? 0; logged = true }
    if (bucket.problems) { found ??= Object.fromEntries(STABILITY_PROBLEMS.map(kind => [kind, 0])) as StabilityProblems; for (const kind of STABILITY_PROBLEMS) found[kind] += bucket.problems[kind] }
  }
  const foundCount = found ? Object.values(found).reduce((total, value) => total + value, 0) : 0
  const syncs: StabilitySyncDay[] = daily.map(bucket => ({ day: bucket.start, started: 0, kept: 0, failed: 0, undone: 0 }))
  const byDay = new Map(syncs.map(entry => [entry.day, entry]))
  for (const entry of syncDays.results) { const target = byDay.get(entry.day), column = SYNC_COLUMNS[entry.event]; if (target && column) target[column] = entry.count }

  // Complementary suppression: what the totals hold beyond the shown bases is the rest (development builds, hidden
  // bases, reports without a base). When 1 to 4 sharers make up that rest, the shown base with the fewest sharers
  // behind the figure is hidden too; it brings at least five of its own into the rest, so one step is enough.
  const named = new Set([...rows.values()].filter(entry => ['bn', 'bh', 'bx', 'bs'].includes(entry.g)).map(entry => entry.k))
  const passing = (g: string, among: Iterable<string> = named) => new Set([...among].filter(k => shown(row(g, k))))
  const complement = (kept: Set<string>, g: string, rest: number) => {
    if (rest <= 0 || rest >= MIN || !kept.size) return undefined
    const smallest = [...kept].sort((x, y) => (row(g, x)!.s ?? 0) - (row(g, y)!.s ?? 0) || (row(g, x)!.n ?? 0) - (row(g, y)!.n ?? 0) || x.localeCompare(y))[0]
    kept.delete(smallest)
    return smallest
  }
  const withHours = passing('bh'), hiddenHours = complement(withHours, 'bh', row('rh', 'all')?.s ?? 0)
  // `rp` counted the rest before that step; a base whose hours it hid loses its rate as well and joins it with 5 or more.
  const withRate = passing('bx', withHours)
  if (!(hiddenHours && shown(row('bx', hiddenHours)))) complement(withRate, 'bx', row('rp', 'all')?.s ?? 0)
  // Running it now: every sharer's latest base is one row, so the rest is the sharers minus the shown rows.
  const withSharers = passing('bn'), everyone = row('ts', 'all')?.s ?? 0
  complement(withSharers, 'bn', everyone - [...withSharers].reduce((total, k) => total + (row('bn', k)!.s ?? 0), 0))
  const baseRows: StabilityBase[] = [...named].map(k => {
    const synced = row('bs', k)
    return {
      version: k, label: k === 'other' ? 'Older or development bases' : 'Base ' + k,
      sharers: withSharers.has(k) ? count('bn', k) : null, hours: withHours.has(k) ? hours('bh', k, LOG_SAMPLES_PER_HOUR) : null,
      problemsPer100h: withRate.has(k) ? per100h('bx', 'bp', 'bh', k) : null,
      syncs: shown(synced) ? { started: synced.n ?? 0, kept: synced.a ?? 0, failed: synced.b ?? 0 } : null,
    }
  }).filter(base => base.sharers !== null || base.hours !== null || base.problemsPer100h !== null || base.syncs !== null)
    .sort((x, y) => (y.version === 'other' ? -1 : VERSION_ORDER.indexOf(y.version)) - (x.version === 'other' ? -1 : VERSION_ORDER.indexOf(x.version)))
  return {
    generatedAt: iso, minSharers: STABILITY_MIN_SHARERS, from: day(STABILITY_DAYS - 1), to: day(0),
    live: { sharersLastHour: count('ls', 'last'), loadLastHour: shown(row('ls', 'last')) ? load('lc', 'ld', 'last') : null },
    totals: { sharers: count('ts', 'all'), hours: logged ? round(samples / LOG_SAMPLES_PER_HOUR, 1) : null, problems: found,
      problemsPer100h: found && samples ? round(foundCount / (samples / LOG_SAMPLES_PER_HOUR) * 100, 2) : null },
    daily, hourly, syncs, bases: baseRows,
  }
}

/** Works the aggregate out and stores it for every reader (the five-minute cron, or a GET that found none fresh); a
 * slower computation that started earlier never overwrites a newer one. */
export async function refreshStability(db: Database, now = Date.now()): Promise<string> {
  const body = JSON.stringify(await computeStability(db, new Date(now)))
  await db.prepare("INSERT INTO shared_read_cache(key,body,computed_at) VALUES('stability',?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body,computed_at=excluded.computed_at WHERE excluded.computed_at>shared_read_cache.computed_at").bind(body, now).run()
  return body
}

/** The stored aggregate as JSON text; worked out here only when it is missing or older than STABILITY_STALE_MINUTES
 * (a fresh deploy, or a cron that failed). There is no way to ask for a fresh one. */
export async function readStability(db: Database, now = Date.now()): Promise<string> {
  const saved = await db.prepare("SELECT body FROM shared_read_cache WHERE key='stability' AND computed_at>?").bind(now - STABILITY_STALE_MINUTES * 60000).first<{ body: string }>()
  return saved ? saved.body : refreshStability(db, now)
}
