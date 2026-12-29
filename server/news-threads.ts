import type { Database, Statement } from './platform'
import { SYSTEM_AUTHOR } from './module-threads'
import { publicNewsMails } from './news-mail'
import { BASE_MACHINE_NAMES, BASE_RELEASES, type BaseMachineId, type BaseRelease } from '../src/components/base-releases'
import { newsBaseThreadId, newsMailThreadId } from '../src/news/news-threads'

/** The forum machine a base's thread is filed under (src/devices/registry.ts ids). */
const FORUM_MACHINE: Record<BaseMachineId, string> = { 'digitakt-ii': 'digitakt-ii', octatrack: 'octatrack', rytm: 'analog-rytm-mkii', zoom: 'zoom-ms-70cdr' }
const REPOSITORY = 'https://github.com/repeat98/modwerk'

/** The opening post of a base release's thread: what changed, as the News page lists it, and the release note. */
export function baseReleaseIntro(machine: BaseMachineId, release: BaseRelease) {
  return [`${BASE_MACHINE_NAMES[machine]} base${release.version ? ' ' + release.version : ''}: ${release.title}.`, '',
    ...release.changes.map(change => `- **${change.area}** ${change.detail}`), '',
    `[${release.noteLabel ?? 'Full release note'}](${REPOSITORY}/blob/main/changelog/${release.note}.md) · [All news](https://modwerk.app/news/)`,
    '', 'Questions, findings and feedback about this release go here.'].join('\n')
}
const baseTitle = (machine: BaseMachineId, release: BaseRelease) => `${BASE_MACHINE_NAMES[machine]} base${release.version ? ' ' + release.version : ''}: ${release.title}`

/** Every post on the News page gets one official discussion thread, where members comment and like: a news mail's thread
 * opens with the mail as it went out, a base release's with its changes. Fixed ids make repeated runs harmless, and the
 * threads are created when the page is read, so a mail queued today has its thread as soon as it is public. */
export async function ensureNewsThreads(db: Database) {
  const mails = await publicNewsMails(db)
  const existing = new Set((await db.prepare("SELECT id FROM forum_threads WHERE id>='news-' AND id<'news.'").all<{ id: string }>()).results.map(row => row.id))
  const statements: Statement[] = []
  const thread = (id: string, title: string, machine: string | null, body: string) => {
    if (existing.has(id)) return
    existing.add(id)
    statements.push(db.prepare("INSERT OR IGNORE INTO forum_threads(id,user_id,title,category,machine) VALUES(?,?,?,'general',?)").bind(id, SYSTEM_AUTHOR, title.slice(0, 200), machine),
      db.prepare('INSERT OR IGNORE INTO forum_posts(id,thread_id,user_id,body) VALUES(?,?,?,?)').bind(id, id, SYSTEM_AUTHOR, body))
  }
  for (const mail of mails) thread(newsMailThreadId(mail.id), mail.subject, null, mail.body)
  for (const machine of Object.keys(BASE_RELEASES) as BaseMachineId[]) for (const release of BASE_RELEASES[machine] ?? []) thread(newsBaseThreadId(machine, release), baseTitle(machine, release), FORUM_MACHINE[machine], baseReleaseIntro(machine, release))
  for (let start = 0; start < statements.length; start += 80) await db.batch(statements.slice(start, start + 80))
  return { mails, created: statements.length / 2 }
}

export type NewsThreadCounts = { replies: number; likes: number; voted: boolean }
/** Each news thread's replies and likes, and whether this member liked it. */
export async function newsThreadCounts(db: Database, memberId?: string): Promise<Record<string, NewsThreadCounts>> {
  const opening = '(SELECT p.id FROM forum_posts p WHERE p.thread_id=t.id ORDER BY p.created_at,p.rowid LIMIT 1)'
  const rows = (await db.prepare(`SELECT t.id,(SELECT MAX(COUNT(*)-1,0) FROM forum_posts p WHERE p.thread_id=t.id AND p.hidden=0) AS replies,
    (SELECT COUNT(*) FROM forum_reactions r WHERE r.post_id=${opening}) AS likes,EXISTS(SELECT 1 FROM forum_reactions r WHERE r.post_id=${opening} AND r.user_id=?) AS voted
    FROM forum_threads t WHERE t.id>='news-' AND t.id<'news.' AND t.hidden=0`).bind(memberId ?? '').all<{ id: string; replies: number; likes: number; voted: number }>()).results
  return Object.fromEntries(rows.map(row => [row.id, { replies: row.replies, likes: row.likes, voted: !!row.voted }]))
}

/** The feed's latest mail or comment, for the sidebar's unread dot (src/news/news-unread.ts): one instant, nothing else. */
export async function latestNewsActivity(db: Database): Promise<string | null> {
  const row = await db.prepare(`SELECT MAX(value) AS latest FROM (
    SELECT COALESCE(scheduled_at,created_at) AS value FROM news_campaigns WHERE status IN ('sending','sent') AND beta_invitation=0
    UNION ALL SELECT p.created_at FROM forum_posts p JOIN forum_threads t ON t.id=p.thread_id WHERE t.id>='news-' AND t.id<'news.' AND t.hidden=0 AND p.hidden=0)`).first<{ latest: string | null }>()
  return row?.latest ?? null
}
