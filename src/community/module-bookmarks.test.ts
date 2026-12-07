import { afterEach, describe, expect, it } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { digest } from '../../server/security'
import { BOOKMARK_LIMIT } from './bookmarks-contract'

const databases: DatabaseSync[] = []
afterEach(() => { for (const db of databases.splice(0)) db.close() })
async function fixture(createdAt: string | number = new Date().toISOString(), verified = 1) {
  const server = await testServer(); databases.push(server.db)
  const id = 'bookmark-member', token = 'b'.repeat(64)
  server.db.prepare("INSERT INTO users(id,display_name,username,email_verified) VALUES(?,'Member','member',?)").run(id, verified)
  server.db.prepare("INSERT INTO auth_users(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,'Member','member@example.test',1,?,?)").run(id, createdAt, createdAt)
  server.db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(await digest(token), id, Math.floor(Date.now() / 1000) + 600)
  return { ...server, id, token }
}

describe('module bookmarks API', () => {
  it('keeps a member’s bookmarks newest first and removes them one by one', async () => {
    const { call, token } = await fixture()
    expect(await (await call('/bookmarks', 'GET', undefined, token)).json()).toEqual({ ids: [] })
    expect((await call('/bookmarks/miniverb', 'PUT', undefined, token)).status).toBe(200)
    const digitakt = await call('/bookmarks/digitakt-digiperform', 'PUT', undefined, token)
    expect(await digitakt.json()).toEqual({ ids: ['digitakt-digiperform', 'miniverb'] })
    expect((await call('/bookmarks/miniverb', 'PUT', undefined, token)).status).toBe(200) // twice is once
    expect(await (await call('/bookmarks/miniverb', 'DELETE', undefined, token)).json()).toEqual({ ids: ['digitakt-digiperform'] })
  })

  it('refuses visitors, unverified members, unknown modules and malformed claims', async () => {
    const { call, token, db, id } = await fixture()
    expect((await call('/bookmarks')).status).toBe(401)
    expect((await call('/bookmarks/miniverb', 'PUT')).status).toBe(401)
    expect((await call('/bookmarks/no-such-module', 'PUT', undefined, token)).status).toBe(404)
    expect((await call('/bookmarks/miniverb', 'PUT', { claim: 'everything' }, token)).status).toBe(400)
    expect((await call('/bookmarks', 'POST', {}, token)).status).toBe(405)
    db.prepare('UPDATE users SET email_verified=0 WHERE id=?').run(id)
    expect((await call('/bookmarks/miniverb', 'PUT', undefined, token)).status).toBe(403)
  })

  it('says whether the account is new when a held bookmark is claimed', async () => {
    const fresh = await fixture()
    expect(await (await fresh.call('/bookmarks/miniverb', 'PUT', { claim: 'create-account' }, fresh.token)).json()).toEqual({ ids: ['miniverb'], newAccount: true })
    expect(await (await fresh.call('/bookmarks?claim=create-account', 'GET', undefined, fresh.token)).json()).toEqual({ ids: ['miniverb'], newAccount: true })
    const old = await fixture('2026-01-01T00:00:00.000Z')
    expect(await (await old.call('/bookmarks/miniverb', 'PUT', { claim: 'sign-in' }, old.token)).json()).toEqual({ ids: ['miniverb'], newAccount: false })
  })

  it(`stops at ${BOOKMARK_LIMIT} bookmarks`, async () => {
    const { call, token, db, id } = await fixture()
    const insert = db.prepare('INSERT INTO module_bookmarks(user_id,module_id) VALUES(?,?)')
    for (let index = 0; index < BOOKMARK_LIMIT; index++) insert.run(id, 'gone-' + index)
    expect((await call('/bookmarks/miniverb', 'PUT', undefined, token)).status).toBe(409)
  })
})
