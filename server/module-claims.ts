import type { Database } from './platform'
import { COMMUNITY_MODULES, moduleThreadId } from '../src/community/modules'

/** Pairs per statement: two bound values each, within D1's 100-parameter limit. */
const PAIRS_PER_STATEMENT = 40

/**
 * Claims every catalog module for the verified GitHub identity its reviewed manifest names, so a maintainer hears about
 * likes, comments, reports and milestones without pressing Claim module for each one (owner, 7 December 2026).
 * The unique (module, handle) key keeps an existing claim, a revoked one included, and a handle held by another GitHub
 * identity; a handle two unsuspended identities share is left for the administrator. Called after developer sign-in for
 * that identity, and hourly for every identity, so a module published later is claimed too. Returns how many were added.
 */
export async function claimDeclaredModules(db: Database, userId: string | null = null) {
  const pairs = COMMUNITY_MODULES.flatMap(module => module.maintainers.map(login => [module.id, login.toLowerCase()] as const))
  let claimed = 0
  for (let start = 0; start < pairs.length; start += PAIRS_PER_STATEMENT) {
    const chunk = pairs.slice(start, start + PAIRS_PER_STATEMENT)
    const added = (await db.prepare(`WITH declared(module_id,login) AS (VALUES ${chunk.map(() => '(?,?)').join(',')})
      INSERT INTO module_maintainers(module_id,user_id,github_login)
      SELECT d.module_id,u.id,u.github_login FROM declared d JOIN users u ON lower(u.github_login)=d.login
      WHERE u.github_id IS NOT NULL AND u.suspended=0 AND (? IS NULL OR u.id=?)
      AND NOT EXISTS(SELECT 1 FROM users other WHERE other.id<>u.id AND other.github_id IS NOT NULL AND other.suspended=0 AND lower(other.github_login)=d.login)
      ON CONFLICT DO NOTHING RETURNING module_id,user_id`).bind(...chunk.flat(), userId, userId).all<{ module_id: string; user_id: string }>()).results
    if (added.length) await db.batch(added.flatMap(row => [
      db.prepare("INSERT INTO developer_events(id,actor_id,module_id,action,note) VALUES(?,?,?,'module-claimed','automatic')").bind(crypto.randomUUID(), row.user_id, row.module_id),
      // As a manual claim does: the maintainer follows the module's discussion thread.
      db.prepare('INSERT INTO forum_follows(thread_id,user_id) SELECT id,? FROM forum_threads WHERE id=? ON CONFLICT DO NOTHING').bind(row.user_id, moduleThreadId(row.module_id)),
    ]))
    claimed += added.length
  }
  return claimed
}
