import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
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

describe('bookmarks replace likes', () => {
  it('bookmarks every liked module once and empties the likes', () => {
    const db = new DatabaseSync(':memory:'); databases.push(db)
    const migration = (name: string) => db.exec(readFileSync(new URL('../../migrations/' + name, import.meta.url), 'utf8'))
    migration('0001_community.sql'); migration('0113_module_bookmarks.sql')
    for (const id of ['one', 'two']) db.prepare("INSERT INTO users(id,display_name) VALUES(?,?)").run(id, id)
    db.prepare("INSERT INTO module_bookmarks(user_id,module_id,created_at) VALUES('one','miniverb','2026-12-07 10:00:00')").run()
    db.exec('PRAGMA foreign_keys=OFF') // a like left by a removed account
    for (const [module, user] of [['miniverb', 'one'], ['tapeecho', 'one'], ['miniverb', 'two'], ['remix-tapeecho', 'two'], ['miniverb', 'gone']]) db.prepare('INSERT INTO likes(module_id,user_id) VALUES(?,?)').run(module, user)
    db.exec('PRAGMA foreign_keys=ON')
    migration('0117_bookmarks_absorb_likes.sql')
    expect(db.prepare('SELECT user_id,module_id FROM module_bookmarks ORDER BY user_id,module_id').all().map(row => row.user_id + ':' + row.module_id))
      .toEqual(['one:miniverb', 'one:tapeecho', 'two:miniverb', 'two:remix-tapeecho'])
    expect(db.prepare("SELECT created_at FROM module_bookmarks WHERE user_id='one' AND module_id='miniverb'").get()).toEqual({ created_at: '2026-12-07 10:00:00' })
    expect(db.prepare('SELECT COUNT(*) AS n FROM likes').get()).toEqual({ n: 0 })
  })
})
