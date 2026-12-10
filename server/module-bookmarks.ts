// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Database, User } from './platform'
import { needMember, throttle } from './auth'
import { HttpError, jsonBody, response } from './security'
import { notifyModuleMaintainers, withdrawModuleLike } from './notifications'
import { communityModule } from '../src/community/modules'
import { BOOKMARK_LIMIT, type BookmarksAnswer } from '../src/community/bookmarks-contract'

/* A member's bookmarked modules: GET /api/bookmarks lists them, PUT and DELETE /api/bookmarks/<module> add and remove one.
 * A PUT may say it is the bookmark a visitor chose before signing up or in (`claim`); the answer then says whether the
 * account is new, so the browser can count a sign-up that came from a bookmark without the server tracking anyone.
 * Bookmarks replaced module likes on 8 December 2026: the bookmark count is a module's public count, and a new bookmark
 * tells the module's maintainers (kind `module_like`), as a like did. */
const NEW_ACCOUNT_MS = 86400000
const ROUTE = /^\/api\/bookmarks(?:\/([a-z0-9-]{1,100}))?$/

async function newAccount(db: Database, member: User) {
  const created = await db.prepare('SELECT createdAt FROM auth_users WHERE id=?').bind(member.id).first<{ createdAt: string | number | null }>()
  return created?.createdAt != null && Date.now() - new Date(created.createdAt).getTime() < NEW_ACCOUNT_MS
}
const claimOf = (value: unknown) => {
  if (value === undefined || value === null) return undefined
  if (value !== 'create-account' && value !== 'sign-in') throw new HttpError(400, 'Invalid bookmark claim.')
  return value
}

/** Saves a bookmark and tells the maintainers once: the notice is written only while the bookmark is new and fits. */
export function addBookmark(db: Database, memberId: string, id: string) {
  const fits = '(SELECT COUNT(*) FROM module_bookmarks WHERE user_id=?)<?'
  return db.batch([
    ...notifyModuleMaintainers(db, id, 'module_like', memberId, null, { sql: `NOT EXISTS(SELECT 1 FROM module_bookmarks WHERE user_id=? AND module_id=?) AND ${fits}`, values: [memberId, id, memberId, BOOKMARK_LIMIT] }),
    db.prepare(`INSERT INTO module_bookmarks(user_id,module_id) SELECT ?,? WHERE ${fits} ON CONFLICT DO NOTHING`).bind(memberId, id, memberId, BOOKMARK_LIMIT),
  ])
}
export function removeBookmark(db: Database, memberId: string, id: string) {
  return db.batch([db.prepare('DELETE FROM module_bookmarks WHERE user_id=? AND module_id=?').bind(memberId, id), withdrawModuleLike(db, id, memberId)])
}

async function list(db: Database, member: User) {
  return (await db.prepare('SELECT module_id FROM module_bookmarks WHERE user_id=? ORDER BY created_at DESC,rowid DESC').bind(member.id).all<{ module_id: string }>()).results.map(row => row.module_id)
}

export async function moduleBookmarkRoutes(request: Request, db: Database, user: User | null): Promise<Response | null> {
  const url = new URL(request.url), match = url.pathname.match(ROUTE)
  if (!match) return null
  const id = match[1]
  if (!id && request.method === 'GET') {
    const member = needMember(user), ids = await list(db, member)
    // ?claim=…: the visitor pressed Create account or Sign in on the Bookmarked page, without choosing a module.
    return response((claimOf(url.searchParams.get('claim')) ? { ids, newAccount: await newAccount(db, member) } : { ids }) satisfies BookmarksAnswer)
  }
  if (!id || (request.method !== 'PUT' && request.method !== 'DELETE')) throw new HttpError(405, 'Method not allowed.')
  const member = needMember(user)
  if (!communityModule(id)) throw new HttpError(404, 'Module not found.')
  await throttle(db, 'bookmarks:' + member.id, 240)
  if (request.method === 'DELETE') {
    await removeBookmark(db, member.id, id)
    return response({ ids: await list(db, member) } satisfies BookmarksAnswer)
  }
  const body = request.headers.get('Content-Type')?.startsWith('application/json') ? await jsonBody(request, 256) : {}
  const claim = claimOf(body.claim)
  await addBookmark(db, member.id, id)
  const ids = await list(db, member)
  if (!ids.includes(id)) throw new HttpError(409, `You can keep up to ${BOOKMARK_LIMIT} bookmarks. Remove one to add another.`)
  return response((claim ? { ids, newAccount: await newAccount(db, member) } : { ids }) satisfies BookmarksAnswer)
}
