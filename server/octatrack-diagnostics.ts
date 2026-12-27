import type { Database, Env, User } from './platform'
import { diagnosticsUntil } from './diagnostics-access'
import { needMember, sameDigest, throttle } from './auth'
import { boundedBody, digest, HttpError, response } from './security'
import { MODULES } from '../src/catalog/modules'
import { stabilityCleanup } from './stability'
import { COMMUNITY_MODULES } from '../src/community/modules'
import { DT2_RESTORE_STATES, DT2_SIGNALS, DT2_STATUS_VERSION, isStagingCommand, STAGING_SET_BYTES, STAGING_FRAME_BYTES, STAGING_RESTARTS } from '../src/community/octatrack-diagnostics-contract'
import { DIAGNOSTICS_GUEST, DIAGNOSTIC_LOG_MACHINES, DEVICE_INCIDENTS, DEVICE_LOG_INCIDENTS, DEVICE_LOG_LOADS, DIAGNOSTIC_CONSENT_DAYS, DIAGNOSTIC_BUILD_ERRORS, DIAGNOSTIC_BUILD_KINDS, DIAGNOSTIC_BUILD_PHASES, DIAGNOSTIC_ERROR_KINDS, DIAGNOSTIC_ERRORS, DIAGNOSTIC_EVENTS, DIAGNOSTIC_PHASES, DIAGNOSTIC_RESULTS, DIAGNOSTIC_RETENTION_DAYS, DIAGNOSTIC_SITE_AREAS, DIAGNOSTIC_SYNC_STEPS, DIAGNOSTIC_UNRESPONSIVE, DIAGNOSTIC_USB_ERRORS, DIAGNOSTIC_USB_PHASES, DIAGNOSTIC_BROWSERS, DIAGNOSTIC_SYSTEMS, PRE_LINK_FAILURES, TRIAL_RECONNECT_FAILURES, OCTATRACK_DIAGNOSTICS_VERSION, OCTATRACK_DIAGNOSTICS_ACCEPTED, type DiagnosticConsent, type OctatrackDiagnostic } from '../src/community/octatrack-diagnostics-contract'

const since = (now: Date, days: number) => new Date(now.getTime() - days * 86400000).toISOString()
const hash = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const uint = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffffff
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const fields = (v: Record<string, unknown>, names: string[]) => Object.keys(v).every(key => names.includes(key))
async function bodyOf(request: Request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new HttpError(415, 'Send JSON.')
  try { return JSON.parse(new TextDecoder().decode(await boundedBody(request, 8192))) as unknown }
  catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'Invalid diagnostics.') }
}
const upTo = (v: unknown, most: number) => uint(v) && (v as number) <= most
const pair = (v: unknown, most: number) => Array.isArray(v) && v.length === 2 && v.every(n => upTo(n, most))
const bytes = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(b => upTo(b, 255))
const exactly = (v: Record<string, unknown>, names: string) => Object.keys(v).sort().join(',') === names
function stagingUpload(v: unknown) {
  return object(v) && fields(v, ['command','chunkOffset','remainingBytes']) && isStagingCommand(v.command)
    && (v.command === 'chunk' ? upTo(v.chunkOffset, STAGING_SET_BYTES - 1) : !('chunkOffset' in v))
    && (!('remainingBytes' in v) || upTo(v.remainingBytes, STAGING_FRAME_BYTES))
}
/** The pieces a sync sent its set in, when smaller than the full frame: payload bytes per CHUNK and restarts. */
function stagingFrames(v: unknown) {
  return object(v) && exactly(v, 'chunk,restarts') && upTo(v.chunk, STAGING_FRAME_BYTES - 48 - 4) && (v.chunk as number) >= 1 && upTo(v.restarts, STAGING_RESTARTS)
}
function live(v: unknown) {
  return object(v) && fields(v, ['samples','cpu','dsp1to4','dsp5to8']) && upTo(v.samples, 10000) && ['cpu','dsp1to4','dsp5to8'].every(k => !(k in v) || pair(v[k], 1000))
}
const words = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(uint)
function deviceLoad(v: unknown) {
  // A version 2 log (device-log.ts) adds the window's frame and tick gaps.
  return object(v) && (exactly(v, 'boot,cpu,dsp1to4,dsp5to8,minute,playing,samples,seq')
    || exactly(v, 'boot,cpu,dsp1to4,dsp5to8,frameGap,minute,playing,samples,seq,tickGap') && upTo(v.frameGap, 0xffff) && upTo(v.tickGap, 0xffff))
    && uint(v.seq) && uint(v.boot) && uint(v.minute)
    && ['cpu','dsp1to4','dsp5to8'].every(k => pair(v[k], 0xffff)) && upTo(v.samples, 0xffff) && upTo(v.playing, 0xffff)
}
function deviceIncident(v: unknown) {
  return object(v) && exactly(v, 'a,boot,cpu,dsp1to4,dsp5to8,fx,keys,kind,machines,playing,screen,second,seq,tempo24')
    && DEVICE_INCIDENTS.some(kind => kind === v.kind) && ['seq','boot','second','a','screen','tempo24'].every(k => uint(v[k]))
    && ['cpu','dsp1to4','dsp5to8'].every(k => upTo(v[k], 0xffff)) && bytes(v.machines, 24) && bytes(v.fx, 16) && bytes(v.keys, 16) && typeof v.playing === 'boolean'
}
/** crash.c's and dsp.c's records, as device-log.ts reads them from a version 2 log. */
function deviceCrash(v: unknown) {
  return object(v) && exactly(v, 'a,code,count,d,memory,pc,sp,sr,stack,vector') && uint(v.count) && uint(v.pc) && uint(v.sp) && upTo(v.vector, 0xff) && upTo(v.sr, 0xffff)
    && words(v.d, 8) && words(v.a, 7) && words(v.stack, 8) && words(v.code, 8) && words(v.memory, 8)
}
function deviceStall(v: unknown) {
  return object(v) && fields(v, ['count','reason','report','ticks','frames','packets','host','live']) && uint(v.count) && uint(v.reason) && uint(v.ticks) && Array.isArray(v.report) && v.report.length <= 96 && v.report.every(uint)
    && (!('frames' in v) || Array.isArray(v.frames) && v.frames.length <= 256 && v.frames.length % 2 === 0 && v.frames.every(us => upTo(us, 0xffff))) // diag.h's trace: 128 frames, two times each
    && (!('packets' in v) || Array.isArray(v.packets) && v.packets.length === 2 && v.packets.every(header => Array.isArray(header) && header.length === 8 && header.every(word => upTo(word, 0xffff)))) // each core's last packet header
    && (!('host' in v) || Array.isArray(v.host) && v.host.length === 2 && v.host.every(word => upTo(word, 0xffff))) // the host port's status words
    && (!('live' in v) || bytes(v.live, 16)) // the effect id each slot ran, as an incident's fx; older sites send none
}
function deviceLog(v: unknown) {
  return object(v) && fields(v, ['loads','incidents','crash','stall']) && Array.isArray(v.loads) && Array.isArray(v.incidents)
    && v.loads.length + v.incidents.length + Number('crash' in v) + Number('stall' in v) > 0 && (!('crash' in v) || deviceCrash(v.crash)) && (!('stall' in v) || deviceStall(v.stall))
    && v.loads.length <= DEVICE_LOG_LOADS && v.loads.every(deviceLoad) && v.incidents.length <= DEVICE_LOG_INCIDENTS && v.incidents.every(deviceIncident)
}
/** A browser and OS family, and at most the browser's main version: never more of the user agent. */
function client(v: unknown) {
  return object(v) && fields(v, ['browser','major','os']) && DIAGNOSTIC_BROWSERS.some(browser => browser === v.browser) && DIAGNOSTIC_SYSTEMS.some(os => os === v.os)
    && (!('major' in v) || typeof v.major === 'number' && Number.isInteger(v.major) && v.major >= 1 && v.major <= 999)
}
/** The modules a start left out (RESTORE, request 43): a catalogue id or `other`, the loader's refusal and check. */
function restoreList(v: unknown) {
  return Array.isArray(v) && v.length >= 1 && v.length <= 128 && v.every(item => object(item) && exactly(item, 'check,id,refusal')
    && (item.id === 'other' || MODULES.some(known => known.id === item.id)) && upTo(item.refusal, 0xffff) && upTo(item.check, 0xff))
}
/** Which of the newer fields each USB event may carry; any other USB event carries none of them. */
const USB_EXTRAS: Record<string, { allowed: string[]; required: string[] }> = {
  load: { allowed: ['live'], required: ['live'] },
  unresponsive: { allowed: ['live', 'reason'], required: ['reason'] },
  device_log: { allowed: ['log'], required: ['log'] },
}
/** Bound every field. Runtime IDs, hashes, local names and arbitrary version strings never leave the browser. */
function dt2Status(v: unknown) {
  if (!object(v) || !fields(v, ['signal','ticks','windows','restore','ageSeconds','playing','cpu','dsp','modules','unknown']) ||
      !DT2_SIGNALS.some(s => s === v.signal) || !uint(v.ticks) || !upTo(v.ageSeconds, 86400) ||
      ('windows' in v && !uint(v.windows)) || ('restore' in v && !DT2_RESTORE_STATES.some(s => s === v.restore)) ||
      ('playing' in v && typeof v.playing !== 'boolean')) return false
  if ('cpu' in v && !(object(v.cpu) && exactly(v.cpu, 'mean,peak') && upTo(v.cpu.mean, 4000) && upTo(v.cpu.peak, 4000))) return false
  if ('dsp' in v) {
    const d = v.dsp
    if (!object(d) || !fields(d, ['measured','mean','peak']) || !upTo(d.measured, 750) ||
      ('mean' in d && (d.measured !== 750 || !upTo(d.mean, 4000))) ||
      ('peak' in d && (!d.measured || !upTo(d.peak, 4000)))) return false
  }
  if (!('modules' in v)) return !('unknown' in v)
  return Array.isArray(v.modules) && upTo(v.unknown, 64 - v.modules.length) &&
    v.modules.every(m => object(m) && fields(m, ['id','version','on','live']) &&
      typeof m.on === 'boolean' && typeof m.live === 'boolean' &&
      COMMUNITY_MODULES.some(p => p.machine === 'digitakt-ii' && p.moduleId === m.id && (!('version' in m) || p.version === m.version))) &&
    new Set(v.modules.map(m => m.id)).size === v.modules.length
}
const eventId = (id: unknown) => typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)
export function validateDiagnostic(value: unknown): OctatrackDiagnostic {
  if (object(value) && value.event === 'dt2_status') {
    if (!fields(value, ['id','event','phase','machine','set','dt2','client']) || !eventId(value.id) ||
        value.machine !== 'digitakt-ii' || value.phase !== 'ready' || !client(value.client) ||
        !object(value.set) || !exactly(value.set, 'bytes,crc') || !uint(value.set.crc) || !uint(value.set.bytes) ||
        !dt2Status(value.dt2)) throw new HttpError(400, 'Invalid Digitakt II status.')
    return value as unknown as OctatrackDiagnostic
  }
  const readingKeys = ['state','failed','modules','dsp','intact','ran','cpu','tracks1to4','tracks5to8','frameGap','saved','savedCount','live','culprit','refusal']
  const valid = object(value) && fields(value, ['id','event','phase','base','active','error','result','refusal','busy','cardWrite','reading','restore','modules','packages','buildKind','live','reason','log','area','kind','step','usb','upload','frames','client','failure','reconnect','machine','set'])
    && (!('cardWrite' in value) || value.event === 'sync_failed' && value.error === 'device' && value.refusal === 5
      && (value.result === 'rejected' || value.result === 'backend') && ['pending', 'failed', 'idle', 'unknown'].some(state => state === value.cardWrite))
    // Another machine's log names it, carries its set identity instead of the Octatrack's hashes, and nothing else.
    && (!('machine' in value) || value.event === 'device_log' && value.phase === 'ready' && DIAGNOSTIC_LOG_MACHINES.some(machine => machine === value.machine) && ['base','active','error','result','refusal','busy','frames'].every(key => !(key in value)))
    && (!('set' in value) || 'machine' in value && object(value.set) && exactly(value.set, 'bytes,crc') && uint(value.set.crc) && uint(value.set.bytes))
    && (!('restore' in value) || value.event === 'health' && 'reading' in value && restoreList(value.restore))
    && (!('client' in value) || value.event !== 'device_log' && client(value.client)) && (!('failure' in value) || value.event === 'link_failed')
    && (value.error === 'disconnected'
      // One-step installs reconnect while finishing. Older clients waited in the trial phase.
      ? value.event === 'sync_failed' && (value.phase === 'finishing' || value.phase === 'trial')
        && value.step === 'trial' && TRIAL_RECONNECT_FAILURES.some(reason => reason === value.reconnect)
      : !('reconnect' in value))
    && (!('live' in value) || live(value.live)) && (!('reason' in value) || DIAGNOSTIC_UNRESPONSIVE.some(reason => reason === value.reason))
    && (!('log' in value) || deviceLog(value.log))
    && eventId(value.id)
    && DIAGNOSTIC_EVENTS.some(event => event === value.event) && DIAGNOSTIC_PHASES.some(phase => phase === value.phase)
    && (!('base' in value) || hash(value.base)) && (!('active' in value) || hash(value.active))
    && (!('error' in value) || DIAGNOSTIC_ERRORS.some(error => error === value.error)) && (!('refusal' in value) || uint(value.refusal))
    && (!('result' in value) || DIAGNOSTIC_RESULTS.some(result => result === value.result))
    && (!('reading' in value) || object(value.reading) && Object.keys(value.reading).length === readingKeys.length && fields(value.reading, readingKeys) && Object.values(value.reading).every(uint))
    && (!('modules' in value) || Array.isArray(value.modules) && value.modules.length <= 64 && value.modules.every(module => object(module) && Object.keys(module).sort().join(',') === 'catalogVersion,id'
      && MODULES.some(known => known.id === module.id) && typeof module.catalogVersion === 'string' && /^[0-9][0-9A-Za-z.+-]{0,63}$/.test(module.catalogVersion)) && new Set(value.modules.map(module => module.id)).size === value.modules.length)
    && (!('packages' in value) || Array.isArray(value.packages) && value.packages.length <= 64 && value.packages.every(pack => object(pack) && Object.keys(pack).sort().join(',') === 'bytes,sha256' && hash(pack.sha256) && uint(pack.bytes)))
  const extras = valid ? USB_EXTRAS[value.event as string] ?? { allowed: [], required: [] } : undefined
  const keys = valid ? Object.keys(value).filter(key => key !== 'client').sort().join(',') : ''
  const eventFields = valid && (value.event === 'link_failed'
    ? keys === 'event,failure,id,phase' && DIAGNOSTIC_USB_PHASES.some(phase => phase === value.phase) && PRE_LINK_FAILURES.some(failure => failure === value.failure)
    : value.event === 'browser_error' || value.event === 'unhandled_rejection'
    ? keys === 'area,event,id,kind,phase' && value.phase === 'browser'
      && DIAGNOSTIC_SITE_AREAS.some(area => area === value.area) && DIAGNOSTIC_ERROR_KINDS.some(kind => kind === value.kind)
    : value.event === 'build_failed'
      ? keys === 'buildKind,error,event,id,phase' && DIAGNOSTIC_BUILD_KINDS.some(kind => kind === value.buildKind)
        && DIAGNOSTIC_BUILD_PHASES.some(phase => phase === value.phase) && DIAGNOSTIC_BUILD_ERRORS.some(error => error === value.error)
      : !('buildKind' in value) && !('area' in value) && DIAGNOSTIC_USB_PHASES.some(phase => phase === value.phase)
        && (!('kind' in value) || value.event === 'sync_failed' && (value.error === 'unknown' || value.error === 'transport') && DIAGNOSTIC_ERROR_KINDS.some(kind => kind === value.kind))
        && (!('step' in value) || value.event === 'sync_failed' && DIAGNOSTIC_SYNC_STEPS.some(step => step === value.step))
        && (!('busy' in value) || value.event === 'sync_failed' && value.error === 'device' && value.result === 'unsafe' && upTo(value.busy, 0xff))
        && (!('usb' in value) || value.event === 'sync_failed' && value.error === 'transport' && Array.isArray(value.usb) && (value.usb.length === 6 || value.usb.length === 7 && value.usb[6] <= 0xff) && value.usb.every(uint))
        && (!('upload' in value) || value.event === 'sync_failed' && value.step === 'stage' && (value.error === 'transport' || value.error === 'device') && stagingUpload(value.upload))
        && (!('frames' in value) || (value.event === 'sync_failed' || value.event === 'kept') && stagingFrames(value.frames))
        && (!('error' in value) || DIAGNOSTIC_USB_ERRORS.some(error => error === value.error))
        && ['live','reason','log'].every(key => !(key in value) || extras!.allowed.includes(key)) && extras!.required.every(key => key in value)
        && (value.event !== 'device_log' || !('modules' in value) && !('reading' in value) && !('packages' in value)))
  if (!eventFields) throw new HttpError(400, 'Invalid diagnostics. Only documented technical fields are accepted.')
  return value as unknown as OctatrackDiagnostic
}
async function consent(db: Database, userId: string, now = new Date(), guest = false): Promise<DiagnosticConsent> {
  const row = await db.prepare(guest ? 'SELECT enabled,version,changed_at FROM octatrack_guest_diagnostic_consent WHERE guest_id=?' : 'SELECT enabled,version,changed_at FROM octatrack_diagnostic_consent WHERE user_id=?').bind(userId).first<{ enabled: number; version: string; changed_at: string }>()
  const expiresAt = row ? new Date(Date.parse(row.changed_at) + DIAGNOSTIC_CONSENT_DAYS * 86400000).toISOString() : null
  return { accountId:guest ? DIAGNOSTICS_GUEST : userId, enabled: !!row?.enabled && row.changed_at <= now.toISOString() && expiresAt! > now.toISOString(), version: row?.version ?? OCTATRACK_DIAGNOSTICS_VERSION, changedAt: row?.changed_at ?? null, expiresAt }
}
/** Hourly cleanup also removes data with expired consent or accounts that are no longer verified members. Reads enforce the same cutoff.
 * Reports sent under an earlier consent text stay until withdrawal or expiry; only new reports need the current text. */
export async function cleanupOctatrackDiagnostics(db: Database, now = new Date()) {
  await db.batch([
    db.prepare('DELETE FROM octatrack_diagnostic_events WHERE created_at<? OR user_id IN (SELECT user_id FROM octatrack_diagnostic_consent WHERE enabled=0 OR changed_at<=?) OR user_id IN (SELECT id FROM users WHERE suspended=1 OR email_verified=0)').bind(since(now, DIAGNOSTIC_RETENTION_DAYS), since(now, DIAGNOSTIC_CONSENT_DAYS)),
    db.prepare('DELETE FROM octatrack_guest_diagnostic_events WHERE created_at<?').bind(since(now, DIAGNOSTIC_RETENTION_DAYS)),
    db.prepare('DELETE FROM octatrack_guest_diagnostic_consent WHERE changed_at<=?').bind(since(now, DIAGNOSTIC_CONSENT_DAYS)), // its reports go with it (cascade)
    db.prepare('DELETE FROM octatrack_beta_daily WHERE day<=?').bind(since(now, DIAGNOSTIC_RETENTION_DAYS).slice(0,10)),
    db.prepare('DELETE FROM octatrack_count_daily WHERE day<=?').bind(since(now, DIAGNOSTIC_RETENTION_DAYS).slice(0,10)),
    ...stabilityCleanup(db, now), // the Stability view's snapshots and digests (server/stability.ts)
  ])
}
type DiagnosticsKeys = Pick<Env, 'DIAGNOSTICS_READ_KEY_SHA256' | 'DIAGNOSTICS_DELEGATE'>
/** Only this GET accepts the owner's key or one temporary diagnostics administrator's key.
 * The delegate secret binds the hash and expiry together. Access ends at midnight UTC on that date. */
async function diagnosticsReader(request: Request, keys: DiagnosticsKeys, now: Date) {
  const key = request.headers.get('X-Modwerk-Diagnostics') ?? ''
  if (!hash(key)) return false
  const supplied = await digest(key), owner = keys.DIAGNOSTICS_READ_KEY_SHA256?.trim().toLowerCase() ?? ''
  if (hash(owner) && sameDigest(supplied, owner)) return true
  const match = /^([a-f0-9]{64})@(\d{4}-\d\d-\d\d)$/.exec(keys.DIAGNOSTICS_DELEGATE?.trim().toLowerCase() ?? '')
  if (!match) return false
  const expires = new Date(match[2])
  // Date alone normalizes impossible dates such as February 30.
  return expires > now && expires.toISOString().slice(0, 10) === match[2] && sameDigest(supplied, match[1])
}
/** A visitor without a verified account shares under the random ID their browser made when they agreed; only its SHA-256
 * is stored. The same consent text, validation, retention and limits as a member's, plus limits per address, since no
 * sign-in stands in front of it. Stopping deletes the consent and every report. */
async function guestRoutes(request: Request, db: Database, token: string, path: string, now: Date) {
  const id = await digest(token), ip = request.headers.get('CF-Connecting-IP') ?? 'local'
  if (path.endsWith('/consent')) {
    if (request.method === 'GET') return response(await consent(db,id,now,true))
    if (request.method !== 'PUT') throw new HttpError(405, 'Use GET or PUT.')
    const body = await bodyOf(request)
    if (!object(body) || Object.keys(body).sort().join(',') !== 'enabled,version' || typeof body.enabled !== 'boolean' || !OCTATRACK_DIAGNOSTICS_ACCEPTED.includes(body.version as string)) throw new HttpError(400, 'Choose whether to share the current diagnostics.')
    if (body.enabled) {
      await throttle(db,'octatrack-guest-consent:'+ip,10,3600)
      await db.prepare(`INSERT INTO octatrack_guest_diagnostic_consent(guest_id,enabled,version,changed_at) VALUES(?,1,?,?) ON CONFLICT(guest_id) DO UPDATE SET enabled=1,version=excluded.version,changed_at=excluded.changed_at
        WHERE excluded.changed_at>octatrack_guest_diagnostic_consent.changed_at
           OR (excluded.changed_at=octatrack_guest_diagnostic_consent.changed_at AND
               (excluded.enabled=0 OR (octatrack_guest_diagnostic_consent.enabled=1 AND octatrack_guest_diagnostic_consent.version=? AND excluded.version<>?)))`
      ).bind(id,body.version,now.toISOString(),DT2_STATUS_VERSION,DT2_STATUS_VERSION).run()
    } else await db.batch([db.prepare('DELETE FROM octatrack_guest_diagnostic_events WHERE guest_id=?').bind(id), db.prepare('DELETE FROM octatrack_guest_diagnostic_consent WHERE guest_id=?').bind(id)])
    return response(await consent(db,id,now,true))
  }
  if (request.method !== 'POST') throw new HttpError(405, 'Use POST.')
  const permission = await consent(db,id,now,true)
  if (!permission.enabled) throw new HttpError(403, 'Current diagnostics consent is required.')
  if (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1') return response({ok:true,stored:false})
  const body = await bodyOf(request)
  if (!object(body) || Object.keys(body).sort().join(',') !== 'data,version' || !OCTATRACK_DIAGNOSTICS_ACCEPTED.includes(body.version as string)) throw new HttpError(400, 'Invalid diagnostics version.')
  const data = validateDiagnostic(body.data)
  if (data.event === 'dt2_status' && (body.version !== DT2_STATUS_VERSION || permission.version !== DT2_STATUS_VERSION))
    return response({ok:true,stored:false})
  await throttle(db,'octatrack-diagnostics:guest:'+id,120,3600)
  await throttle(db,'octatrack-diagnostics-ip:'+ip,600,3600)
  const results = await db.batch([
    // Recheck in the insert so a concurrent withdrawal cannot be followed by a late queued upload.
    db.prepare('INSERT INTO octatrack_guest_diagnostic_events(guest_id,event_id,consent_version,data_json,created_at) SELECT ?,?,c.version,?,? FROM octatrack_guest_diagnostic_consent c WHERE c.guest_id=? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND (? IS NULL OR c.version=?) ON CONFLICT(guest_id,event_id) DO NOTHING').bind(id,data.id,JSON.stringify(data),now.toISOString(),id,since(now,DIAGNOSTIC_CONSENT_DAYS),now.toISOString(),data.event === 'dt2_status' ? DT2_STATUS_VERSION : null,DT2_STATUS_VERSION),
    db.prepare('DELETE FROM octatrack_guest_diagnostic_events WHERE guest_id=? AND event_id NOT IN(SELECT event_id FROM octatrack_guest_diagnostic_events WHERE guest_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1000)').bind(id,id),
  ])
  return response({ok:true,stored:!!(results[0] as {meta?:{changes?:number}}).meta?.changes})
}
export async function octatrackDiagnosticRoutes(request: Request, db: Database, user: User | null, admin: boolean, keys: DiagnosticsKeys = {}): Promise<Response | null> {
  const url = new URL(request.url), path = url.pathname, now = new Date(), cutoff = since(now, DIAGNOSTIC_RETENTION_DAYS)
  if (path === '/api/admin/octatrack/diagnostics') {
    if (!admin && !diagnosticsUntil(user) && !await diagnosticsReader(request, keys, now)) throw new HttpError(403, 'Administrator access required.')
    if (request.method !== 'GET') throw new HttpError(405, 'Use GET.')
    // Without `since`, the newest 100 for the admin page; with it, up to 500 from that time on, oldest first, to page through all of them.
    const after = url.searchParams.get('since')
    if (after !== null && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(after) || Number.isNaN(Date.parse(after)))) throw new HttpError(400, 'Give since as an ISO time.')
    const order = after === null ? 'DESC,rid DESC LIMIT 100' : 'ASC,rid ASC LIMIT 500', window = [cutoff,after??cutoff,since(now,DIAGNOSTIC_CONSENT_DAYS),now.toISOString()]
    // A visitor's reports carry `guest:` and the start of their stored ID in place of a username.
    const rows = (await db.prepare('SELECT eventId,createdAt,data_json,username FROM (SELECT e.event_id AS eventId,e.created_at AS createdAt,e.data_json,u.username,e.rowid AS rid FROM octatrack_diagnostic_events e JOIN users u ON u.id=e.user_id JOIN octatrack_diagnostic_consent c ON c.user_id=e.user_id WHERE e.created_at>=? AND e.created_at>=? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND u.suspended=0 AND u.email_verified=1'
      + " UNION ALL SELECT e.event_id,e.created_at,e.data_json,'guest:'||substr(e.guest_id,1,8),e.rowid FROM octatrack_guest_diagnostic_events e JOIN octatrack_guest_diagnostic_consent c ON c.guest_id=e.guest_id WHERE e.created_at>=? AND e.created_at>=? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=?) ORDER BY createdAt "+order).bind(...window,...window).all<{ data_json: string }>()).results
    const counts = (await db.prepare('SELECT day,event,count FROM octatrack_beta_daily WHERE day>? ORDER BY day DESC,event').bind(cutoff.slice(0,10)).all()).results
    // The base install guide's steps and the invitation's answers (usage.ts), identifier-free like `counts`.
    const steps = (await db.prepare('SELECT day,event,detail,count FROM octatrack_count_daily WHERE day>? ORDER BY day DESC,event,detail').bind(cutoff.slice(0,10)).all()).results
    return response({ events: rows.map(({data_json,...row}) => ({...row,data:JSON.parse(data_json)})), counts, steps })
  }
  if (!['/api/octatrack/diagnostics','/api/octatrack/diagnostics/consent'].includes(path)) return null
  const guest = request.headers.get('X-Modwerk-Diagnostics-Guest') ?? ''
  if (!(user?.username && user.email_verified && !user.suspended) && /^[a-f0-9]{64}$/.test(guest)) return guestRoutes(request,db,guest,path,now)
  const member = needMember(user)
  if (path.endsWith('/consent')) {
    if (request.method === 'GET') return response(await consent(db,member.id,now))
    if (request.method !== 'PUT') throw new HttpError(405, 'Use GET or PUT.')
    const body = await bodyOf(request)
    if (!object(body) || Object.keys(body).sort().join(',') !== 'enabled,version' || typeof body.enabled !== 'boolean' || !OCTATRACK_DIAGNOSTICS_ACCEPTED.includes(body.version as string)) throw new HttpError(400, 'Choose whether to share the current diagnostics.')
    await db.batch([
      db.prepare(`INSERT INTO octatrack_diagnostic_consent(user_id,enabled,version,changed_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND suspended=0 AND email_verified=1) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,version=excluded.version,changed_at=excluded.changed_at
        WHERE excluded.changed_at>octatrack_diagnostic_consent.changed_at
           OR (excluded.changed_at=octatrack_diagnostic_consent.changed_at AND
               (excluded.enabled=0 OR (octatrack_diagnostic_consent.enabled=1 AND octatrack_diagnostic_consent.version=? AND excluded.version<>?)))`
      ).bind(member.id,Number(body.enabled),body.version,now.toISOString(),member.id,DT2_STATUS_VERSION,DT2_STATUS_VERSION),
      ...(!body.enabled ? [db.prepare('DELETE FROM octatrack_diagnostic_events WHERE user_id=? AND EXISTS(SELECT 1 FROM octatrack_diagnostic_consent WHERE user_id=? AND enabled=0)').bind(member.id,member.id)] : []),
    ])
    return response(await consent(db,member.id,now))
  }
  if (request.method === 'GET') {
    const rows = (await db.prepare('SELECT event_id AS eventId,created_at AS createdAt,data_json FROM octatrack_diagnostic_events WHERE user_id=? AND created_at>=? ORDER BY created_at DESC,rowid DESC').bind(member.id,cutoff).all<{data_json:string}>()).results
    return response({events:rows.map(({data_json,...row})=>({...row,data:JSON.parse(data_json)}))})
  }
  if (request.method !== 'POST') throw new HttpError(405, 'Use GET or POST.')
  const permission = await consent(db,member.id,now)
  if (!permission.enabled) throw new HttpError(403, 'Current diagnostics consent is required.')
  if (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1') return response({ok:true,stored:false})
  const body = await bodyOf(request)
  if (!object(body) || Object.keys(body).sort().join(',') !== 'data,version' || !OCTATRACK_DIAGNOSTICS_ACCEPTED.includes(body.version as string)) throw new HttpError(400, 'Invalid diagnostics version.')
  const data = validateDiagnostic(body.data)
  if (data.event === 'dt2_status' && (body.version !== DT2_STATUS_VERSION || permission.version !== DT2_STATUS_VERSION))
    return response({ok:true,stored:false})
  await throttle(db,'octatrack-diagnostics:'+member.id,120,3600)
  const results = await db.batch([
    // Recheck in the insert so a concurrent withdrawal cannot be followed by a late queued upload.
    db.prepare('INSERT INTO octatrack_diagnostic_events(user_id,event_id,consent_version,data_json,created_at) SELECT ?,?,c.version,?,? FROM octatrack_diagnostic_consent c JOIN users u ON u.id=c.user_id WHERE c.user_id=? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND u.suspended=0 AND u.email_verified=1 AND (? IS NULL OR c.version=?) ON CONFLICT(user_id,event_id) DO NOTHING').bind(member.id,data.id,JSON.stringify(data),now.toISOString(),member.id,since(now,DIAGNOSTIC_CONSENT_DAYS),now.toISOString(),data.event === 'dt2_status' ? DT2_STATUS_VERSION : null,DT2_STATUS_VERSION),
    db.prepare('DELETE FROM octatrack_diagnostic_events WHERE user_id=? AND event_id NOT IN(SELECT event_id FROM octatrack_diagnostic_events WHERE user_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1000)').bind(member.id,member.id),
  ])
  return response({ok:true,stored:!!(results[0] as {meta?:{changes?:number}}).meta?.changes})
}
