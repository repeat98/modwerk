import type { Database, User } from './platform'
import { HttpError, jsonBody, required, response } from './security'

// Only accountUser reads the grant. Legacy guest tokens and developer sessions never carry it.
export function diagnosticsUntil(user: User | null) {
  if (user?.username && user.email_verified && !user.suspended && user.diagnostics_until && user.diagnostics_until > Date.now())
    return user.diagnostics_until
}

const eligible = `u.email_verified=1 AND u.suspended=0 AND u.is_admin=0 AND u.username IS NOT NULL
  AND EXISTS(SELECT 1 FROM auth_users a WHERE a.id=u.id AND a.emailVerified=1)
  AND NOT EXISTS(SELECT 1 FROM social_pending_accounts p WHERE p.user_id=u.id)`
const identity = 'u.id,u.username,u.display_name AS displayName,u.diagnostics_until AS accessUntil'

/** Called inside the full administrator boundary. Confirm the account by ID and handle together so
 * a reassigned handle can't receive a grant intended for its previous owner. */
export async function adminDiagnosticsAccess(request: Request, db: Database, actor: string) {
  const now = Date.now()
  if (request.method === 'GET') {
    const name = new URL(request.url).searchParams.get('username')
    if (name === null) {
      const current = await db.prepare(`SELECT ${identity} FROM users u WHERE u.diagnostics_until>? ORDER BY u.diagnostics_until`).bind(now).all()
      return response(current.results)
    }
    const username = name.trim().replace(/^@/, '').toLowerCase()
    const member = await db.prepare(`SELECT ${identity} FROM users u WHERE u.username=? AND ${eligible}`).bind(username).first()
    if (!member) throw new HttpError(404, 'No eligible account found. Check the username and make sure the member is verified and not already an administrator.')
    return response(member)
  }

  const grant = request.method === 'PUT'
  if (!grant && request.method !== 'DELETE') throw new HttpError(405, 'Use GET, PUT or DELETE.')
  const body = await jsonBody(request, 1024)
  const id = required(body.userId, 'Account ID', 128)
  const fields = Object.keys(body).sort().join(',')
  let until: number | null = null, guard: string, values: unknown[]
  if (grant) {
    if (fields !== 'days,userId,username' || typeof body.days !== 'number' || ![7, 30, 90].includes(body.days))
      throw new HttpError(400, 'Choose 7, 30 or 90 days.')
    until = now + body.days * 86400000
    guard = `u.id=? AND u.username=? AND ${eligible} AND (u.diagnostics_until IS NULL OR u.diagnostics_until<=?)`
    values = [id, required(body.username, 'Username', 24), now]
  } else {
    if (fields !== 'accessUntil,userId' || !Number.isSafeInteger(body.accessUntil)) throw new HttpError(400, 'Choose the current grant.')
    // A stale tab must not revoke a newer grant.
    guard = 'u.id=? AND u.diagnostics_until=?'
    values = [id, body.accessUntil]
  }
  const [, change] = await db.batch([
    db.prepare(`INSERT INTO forum_moderation(id,actor_id,target,action,reason)
      SELECT ?,?,u.id,?,? FROM users u WHERE ${guard}`).bind(crypto.randomUUID(), actor,
        grant ? 'diagnostics:grant' : 'diagnostics:revoke', until ? 'Read access until ' + new Date(until).toISOString() : 'Read access removed', ...values),
    db.prepare(`UPDATE users AS u SET diagnostics_until=? WHERE ${guard}`).bind(until, ...values),
  ]) as { meta: { changes: number } }[]
  if (!change.meta.changes) throw new HttpError(409, 'The account or its access changed. Refresh and check the member again.')
  return response({ accessUntil: until })
}
