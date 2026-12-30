import type { Database } from './platform'
import { HttpError, jsonBody, response } from './security'
import { adminText } from './announcements'
import { MODULES } from '../src/catalog/modules'
import { PAUSED_MODULE_IDS, type ModulePauses } from '../src/catalog/availability'

/** One paused module as the site and the admin views read it. */
export type ModulePause = { moduleId: string; reason: string; detail: string; pausedAt: string }
type Row = { module_id: string; reason: string; detail: string; paused_at: string }

/** Every pause an administrator set on the site (migrations/0116_module_pauses.sql), oldest first. */
export async function listModulePauses(db: Database): Promise<ModulePause[]> {
  const rows = (await db.prepare('SELECT module_id,reason,detail,paused_at FROM module_pauses ORDER BY paused_at,module_id').all<Row>()).results
  return rows.map(row => ({ moduleId: row.module_id, reason: row.reason, detail: row.detail, pausedAt: row.paused_at }))
}

/** The same pauses keyed by module, as src/catalog/availability.ts takes them. */
export async function modulePauses(db: Database): Promise<ModulePauses> {
  return Object.fromEntries((await listModulePauses(db)).map(pause => [pause.moduleId, { reason: pause.reason, detail: pause.detail }]))
}

/** GET /api/module-pauses for every visitor; PUT and DELETE /api/admin/module-pauses/<id> for administrators. */
export async function modulePauseRoutes(request: Request, db: Database, path: string, admin: boolean): Promise<Response | null> {
  if (path === '/api/module-pauses' && request.method === 'GET') return response({ pauses: await listModulePauses(db) })
  const match = path.match(/^\/api\/admin\/module-pauses\/([a-z0-9-]+)$/)
  if (!match) return null
  if (!admin) throw new HttpError(403, 'Administrator access is required.')
  const id = match[1]
  if (!MODULES.some(module => module.id === id)) throw new HttpError(404, 'Unknown module.')
  if (request.method === 'PUT') {
    if (PAUSED_MODULE_IDS.includes(id)) throw new HttpError(409, 'This module is already paused in src/catalog/availability.ts.')
    const body = await jsonBody(request)
    const reason = adminText(body.reason, 'The reason', 3, 80), detail = adminText(body.detail, 'The explanation', 10, 600)
    await db.prepare('INSERT INTO module_pauses(module_id,reason,detail,paused_at) VALUES(?,?,?,?) ON CONFLICT(module_id) DO UPDATE SET reason=excluded.reason,detail=excluded.detail')
      .bind(id, reason, detail, new Date().toISOString()).run()
    return response({ pauses: await listModulePauses(db) })
  }
  if (request.method === 'DELETE') {
    await db.prepare('DELETE FROM module_pauses WHERE module_id=?').bind(id).run()
    return response({ pauses: await listModulePauses(db) })
  }
  throw new HttpError(405, 'Use PUT to pause or DELETE to resume.')
}
