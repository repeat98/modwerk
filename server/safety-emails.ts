import type { Database, Env } from './platform'
import { throttle } from './auth'
import { emailAddress } from './accounts'
import { escape } from './account-email-template'
import { emailReady, recordMail } from './email'
import { reserveMailBudget } from './mail-budget'
import { tokenUser, unsubscribeToken } from './unsubscribe'
import { digest, HttpError, jsonBody, response, token as newToken } from './security'
import { communityModule } from '../src/community/modules'
import type { ModuleRelease } from '../src/community/module-release-contract'
import type { ReleaseNotes } from '../src/community/module-release-notes'
import { SUPPORT_EMAIL } from '../src/support'

// Optional emails when a module in someone's set gets a safety fix (release notes with `safety`). No account: the address
// is kept once its owner confirms it from the first mail, and one click in any later mail deletes everything kept for it.
const DAY = 86400, REQUEST_DAYS = 7, KEEP_DAYS = 90, PER_RUN = 20, RETRY_SECONDS = 300, MAX_ATTEMPTS = 3, MAX_MODULES = 64
const now = () => Math.floor(Date.now() / 1000)
const address = (request: Request) => request.headers.get('CF-Connecting-IP') ?? 'local'

/** The account mails' scriptless shell: a title, plain paragraphs, one button and a footer that says why it came. */
function render(title: string, paragraphs: string[], action: { label: string; href: string }, why: string, stop?: string) {
  const p = (value: string) => `<p style="margin:0 0 16px;color:#c4c4ce;font-size:15px;line-height:25px;">${escape(value)}</p>`
  const link = (href: string, label: string) => `<a href="${escape(href)}" style="color:#b9bdd7;text-decoration:underline;">${escape(label)}</a>`
  const text = [title, ...paragraphs, action.label + ': ' + action.href, why + (stop ? ' Stop these emails: ' + stop : ''), 'Need help? ' + SUPPORT_EMAIL].join('\n\n')
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background-color:#171719;color:#ededf2;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#171719"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 8px 24px;font-size:26px;font-weight:bold;letter-spacing:-1px;color:#ffffff;">Modwerk<span style="color:#c7a16c;"> ▪</span></td></tr>
<tr><td bgcolor="#c7a16c" height="3" style="height:3px;line-height:3px;font-size:0;">&nbsp;</td></tr>
<tr><td bgcolor="#232327" style="padding:32px 28px;border:1px solid #36363e;border-top:0;border-radius:0 0 12px 12px;">
<h1 style="margin:0 0 18px;color:#f4f4f8;font-size:26px;line-height:34px;font-weight:bold;">${escape(title)}</h1>
${paragraphs.map(p).join('\n')}
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#727dde" style="border-radius:7px;text-align:center;">
<a href="${escape(action.href)}" style="display:inline-block;padding:15px 22px;border:1px solid #727dde;border-radius:7px;color:#ffffff;font-size:15px;font-weight:bold;line-height:20px;text-decoration:none;">${escape(action.label)}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:24px 8px 8px;color:#90909e;font-size:12px;line-height:21px;">
<p style="margin:0 0 8px;">${escape(why)}${stop ? ' ' + link(stop, 'Stop these emails') : ''}</p>
<p style="margin:0;">Need help? ${link('mailto:' + SUPPORT_EMAIL, 'Contact support')}</p>
</td></tr></table>
</td></tr></table></body></html>`
  return { subject: title + ' · Modwerk', text, html }
}

async function withinBudget(env: Env, db: Database) {
  try { await reserveMailBudget(env, db, 'safety'); return true } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 429) throw error
    await recordMail(db, 'safety', 'limited')
    return false
  }
}
/** Posts one message. Never logs the address, the content or the provider's answer. */
async function deliver(env: Env, db: Database, to: string, mail: ReturnType<typeof render>, key: string, oneClick?: string) {
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], reply_to: SUPPORT_EMAIL, ...mail, ...(oneClick ? { headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}) }),
  }).catch(() => null)
  await recordMail(db, 'safety', result?.ok ? 'accepted' : 'failed')
  return !!result?.ok
}

/** Asks the address's owner to confirm; nothing becomes a subscription until they follow the link. */
async function subscribe(request: Request, env: Env, db: Database) {
  if (!emailReady(env) || !env.APP_URL) throw new HttpError(503, 'Email is not connected yet. Please try again later.')
  const body = await jsonBody(request), email = emailAddress(body.email)
  const ids = Array.isArray(body.moduleIds) ? [...new Set(body.moduleIds)] : []
  if (!ids.length || ids.length > MAX_MODULES || ids.some(id => typeof id !== 'string' || !communityModule(id))) throw new HttpError(400, 'Choose modules from the library first.')
  await throttle(db, 'safety-email-ip:' + address(request), 10)
  await throttle(db, 'safety-email:' + email, 3, DAY)
  if (!await withinBudget(env, db)) throw new HttpError(429, 'Email is busy right now. Please try again tomorrow.')
  const value = newToken(), link = new URL(env.APP_URL)
  link.hash = 'account/safety-emails/' + value
  await db.prepare('INSERT INTO safety_email_requests(token_hash,email,module_ids,created_at) VALUES(?,?,?,?)').bind(await digest(value), email, JSON.stringify(ids), now()).run()
  const names = (ids as string[]).map(id => communityModule(id)!.name), listed = names.length > 12 ? names.slice(0, 12).join(', ') + ' and ' + (names.length - 12) + ' more' : names.join(', ')
  const mail = render('Confirm safety-fix emails', [
    'Someone, probably you, asked Modwerk to email this address if one of these modules gets a safety fix: ' + listed + '.',
    'A safety fix repairs a crash, a freeze or lost project data. Nothing else is sent, and you need no account.',
    'The link works for 7 days. If you didn’t ask for this, ignore this email: the request is deleted after 7 days.',
  ], { label: 'Confirm safety-fix emails', href: link.href }, 'You’re getting this because this address was entered on Modwerk.')
  if (!await deliver(env, db, email, mail, 'safety-confirm-' + await digest(value))) throw new HttpError(503, 'The email could not be sent. Please try again later.')
  return response({ ok: true })
}

/** The emailed link turns the request into a subscription, merged with any earlier one for the same address. */
async function confirm(request: Request, db: Database) {
  await throttle(db, 'safety-email-confirm:' + address(request), 30)
  const { token } = await jsonBody(request)
  const hash = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? await digest(token) : ''
  const row = hash && await db.prepare('SELECT email,module_ids FROM safety_email_requests WHERE token_hash=? AND created_at>?').bind(hash, now() - REQUEST_DAYS * DAY).first<{ email: string; module_ids: string }>()
  if (!row) throw new HttpError(400, 'This link has expired or was already used. Ask again from your module set.')
  const subscriber = '(SELECT id FROM safety_email_subscribers WHERE email=?)'
  await db.batch([
    db.prepare('INSERT INTO safety_email_subscribers(id,email,confirmed_at) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET confirmed_at=excluded.confirmed_at').bind(newToken().slice(0, 32), row.email, now()),
    db.prepare(`INSERT INTO safety_email_modules(subscriber_id,module_id) SELECT ${subscriber},value FROM json_each(?) WHERE true ON CONFLICT DO NOTHING`).bind(row.email, row.module_ids),
    db.prepare('DELETE FROM safety_email_requests WHERE token_hash=?').bind(hash),
  ])
  const count = await db.prepare(`SELECT COUNT(*) AS modules FROM safety_email_modules WHERE subscriber_id=${subscriber}`).bind(row.email).first<{ modules: number }>()
  return response({ modules: count?.modules ?? 0 })
}

export async function safetyEmailRoutes(request: Request, env: Env, db: Database, path: string) {
  if (path === '/api/safety-emails' && request.method === 'POST') return subscribe(request, env, db)
  if (path === '/api/safety-emails/confirm' && request.method === 'POST') return confirm(request, db)
  return null
}

/** One-click unsubscribe (RFC 8058) and the page behind each mail's link: deletes the address and everything kept for it. */
export async function safetyEmailUnsubscribe(request: Request, env: Env, db: Database) {
  if (!env.AUTH_SECRET) throw new HttpError(503, 'Email settings are not available yet.')
  await throttle(db, 'unsubscribe-ip:' + address(request), 30)
  const query = new URL(request.url).searchParams.get('token')
  const id = await tokenUser(env.AUTH_SECRET, 'safety', query ?? (request.headers.get('Content-Type')?.includes('application/json') ? (await jsonBody(request)).token : null))
  if (!id) throw new HttpError(400, 'This link is not valid. Write to ' + SUPPORT_EMAIL + ' and we remove your address.')
  await db.batch([
    db.prepare('DELETE FROM safety_email_requests WHERE email=(SELECT email FROM safety_email_subscribers WHERE id=?)').bind(id),
    db.prepare('DELETE FROM safety_email_modules WHERE subscriber_id=?').bind(id),
    db.prepare('DELETE FROM safety_email_deliveries WHERE subscriber_id=?').bind(id),
    db.prepare('DELETE FROM safety_email_subscribers WHERE id=?').bind(id),
  ])
  return response({ ok: true })
}

/** Queues a release's safety fix for everyone who asked about its module, inside the release's own batch (recordModuleReleases). */
export function queueSafetyEmails(db: Database, release: ModuleRelease) {
  return db.prepare('INSERT INTO safety_email_deliveries(subscriber_id,module_id,version) SELECT subscriber_id,?,? FROM safety_email_modules WHERE module_id=? ON CONFLICT DO NOTHING').bind(release.id, release.version, release.id)
}

/** Every 5 minutes: up to 20 queued mails within the daily budget. A failed one is retried twice under the same key, never duplicated. */
export async function sendSafetyEmails(env: Env, db: Database) {
  if (!emailReady(env) || !env.AUTH_SECRET || !env.APP_URL) return { sent: 0 }
  const queue = (await db.prepare(`SELECT d.subscriber_id,d.module_id,d.version,d.attempts,s.email,r.name,r.href,r.notes FROM safety_email_deliveries d
    JOIN safety_email_subscribers s ON s.id=d.subscriber_id JOIN module_releases r ON r.module_id=d.module_id AND r.version=d.version
    WHERE d.status='queued' AND (d.attempted_at IS NULL OR d.attempted_at<=?) ORDER BY d.rowid LIMIT ?`).bind(now() - RETRY_SECONDS, PER_RUN)
    .all<{ subscriber_id: string; module_id: string; version: string; attempts: number; email: string; name: string; href: string; notes: string | null }>()).results
  let sent = 0
  for (const [index, item] of queue.entries()) {
    if (!await withinBudget(env, db)) break
    const key = [item.subscriber_id, item.module_id, item.version]
    const claim = await db.prepare("UPDATE safety_email_deliveries SET attempted_at=?,attempts=attempts+1 WHERE subscriber_id=? AND module_id=? AND version=? AND status='queued' AND attempts=? RETURNING attempts").bind(now(), ...key, item.attempts).first<{ attempts: number }>()
    if (!claim) continue
    // Space a batch below the provider's default two requests per second.
    if (index) await new Promise(resolve => setTimeout(resolve, 550))
    const notes = item.notes ? JSON.parse(item.notes) as ReleaseNotes : null, page = new URL(env.APP_URL), stop = new URL(env.APP_URL)
    const token = await unsubscribeToken(env.AUTH_SECRET, 'safety', item.subscriber_id)
    page.hash = item.href.slice(1); stop.hash = 'account/safety-emails-off/' + token
    const oneClick = env.AUTH_BASE_URL ? new URL('/api/safety-emails/unsubscribe?token=' + encodeURIComponent(token), env.AUTH_BASE_URL).href : undefined
    const mail = render(`Safety fix for ${item.name} ${item.version}`, [
      `${item.name} ${item.version} fixes this: ${notes?.safety ?? notes?.changes[0] ?? 'a problem in earlier versions.'}`,
      'To get the fix, open your module set on Modwerk and sync it to your instrument again, or build and install it again.',
    ], { label: 'Open ' + item.name, href: page.href }, `You’re getting this because you asked for safety-fix emails for ${item.name}.`, stop.href)
    if (await deliver(env, db, item.email, mail, 'safety-' + await digest(key.join('\n')), oneClick)) {
      await db.prepare("UPDATE safety_email_deliveries SET status='sent' WHERE subscriber_id=? AND module_id=? AND version=?").bind(...key).run()
      sent++
    } else {
      if (claim.attempts >= MAX_ATTEMPTS) await db.prepare("UPDATE safety_email_deliveries SET status='failed' WHERE subscriber_id=? AND module_id=? AND version=?").bind(...key).run()
      break // a provider failure stops the batch, to contain rate, quota or configuration errors
    }
  }
  return { sent }
}

/** Hourly: unconfirmed requests go after 7 days, records of sent or failed mails after 90. */
export async function cleanupSafetyEmails(db: Database) {
  await db.batch([
    db.prepare('DELETE FROM safety_email_requests WHERE created_at<?').bind(now() - REQUEST_DAYS * DAY),
    db.prepare("DELETE FROM safety_email_deliveries WHERE status<>'queued' AND attempted_at<?").bind(now() - KEEP_DAYS * DAY),
  ])
}
