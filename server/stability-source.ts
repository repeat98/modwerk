// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { Database } from './platform'
import authors from '../.github/module-authors.json'
import { CONFIRMED } from './recognition'
import { DIAGNOSTIC_CONSENT_DAYS } from '../src/community/octatrack-diagnostics-contract'

export const HOUR = 3600000, DAY = 86400000
export const STABILITY_HOURS_PER_RUN = 3, STABILITY_ATTEMPTS = 3
/** Allow reports stored just inside the last finished hour to land. */
export const SETTLE_MS = 2 * 60000
export const iso = (ms: number) => new Date(ms).toISOString()
export const dayOf = (ms: number) => iso(ms).slice(0, 10)
export const hourOf = (ms: number) => iso(ms).slice(0, 13)

/** GitHub accounts of registered module authors (.github/module-authors.json), as text like users.github_id. */
const AUTHORS = JSON.stringify(Object.values(authors.accounts).map(String))

/** A member who develops: the owner or a developer by role, an administrator, the same through the GitHub developer
 * identity they sign in with, a confirmed maintainer claim (server/member-roles.ts claimedDevelopers, which also earns
 * the developer role), or a registered module author. Their reports count nowhere. One parameter: AUTHORS. */
const DEVELOPS = `(u.role IN ('developer','owner') OR u.is_admin=1
    OR EXISTS(SELECT 1 FROM member_developers l JOIN users d ON d.id=l.developer_id WHERE l.member_id=u.id AND (d.role IN ('developer','owner') OR d.is_admin=1))
    OR EXISTS(SELECT 1 FROM module_maintainers m JOIN users d ON d.id=m.user_id WHERE ${CONFIRMED} AND (d.id=u.id OR EXISTS(SELECT 1 FROM member_developers l WHERE l.member_id=u.id AND l.developer_id=d.id)))
    OR EXISTS(SELECT 1 FROM json_each(?) a WHERE a.value=u.github_id OR EXISTS(SELECT 1 FROM auth_accounts g WHERE g.userId=u.id AND g.providerId='github' AND g.accountId=a.value) OR EXISTS(SELECT 1 FROM member_developers l JOIN users d ON d.id=l.developer_id WHERE l.member_id=u.id AND d.github_id=a.value)))`

/** Reports stored from `from` to `to` (an hour's, or the day's so far) under the admin readers' consent rules (consent on
 * and given within 90 days, members verified and not suspended), without developers. `who` ('m:' or 'g:' and the
 * stored key) is only used to match the report to a digest. Nine parameters: reportParams. */
export const stabilityReports = (filter: string) => `r AS (SELECT 'm:'||e.user_id AS who,e.data_json AS d FROM octatrack_diagnostic_events e JOIN users u ON u.id=e.user_id JOIN octatrack_diagnostic_consent c ON c.user_id=e.user_id
    WHERE e.created_at>=? AND e.created_at<? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND u.suspended=0 AND u.email_verified=1
      AND (${filter}) AND NOT ${DEVELOPS}
  UNION ALL SELECT 'g:'||e.guest_id,e.data_json FROM octatrack_guest_diagnostic_events e JOIN octatrack_guest_diagnostic_consent c ON c.guest_id=e.guest_id
    WHERE e.created_at>=? AND e.created_at<? AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=? AND (${filter}))`

/** Everyone who still shares and stored a report in the window (the day so far), with the same rules as stabilityReports but
 * read from the indexed times and the consent rows, never the reports' JSON. Nine parameters: reportParams. */
const SHARERS = `SELECT 'm:'||u.id AS who,c.version FROM users u JOIN octatrack_diagnostic_consent c ON c.user_id=u.id
    WHERE u.id IN (SELECT user_id FROM octatrack_diagnostic_events WHERE created_at>=? AND created_at<?) AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=?
      AND u.suspended=0 AND u.email_verified=1 AND NOT ${DEVELOPS}
  UNION ALL SELECT 'g:'||c.guest_id,c.version FROM octatrack_guest_diagnostic_consent c
    WHERE c.guest_id IN (SELECT guest_id FROM octatrack_guest_diagnostic_events WHERE created_at>=? AND created_at<?) AND c.enabled=1 AND c.changed_at>? AND c.changed_at<=?`

export const reportParams = (from: number, to: number, now: number) => {
  const window = [iso(from), iso(to), iso(now - DIAGNOSTIC_CONSENT_DAYS * DAY), iso(now)]
  return [...window, AUTHORS, ...window]
}

/** The sharer keys an hour's records are stored under: HMAC-SHA-256 of `who`, keyed with the backend secret the usage
 * counts use, cut to 128 bits. The same sharer gets the same key across hours, so a re-upload is recognised. */
export async function stabilitySharers(db: Database, secret: string, from: number, to: number, now: number) {
  const people = (await db.prepare(SHARERS).bind(...reportParams(from, to, now)).all<{ who: string; version: string }>()).results
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return Promise.all(people.map(async ({ who, version }) => {
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('modwerk-stability-v1:' + who)))
    const sharer = Array.from(mac.subarray(0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
    return { who, version, sharer }
  }))
}
