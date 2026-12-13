import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COMMUNITY_RULES_VERSION } from '../legal/policy'
import { testServer } from './test-server'

const databases: Array<{ close(): void }> = []
const password = 'an owner note test password'
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => Response.json({ id: 'test-email' }))) })
afterEach(() => { vi.unstubAllGlobals(); for (const db of databases.splice(0)) db.close() })
async function fixture() {
  const server = await testServer(); databases.push(server.db)
  async function member(username: string) {
    const email = username + '@example.test'
    expect((await server.call('/auth/register', 'POST', { username, email, password, rulesVersion: COMMUNITY_RULES_VERSION })).status).toBe(202)
    const id = String(server.db.prepare('SELECT id FROM auth_users WHERE email=?').get(email)!.id)
    server.db.prepare('UPDATE auth_users SET emailVerified=1 WHERE id=?').run(id)
    server.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(id)
    async function login() { return (await server.call('/auth/login', 'POST', { email, password })).headers.get('X-Octamod-Session')! }
    return { id, token: await login(), login }
  }
  return { ...server, member }
}

// The beta note is gone (11 Dec 2026); the markers members already left stay theirs: exported, and removed with the account.
describe('stored owner note markers', () => {
  it('no longer serves the note', async () => {
    const { call, member } = await fixture(), owner = await member('noteowner')
    expect((await call('/auth/owner-note', 'GET', undefined, owner.token)).status).toBe(404)
    expect((await call('/auth/owner-note', 'POST', {}, owner.token)).status).toBe(404)
  })
  it('exports the marker privately and removes it with the account', async () => {
    const { call, member, db } = await fixture(), owner = await member('noteexport')
    db.prepare('INSERT INTO member_owner_notes(user_id,note) VALUES(?,?)').run(owner.id, '2026-10-16-beta-3')
    const exported = await call('/auth/data-export', 'POST', { password }, owner.token)
    expect((await exported.json()).data.ownerNotes).toEqual([{ note: '2026-10-16-beta-3', seen_at: expect.any(String) }])
    db.prepare('DELETE FROM account_tokens WHERE user_id=?').run(owner.id)
    db.prepare('DELETE FROM auth_users WHERE id=?').run(owner.id)
    expect(db.prepare('SELECT COUNT(*) AS count FROM member_owner_notes').get()).toEqual({ count: 0 })
  })
})
