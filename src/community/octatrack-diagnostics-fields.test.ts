import { afterEach, describe, expect, it } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { digest } from '../../server/security'
import { cleanupOctatrackDiagnostics, validateDiagnostic } from '../../server/octatrack-diagnostics'
import { OCTATRACK_DIAGNOSTICS_VERSION as version, PRE_LINK_FAILURES, DIAGNOSTIC_ELEKLOADER_MACHINES, elekloaderBuildKind } from './octatrack-diagnostics-contract'
import { diagnosticClient } from './diagnostic-client'
import { MODULES } from '../catalog/modules'

const databases: DatabaseSync[] = []
afterEach(() => { databases.splice(0).forEach(db => db.close()) })
async function fixture() {
  const server = await testServer(); databases.push(server.db)
  server.db.prepare("INSERT INTO users(id,display_name,username,email_verified,beta_tester) VALUES('member','member','member',1,0)").run()
  server.db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(await digest('c'.repeat(64)), 'member', Math.floor(Date.now() / 1000) + 3600)
  const token = 'c'.repeat(64)
  const consent = (enabled = true, as = version) => server.call('/octatrack/diagnostics/consent', 'PUT', { enabled, version: as }, token)
  const send = (data: unknown, as = version) => server.call('/octatrack/diagnostics', 'POST', { version: as, data }, token)
  return { ...server, token, consent, send }
}
const id = () => crypto.randomUUID()
const client = { browser: 'chrome', major: 131, os: 'windows' } as const

it('stores only bounded technical fields for a failed staging command', async () => {
  const { db, consent, send } = await fixture()
  const event = {id: id(), event: 'sync_failed', phase: 'sending', step: 'stage', error: 'transport'}
  const upload = {command: 'chunk', chunkOffset: 0, remainingBytes: 0}
  expect((await consent()).status).toBe(200)
  expect((await send({...event, upload})).status).toBe(200)
  expect(JSON.parse((db.prepare('SELECT data_json FROM octatrack_diagnostic_events').get() as {data_json: string}).data_json).upload).toEqual(upload)
  expect(validateDiagnostic({...event, upload: {command: 'begin'}}).upload).toEqual({command: 'begin'})
  for (const bad of [{...upload, data: [1]}, {...upload, sequence: 0}, {...upload, command: 'begin'}, {command: 'chunk'},
    {...upload, command: 'free text'}, {...upload, chunkOffset: 2097152}, {...upload, chunkOffset: -1},
    {...upload, remainingBytes: 4149}, {...upload, remainingBytes: 0.5}])
    expect(() => validateDiagnostic({...event, upload: bad})).toThrow()
  for (const bad of [{step: 'activate'}, {error: 'stale'}, {event: 'sync_started'}])
    expect(() => validateDiagnostic({...event, ...bad, upload})).toThrow()
})

it('takes the piece size a sync sent its set in, beside a failed or kept sync only', async () => {
  const { db, consent, send } = await fixture()
  const event = {id: id(), event: 'sync_failed', phase: 'sending', step: 'stage', error: 'transport'}, frames = {chunk: 256, restarts: 2}
  expect((await consent()).status).toBe(200)
  expect((await send({...event, frames})).status).toBe(200)
  expect(JSON.parse((db.prepare('SELECT data_json FROM octatrack_diagnostic_events').get() as {data_json: string}).data_json).frames).toEqual(frames)
  expect(validateDiagnostic({id: id(), event: 'kept', phase: 'finishing', frames: {chunk: 1024, restarts: 0}}).frames).toEqual({chunk: 1024, restarts: 0})
  for (const bad of [{chunk: 0, restarts: 0}, {chunk: 4097, restarts: 0}, {chunk: 1024, restarts: 3}, {chunk: 1024.5, restarts: 0},
    {chunk: 1024}, {chunk: 1024, restarts: 0, sizes: [4044]}, [1024, 0], '1024'])
    expect(() => validateDiagnostic({...event, frames: bad})).toThrow()
  for (const other of ['sync_started', 'undone', 'connected'])
    expect(() => validateDiagnostic({id: id(), event: other, phase: 'ready', frames})).toThrow()
})

it('accepts only known card write states after a device busy refusal', () => {
  const event = { id: id(), event: 'sync_failed', phase: 'sending', step: 'stage', error: 'device', result: 'rejected', refusal: 5, cardWrite: 'idle' }
  expect(validateDiagnostic(event).cardWrite).toBe('idle')
  for (const bad of [{ cardWrite: 'other' }, { cardWrite: true }, { refusal: 4 }, { result: 'unsafe' }, { error: 'transport' }, { event: 'kept' }])
    expect(() => validateDiagnostic({ ...event, ...bad })).toThrow()
})

it('takes what kept an unsafe sync from beginning only beside that refusal, as one byte', () => {
  const event = {id: id(), event: 'sync_failed', phase: 'sending', step: 'stage', error: 'device', result: 'unsafe', upload: {command: 'enter'}}
  for (const busy of [0, 0x31, 0xff]) expect(validateDiagnostic({...event, busy}).busy).toBe(busy)
  for (const bad of [{busy: 256}, {busy: -1}, {busy: 0.5}, {busy: '0x31'}, {busy: 3, result: 'rejected'}, {busy: 3, error: 'transport', result: undefined},
    {busy: 3, event: 'kept'}]) expect(() => validateDiagnostic({...event, ...bad}), JSON.stringify(bad)).toThrow()
})

it('takes the modules a start left out only on a health reading, by catalogue id or "other", with numeric codes', () => {
  const reading = { state: 0, failed: 0, modules: 0, dsp: 0, intact: 0, ran: 0, cpu: 0, tracks1to4: 0, tracks5to8: 0, frameGap: 0, saved: 10, savedCount: 3, live: 1, culprit: 0, refusal: 0 }
  const health = { id: id(), event: 'health', phase: 'ready', reading }, restore = [{ id: MODULES[0].id, refusal: 256, check: 0 }, { id: 'other', refusal: 2, check: 1 }]
  expect(validateDiagnostic({ ...health, restore }).restore).toEqual(restore)
  for (const bad of [[], [{ id: 'Tape Echo', refusal: 2, check: 1 }], [{ ...restore[0], name: 'Tape Echo' }], [{ id: 'other', refusal: 65536, check: 0 }],
    [{ id: 'other', refusal: 2 }], Array.from({ length: 129 }, () => restore[1]), 'other'])
    expect(() => validateDiagnostic({ ...health, restore: bad }), JSON.stringify(bad)).toThrow()
  expect(() => validateDiagnostic({ id: id(), event: 'health', phase: 'ready', restore })).toThrow() // only beside its reading
  expect(() => validateDiagnostic({ id: id(), event: 'selftest', phase: 'ready', reading, restore })).toThrow()
})

describe('browser family and pre-link failures in opted-in reports', () => {
  it('accepts a coarse browser and OS family on every report but the unit’s own log, and nothing finer', () => {
    for (const data of [
      { id: id(), event: 'connected', phase: 'ready', base: 'a'.repeat(64), client },
      { id: id(), event: 'sync_failed', phase: 'sending', error: 'device', client: { browser: 'firefox', os: 'linux' } },
      { id: id(), event: 'browser_error', phase: 'browser', area: 'octatrack', kind: 'TypeError', client },
      { id: id(), event: 'build_failed', phase: 'building', buildKind: 'octatrack-base', error: 'build', client },
      { id: id(), event: 'link_failed', phase: 'idle', failure: 'open-failed', client },
    ]) expect(() => validateDiagnostic(data), JSON.stringify(data)).not.toThrow()
    for (const bad of [
      { browser: 'chrome', os: 'windows', agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }, { browser: 'Chrome 131.0.6778.86', os: 'windows' },
      { browser: 'chrome', major: 131.5, os: 'windows' }, { browser: 'chrome', major: 1000, os: 'windows' }, { browser: 'chrome', os: 'Windows 11' }, { browser: 'chrome' }, 'Chrome / Windows',
    ]) expect(() => validateDiagnostic({ id: id(), event: 'connected', phase: 'ready', client: bad }), JSON.stringify(bad)).toThrow()
    expect(() => validateDiagnostic({ id: id(), event: 'device_log', phase: 'ready', log: { loads: [], incidents: [], stall: { count: 1, reason: 1, ticks: 2, report: [] } }, client })).toThrow()
  })
  it('accepts a pre-link failure only as one fixed category with the link’s phase', () => {
    for (const failure of PRE_LINK_FAILURES) expect(() => validateDiagnostic({ id: id(), event: 'link_failed', phase: 'idle', failure })).not.toThrow()
    for (const bad of [
      { id: id(), event: 'link_failed', phase: 'idle', failure: 'NotFoundError: No device selected.' }, { id: id(), event: 'link_failed', phase: 'idle' },
      { id: id(), event: 'link_failed', phase: 'browser', failure: 'no-device' }, { id: id(), event: 'link_failed', phase: 'idle', failure: 'no-device', base: 'a'.repeat(64) },
      { id: id(), event: 'link_failed', phase: 'idle', failure: 'no-device', modules: [] }, { id: id(), event: 'sync_failed', phase: 'sending', failure: 'no-device' },
    ]) expect(() => validateDiagnostic(bad), JSON.stringify(bad)).toThrow()
  })
  it('stores the new fields for a member who shares under the current version and keeps the 30-day retention', async () => {
    const { db, env, consent, send } = await fixture()
    expect((await consent()).status).toBe(200)
    const failure = { id: id(), event: 'link_failed', phase: 'busy', failure: 'claim-failed', client }
    expect((await send(failure)).status).toBe(200)
    expect(JSON.parse((db.prepare('SELECT data_json FROM octatrack_diagnostic_events').get() as { data_json: string }).data_json)).toEqual(failure)
    db.prepare('UPDATE octatrack_diagnostic_events SET created_at=?').run(new Date(Date.now() - 31 * 86400000).toISOString())
    await cleanupOctatrackDiagnostics(env.DB!)
    expect(db.prepare('SELECT count(*) AS n FROM octatrack_diagnostic_events').get()).toEqual({ n: 0 })
  })
  it('keeps an earlier consent sharing, the newer fields included, and records its text with each report', async () => {
    expect(version).toBe('2026-12-11.1')
    const { db, call, token, consent, send } = await fixture(), earlier = '2026-10-15.1', changedAt = new Date(Date.now() - 86400000).toISOString()
    db.prepare('INSERT INTO octatrack_diagnostic_consent(user_id,enabled,version,changed_at) VALUES(?,?,?,?)').run('member', 1, earlier, changedAt)
    db.prepare('INSERT INTO octatrack_diagnostic_events(user_id,event_id,consent_version,data_json,created_at) VALUES(?,?,?,?,?)').run('member', 'old', earlier, JSON.stringify({ id: 'old', event: 'connected', phase: 'ready' }), changedAt)
    // Members who agreed once keep sharing through a new consent text (owner, 14 Nov 2026).
    expect(await (await call('/octatrack/diagnostics/consent', 'GET', undefined, token)).json()).toMatchObject({ enabled: true, version: earlier, changedAt })
    expect((await send({ id: id(), event: 'connected', phase: 'ready', client })).status).toBe(200)
    expect(db.prepare("SELECT consent_version FROM octatrack_diagnostic_events WHERE event_id!='old'").all()).toEqual([{ consent_version: earlier }])
    expect((await send({ id: id(), event: 'connected', phase: 'ready' }, earlier)).status).toBe(400) // a page from before the new text
    expect((await consent(true, earlier)).status).toBe(400) // a new choice records the current text
    expect((await (await call('/octatrack/diagnostics', 'GET', undefined, token)).json()).events).toHaveLength(2)
  })
})

describe('diagnosticClient', () => {
  it('keeps only families and the main browser version', () => {
    expect(diagnosticClient('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.86 Safari/537.36')).toEqual({ browser: 'chrome', major: 131, os: 'windows' })
    expect(diagnosticClient('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70')).toEqual({ browser: 'edge', major: 131, os: 'windows' })
    expect(diagnosticClient('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15')).toEqual({ browser: 'safari', major: 18, os: 'macos' })
    expect(diagnosticClient('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toEqual({ browser: 'firefox', major: 133, os: 'linux' })
    expect(diagnosticClient('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')).toEqual({ browser: 'chrome', major: 131, os: 'android' })
    expect(diagnosticClient('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toEqual({ browser: 'chrome', major: 131, os: 'chromeos' })
    expect(diagnosticClient('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0', { brands: [{ brand: 'Not A Brand', version: '99' }, { brand: 'Chromium', version: '131' }, { brand: 'Brave', version: '131' }], platform: 'Windows' })).toEqual({ browser: 'brave', major: 131, os: 'windows' })
    expect(diagnosticClient('Node.js/24')).toEqual({ browser: 'other', os: 'other' })
    expect(diagnosticClient('')).toEqual({ browser: 'other', os: 'other' })
  })
})

describe('the machine of an elekloader build failure', () => {
  it('names each builder machine in the build kind, and falls back to plain elekloader', () => {
    expect(DIAGNOSTIC_ELEKLOADER_MACHINES.map(elekloaderBuildKind)).toEqual(['elekloader-digitakt', 'elekloader-digitakt-ii', 'elekloader-digitone', 'elekloader-analog-rytm-mkii'])
    expect(elekloaderBuildKind('octatrack')).toBe('elekloader')
    expect(elekloaderBuildKind('private file name')).toBe('elekloader')
    for (const machine of DIAGNOSTIC_ELEKLOADER_MACHINES)
      expect(validateDiagnostic({ id: crypto.randomUUID(), event: 'build_failed', phase: 'preparing', buildKind: elekloaderBuildKind(machine), error: 'build' })).toBeTruthy()
  })
})

it('takes an Analog Rytm MKII’s own log with its set identity, and nothing of the Octatrack’s with it', async () => {
  const { db, consent, send } = await fixture()
  expect((await consent()).status).toBe(200)
  const load = { seq: 3, boot: 1, minute: 5, cpu: [585, 636], dsp1to4: [0, 0], dsp5to8: [0, 0], samples: 600, playing: 0, frameGap: 0, tickGap: 76 }
  const freeze = { seq: 4, boot: 1, second: 90, kind: 'freeze', a: 9000, cpu: 585, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0), fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false }
  const rytm = { event: 'device_log', phase: 'ready', machine: 'analog-rytm-mkii', set: { crc: 0xf92cbc54, bytes: 237004 } }
  expect((await send({ id: id(), ...rytm, log: { loads: [load], incidents: [freeze] } })).status).toBe(200)
  expect(JSON.parse((db.prepare('SELECT data_json FROM octatrack_diagnostic_events').get() as { data_json: string }).data_json)).toMatchObject({ machine: 'analog-rytm-mkii', set: { crc: 0xf92cbc54, bytes: 237004 } })
  expect(validateDiagnostic({ id: id(), event: 'device_log', phase: 'ready', machine: 'analog-rytm-mkii', log: { loads: [load], incidents: [] } }).machine).toBe('analog-rytm-mkii')
  expect(validateDiagnostic({ id: id(), event: 'device_log', phase: 'ready', machine: 'model-cycles', set: { crc: 0xf2fe7324, bytes: 5764 }, log: { loads: [load], incidents: [freeze] } }).machine).toBe('model-cycles')
  for (const bad of [{ machine: 'octatrack' }, { machine: 'digitakt' }, { base: 'a'.repeat(64) }, { active: 'a'.repeat(64) }, { phase: 'sending' },
    { set: { crc: 1 } }, { set: { crc: -1, bytes: 1 } }, { set: { crc: 1, bytes: 1, label: 'x' } }, { error: 'device' }, { refusal: 1 }, { result: 'ok' }, { busy: 1 }])
    expect(() => validateDiagnostic({ id: id(), ...rytm, ...bad, log: { loads: [load], incidents: [] } })).toThrow()
  // Only a log names a machine, and only a log that names one carries a set.
  expect(() => validateDiagnostic({ id: id(), event: 'connected', phase: 'ready', machine: 'analog-rytm-mkii' })).toThrow()
  expect(() => validateDiagnostic({ id: id(), event: 'connected', phase: 'ready', machine: 'analog-rytm-mkii', set: { crc: 1, bytes: 1 } })).toThrow()
  expect(() => validateDiagnostic({ id: id(), event: 'device_log', phase: 'ready', set: { crc: 1, bytes: 1 }, log: { loads: [load], incidents: [] } })).toThrow()
})
