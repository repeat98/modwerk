// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Database } from './platform'
import { readStability } from './stability'
import { ADMIN_ACTOR, throttle, throttleReached } from './auth'
import { digest, HttpError, jsonBody, response } from './security'
import {
  STABILITY_SHARE_DAYS, STABILITY_SHARE_GONE, STABILITY_SHARE_HEADER, STABILITY_SHARE_LABEL_MAX, STABILITY_SHARE_TOKEN, STABILITY_SHARES_ACTIVE_MAX,
  type StabilityShare, type StabilityShareCreated, type StabilityShareStatus,
} from '../src/community/stability-contract'

/* Private links to the Stability view (docs/STATISTICS.md, "Share links"). An administrator makes one for a named
 * recipient; it opens the same anonymous answer as GET /api/admin/stability, read-only, until it expires or is
 * withdrawn. The secret is 32 random bytes shown once; only its SHA-256 is stored, and a viewer is looked up by the
 * hash of what they send, so the comparison never runs over the secret itself. The secret travels in the
 * X-Stability-Share header, never in a URL the server or its logs see. */

const DAY = 86400000, HOUR = 3600000
/** Failed lookups one address may make an hour before it is refused; a valid viewer never counts. */
const FAILED_LOOKUPS_PER_HOUR = 30
const SHARE_ID = /^[0-9a-f-]{36}$/
const FIELDS = ['days', 'label']

type Row = { id: string; label: string; created_at: string; expires_at: string; revoked_at: string | null; last_viewed_at: string | null }
const status = (row: Row, now: string): StabilityShareStatus => row.revoked_at ? 'revoked' : row.expires_at <= now ? 'expired' : 'active'
const item = (row: Row, now: string): StabilityShare => ({ id: row.id, label: row.label, createdAt: row.created_at, expiresAt: row.expires_at, revokedAt: row.revoked_at, lastViewedAt: row.last_viewed_at, status: status(row, now) })

function base64url(bytes: Uint8Array) {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function label(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > STABILITY_SHARE_LABEL_MAX || [...value].some(character => character < ' ' || character === '\u007f'))
    throw new HttpError(400, `Name who the link is for (up to ${STABILITY_SHARE_LABEL_MAX} characters, one line).`)
  return value.trim()
}

/** POST/GET /api/admin/stability/shares and POST …/<id>/revoke, inside the administrator check. `adminId` is the
 * acting administrator account, or ADMIN_ACTOR for the administrator key (stored as NULL). */
export async function stabilityShareRoutes(request: Request, db: Database, path: string, adminId: string, at = Date.now()): Promise<Response | null> {
  const now = new Date(at).toISOString()
  if (path === '/api/admin/stability/shares' && request.method === 'GET') {
    const rows = await db.prepare('SELECT id,label,created_at,expires_at,revoked_at,last_viewed_at FROM stability_shares ORDER BY created_at DESC,rowid DESC LIMIT 200').all<Row>()
    return response({ shares: rows.results.map(row => item(row, now)) })
  }
  if (path === '/api/admin/stability/shares' && request.method === 'POST') {
    const body = await jsonBody(request, 1024)
    if (Object.keys(body).some(key => !FIELDS.includes(key))) throw new HttpError(400, 'Unexpected field. Send only a label and a number of days.')
    const name = label(body.label), days = body.days
    if (typeof days !== 'number' || !(STABILITY_SHARE_DAYS as readonly number[]).includes(days)) throw new HttpError(400, `Choose ${STABILITY_SHARE_DAYS.join(', ')} days.`)
    const token = base64url(crypto.getRandomValues(new Uint8Array(32))), id = crypto.randomUUID(), expiresAt = new Date(at + days * DAY).toISOString()
    // The cap is checked in the same statement, so two clicks at once cannot pass it together.
    const result = await db.prepare(`INSERT INTO stability_shares(id,label,token_hash,created_by,created_at,expires_at)
      SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM stability_shares WHERE revoked_at IS NULL AND expires_at>?)<?`)
      .bind(id, name, await digest(token), adminId === ADMIN_ACTOR ? null : adminId, now, expiresAt, now, STABILITY_SHARES_ACTIVE_MAX).run()
    if (!result.meta.changes) throw new HttpError(409, `At most ${STABILITY_SHARES_ACTIVE_MAX} links can be active at once. Withdraw one first.`)
    return response({ id, label: name, createdAt: now, expiresAt, token } satisfies StabilityShareCreated, 201)
  }
  const match = path.match(/^\/api\/admin\/stability\/shares\/([^/]+)\/revoke$/)
  if (match && request.method === 'POST') {
    if (!SHARE_ID.test(match[1])) throw new HttpError(404, 'Link not found.')
    await db.prepare('UPDATE stability_shares SET revoked_at=? WHERE id=? AND revoked_at IS NULL').bind(now, match[1]).run()
    const row = await db.prepare('SELECT id,label,created_at,expires_at,revoked_at,last_viewed_at FROM stability_shares WHERE id=?').bind(match[1]).first<Row>()
    if (!row) throw new HttpError(404, 'Link not found.')
    return response(item(row, now))
  }
  return null
}

/** The viewer's headers: never cached or indexed, whatever the answer. */
const VIEW_HEADERS = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const gone = () => Response.json({ error: STABILITY_SHARE_GONE }, { status: 404, headers: VIEW_HEADERS })

/** GET /api/stability/shared, before any session lookup: a valid link's answer, the same as the administrators'. A
 * valid viewer causes at most one D1 write an hour (last_viewed_at); only failed lookups count against the address. */
export async function sharedStability(request: Request, db: Database, at = Date.now()): Promise<Response> {
  const address = 'stability-share:' + (request.headers.get('CF-Connecting-IP') ?? 'local')
  if (await throttleReached(db, address, FAILED_LOOKUPS_PER_HOUR)) return Response.json({ error: 'Too many requests. Please try again later.' }, { status: 429, headers: VIEW_HEADERS })
  const secret = request.headers.get(STABILITY_SHARE_HEADER) ?? '', now = new Date(at).toISOString()
  const row = STABILITY_SHARE_TOKEN.test(secret)
    ? await db.prepare('SELECT id,expires_at,revoked_at,last_viewed_at FROM stability_shares WHERE token_hash=?').bind(await digest(secret)).first<Pick<Row, 'id' | 'expires_at' | 'revoked_at' | 'last_viewed_at'>>()
    : null
  if (!row || row.revoked_at || row.expires_at <= now) {
    await throttle(db, address, FAILED_LOOKUPS_PER_HOUR).catch(() => {}) // counted; the next lookup is refused
    return gone()
  }
  const touched = new Date(at - HOUR).toISOString()
  if (!row.last_viewed_at || row.last_viewed_at <= touched)
    await db.prepare('UPDATE stability_shares SET last_viewed_at=? WHERE id=? AND (last_viewed_at IS NULL OR last_viewed_at<=?)').bind(now, row.id, touched).run()
  return new Response(await readStability(db, at, new URL(request.url).searchParams.get('machine')), { headers: { 'Content-Type': 'application/json', ...VIEW_HEADERS } })
}
