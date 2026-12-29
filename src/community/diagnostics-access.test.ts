import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { COMMUNITY_RULES_VERSION } from '../legal/policy'
import { OCTATRACK_DIAGNOSTICS_VERSION as version } from './octatrack-diagnostics-contract'
import { digest } from '../../server/security'
import { testServer } from './test-server'

const databases: DatabaseSync[] = []
const manage = '/admin/diagnostics-access', read = '/admin/octatrack/diagnostics'
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  databases.splice(0).forEach(db => db.close())
})

async function fixture() {
  const server = await testServer(), { db, call } = server
  databases.push(db)
  let verification = ''
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    verification = JSON.parse(String(options.body)).text.match(/#account\/verify\/([^\s]+)/)?.[1] ?? ''
    return Response.json({ id: crypto.randomUUID() })
  }))
  async function signUp(username: string) {
    const email = username + '@example.test', password = 'a long original test passphrase'
    expect((await call('/auth/register', 'POST', { username, email, password, rulesVersion: COMMUNITY_RULES_VERSION, newsletter: false })).status).toBe(202)
    expect((await call('/auth/verify', 'POST', { token: verification, password })).status).toBe(200)
    const session = (await call('/auth/login', 'POST', { email, password })).headers.get('X-Octamod-Session')!
    const userId = String(db.prepare('SELECT id FROM users WHERE username=?').get(username)!.id)
    return { session, userId, username }
  }
  const owner = await signUp('theowner'), reader = await signUp('reader')
  db.prepare('UPDATE users SET is_admin=1 WHERE id=?').run(owner.userId)
  const target = { userId: reader.userId, username: reader.username }
  const status = async () => (await call('/auth/session', 'GET', undefined, reader.session)).json()
  const grant = (days: number) => call(manage, 'PUT', { ...target, days }, owner.session)
  const revoke = (accessUntil: number) => call(manage, 'DELETE', { userId: reader.userId, accessUntil }, owner.session)
  return { ...server, reader, owner, target, status, grant, revoke }
}

describe('temporary diagnostics access for a signed-in member', () => {
  it('lets an administrator confirm and grant one account, then revoke access on the same live session', async () => {
    const { call, db, reader, owner, target, status, grant, revoke } = await fixture()
    const get = (path: string, session = reader.session) => call(path, 'GET', undefined, session)
    expect((await get(read)).status).toBe(403)
    expect((await get(manage, '')).status).toBe(403)
    expect((await get(manage + '?username=reader')).status).toBe(403)
    expect((await call(manage, 'PUT', { ...target, days: 7 }, reader.session)).status).toBe(403)
    const found = await (await get(manage + '?username=%40Reader', owner.session)).json()
    expect(found).toMatchObject({ id: target.userId, username: 'reader', accessUntil: null })
    expect(found).not.toHaveProperty('email')
    expect((await get(manage + '?username=theowner', owner.session)).status).toBe(404)
    expect((await call(manage, 'PUT', { ...target, username: 'someone_else', days: 7 }, owner.session)).status).toBe(409)
    for (const days of [0, -7, 1, 365, '7', null]) {
      expect((await call(manage, 'PUT', { ...target, days }, owner.session)).status).toBe(400)
    }
    expect((await call(manage, 'PUT', { ...target, days: 7, is_admin: 1 }, owner.session)).status).toBe(400)
    expect((await call(manage, 'PUT', { ...target, days: 7 }, owner.session, '', 'https://other.example')).status).toBe(403)

    const event = { id: crypto.randomUUID(), event: 'sync_failed', phase: 'sending', base: 'a'.repeat(64), error: 'device' }
    await call('/octatrack/diagnostics/consent', 'PUT', { enabled: true, version }, owner.session)
    expect((await call('/octatrack/diagnostics', 'POST', { version, data: event }, owner.session)).status).toBe(200)
    const { accessUntil } = await (await grant(30)).json()
    expect(await status()).toMatchObject({ admin: false, user: { diagnosticsUntil: accessUntil, betaTester: false } })
    expect((await grant(90)).status).toBe(409)
    expect(await (await get(manage, owner.session)).json()).toEqual([{ ...found, accessUntil }])
    const reports = await get(read)
    expect(reports.headers.get('Cache-Control')).toBe('no-store')
    expect((await reports.json()).events).toMatchObject([{ username: 'theowner', data: event }])
    expect((await get(read, '')).status).toBe(403)
    expect((await call(read, 'POST', {}, reader.session)).status).toBe(405)
    for (const route of [manage, '/admin/insights', '/admin/diagnostics-mail', '/admin/forum/roles', '/admin/stability']) {
      expect((await get(route)).status).toBe(403)
    }
    expect((await call(manage, 'DELETE', { userId: target.userId, accessUntil }, reader.session)).status).toBe(403)
    const legacy = '9'.repeat(64)
    db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(await digest(legacy), target.userId, Math.floor(Date.now()/1000)+3600)
    expect((await get(read, legacy)).status).toBe(403)
    await call('/octatrack/diagnostics/consent', 'PUT', { enabled: false, version }, owner.session)
    expect((await (await get(read)).json()).events).toEqual([])
    expect((await revoke(accessUntil - 1)).status).toBe(409)
    expect((await revoke(accessUntil)).status).toBe(200)
    expect((await status()).user).not.toHaveProperty('diagnosticsUntil')
    expect((await get(read)).status).toBe(403)
    expect((await get(read, owner.session)).status).toBe(200)
    expect(await (await get(manage, owner.session)).json()).toEqual([])
    expect(db.prepare("SELECT action FROM forum_moderation WHERE actor_id=? AND target=? ORDER BY rowid").all(owner.userId, target.userId))
      .toEqual([{ action: 'diagnostics:grant' }, { action: 'diagnostics:revoke' }])
  })

  it('enforces all three durations and the exact expiry at read time, even while signed in', async () => {
    const { db, call, reader, status, grant, revoke } = await fixture()
    vi.useFakeTimers({ toFake: ['Date'] })
    for (const days of [7, 30, 90]) {
      const now = Date.now(), { accessUntil } = await (await grant(days)).json()
      expect(accessUntil).toBe(now + days * 86400000)
      // Put the boundary just ahead of now, so the real sign-in itself has not expired.
      db.prepare('UPDATE users SET diagnostics_until=? WHERE id=?').run(now + 100, reader.userId)
      expect((await call(read, 'GET', undefined, reader.session)).status).toBe(200)
      vi.setSystemTime(now + 100)
      expect((await status()).user.verified).toBe(true)
      expect((await status()).user).not.toHaveProperty('diagnosticsUntil')
      expect((await call(read, 'GET', undefined, reader.session)).status).toBe(403)
      expect((await revoke(accessUntil)).status).toBe(409)
    }
  })

  it('ends a grant on suspension or loss of verification and refuses grants until restored', async () => {
    const { db, call, reader, grant } = await fixture()
    for (const [field, disabled] of [['suspended', 1], ['email_verified', 0]] as const) {
      expect((await grant(7)).status).toBe(200)
      db.prepare('UPDATE users SET ' + field + '=? WHERE id=?').run(disabled, reader.userId)
      expect((await call(read, 'GET', undefined, reader.session)).status).toBe(403)
      expect((await grant(7)).status).toBe(409)
      db.prepare('UPDATE users SET ' + field + '=? WHERE id=?').run(1 - disabled, reader.userId)
      expect((await call(read, 'GET', undefined, reader.session)).status).toBe(403)
    }
  })
})
