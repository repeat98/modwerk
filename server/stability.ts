// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Database, Env, Statement } from './platform'
import baseVersions from '../sdk/machines/octatrack/base-versions.json'
import authors from '../.github/module-authors.json'
import { CONFIRMED } from './recognition'
import { DIAGNOSTIC_CONSENT_DAYS } from '../src/community/octatrack-diagnostics-contract'
import {
  STABILITY_DAYS, STABILITY_DROPOUT_GAP_US, STABILITY_LOAD_BIN, STABILITY_MIN_SHARERS, STABILITY_PROBLEMS, STABILITY_WARNINGS,
  type PublicStability, type StabilityBase, type StabilityDay, type StabilityProblems, type StabilityWarnings,
} from '../src/community/stability-contract'

/* How the Stability figures are made (docs/STATISTICS.md, "Stability"), anonymous enough to be shown publicly later:
 *
 * 1. Every five minutes the cron processes the oldest finished UTC hour not yet processed, at most
 *    STABILITY_HOURS_PER_RUN of them, so a first run fills the 30 days gradually. Each reads only the shared reports
 *    stored in that hour (created_at is the server's time at storage, an indexed range) and adds per-sharer sums of
 *    their new log records to the hour's day in `stability_work`. Nothing ever reads 30 days of reports again.
 * 2. Re-uploads: a unit's log is sent again at later connections until it fills, and a record is identified by its
 *    sharer, boot and sequence number. `stability_seen` holds every counted record under an HMAC of the sharer keyed
 *    with a server secret (never the account or guest ID) for 31 days, and an hour counts only records not in it. Hours
 *    run in order, so a record counts in the hour the site first received it. Checking earlier uploads instead would
 *    read each sharer's whole history every hour, which is what overloaded D1; the table costs one row per record.
 *    A record counts under the base its own unit start ran (STARTS, `stability_boots`), not the one running at upload.
 * 3. Batches: the hour's sums stay unpublished until the day's unpublished sums come from at least five counting
 *    members (verified, not suspended, not developers, admins or module authors and maintainers) who logged time.
 *    Guests add data but never count towards the five. So two answers in a row always differ by five people or more.
 *    Waiting sums of anyone who no longer shares are deleted before each publish, so they never open a batch.
 * 4. When the day's last hour is processed the day closes: its figures, and its base cells that pass the threshold
 *    and the complement rule, are frozen in `stability_days`/`stability_cells`, and its working rows are deleted.
 *    Unpublished sums left then are dropped. A closed day is never recomputed; hourly cleanup keeps 30 days.
 * 5. The answer (GET /api/admin/stability) is built from those snapshot tables only and stored in shared_read_cache.
 *
 * Records from unit starts on a base that is not a published version (development builds), or whose base is unknown,
 * and members who develop count nowhere. */

const HOUR = 3600000, DAY = 86400000
/** Finished hours one cron run processes at most: a run reads at most this many hours of reports. */
export const STABILITY_HOURS_PER_RUN = 3
/** Runs that may fail on one hour before it is passed over. */
export const STABILITY_ATTEMPTS = 3
/** A finished hour waits this long, so a report stored with a time just inside it has landed. */
const SETTLE_MS = 2 * 60000
/** The stored answer is rebuilt from the snapshots (a few dozen rows) when older than this, for a new UTC day. */
const ANSWER_MINUTES = 30
const BINS = Math.ceil(1000 / STABILITY_LOAD_BIN)
/** A unit log window counts its meters twice a second. */
const SAMPLES_PER_HOUR = 7200
const MIN = STABILITY_MIN_SHARERS
const KINDS = [...STABILITY_PROBLEMS, ...STABILITY_WARNINGS]
/** Every published base identity and its version, one bound parameter (D1 refuses more than 100); the log's BASE
 * incidents match their first eight hex digits. Any other identity (a development build) counts nowhere. */
const VERSIONS = JSON.stringify(baseVersions.bases.flatMap(base => base.identities.map(identity => [identity, base.version])))
const VERSION_ORDER = baseVersions.bases.map(base => base.version)
/** GitHub accounts of registered module authors (.github/module-authors.json), as text like users.github_id. */
const AUTHORS = JSON.stringify(Object.values(authors.accounts).map(String))

/** A member who develops: the owner or a developer by role, an administrator, the same through the GitHub developer
 * identity they sign in with, a confirmed maintainer claim (server/member-roles.ts claimedDevelopers, which also earns
 * the developer role), or a registered module author. Their reports count nowhere. One parameter: AUTHORS. */
const DEVELOPS = `(u.role IN ('developer','owner') OR u.is_admin=1
    OR EXISTS(SELECT 1 FROM member_developers l JOIN users d ON d.id=l.developer_id WHERE l.member_id=u.id AND (d.role IN ('developer','owner') OR d.is_admin=1))
    OR EXISTS(SELECT 1 FROM module_maintainers m JOIN users d ON d.id=m.user_id WHERE ${CONFIRMED} AND (d.id=u.id OR EXISTS(SELECT 1 FROM member_developers l WHERE l.member_id=u.id AND l.developer_id=d.id)))
    OR EXISTS(SELECT 1 FROM json_each(?) a WHERE a.value=u.github_id OR EXISTS(SELECT 1 FROM auth_accounts g WHERE g.userId=u.id AND g.providerId='github' AND g.accountId=a.value) OR EXISTS(SELECT 1 FROM member_developers l JOIN users d ON d.id=l.developer_id WHERE l.member_id=u.id AND d.github_id=a.value)))`

/** Reports stored from `from` to `to` (an hour's, or the day's so far) under the admin readers' consent rules (consent on
 * and given within 90 days, members verified and not suspended), without developers. `who` ('m:' or 'g:' and the
 * stored key) never leaves SQL except to be digested (sharerKeys). Nine parameters: reportParams. */
const REPORTS = `r AS (SELECT 'm:'||e.user_id AS who,e.data_json AS d FROM octatrack_diagnostic_events e JOIN users u ON u.id=e.user_id JOIN octatrack_diagnostic_consent c ON c.user_id=e.user_id
    WHERE e.created_at>=? AND e.created_at<? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND u.suspended=0 AND u.email_verified=1
      AND json_extract(e.data_json,'$.event')='device_log' AND NOT ${DEVELOPS}
  UNION ALL SELECT 'g:'||e.guest_id,e.data_json FROM octatrack_guest_diagnostic_events e JOIN octatrack_guest_diagnostic_consent c ON c.guest_id=e.guest_id
    WHERE e.created_at>=? AND e.created_at<? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND json_extract(e.data_json,'$.event')='device_log')`

/** Everyone who still shares and stored a report in the window (the day so far), with the same rules as REPORTS but
 * read from the indexed times and the consent rows, never the reports' JSON. Nine parameters: reportParams. */
const SHARERS = `SELECT 'm:'||u.id AS who FROM users u JOIN octatrack_diagnostic_consent c ON c.user_id=u.id
    WHERE u.id IN (SELECT user_id FROM octatrack_diagnostic_events WHERE created_at>=? AND created_at<?) AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=?
      AND u.suspended=0 AND u.email_verified=1 AND NOT ${DEVELOPS}
  UNION ALL SELECT 'g:'||c.guest_id FROM octatrack_guest_diagnostic_consent c
    WHERE c.guest_id IN (SELECT guest_id FROM octatrack_guest_diagnostic_events WHERE created_at>=? AND created_at<?) AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=?`

/** Which base each unit start ran: the log's BASE incident, right after each START, holds the first four bytes of the
 * base's identity (diag.h). `starts` has the hour's, with the published version or NULL (a development build). A log
 * keeps earlier starts across a base change and is uploaded in separate load and incident reports, so a record is
 * credited to its own start's base: the hour's BASE incident, else the one stored in `stability_boots` from an earlier
 * hour. A record whose start's base is unknown or not published counts nowhere. Two parameters: VERSIONS, then ids. */
const STARTS = `versions(prefix,version) AS (SELECT DISTINCT substr(json_extract(value,'$[0]'),1,8),json_extract(value,'$[1]') FROM json_each(?)),
starts AS (SELECT r.who,json_extract(i.value,'$.boot') AS boot,(SELECT v.version FROM versions v WHERE v.prefix=printf('%08x',json_extract(i.value,'$.a'))) AS version
  FROM r,json_each(r.d,'$.log.incidents') i WHERE json_extract(i.value,'$.kind')='base' AND json_extract(i.value,'$.boot') IS NOT NULL GROUP BY r.who,boot),
ids(who,sharer) AS (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?))`

/** The hour's log records new to the site, once each (`fresh`), with the sharer's digest from `ids` (a JSON list of
 * [who, digest]) and their start's published version. Loads and incidents share a log's sequence numbers. */
const BOOT_VERSION = 'CASE WHEN s.who IS NULL THEN b.version ELSE s.version END'
const RECORDS = `${REPORTS},
${STARTS},
recs AS (SELECT r.who,json_extract(l.value,'$.boot') AS boot,json_extract(l.value,'$.seq') AS seq,'load' AS kind,l.value AS v FROM r,json_each(r.d,'$.log.loads') l
  UNION ALL SELECT r.who,json_extract(i.value,'$.boot'),json_extract(i.value,'$.seq'),json_extract(i.value,'$.kind'),NULL FROM r,json_each(r.d,'$.log.incidents') i
    WHERE json_extract(i.value,'$.kind') IN (${KINDS.map(kind => `'${kind}'`).join(',')})),
once AS (SELECT who,boot,seq,kind,v FROM recs WHERE boot IS NOT NULL AND seq IS NOT NULL GROUP BY who,boot,seq),
fresh AS (SELECT i.sharer,substr(o.who,1,2)='m:' AS member,o.boot,o.seq,${BOOT_VERSION} AS version,o.kind,
    MAX(COALESCE(json_extract(o.v,'$.samples'),0),0) AS w,
    MIN(MAX(CAST(COALESCE(json_extract(o.v,'$.cpu[0]'),0) AS INTEGER),0),1000) AS cpu,
    MIN(MAX(CAST(COALESCE(json_extract(o.v,'$.dsp1to4[0]'),0) AS INTEGER),CAST(COALESCE(json_extract(o.v,'$.dsp5to8[0]'),0) AS INTEGER),0),1000) AS dsp,
    json_extract(o.v,'$.frameGap') AS gap
  FROM once o JOIN ids i ON i.who=o.who LEFT JOIN starts s ON s.who=o.who AND s.boot=o.boot LEFT JOIN stability_boots b ON b.sharer=i.sharer AND b.boot=o.boot
  WHERE ${BOOT_VERSION} IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stability_seen n WHERE n.sharer=i.sharer AND n.boot=o.boot AND n.seq=o.seq))`

const iso = (ms: number) => new Date(ms).toISOString()
const dayOf = (ms: number) => iso(ms).slice(0, 10)
const hourOf = (ms: number) => iso(ms).slice(0, 13)
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places
const reportParams = (from: number, to: number, now: number) => {
  const window = [iso(from), iso(to), iso(now - DIAGNOSTIC_CONSENT_DAYS * DAY), iso(now)]
  return [...window, AUTHORS, ...window]
}

/** The sharer keys an hour's records are stored under: HMAC-SHA-256 of `who`, keyed with the backend secret the usage
 * counts use, cut to 128 bits. The same sharer gets the same key across hours, so a re-upload is recognised. */
async function sharerKeys(secret: string, whos: string[]) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return Promise.all(whos.map(async who => {
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('modwerk-stability-v1:' + who)))
    return [who, Array.from(mac.subarray(0, 16), byte => byte.toString(16).padStart(2, '0')).join('')]
  }))
}

/** Processes one finished hour, all or nothing: the hour's marker goes first, so a second run on the same hour fails
 * on it and changes nothing. The digests cover everyone who still shares and stored a report today (SHARERS): the
 * day's waiting sums of anyone else (they stopped sharing, deleted their account, were suspended or became a
 * developer) are deleted before the day's waiting hours are published, if they reach the threshold. */
async function processHour(db: Database, secret: string, start: number, now: number) {
  const params = [...reportParams(start, start + HOUR, now), VERSIONS], day = dayOf(start), hour = hourOf(start)
  const today = reportParams(Date.parse(day + 'T00:00:00Z'), start + HOUR, now)
  const whos = (await db.prepare(SHARERS).bind(...today).all<{ who: string }>()).results.map(row => row.who)
  const ids = JSON.stringify(await sharerKeys(secret, whos))
  const statements: Statement[] = [db.prepare('INSERT INTO stability_hours(hour,done_at) VALUES(?,?)').bind(hour, iso(now))]
  if (whos.length) statements.push(
    db.prepare(`WITH ${RECORDS} INSERT INTO stability_work(day,hour,sharer,member,version,samples,cpu,dsp,timed,dropouts,freeze,crash,stall,hot,shed)
      SELECT ?,?,sharer,MAX(member),version,SUM(CASE WHEN kind='load' THEN w ELSE 0 END),SUM(CASE WHEN kind='load' THEN cpu*w ELSE 0 END),SUM(CASE WHEN kind='load' THEN dsp*w ELSE 0 END),
        SUM(kind='load' AND gap IS NOT NULL),SUM(kind='load' AND gap IS NOT NULL AND gap>${STABILITY_DROPOUT_GAP_US}),${KINDS.map(kind => `SUM(kind='${kind}')`).join(',')}
      FROM fresh GROUP BY sharer,version`).bind(...params, ids, day, hour),
    db.prepare(`WITH ${RECORDS} INSERT INTO stability_work_bins(day,hour,sharer,metric,bin,samples)
      SELECT ?,?,sharer,'cpu',MIN(cpu/${STABILITY_LOAD_BIN},${BINS - 1}) AS bin,SUM(w) FROM fresh WHERE kind='load' AND w>0 GROUP BY sharer,bin
      UNION ALL SELECT ?,?,sharer,'dsp',MIN(dsp/${STABILITY_LOAD_BIN},${BINS - 1}) AS bin,SUM(w) FROM fresh WHERE kind='load' AND w>0 GROUP BY sharer,bin`).bind(...params, ids, day, hour, day, hour),
    db.prepare(`WITH ${RECORDS} INSERT OR IGNORE INTO stability_seen(sharer,boot,seq,day) SELECT sharer,boot,seq,? FROM fresh`).bind(...params, ids, day),
    // After the records, which read the starts stored before this hour (the hour's own come first anyway).
    db.prepare(`WITH ${REPORTS},${STARTS} INSERT INTO stability_boots(sharer,boot,version,day) SELECT i.sharer,s.boot,s.version,? FROM starts s JOIN ids i ON i.who=s.who WHERE true
      ON CONFLICT(sharer,boot) DO UPDATE SET version=excluded.version,day=excluded.day`).bind(...params, ids, day),
  )
  const stillSharing = "sharer IN (SELECT json_extract(value,'$[1]') FROM json_each(?))"
  statements.push(
    db.prepare(`DELETE FROM stability_work WHERE day=? AND published=0 AND NOT ${stillSharing}`).bind(day, ids),
    db.prepare(`DELETE FROM stability_work_bins WHERE day=? AND published=0 AND NOT ${stillSharing}`).bind(day, ids),
    db.prepare(`UPDATE stability_work SET published=1 WHERE day=? AND published=0
      AND (SELECT COUNT(DISTINCT sharer) FROM stability_work WHERE day=? AND published=0 AND member=1 AND samples>0)>=${MIN}`).bind(day, day),
    db.prepare('UPDATE stability_work_bins SET published=1 WHERE day=? AND published=0 AND NOT EXISTS(SELECT 1 FROM stability_work WHERE day=? AND published=0)').bind(day, day),
    db.prepare('DELETE FROM stability_attempts WHERE hour=?').bind(hour),
  )
  await db.batch(statements)
}

type Sums = { sharers: number; members: number; samples: number; cpu: number; dsp: number } & StabilityProblems & StabilityWarnings
const SUMS = `COUNT(DISTINCT sharer) AS sharers,COUNT(DISTINCT CASE WHEN member=1 AND samples>0 THEN sharer END) AS members,COALESCE(SUM(samples),0) AS samples,
  COALESCE(SUM(cpu),0) AS cpu,COALESCE(SUM(dsp),0) AS dsp,${KINDS.map(kind => `COALESCE(SUM(${kind}),0) AS ${kind}`).join(',')}`

/** The day's published batches as one snapshot row; on `close` also its dropouts and base cells, after which the day's
 * working rows go. A closed row is never written again. */
async function snapshotDay(db: Database, day: string, now: number, close: boolean) {
  const [sums, bins, dropouts] = await Promise.all([
    db.prepare(`SELECT ${SUMS} FROM stability_work WHERE day=? AND published=1`).bind(day).first<Sums>(),
    db.prepare('SELECT metric,bin,SUM(samples) AS n FROM stability_work_bins WHERE day=? AND published=1 GROUP BY metric,bin').bind(day).all<{ metric: 'cpu' | 'dsp'; bin: number; n: number }>(),
    // Each sharer's own share of windows with a dropout, then their mean: every sharer weighs the same.
    close ? db.prepare('SELECT COALESCE(SUM(m),0) AS members,AVG(1.0*d/t) AS share FROM (SELECT MAX(member*(samples>0)) AS m,SUM(timed) AS t,SUM(dropouts) AS d FROM stability_work WHERE day=? AND published=1 GROUP BY sharer HAVING SUM(timed)>0)')
      .bind(day).first<{ members: number; share: number | null }>() : null,
  ])
  const s = sums!
  if (!close && !s.sharers) return
  const p95 = (metric: 'cpu' | 'dsp') => {
    const list = Array<number>(BINS).fill(0)
    for (const row of bins.results) if (row.metric === metric) list[row.bin] += row.n
    const total = list.reduce((sum, value) => sum + value, 0)
    let seen = 0
    for (let bin = 0; bin < BINS && total; bin++) if ((seen += list[bin]) * 100 >= total * 95) return Math.min(1000, (bin + 1) * STABILITY_LOAD_BIN)
    return null
  }
  const mean = (sum: number) => s.samples ? Math.round(sum / s.samples) : null
  const share = dropouts && dropouts.members >= MIN && dropouts.share !== null ? round(dropouts.share, 4) : null
  const statements = [db.prepare(`INSERT INTO stability_days(day,closed,sharers,members,samples,cpu_mean,cpu_p95,dsp_mean,dsp_p95,dropout_share,${KINDS.join(',')},updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,${KINDS.map(() => '?').join(',')},?)
    ON CONFLICT(day) DO UPDATE SET closed=excluded.closed,sharers=excluded.sharers,members=excluded.members,samples=excluded.samples,cpu_mean=excluded.cpu_mean,cpu_p95=excluded.cpu_p95,
      dsp_mean=excluded.dsp_mean,dsp_p95=excluded.dsp_p95,dropout_share=excluded.dropout_share,${KINDS.map(kind => `${kind}=excluded.${kind}`).join(',')},updated_at=excluded.updated_at
    WHERE stability_days.closed=0`)
    .bind(day, close ? 1 : 0, s.sharers, s.members, s.samples, mean(s.cpu), p95('cpu'), mean(s.dsp), p95('dsp'), share, ...KINDS.map(kind => s[kind]), iso(now))]
  if (close) {
    for (const cell of await shownCells(db, day)) statements.push(db.prepare(`INSERT OR IGNORE INTO stability_cells(day,version,sharers,samples,${KINDS.join(',')}) VALUES(?,?,?,?,${KINDS.map(() => '?').join(',')})`)
      .bind(day, cell.version, cell.sharers, cell.samples, ...KINDS.map(kind => cell[kind])))
    statements.push(db.prepare('DELETE FROM stability_work WHERE day=?').bind(day), db.prepare('DELETE FROM stability_work_bins WHERE day=?').bind(day))
  }
  await db.batch(statements)
}

/** A closed day's base cells that may show: at least five counting members each, and when anything published that day
 * falls outside the shown cells with fewer than five counting members behind it, the smallest shown cell is hidden too
 * (it brings five of its own into the rest), so the day minus its cells never singles anyone out. */
export async function shownCells(db: Database, day: string) {
  const cells = (await db.prepare(`SELECT version,${SUMS} FROM stability_work WHERE day=? AND published=1 GROUP BY version`).bind(day).all<Sums & { version: string }>()).results
  const shown = cells.filter(cell => cell.members >= MIN)
  for (;;) {
    const rest = await db.prepare('SELECT COUNT(*) AS n,COUNT(DISTINCT CASE WHEN member=1 AND samples>0 THEN sharer END) AS members FROM stability_work WHERE day=? AND published=1 AND version NOT IN (SELECT value FROM json_each(?))')
      .bind(day, JSON.stringify(shown.map(cell => cell.version))).first<{ n: number; members: number }>()
    if (!shown.length || !rest!.n || rest!.members >= MIN) return shown
    shown.sort((a, b) => a.members - b.members || a.samples - b.samples || a.version.localeCompare(b.version)).shift()
  }
}

/** The cron's step (worker.ts, every five minutes): closes any day left open before the next hour, processes up to
 * STABILITY_HOURS_PER_RUN finished hours in order, and rebuilds the stored answer when anything changed or it is old.
 * Returns the hours processed. */
export async function runStability(env: Env, now = Date.now()) {
  const db = env.DB!, secret = env.ADMIN_KEY_SHA256?.trim().toLowerCase() ?? ''
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('The stability figures need ADMIN_KEY_SHA256 for their sharer digests.')
  const last = await db.prepare('SELECT MAX(hour) AS hour FROM stability_hours').first<{ hour: string | null }>()
  const first = Date.parse(dayOf(now - (STABILITY_DAYS - 1) * DAY) + 'T00:00:00Z')
  let next = Math.max(last?.hour ? Date.parse(last.hour + ':00:00Z') + HOUR : first, first), done = 0
  for (; done < STABILITY_HOURS_PER_RUN && next + HOUR + SETTLE_MS <= now; done++, next += HOUR) {
    // A day the cron skipped past (it was down) closes before a later hour is added.
    const day = dayOf(next)
    const open = await db.prepare('SELECT day FROM stability_work WHERE day<? UNION SELECT day FROM stability_days WHERE closed=0 AND day<?').bind(day, day).all<{ day: string }>()
    for (const row of open.results) await snapshotDay(db, row.day, now, true)
    // An hour that failed STABILITY_ATTEMPTS runs in a row (too many reports for D1's limits, say) is passed over,
    // its reports uncounted like a batch that never reached five, so it cannot hold back every later hour.
    const hour = hourOf(next)
    const tried = await db.prepare('SELECT attempts FROM stability_attempts WHERE hour=?').bind(hour).first<{ attempts: number }>()
    if ((tried?.attempts ?? 0) >= STABILITY_ATTEMPTS) {
      console.error(`Stability: hour ${hour} failed ${tried!.attempts} runs in a row; passed over, its reports are not counted.`)
      await db.batch([db.prepare('INSERT INTO stability_hours(hour,done_at) VALUES(?,?)').bind(hour, iso(now)), db.prepare('DELETE FROM stability_attempts WHERE hour=?').bind(hour)])
    } else {
      await db.prepare('INSERT INTO stability_attempts(hour,attempts) VALUES(?,1) ON CONFLICT(hour) DO UPDATE SET attempts=attempts+1').bind(hour).run()
      await processHour(db, secret, next, now)
    }
    await snapshotDay(db, day, now, iso(next).slice(11, 13) === '23')
  }
  const stored = await db.prepare("SELECT computed_at FROM shared_read_cache WHERE key='stability'").first<{ computed_at: number }>()
  if (done || !stored || stored.computed_at < now - ANSWER_MINUTES * 60000) await storeStability(db, now)
  return done
}

type DayRow = { day: string; closed: number; sharers: number; members: number; samples: number; cpu_mean: number | null; cpu_p95: number | null; dsp_mean: number | null; dsp_p95: number | null; dropout_share: number | null } & StabilityProblems & StabilityWarnings
type CellRow = { day: string; version: string; sharers: number; samples: number } & StabilityProblems & StabilityWarnings
const pick = <K extends string>(kinds: readonly K[], row: Record<K, number>) => Object.fromEntries(kinds.map(kind => [kind, row[kind]])) as Record<K, number>
const add = <K extends string>(kinds: readonly K[], into: Record<K, number> | null, row: Record<K, number>) => {
  const sum = into ?? Object.fromEntries(kinds.map(kind => [kind, 0])) as Record<K, number>
  for (const kind of kinds) sum[kind] += row[kind]
  return sum
}
const total = (counts: Record<string, number>) => Object.values(counts).reduce((sum, value) => sum + value, 0)
const per100h = (counts: Record<string, number> | null, samples: number) => counts && samples ? round(total(counts) / (samples / SAMPLES_PER_HOUR) * 100, 2) : null

/** The answer from the snapshot tables alone (at most 30 day rows and their cells); see the contract. */
export async function computeStability(db: Database, now = new Date()): Promise<PublicStability> {
  const ms = now.getTime(), from = dayOf(ms - (STABILITY_DAYS - 1) * DAY), to = dayOf(ms)
  const [days, cells, last] = await Promise.all([
    db.prepare('SELECT * FROM stability_days WHERE day>=? AND day<=?').bind(from, to).all<DayRow>(),
    db.prepare('SELECT * FROM stability_cells WHERE day>=? AND day<=?').bind(from, to).all<CellRow>(),
    db.prepare('SELECT MAX(hour) AS hour FROM stability_hours').first<{ hour: string | null }>(),
  ])
  const byDay = new Map(days.results.filter(row => row.members >= MIN).map(row => [row.day, row]))
  const daily: StabilityDay[] = Array.from({ length: STABILITY_DAYS }, (_, index) => {
    const start = dayOf(ms - (STABILITY_DAYS - 1 - index) * DAY), row = byDay.get(start), closed = !!days.results.find(entry => entry.day === start)?.closed
    if (!row) return { start, closed, shown: false, hours: null, problems: null, warnings: null, cpuMean: null, cpuP95: null, dspMean: null, dspP95: null, dropoutShare: null }
    return { start, closed, shown: true, hours: round(row.samples / SAMPLES_PER_HOUR, 1), problems: pick(STABILITY_PROBLEMS, row), warnings: pick(STABILITY_WARNINGS, row),
      cpuMean: row.cpu_mean, cpuP95: row.cpu_p95, dspMean: row.dsp_mean, dspP95: row.dsp_p95, dropoutShare: row.closed ? row.dropout_share : null }
  })
  let samples = 0, problems: StabilityProblems | null = null, warnings: StabilityWarnings | null = null
  for (const row of byDay.values()) { samples += row.samples; problems = add(STABILITY_PROBLEMS, problems, row); warnings = add(STABILITY_WARNINGS, warnings, row) }
  const versions = new Map<string, { samples: number; problems: StabilityProblems | null; warnings: StabilityWarnings | null }>()
  for (const cell of cells.results) {
    if (!byDay.has(cell.day)) continue
    const entry = versions.get(cell.version) ?? { samples: 0, problems: null, warnings: null }
    entry.samples += cell.samples; entry.problems = add(STABILITY_PROBLEMS, entry.problems, cell); entry.warnings = add(STABILITY_WARNINGS, entry.warnings, cell)
    versions.set(cell.version, entry)
  }
  const bases: StabilityBase[] = [...versions].map(([version, entry]) => ({
    version, label: 'Base ' + version, hours: round(entry.samples / SAMPLES_PER_HOUR, 1),
    problemsPer100h: per100h(entry.problems, entry.samples), warningsPer100h: per100h(entry.warnings, entry.samples),
  })).sort((a, b) => VERSION_ORDER.indexOf(b.version) - VERSION_ORDER.indexOf(a.version))
  return {
    generatedAt: now.toISOString(), through: last?.hour ? iso(Date.parse(last.hour + ':00:00Z') + HOUR) : null, minSharers: MIN, from, to,
    totals: {
      hours: byDay.size ? round(samples / SAMPLES_PER_HOUR, 1) : null,
      problems, problemsPer100h: per100h(problems, samples), warnings, warningsPer100h: per100h(warnings, samples),
    },
    daily, bases,
  }
}

/** Builds the answer from the snapshots and stores it for every reader; an older build that finishes last never
 * overwrites a newer one. */
export async function storeStability(db: Database, now = Date.now()): Promise<string> {
  const body = JSON.stringify(await computeStability(db, new Date(now)))
  await db.prepare("INSERT INTO shared_read_cache(key,body,computed_at) VALUES('stability',?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body,computed_at=excluded.computed_at WHERE excluded.computed_at>shared_read_cache.computed_at").bind(body, now).run()
  return body
}

/** The stored answer as JSON text, built here from the snapshots (never from reports) when missing or older than
 * ANSWER_MINUTES. */
export async function readStability(db: Database, now = Date.now()): Promise<string> {
  const saved = await db.prepare("SELECT body FROM shared_read_cache WHERE key='stability' AND computed_at>?").bind(now - ANSWER_MINUTES * 60000).first<{ body: string }>()
  return saved ? saved.body : storeStability(db, now)
}

/** For the hourly diagnostics cleanup: snapshots keep the 30 shown days, the processed hours, the seen records and the
 * starts' bases 31 days, a share link 30 days past its expiry or withdrawal. Working rows normally go when their day closes; any left of a day before the one being processed (a close that
 * failed) go once they are two days old. The day being processed keeps its rows, also during a backfill. */
export function stabilityCleanup(db: Database, now = new Date()): Statement[] {
  const ms = now.getTime(), shown = dayOf(ms - (STABILITY_DAYS - 1) * DAY), seen = dayOf(ms - (STABILITY_DAYS + 1) * DAY), stale = dayOf(ms - 2 * DAY)
  const left = "day<? AND day<(SELECT substr(MAX(hour),1,10) FROM stability_hours)"
  return [
    db.prepare('DELETE FROM stability_days WHERE day<?').bind(shown), db.prepare('DELETE FROM stability_cells WHERE day<?').bind(shown),
    db.prepare('DELETE FROM stability_hours WHERE hour<?').bind(seen), db.prepare('DELETE FROM stability_seen WHERE day<?').bind(seen),
    db.prepare('DELETE FROM stability_boots WHERE day<?').bind(seen), db.prepare('DELETE FROM stability_attempts WHERE hour<?').bind(seen),
    db.prepare('DELETE FROM stability_work WHERE ' + left).bind(stale), db.prepare('DELETE FROM stability_work_bins WHERE ' + left).bind(stale),
    // Share links (server/stability-shares.ts) 30 days after they expired or were withdrawn.
    db.prepare('DELETE FROM stability_shares WHERE expires_at<? OR revoked_at<?').bind(iso(ms - 30 * DAY), iso(ms - 30 * DAY)),
  ]
}
