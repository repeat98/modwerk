import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { communityModule } from './modules'
import { milestonesReached, milestoneText } from './module-milestones'
import { notificationLines } from './notification-text'
import type { BellItem } from './notification-contract'
import { recordModuleMilestones } from '../../server/module-milestones'
import { claimDeclaredModules } from '../../server/module-claims'
import { ensureModuleThreads } from '../../server/module-threads'
import { sendActivityDigests } from '../../server/activity-mail'
import { digest, token } from '../../server/security'

type Mail = { subject: string; to: string[]; text: string }
const databases: DatabaseSync[] = [], sent: Mail[] = []
beforeEach(() => { sent.length = 0; vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => { sent.push(JSON.parse(String(options.body))); return Response.json({ id: crypto.randomUUID() }) })) })
afterEach(() => { vi.unstubAllGlobals(); for (const db of databases.splice(0)) db.close() })

async function fixture() {
  const server = await testServer(); databases.push(server.db)
  const db = server.db, author = communityModule('miniverb')!.author
  // The maintainer's member account signs in with the same GitHub account as their developer identity.
  const session = token()
  db.prepare("INSERT INTO users(id,display_name,username,email_verified) VALUES('maker','maker','maker',1)").run()
  db.prepare("INSERT INTO auth_users(id,name,email,emailVerified,createdAt,updatedAt) VALUES('maker','maker','maker@example.test',1,0,0)").run()
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(await digest(session), 'maker', Math.floor(Date.now() / 1000) + 600)
  db.prepare("INSERT INTO users(id,display_name,github_id,github_login) VALUES('maker-dev',?,'4242',?)").run('@' + author, author.toLowerCase())
  db.prepare("INSERT INTO auth_accounts(id,accountId,providerId,userId,createdAt,updatedAt) VALUES('link','4242','github','maker',?,?)").run(new Date().toISOString(), new Date().toISOString())
  const downloads = (moduleId: string, count: number) => db.prepare('INSERT INTO module_downloads(module_id,downloads) VALUES(?,?) ON CONFLICT(module_id) DO UPDATE SET downloads=excluded.downloads').run(moduleId, count)
  let fans = 0
  const likes = (moduleId: string, count: number) => { for (let i = 0; i < count; i++) { const id = 'fan' + ++fans; db.prepare('INSERT INTO users(id,display_name) VALUES(?,?)').run(id, id); db.prepare('INSERT INTO module_bookmarks(module_id,user_id) VALUES(?,?)').run(moduleId, id) } }
  const bell = async () => (await (await server.call('/notifications', 'GET', undefined, session)).json()).items as BellItem[]
  const run = () => recordModuleMilestones(server.env.DB!)
  return { ...server, downloads, likes, bell, run }
}

describe('module milestones', () => {
  it('counts fixed steps, then every further thousand, and words them for the bell', () => {
    expect(milestonesReached('downloads', 9)).toEqual([])
    expect(milestonesReached('downloads', 260)).toEqual([10, 50, 100, 250])
    expect(milestonesReached('downloads', 3100)).toEqual([10, 50, 100, 250, 500, 1000, 2000, 3000])
    expect(milestonesReached('likes', 30)).toEqual([10, 25])
    expect(milestoneText('Mini Verb', 'downloads:1000')).toBe('Mini Verb reached 1,000 downloads')
    expect(milestoneText('Mini Verb', 'nonsense')).toBe('Mini Verb reached a milestone')
  })

  it('records the history silently once, then tells the claimed maintainer about each new milestone once', async () => {
    const f = await fixture()
    await claimDeclaredModules(f.env.DB!)
    f.downloads('miniverb', 120)
    expect(await f.run()).toEqual({ announced: 0 })
    expect(f.db.prepare("SELECT threshold FROM module_milestones WHERE module_id='miniverb' ORDER BY threshold").all().map(row => row.threshold)).toEqual([10, 50, 100])
    f.downloads('miniverb', 1050); f.likes('miniverb', 10)
    // Passing 250, 500 and 1,000 at once is one line: the highest.
    expect(await f.run()).toEqual({ announced: 2 })
    expect(await f.run()).toEqual({ announced: 0 })
    const items = await f.bell()
    expect(items.map(item => [item.kind, item.excerpt]).sort()).toEqual([['module_milestone', 'downloads:1000'], ['module_milestone', 'likes:10']])
    expect(notificationLines(items).map(line => [line.text, line.official]).sort()).toEqual([['Mini Verb reached 1,000 downloads', true], ['Mini Verb reached 10 bookmarks', true]])
    // A count that drops and climbs back stays quiet; the digest mails the milestones without waiting for a release.
    f.downloads('miniverb', 900); await f.run(); f.downloads('miniverb', 1001)
    expect(await f.run()).toEqual({ announced: 0 })
    expect(await sendActivityDigests(f.env, f.env.DB!, new Date(Date.now() + 15 * 60000))).toEqual({ sent: 1 })
    expect(sent[0].to).toEqual(['maker@example.test'])
    expect(sent[0].text).toContain('Mini Verb reached 1,000 downloads')
  })

  it('records a milestone nobody has claimed without notifying anyone', async () => {
    const f = await fixture()
    await f.run()
    f.downloads('miniverb', 10)
    expect(await f.run()).toEqual({ announced: 1 })
    expect(await f.bell()).toEqual([])
    expect(f.db.prepare("SELECT COUNT(*) AS count FROM module_milestones WHERE module_id='miniverb'").get()!.count).toBe(1)
  })
})

describe('declared maintainer claims', () => {
  it('claims once, follows the module thread, and leaves a handle two identities share alone', async () => {
    const f = await fixture(), declared = (await import('./modules')).developerModules(communityModule('miniverb')!.author).length
    await ensureModuleThreads(f.env.DB!)
    expect(await claimDeclaredModules(f.env.DB!)).toBe(declared)
    expect(await claimDeclaredModules(f.env.DB!)).toBe(0)
    expect(f.db.prepare("SELECT COUNT(*) AS count FROM forum_follows WHERE user_id='maker-dev' AND thread_id='module-miniverb'").get()!.count).toBe(1)
    // Another live identity with the same handle (a renamed GitHub account) makes the handle ambiguous.
    f.db.exec("DELETE FROM module_maintainers; INSERT INTO users(id,display_name,github_id,github_login) VALUES('twin','@twin','99','" + communityModule('miniverb')!.author.toLowerCase() + "')")
    expect(await claimDeclaredModules(f.env.DB!)).toBe(0)
  })
})
