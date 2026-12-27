import { afterEach, describe, expect, it, vi } from 'vitest'
import { testServer } from './test-server'
import { cleanupForumMedia } from '../../server/forum-media'
import { digest } from '../../server/security'

const close: (() => void)[] = []
afterEach(() => { for (const fn of close.splice(0)) fn() })

async function fixture() {
  const { db, call, env } = await testServer()
  close.push(() => db.close())
  const token = 'ab'.repeat(32)
  db.prepare("INSERT INTO users(id,display_name,username,email_verified) VALUES('one','one','one',1)").run()
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,'one',?)").run(await digest(token), Math.floor(Date.now()/1000)+600)
  const remove = vi.fn(async () => {})
  env.MEDIA = { delete: remove, async get() { return null }, async put() {} }
  const upload = () => {
    const id = crypto.randomUUID()
    db.prepare(`INSERT INTO forum_media(id,user_id,kind,mime,bytes,object_key,created_at)
      VALUES(?,'one','image','image/png',100,?,datetime('now','-25 hours'))`).run(id,id)
    return { id }
  }
  const create = (ids: {id:string}[]) => call('/forum/threads','POST',{ title: 'Test thread', body: 'Opening post', category: 'general', attachments: ids },token)
  const reply = (thread: string, ids: {id:string}[]) => call('/forum/threads/'+thread+'/replies','POST',{ body: 'A new reply', attachments: ids },token)
  return { db, call, env, remove, upload, create, reply }
}

describe('forum post links', () => {
  it.each([30,31,60,61])('links to visible position %i after deletion, counting a moderated placeholder', async position => {
    const f = await fixture()
    f.db.prepare("INSERT INTO forum_threads(id,user_id,title,category) VALUES('discussion','one','Example thread','general')").run()
    const insert = f.db.prepare(`INSERT INTO forum_posts(id,thread_id,user_id,body,hidden,created_at)
      VALUES(?,'discussion','one','A reply',?,'2026-01-01 01:00:00')`)
    for (let n=1; n<=position; n++) insert.run('p'+n, n===2 ? 2 : n===3 ? 1 : 0)
    const result = await f.reply('discussion', [])
    expect(result.status).toBe(201)
    const { id, page } = await result.json()
    expect(page).toBe(Math.floor((position-1)/30))
    const recent = await (await f.call('/forum/recent-posts')).json()
    expect(recent[0]).toMatchObject({ id, page })
    const list = await (await f.call('/forum/threads')).json()
    expect(list.threads[0]).toMatchObject({ last_post_id: id, last_post_page: page })
    const detail = await (await f.call('/forum/threads/discussion?page='+page)).json()
    expect(detail.posts.at(-1).id).toBe(id)
    expect(detail.hasMore).toBe(false)
  })
})

describe('forum attachment ownership', () => {
  it('keeps already published files out of cleanup', async () => {
    const f = await fixture(), file = f.upload()
    expect((await f.create([file])).status).toBe(201)
    await cleanupForumMedia(f.env)
    expect(f.remove).not.toHaveBeenCalled()
  })
  it('refuses the whole thread or reply while deletion is in flight and can retry a bucket failure', async () => {
    const f = await fixture(), { id } = await (await f.create([])).json()
    const expired = f.upload()
    f.remove.mockImplementationOnce(async () => {
      const other = f.upload()
      expect((await f.create([expired,other])).status).toBe(400)
      expect((await f.reply(id,[expired,other])).status).toBe(400)
      expect(f.db.prepare('SELECT post_id FROM forum_media WHERE id=?').get(other.id)).toEqual({post_id:null})
      expect(f.db.prepare("SELECT id FROM forum_threads WHERE user_id='one'").all()).toEqual([{id}])
      expect(f.db.prepare("SELECT id FROM forum_posts WHERE user_id='one'").all()).toHaveLength(1)
      throw new Error('bucket unavailable')
    })
    await expect(cleanupForumMedia(f.env)).rejects.toThrow('bucket unavailable')
    expect(f.db.prepare('SELECT removed FROM forum_media WHERE id=?').get(expired.id)).toEqual({removed:1})
    await cleanupForumMedia(f.env)
    expect(f.db.prepare('SELECT id FROM forum_media').all()).toEqual([])
  })
  it('rechecks every file inside the publishing batch', async () => {
    const f = await fixture(), a = f.upload(), b = f.upload()
    const db = f.env.DB!, batch = db.batch.bind(db)
    vi.spyOn(db,'batch').mockImplementationOnce(async statements => {
      f.db.prepare('UPDATE forum_media SET removed=1 WHERE id=?').run(b.id)
      return batch(statements)
    })
    expect((await f.create([a,b])).status).toBe(400)
    expect(f.db.prepare("SELECT id FROM forum_threads WHERE user_id='one'").all()).toEqual([])
    expect(f.db.prepare('SELECT id FROM forum_media WHERE post_id IS NOT NULL').all()).toEqual([])
  })
})
