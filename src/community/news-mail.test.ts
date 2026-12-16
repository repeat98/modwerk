import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { COMMUNITY_RULES_VERSION } from '../legal/policy'
import { digest } from '../../server/security'
import { sendNewsMail } from '../../server/news-mail'
import { NEWS_EMAIL_VERSION, renderNewsEmail } from '../../server/news-email-template'
import { FONT_FACE, LOGO_SRC } from '../../server/email-layout'
import worker from '../../worker'

/** The shell's own logo picture and web font, so a check for other pictures and remote loads can look past them. */
const withoutShell = (html: string) => html.replace(FONT_FACE, '').replace(new RegExp(`<img src="${LOGO_SRC.replace(/\./g, '\\.')}"[^>]*>`), '')

type Sent = { to: string[]; subject: string; text: string; html: string; headers?: Record<string, string> }
const databases: DatabaseSync[] = [], messages: Sent[] = [], keys: string[] = [], password = 'a long original test passphrase'
let provider: () => Promise<Response>
beforeEach(() => {
  messages.length = 0; keys.length = 0
  provider = async () => Response.json({ id: crypto.randomUUID() })
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    // The hourly run also polls the site's release inventory; a 404 there means "nothing published yet".
    if (url !== 'https://api.resend.com/emails') return new Response('', { status: 404 })
    messages.push(JSON.parse(String(options.body)))
    keys.push(new Headers(options.headers).get('Idempotency-Key')!)
    return provider()
  }))
})
afterEach(() => { vi.unstubAllGlobals(); for (const db of databases.splice(0)) db.close() })

async function fixture() {
  const server = await testServer(); databases.push(server.db)
  server.env.AUTH_BASE_URL = 'https://api.example.test/api/auth'
  async function member(username: string, newsletter = true, verify = true) {
    const email = username + '@example.test'
    expect((await server.call('/auth/register', 'POST', { rulesVersion: COMMUNITY_RULES_VERSION, username, email, password, newsletter })).status).toBe(202)
    const id = String(server.db.prepare('SELECT id FROM auth_users WHERE email=?').get(email)!.id)
    if (!verify) return { id, email, session: '' }
    const token = [...messages].reverse().find(message => message.to[0] === email)!.text.match(/#account\/verify\/([^\s]+)/)![1]
    expect((await server.call('/auth/verify', 'POST', { token, password })).status).toBe(200)
    const login = await server.call('/auth/login', 'POST', { email, password })
    return { id, email, session: login.headers.get('X-Octamod-Session')! }
  }
  const { token: admin } = await (await server.call('/auth/admin', 'POST', { key: 'e'.repeat(64) })).json()
  const news = async (body: Record<string, unknown>) => (await server.call('/admin/news', 'POST', body, '', admin)).json() as Promise<{ id: string }>
  const overview = async () => (await server.call('/admin/news', 'GET', undefined, '', admin)).json() as Promise<{ optIns: number; dailyLimit: number; testAvailable: boolean; campaigns: Record<string, unknown>[] }>
  const act = (id: string, action: string) => server.call('/admin/news/' + id + '/' + action, 'POST', {}, '', admin)
  const delivery = (id: string, memberId: string) => server.db.prepare('SELECT status,attempts,idempotency_key FROM news_deliveries WHERE campaign_id=? AND member_id=?').get(id, memberId) as { status: string; attempts: number; idempotency_key: string } | undefined
  const run = () => { messages.length = 0; keys.length = 0; return sendNewsMail(server.env, server.env.DB!) }
  return { ...server, member, admin, news, overview, act, delivery, run }
}
const campaign = { subject: 'What landed on Modwerk in October', body: 'Hi,\n\n## New modules\n\n- [Mini Verb](https://modwerk.app/#module/miniverb) — new\n\nSee you around,\nJannik' }

describe('news mail campaigns', () => {
  it('lets only administrators compose news and counts the members whose consent is current', async () => {
    const { call, member, news, overview, admin } = await fixture()
    const reader = await member('readerone'), other = await member('othertwo', false)
    await member('unverified', true, false)
    expect((await call('/admin/news', 'GET', undefined, reader.session)).status).toBe(403)
    expect((await call('/admin/news', 'POST', campaign, other.session)).status).toBe(403)
    expect((await call('/admin/news', 'GET')).status).toBe(403)
    expect((await overview()).optIns).toBe(1)
    expect((await call('/admin/news', 'POST', { ...campaign, subject: 'no' }, '', admin)).status).toBe(400)
    expect((await call('/admin/news', 'POST', { ...campaign, body: 'bad\u0007' }, '', admin)).status).toBe(400)
    const { id } = await news(campaign)
    expect(id).toMatch(/^[a-f0-9]{32}$/)
    expect((await call('/admin/news/' + id, 'PATCH', { ...campaign, subject: 'Edited subject' }, '', admin)).status).toBe(200)
    const listed = await overview()
    expect(listed.campaigns).toMatchObject([{ id, subject: 'Edited subject', body: campaign.body, status: 'draft', recipient_count: 0, sent: 0, queued: 0, template_version: NEWS_EMAIL_VERSION }])
    expect(JSON.stringify(listed)).not.toContain('@example.test')
    expect(listed.testAvailable).toBe(false)
    expect((await call('/admin/news/' + id, 'DELETE', undefined, '', admin)).status).toBe(200)
    expect((await overview()).campaigns).toEqual([])
  })

  // Five real account flows, provider pacing and the hourly scheduler need headroom on shared CI runners.
  it('sends a queued campaign once per consenting member, rechecking consent at send time', async () => {
    const { call, member, news, act, delivery, run, db, env, overview, admin } = await fixture()
    const first = await member('firstone'), second = await member('secondtwo'), declined = await member('declined', false), suspended = await member('suspended'), withdrawn = await member('withdrawn')
    const { id } = await news(campaign)
    expect(await (await act(id, 'queue')).json()).toEqual({ ok: true, recipients: 4 })
    expect((await act(id, 'queue')).status).toBe(409)
    expect((await call('/admin/news/' + id, 'PATCH', campaign, '', admin)).status).toBe(409)
    db.prepare('UPDATE users SET suspended=1 WHERE id=?').run(suspended.id)
    expect((await call('/auth/news', 'PATCH', { enabled: false }, withdrawn.session)).status).toBe(200)
    expect(await run()).toEqual({ sent: 2, queued: 0 })
    expect(messages.map(message => message.to[0]).sort()).toEqual([first.email, second.email].sort())
    expect(delivery(id, declined.id)).toBeUndefined()
    expect(delivery(id, suspended.id)).toMatchObject({ status: 'skipped', attempts: 0 })
    expect(delivery(id, withdrawn.id)).toMatchObject({ status: 'skipped' })
    expect(delivery(id, first.id)).toMatchObject({ status: 'sent', attempts: 1, idempotency_key: 'news-' + await digest(id + ':' + first.id) })
    expect(keys.sort()).toEqual([delivery(id, first.id)!.idempotency_key, delivery(id, second.id)!.idempotency_key].sort())
    const message = messages.find(item => item.to[0] === first.email)!
    expect(message.subject).toBe(campaign.subject)
    expect(message.headers).toMatchObject({ 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
    expect(message.headers!['List-Unsubscribe']).toMatch(/^<https:\/\/api\.example\.test\/api\/news\/unsubscribe\?token=[^>]+>$/)
    expect(message.html).toContain('<a href="https://modwerk.app/#module/miniverb"')
    expect(message.html).toContain('<li style="margin:0 0 8px;">')
    expect(message.html).toContain('href="https://octamod.test/?utm_source=mail-news#account/notifications"')
    expect(withoutShell(message.html)).not.toMatch(/<script|<img|<iframe|<form/i)
    expect(message.text).toContain('Mini Verb (https://modwerk.app/#module/miniverb)')
    expect(message.text).toContain('https://octamod.test/?utm_source=mail-news#account/notifications')
    expect((await overview()).campaigns[0]).toMatchObject({ status: 'sent', recipient_count: 4, sent: 2, skipped: 2, failed: 0, queued: 0 })
    expect(db.prepare("SELECT accepted,failed,limited FROM account_mail_daily WHERE purpose='news'").get()).toEqual({ accepted: 2, failed: 0, limited: 0 })
    // A second run, including the minute trigger, never mails the campaign again.
    expect(await run()).toEqual({ sent: 0, queued: 0 })
    const jobs: Promise<unknown>[] = []
    worker.scheduled({ cron: '* * * * *' }, env, { waitUntil: job => { jobs.push(job) } })
    await Promise.all(jobs)
    expect(messages).toHaveLength(0)
  }, 15000)

  it('holds a retired template before claiming an attempt or spending the next invitation’s budget', async () => {
    const { env, db, member, news, act, run, overview, delivery } = await fixture()
    env.NEWS_MAIL_DAILY_LIMIT = '1'
    const reader = await member('invitednext')
    const previous = await news(campaign)
    await act(previous.id, 'queue')
    db.prepare('UPDATE news_campaigns SET template_version=? WHERE id=?').run('retired-news', previous.id)
    const original = delivery(previous.id, reader.id)
    const invitation = await news({ subject: 'Try the beta', body: '[Join the beta]({{beta-invitation}})', betaInvitation: true })
    await act(invitation.id, 'queue')
    expect(await run()).toEqual({ sent: 1, queued: 1 })
    expect(messages.map(message => message.subject)).toEqual(['Try the beta'])
    expect(delivery(invitation.id, reader.id)).toMatchObject({ status: 'sent', attempts: 1 })
    expect((await overview()).campaigns.find(row => row.id === previous.id)).toMatchObject({ templateUnavailable: true, queued: 1 })
    expect(await run()).toEqual({ sent: 0, queued: 1 })
    expect(delivery(previous.id, reader.id)).toEqual(original)
    expect(db.prepare("SELECT accepted,limited FROM account_mail_daily WHERE purpose='news'").get()).toEqual({ accepted: 1, limited: 0 })
  })

  it('keeps within the daily news budget without touching the account mail budget', async () => {
    const { member, news, act, run, db, call, env } = await fixture()
    env.NEWS_MAIL_DAILY_LIMIT = '1'
    for (const name of ['budgetone', 'budgettwo', 'budgetthree']) await member(name)
    const { id } = await news(campaign)
    await act(id, 'queue')
    expect(await run()).toEqual({ sent: 1, queued: 2 })
    expect(messages).toHaveLength(1)
    expect(db.prepare("SELECT accepted,limited FROM account_mail_daily WHERE purpose='news'").get()).toEqual({ accepted: 1, limited: 1 })
    expect(db.prepare("SELECT status FROM news_campaigns WHERE id=?").get(id)).toEqual({ status: 'sending' })
    // Verification mail still goes out: its budget is separate from the news cap.
    expect((await call('/auth/register', 'POST', { rulesVersion: COMMUNITY_RULES_VERSION, username: 'latecomer', email: 'latecomer@example.test', password, newsletter: false })).status).toBe(202)
    expect(messages.at(-1)!.to).toEqual(['latecomer@example.test'])
    expect(db.prepare("SELECT limited FROM account_mail_daily WHERE purpose='verify'").get()).toEqual({ limited: 0 })
  })

  it('retries a failed delivery with the same key and gives it up after three attempts', async () => {
    const { member, news, act, delivery, run, db } = await fixture()
    const reader = await member('retryone')
    const { id } = await news(campaign)
    await act(id, 'queue')
    provider = async () => new Response('upstream', { status: 500 })
    const attempt = async (attempts: number) => {
      db.prepare('UPDATE news_deliveries SET attempted_at=attempted_at-400 WHERE campaign_id=?').run(id)
      expect(await run()).toEqual({ sent: 0, queued: attempts < 3 ? 1 : 0 })
      expect(messages).toHaveLength(1)
      expect(delivery(id, reader.id)).toMatchObject({ status: attempts < 3 ? 'queued' : 'failed', attempts, idempotency_key: keys[0] })
    }
    await attempt(1)
    // Within the retry window nothing is attempted again.
    expect(await run()).toEqual({ sent: 0, queued: 1 }); expect(messages).toHaveLength(0)
    await attempt(2); await attempt(3)
    expect(db.prepare('SELECT status FROM news_campaigns WHERE id=?').get(id)).toEqual({ status: 'sent' })
    expect(db.prepare("SELECT failed FROM account_mail_daily WHERE purpose='news'").get()).toEqual({ failed: 3 })
  })

  it('withdraws consent through the one-click unsubscribe without a session', async () => {
    const { call, member, news, act, run, db } = await fixture()
    const reader = await member('unsubone')
    const { id } = await news(campaign)
    await act(id, 'queue')
    await run()
    const oneClick = messages[0].headers!['List-Unsubscribe'].slice(1, -1), token = new URL(oneClick).searchParams.get('token')!
    // Always change the MAC: a valid token can already end in 0.
    const tampered = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0')
    expect((await call('/news/unsubscribe?token=' + encodeURIComponent(tampered), 'POST', undefined)).status).toBe(400)
    expect(db.prepare('SELECT enabled FROM account_news_preferences WHERE user_id=?').get(reader.id)).toEqual({ enabled: 1 })
    expect((await call('/news/unsubscribe?token=' + encodeURIComponent(token), 'POST', undefined)).status).toBe(200)
    expect(db.prepare('SELECT enabled,consent_version FROM account_news_preferences WHERE user_id=?').get(reader.id)).toEqual({ enabled: 0, consent_version: null })
    expect(await (await call('/auth/news', 'GET', undefined, reader.session)).json()).toMatchObject({ enabled: false })
    // The activity unsubscribe token does not withdraw news consent, and vice versa: separate purposes, separate keys.
    expect((await call('/notifications/unsubscribe?token=' + encodeURIComponent(token), 'POST', undefined)).status).toBe(400)
    expect((await call('/news/unsubscribe', 'POST', { token })).status).toBe(200)
  })

  it('sends a test to the signed-in administrator only, and cancels a queued campaign', async () => {
    const { call, member, news, act, delivery, run, db, admin } = await fixture()
    const owner = await member('ownerone'), reader = await member('readertwo')
    const { id } = await news(campaign)
    messages.length = 0; keys.length = 0
    expect((await act(id, 'test')).status).toBe(400)
    expect(messages).toHaveLength(0)
    db.prepare('UPDATE users SET is_admin=1 WHERE id=?').run(owner.id)
    expect(await (await call('/admin/news', 'GET', undefined, owner.session)).json()).toMatchObject({ testAvailable: true, optIns: 2 })
    expect((await call('/admin/news/' + id + '/test', 'POST', {}, owner.session)).status).toBe(200)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ to: [owner.email], subject: '[Test] ' + campaign.subject })
    expect(keys.at(-1)).toMatch(/^news-test-[a-f0-9]{64}$/)
    expect(delivery(id, owner.id)).toBeUndefined()
    expect((await act(id, 'cancel')).status).toBe(409)
    await act(id, 'queue')
    expect((await call('/admin/news/' + id, 'DELETE', undefined, '', admin)).status).toBe(409)
    expect((await act(id, 'cancel')).status).toBe(200)
    expect(db.prepare('SELECT status FROM news_campaigns WHERE id=?').get(id)).toEqual({ status: 'cancelled' })
    expect(delivery(id, reader.id)).toBeUndefined()
    expect(await run()).toEqual({ sent: 0, queued: 0 })
    expect((await act(id, 'cancel')).status).toBe(409)
    expect((await act(id, 'queue')).status).toBe(409)
  })

  it('suggests a weekly digest: new modules as picture cards, updates as rows, then busy discussions and showcase posts', async () => {
    const { call, member, admin, db } = await fixture()
    const author = await member('authorone'), fan = await member('fanone')
    db.prepare("INSERT INTO module_release_inventory(singleton,initialized_at) VALUES(1,datetime('now','-40 days'))").run()
    db.prepare("INSERT INTO module_releases(module_id,version,name,href,detected_at) VALUES('oldmodule','1.0','Old Module','#module/oldmodule',datetime('now','-45 days'))").run()
    db.prepare("INSERT INTO module_releases(module_id,version,name,href,detected_at) VALUES('miniverb','1.0','Mini Verb','#module/miniverb',datetime('now','-20 days'))").run()
    db.prepare(`INSERT INTO module_releases(module_id,version,name,href,notes,detected_at) VALUES('miniverb','1.1','Mini Verb','#module/miniverb','{"version":"1.1","date":"2026-10-28","changes":["Shorter *tails*.","Second line."]}',datetime('now','-2 days'))`).run()
    db.prepare("INSERT INTO module_releases(module_id,version,name,href,detected_at) VALUES('analog-rytm-mkii-filter-hz','1.2.0','Filter Hz','#analog-rytm-mkii/module/filter-hz',datetime('now','-3 days'))").run()
    db.prepare("INSERT INTO module_releases(module_id,version,name,href,detected_at) VALUES('newcomer','0.9','New [Comer]','#module/newcomer',datetime('now','-1 days'))").run()
    const { id } = await (await call('/forum/threads', 'POST', { title: 'How do you use Mini Verb?', body: 'Share your settings.', category: 'modules', moduleId: 'miniverb' }, author.session)).json()
    expect((await call('/forum/threads/' + id + '/replies', 'POST', { body: 'Short decay, long predelay.' }, fan.session)).status).toBe(201)
    const postId = (await (await call('/forum/threads/' + id)).json()).posts[0].id
    expect((await call('/forum/posts/' + postId + '/react', 'POST', { liked: true }, fan.session)).status).toBe(200)
    const { id: quiet } = await (await call('/forum/threads', 'POST', { title: 'Nobody answered this', body: 'Hello?', category: 'general' }, author.session)).json()
    const { id: showcase } = await (await call('/forum/threads', 'POST', { title: 'My live set', body: 'Recorded last night.', category: 'showcase' }, author.session)).json()
    const showcasePost = (await (await call('/forum/threads/' + showcase)).json()).posts[0].id
    db.prepare("INSERT INTO forum_media(id,user_id,post_id,kind,mime,bytes,object_key) VALUES('media1',?,?,'audio','audio/mpeg',1000,'key1')").run(author.id, showcasePost)
    const suggestion = await (await call('/admin/news/suggest', 'GET', undefined, '', admin)).json() as { subject: string; body: string }
    expect(suggestion.subject).toMatch(/^This week on Modwerk · (\d{1,2}–\d{1,2} [A-Z][a-z]+|\d{1,2} [A-Z][a-z]+ – \d{1,2} [A-Z][a-z]+)$/)
    expect(suggestion.body).toContain('- ![](/module-thumbnails/miniverb.jpg) **[Mini Verb](https://octamod.test/#module/miniverb)** Octatrack · 1.1\\\n  Shorter \\*tails\\*.\n')
    expect(suggestion.body).toContain('- ![](/module-thumbnails/newcomer.jpg)\n\n  **[New \\[Comer\\]](https://octamod.test/#module/newcomer)**\n')
    expect(suggestion.body).toContain('- ![](/module-thumbnails/analog-rytm-mkii-filter-hz.jpg)\n\n  **[Filter Hz](https://octamod.test/#analog-rytm-mkii/module/filter-hz)** Analog Rytm · by Iced-Cream\\\n  The FILTER page')
    expect(suggestion.body).not.toContain('Second line')
    // The suggestion is what the template turns into cards: two grid cards and one compact row.
    const rendered = renderNewsEmail(suggestion, { app: 'https://modwerk.app/', settings: 'https://modwerk.app/#account/notifications' })
    expect(rendered.html.match(/max-width:234px/g)).toHaveLength(2)
    expect(rendered.html).toContain('<img src="https://modwerk.app/module-thumbnails/miniverb.jpg" alt="" width="96"')
    expect(suggestion.body).not.toContain('Old Module')
    expect(suggestion.body).toContain(`- [How do you use Mini Verb?](https://octamod.test/#forum/thread/${id}) — 1 reply, 1 like`)
    expect(suggestion.body).not.toContain(quiet)
    expect(suggestion.body).toContain(`- [My live set](https://octamod.test/#forum/thread/${showcase}?post=${showcasePost}&page=0) by @authorone`)
    expect(suggestion.body.split('\n').filter(line => line.startsWith('## '))).toEqual(['## New modules', '## Updated', '## Busiest discussions', '## Fresh from the showcase'])
    expect((await call('/admin/news/suggest', 'GET', undefined, author.session)).status).toBe(403)
  })

  it('renders markdown safely in both parts of the message', () => {
    const rendered = renderNewsEmail({ subject: 'Hello <everyone>', body: '# Title\n\nPlain **bold** `code` <script>alert(1)</script>\n\n[safe](https://modwerk.app/) [unsafe](javascript:alert(1))\n\n> quoted\n\n1. one\n2. two\n\n---\n\n```\nraw < text\n```' }, { app: 'https://modwerk.app/', settings: 'https://modwerk.app/#account/notifications' })
    expect(rendered.subject).toBe('Hello <everyone>')
    expect(rendered.html).toContain('<title>Hello &lt;everyone&gt;</title>')
    expect(rendered.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(rendered.html).not.toMatch(/<script|javascript:/)
    expect(rendered.html).toContain('<a href="https://modwerk.app/" style="color:#e9e3d6;text-decoration:underline;">safe</a>')
    expect(rendered.html).toContain('unsafe')
    expect(rendered.html).toContain('<ol style=')
    expect(rendered.html).toContain('<blockquote style=')
    expect(rendered.html).toContain('raw &lt; text')
    expect(rendered.html).toContain('<h2 style=')
    expect(rendered.text).toContain('TITLE\n\nPlain bold code <script>alert(1)</script>\n\nsafe (https://modwerk.app/) unsafe\n\n> quoted\n\n1. one\n2. two\n\n---\n\n    raw < text')
  })

  it('gives news the beta invitation\'s feature panel and button by its markdown alone', () => {
    const urls = { app: 'https://modwerk.app/', settings: 'https://modwerk.app/#account/notifications' }
    const body = 'Hey guys,\n\n- **Over USB**\n  No card.\n- **Status**\\\n  CPU and **DSP**.\n\n[Set **up** your Octatrack](https://modwerk.app/#octatrack)\n\n- **Plain** list, no line\n- second\n\nRead [the notes](https://modwerk.app/#changelog) first.\n\n[Do not run](javascript:alert(1))'
    const rendered = renderNewsEmail({ subject: 'Panel', body }, urls)
    // One panel, its leads on their own line and no empty line from a hard break; the other list stays a list.
    expect(rendered.html.match(/bgcolor="#2d2d2d"/g)).toHaveLength(1)
    expect(rendered.html).toContain('font-weight:bold;">Over USB</span>No card.</td>')
    expect(rendered.html).toContain('font-weight:bold;">Status</span>CPU and <strong style="color:#f4f4f4;">DSP</strong>.</td>')
    expect(rendered.html).toContain('<li style="margin:0 0 8px;"><strong style="color:#f4f4f4;">Plain</strong> list, no line</li>')
    // A safe link alone in its paragraph is a button; one in a sentence and an unsafe one stay as they were.
    expect(rendered.html.match(/bgcolor="#e9e3d6"/g)).toHaveLength(1)
    expect(rendered.html).toMatch(/<a href="https:\/\/modwerk.app\/#octatrack" style="display:inline-block;[^>]+>Set <strong style="color:#f4f4f4;">up<\/strong> your Octatrack<\/a>/)
    expect(rendered.html).toContain('<a href="https://modwerk.app/#changelog" style="color:#e9e3d6;text-decoration:underline;">the notes</a>')
    expect(rendered.html).not.toContain('javascript:'); expect(rendered.html).toContain('Do not run')
    expect(rendered.text).toContain('- Over USB\n  No card.\n- Status\n  CPU and DSP.\n\nSet up your Octatrack (https://modwerk.app/#octatrack)')
  })

  it('turns lists that open with the site\'s pictures into module cards, and leaves every other picture out', () => {
    const body = 'Hey guys,\\\nnew modules.\n\n- ![](/news/a.png)\n\n  **[Wide](https://modwerk.app/#module/a/)** Octatrack · by one\\\n  Wide copy.\n- ![](/news/b.png)\n\n  **[Second](https://modwerk.app/#module/b/)** Digitakt\n\n'
      + '## More\n\n- ![](/news/c.png) **[Row](https://modwerk.app/#module/c/)** by two\\\n  Row copy.\n\nBetween.\n\n- ![](https://elsewhere.example/x.png) **Offsite**\n\n![](/news/d.png)'
    const rendered = renderNewsEmail({ subject: 'Cards', body }, { app: 'https://modwerk.app/', settings: 'https://modwerk.app/#account/notifications' })
    expect(NEWS_EMAIL_VERSION).toBe('modwerk-news-004')
    expect(withoutShell(rendered.html).match(/<img [^>]*>/g)?.map(tag => tag.match(/src="([^"]+)"/)![1])).toEqual(['a', 'b', 'c', 'd'].map(name => `https://modwerk.app/news/${name}.png`))
    // Two grid cards and one compact row, each picture linking to its module like the title does.
    expect(rendered.html.match(/max-width:234px/g)).toHaveLength(2)
    expect(rendered.html).toContain('<a href="https://modwerk.app/#module/c/" style="display:block;text-decoration:none;"><img src="https://modwerk.app/news/c.png"')
    expect(rendered.html).toContain('<a href="https://modwerk.app/#module/a/" style="color:#f4f4f4;text-decoration:none;">Wide</a></span><span style="color:#8f8f8f;font-size:13px;line-height:20px;">Octatrack · by one</span>')
    expect(rendered.html).toContain('Wide copy.</p>')
    expect(rendered.html).not.toContain('elsewhere.example')
    expect(rendered.html).toContain('<li style="margin:0 0 8px;"> <strong style="color:#f4f4f4;">Offsite</strong></li>')
    expect(rendered.html).toContain('padding:12px 16px 14px 14px;"><span style="color:#f4f4f4;font-size:16px;line-height:22px;font-weight:bold;"><a href="https://modwerk.app/#module/c/"')
    expect(rendered.html).toContain('>Hey guys, new modules.</div>')
    expect(rendered.text).toContain('- Wide (https://modwerk.app/#module/a/) Octatrack · by one\n  Wide copy.\n- Second (https://modwerk.app/#module/b/) Digitakt\n\nMORE\n\n- Row (https://modwerk.app/#module/c/) by two\n  Row copy.')
  })
})

describe('public news page', () => {
  it('lists a news mail once it is queued, never drafts, cancelled campaigns or beta invitations, and nothing about recipients', async () => {
    const { call, db, member, news, act } = await fixture()
    await member('readerone')
    const queued = await news(campaign), draft = await news({ ...campaign, subject: 'Still a draft' })
    expect((await act(queued.id, 'queue')).status).toBe(200)
    const insert = db.prepare("INSERT INTO news_campaigns(id,subject,body,template_version,created_by,status,scheduled_at,beta_invitation) VALUES(?,?,?,?,?,?,?,?)")
    insert.run('c'.repeat(32), 'Pulled before it went out', 'Body', NEWS_EMAIL_VERSION, 'admin', 'cancelled', '2026-11-01 10:00:00', 0)
    insert.run('b'.repeat(32), 'Join the beta', 'Body', NEWS_EMAIL_VERSION, 'admin', 'sent', '2026-11-02 10:00:00', 1)
    insert.run('a'.repeat(32), 'Last month on Modwerk', 'Older body', NEWS_EMAIL_VERSION, 'admin', 'sent', '2026-11-03 10:00:00', 0)
    // Public announcements come along, except a single module's release, which is the library's news; signed-in ones never.
    const announce = db.prepare("INSERT INTO announcements(id,slug,title,body,url,module_id,created_by,visibility,created_at) VALUES(?,?,?,?,?,?,'administrator',?,?)")
    announce.run('1'.repeat(32), 'support-page', 'Support Modwerk', 'Each device has a maintainer.', '#support', null, 'public', '2026-11-30 09:00:00')
    announce.run('2'.repeat(32), 'miniverb-release', 'Mini Verb is now available', 'Open the module.', '#module/miniverb', 'miniverb', 'public', '2026-11-30 10:00:00')
    announce.run('3'.repeat(32), 'dice-lock-release', 'Dice Lock is now available', 'Open the module.', '#analog-rytm-mkii/module/dice-lock', null, 'public', '2026-11-30 11:00:00')
    announce.run('4'.repeat(32), 'members-only', 'For members', 'Signed-in only.', null, null, 'signed-in', '2026-11-30 12:00:00')
    const result = await call('/news', 'GET')
    expect(result.status).toBe(200)
    const { mails, announcements } = await result.json() as { mails: Record<string, unknown>[]; announcements: { title: string }[] }
    expect(mails.map(mail => mail.subject)).toEqual([campaign.subject, 'Last month on Modwerk'])
    expect(mails.map(mail => mail.id)).not.toContain(draft.id)
    expect(Object.keys(mails[0]).sort()).toEqual(['body', 'id', 'sent_at', 'subject'])
    expect(mails[0].body).toBe(campaign.body)
    expect(announcements.map(item => item.title)).toEqual(['Support Modwerk'])
  })
})

describe('news discussions', () => {
  it('gives every public post an official thread when the page is read, counts its likes and comments, and reports the latest activity', async () => {
    const { call, db, member, news, act } = await fixture()
    const reader = await member('readerone')
    const queued = await news(campaign)
    expect((await act(queued.id, 'queue')).status).toBe(200)
    expect((await call('/news/latest', 'GET')).status).toBe(200)
    const first = await (await call('/news', 'GET')).json() as { threads: Record<string, { replies: number; likes: number; voted: boolean }> }
    const mailThread = 'news-mail-' + queued.id
    expect(first.threads[mailThread]).toEqual({ replies: 0, likes: 0, voted: false })
    // One thread per base release too, opened by Modwerk with the release's changes.
    const base = Object.keys(first.threads).filter(id => id.startsWith('news-base-'))
    expect(base.length).toBeGreaterThan(10)
    const opened = await (await call('/forum/threads/' + base[0], 'GET')).json() as { thread: { title: string; official: number | boolean }; posts: { body: string }[] }
    expect(opened.thread.title).toMatch(/base/)
    expect(opened.posts[0].body).toContain('Full release note')
    // The mail's thread opens with the mail itself; a reader likes and comments on it.
    const mail = await (await call('/forum/threads/' + mailThread, 'GET')).json() as { thread: { title: string }; posts: { body: string }[] }
    expect(mail.thread.title).toBe(campaign.subject)
    expect(mail.posts[0].body).toBe(campaign.body)
    expect((await call('/forum/threads/' + mailThread + '/vote', 'POST', { enabled: true }, reader.session)).status).toBe(200)
    expect((await call('/forum/threads/' + mailThread + '/replies', 'POST', { body: 'Looking forward to it.' }, reader.session)).status).toBe(201)
    const again = await (await call('/news', 'GET', undefined, reader.session)).json() as { threads: Record<string, { replies: number; likes: number; voted: boolean }> }
    expect(again.threads[mailThread]).toEqual({ replies: 1, likes: 1, voted: true })
    expect((await (await call('/news', 'GET')).json() as typeof again).threads[mailThread].voted).toBe(false)
    const reply = db.prepare("SELECT created_at FROM forum_posts WHERE thread_id=? ORDER BY created_at DESC LIMIT 1").get(mailThread) as { created_at: string }
    expect(await (await call('/news/latest', 'GET')).json()).toEqual({ latest: reply.created_at })
    // Reading again creates nothing twice.
    expect(db.prepare("SELECT COUNT(*) AS n FROM forum_threads WHERE id=?").get(mailThread)).toEqual({ n: 1 })
  })
})
