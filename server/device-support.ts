import type { Database, Env, User } from './platform'
import { throttle } from './auth'
import { digest, HttpError, jsonBody, response } from './security'
import { koFiUrl } from '../src/community/creator-support'
import { deviceMaintainers, maintainedDevices, supportCurrency, supportGoal, type DeviceSupportSettings, type MaintainerSupport } from '../src/community/device-support'
import { SUPPORT_OWNER } from '../src/config/support'

/** Device maintainers' Ko-fi support (docs/KOFI_WEBHOOK.md). A maintainer is the GitHub login a machine.json lists in
 * `deviceMaintainers`; they sign in through the developer GitHub sign-in and set their Ko-fi link, a monthly goal and
 * their Ko-fi webhook token here. The token is kept only as its SHA-256. The site owner's card runs on the site's own
 * Ko-fi and webhook (server/kofi.ts), so the owner has no row. */

type Row = { user_id: string; github_login: string; ko_fi_url: string; goal: number | null; currency: string; connected: number; suspended: number | null }
const isOwner = (login: string) => login.toLowerCase() === SUPPORT_OWNER.toLowerCase()
const TOKEN = /^[A-Za-z0-9-]{8,128}$/

/** The user id whose Ko-fi webhook token this is, or null. */
export async function deviceSupportRecipient(db: Database, token: string) {
  if (!TOKEN.test(token)) return null
  return (await db.prepare('SELECT user_id FROM device_support WHERE token_hash=?').bind(await digest(token)).first<{ user_id: string }>())?.user_id ?? null
}

async function rows(db: Database) {
  // A row counts for the account's current GitHub login, so a renamed or replaced account never shows someone else's link.
  return (await db.prepare('SELECT s.user_id,u.github_login,s.ko_fi_url,s.goal,s.currency,s.token_hash IS NOT NULL AS connected,u.suspended FROM device_support s JOIN users u ON u.id=s.user_id WHERE u.github_login IS NOT NULL ORDER BY s.updated_at DESC').all<Row>()).results
}

/** Public: every non-owner maintainer's Ko-fi link, goal and this UTC month's counted tips in their goal's currency. */
export async function maintainerSupportRoute(db: Database, now = new Date()) {
  const month = now.toISOString().slice(0, 7), saved = await rows(db)
  const totals = (await db.prepare('SELECT recipient,currency,SUM(amount_cents) AS cents FROM kofi_payments WHERE month=? AND counted=1 AND recipient IS NOT NULL GROUP BY recipient,currency').bind(month).all<{ recipient: string; currency: string; cents: number }>()).results
  const maintainers: MaintainerSupport[] = []
  for (const person of deviceMaintainers()) {
    if (isOwner(person.login)) continue
    const row = saved.find(item => !item.suspended && item.github_login.toLowerCase() === person.login.toLowerCase())
    let url = ''
    try { url = koFiUrl(row?.ko_fi_url ?? '') } catch { /* Hide invalid data. */ }
    const currency = (() => { try { return supportCurrency(row?.currency) } catch { return 'EUR' as const } })()
    const cents = row ? totals.filter(item => item.recipient === row.user_id && item.currency === currency).reduce((sum, item) => sum + item.cents, 0) : 0
    maintainers.push({ login: person.login, devices: person.devices, koFiUrl: url, goal: row?.goal ?? null, currency, month, total: row?.connected ? cents / 100 : null })
  }
  return response({ month, maintainers })
}

/** `/api/developer/device-support`: the signed-in maintainer reads and changes their own support settings. */
export async function deviceSupportRoutes(request: Request, env: Env, db: Database, developer: User | null): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/api/developer/device-support') return null
  const login = developer?.github_login ?? '', devices = maintainedDevices(login)
  if (!developer?.github_id || developer.suspended || !devices.length) throw new HttpError(401, 'Verify the GitHub account a device names as its maintainer.')
  const owner = isOwner(login)
  const settings = async (): Promise<DeviceSupportSettings> => {
    const row = await db.prepare('SELECT ko_fi_url,goal,currency,token_hash IS NOT NULL AS connected FROM device_support WHERE user_id=?').bind(developer.id).first<{ ko_fi_url: string; goal: number | null; currency: string; connected: number }>()
    let currency = supportCurrency('EUR')
    try { currency = supportCurrency(row?.currency) } catch { /* default */ }
    return { login, devices, koFiUrl: row?.ko_fi_url ?? '', goal: row?.goal ?? null, currency, connected: !!row?.connected, owner }
  }
  if (request.method === 'GET') return response(await settings())
  if (request.method !== 'PATCH') throw new HttpError(405, 'Read or change your device support settings.')
  if (owner) throw new HttpError(409, 'Your devices use the site’s Ko-fi, its webhook and the running costs in src/config/support.ts.')
  const body = await jsonBody(request)
  const allowed = ['koFiUrl', 'goal', 'currency', 'token', 'consent', 'disconnect']
  if (Object.keys(body).some(key => !allowed.includes(key))) throw new HttpError(400, 'Send only the Ko-fi link, goal, currency and webhook token.')
  let url: string, goal: number | null, currency: string
  try { url = koFiUrl(body.koFiUrl); goal = supportGoal(body.goal); currency = supportCurrency(body.currency) } catch (error) { throw new HttpError(400, (error as Error).message) }
  let hash: string | null | undefined // undefined keeps the saved token
  if (body.disconnect === true) hash = null
  else if (typeof body.token === 'string' && body.token.trim()) {
    const token = body.token.trim()
    if (!TOKEN.test(token)) throw new HttpError(400, 'Paste the verification token from your Ko-fi webhooks page.')
    if (body.consent !== true) throw new HttpError(400, 'Agree that your monthly total and goal are shown on the support page.')
    const site = env.KOFI_VERIFICATION_TOKEN?.trim()
    if (site && site === token) throw new HttpError(409, 'That token belongs to the site’s Ko-fi.')
    hash = await digest(token)
    const taken = await db.prepare('SELECT user_id FROM device_support WHERE token_hash=?').bind(hash).first<{ user_id: string }>()
    if (taken && taken.user_id !== developer.id) throw new HttpError(409, 'That token is connected to another account.')
  }
  await throttle(db, 'device-support:' + developer.id, 30)
  await db.prepare(`INSERT INTO device_support(user_id,github_login,ko_fi_url,goal,currency,token_hash) VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET github_login=excluded.github_login,ko_fi_url=excluded.ko_fi_url,goal=excluded.goal,currency=excluded.currency,${hash === undefined ? '' : 'token_hash=excluded.token_hash,'}updated_at=CURRENT_TIMESTAMP`)
    .bind(developer.id, login, url, goal, currency, hash ?? null).run()
  return response(await settings())
}
