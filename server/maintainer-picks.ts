// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Database, User } from './platform'
import { throttle } from './auth'
import { HttpError, jsonBody, response } from './security'
import { deviceMaintainers, maintainedDevices } from '../src/community/device-support'
import { nativeModule } from '../src/community/modules'
import { pickIds, type DevicePicks } from '../src/community/picks'

/** Picks (#picks): each device maintainer's recommended modules (migrations 0118, 0119). A maintainer is a GitHub login
 * a machine.json lists in `deviceMaintainers`; each edits their own row per device through the developer GitHub sign-in. */

type Row = { device: string; github_login: string | null; module_ids: string; updated_at: string }
type Profile = { login: string; username: string | null; displayName: string | null; avatar: string | null }

const known = (device: string, ids: string[]) => ids.filter(id => !!nativeModule(device, id))
/** One row per device and maintainer. */
const rowKey = (device: string, login: string) => device + ':' + login.toLowerCase()

/** Each maintainer's saved picks per device that count: written by one of the device's current maintainers from a
 * confirmed, unsuspended GitHub account, keeping only modules still in the catalogue. Keyed by `rowKey`. */
async function countedPicks(db: Database) {
  const rows = (await db.prepare('SELECT p.device,u.github_login,p.module_ids,p.updated_at FROM maintainer_picks p JOIN users u ON u.id=p.user_id WHERE u.suspended=0 AND u.github_id IS NOT NULL').all<Row>()).results
  const counted = new Map<string, { moduleIds: string[]; updatedAt: string }>()
  for (const person of deviceMaintainers()) for (const device of person.devices) {
    const row = rows.find(item => item.device === device.id && item.github_login?.toLowerCase() === person.login.toLowerCase())
    if (!row) continue
    try { counted.set(rowKey(device.id, person.login), { moduleIds: known(device.id, pickIds(JSON.parse(row.module_ids))), updatedAt: row.updated_at }) } catch { /* Hide damaged rows. */ }
  }
  return counted
}

/** Public: one row per maintained device and maintainer, with the maintainer's profile and picks, in the order of
 * `deviceMaintainers()`. A row by someone no longer named, or suspended, counts as no picks. */
export async function picksRoute(db: Database) {
  const people = deviceMaintainers(), logins = people.map(person => person.login.toLowerCase())
  if (!logins.length) return response({ picks: [] })
  const marks = logins.map(() => '?').join(',')
  const [profiles, counted] = await Promise.all([
    // A maintainer can act as two member accounts (GitHub sign-in and the Creator settings link): the linked one wins,
    // then the lower id, and an account without a public name never hides one that has it.
    db.prepare(`SELECT d.github_login AS login,m.username,m.display_name AS displayName,m.avatar_id AS avatar
      FROM users d LEFT JOIN member_developers l ON l.developer_id=d.id LEFT JOIN users m ON m.id=l.member_id AND m.suspended=0 AND m.username IS NOT NULL
      WHERE d.suspended=0 AND d.github_id IS NOT NULL AND lower(d.github_login) IN (${marks})
      ORDER BY m.id IS NULL,EXISTS(SELECT 1 FROM developer_member_links x WHERE x.developer_id=d.id AND x.member_id=m.id) DESC,m.id`).bind(...logins).all<Profile>(),
    countedPicks(db),
  ])
  const picks: DevicePicks[] = people.flatMap(person => person.devices.map(device => {
    const profile = profiles.results.find(item => item.login.toLowerCase() === person.login.toLowerCase())
    const row = counted.get(rowKey(device.id, person.login))
    return { device: device.id, login: person.login, username: profile?.username ?? null, displayName: profile?.displayName ?? null, avatar: profile?.avatar ?? null, moduleIds: row?.moduleIds ?? [], updatedAt: row?.updatedAt ?? null }
  }))
  return response({ picks })
}

/** Public: when any maintainer last saved picks that show (`/api/community/picks/latest`), for the sidebar's dot.
 * Clearing a row lights nothing: there is nothing new to look at. */
export async function picksLatestRoute(db: Database) {
  const shown = [...(await countedPicks(db)).values()].filter(row => row.moduleIds.length).map(row => row.updatedAt)
  return response({ latest: shown.length ? shown.reduce((a, b) => a > b ? a : b) : null })
}

/** `PUT /api/developer/picks` {device, moduleIds}: the signed-in maintainer replaces one device's picks. */
export async function picksEditRoute(request: Request, db: Database, developer: User | null): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/api/developer/picks') return null
  if (request.method !== 'PUT') throw new HttpError(405, 'Method not allowed.')
  const login = developer?.github_login ?? ''
  if (!developer?.github_id || developer.suspended || !maintainedDevices(login).length) throw new HttpError(401, 'Verify the GitHub account a device names as its maintainer.')
  const body = await jsonBody(request) as { device?: unknown; moduleIds?: unknown }
  const device = typeof body.device === 'string' ? body.device : ''
  if (!maintainedDevices(login).some(item => item.id === device)) throw new HttpError(403, 'You can only pick modules for a device you maintain.')
  let ids: string[]
  try { ids = pickIds(body.moduleIds) } catch (error) { throw new HttpError(400, (error as Error).message) }
  if (known(device, ids).length !== ids.length) throw new HttpError(400, 'Choose modules from this device’s library.')
  await throttle(db, 'picks:' + developer.id, 60, 3600)
  const now = new Date().toISOString()
  await db.prepare('INSERT INTO maintainer_picks (device,user_id,module_ids,updated_at) VALUES (?,?,?,?) ON CONFLICT(device,user_id) DO UPDATE SET module_ids=excluded.module_ids,updated_at=excluded.updated_at')
    .bind(device, developer.id, JSON.stringify(ids), now).run()
  return response({ device, moduleIds: ids, updatedAt: now })
}
