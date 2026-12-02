// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { compareModuleVersions } from '../catalog/versions.ts'

/** Legacy announce flags remain readable; follower notifications are automatic and respect member opt-outs. */
/** `safety`: one sentence on the crash, freeze or data loss this version fixes; it emails whoever asked for safety fixes (server/safety-emails.ts). */
export type ReleaseNotes = { version: string; date: string; changes: string[]; sourceCommit?: string; announce?: boolean; safety?: string }

/** The authored changelog, published inventory and stored email snapshot share one validation. */
export function parseReleaseNotes(value: unknown, moduleId: string): ReleaseNotes {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid release notes for ' + moduleId)
  const entry = value as Record<string, unknown>
  if (typeof entry.version !== 'string') throw new Error('Invalid changelog version for ' + moduleId)
  compareModuleVersions(entry.version, entry.version)
  if (typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || !Number.isFinite(Date.parse(entry.date)) || new Date(entry.date).toISOString().slice(0, 10) !== entry.date) throw new Error('Invalid changelog date for ' + moduleId)
  if (!Array.isArray(entry.changes) || !entry.changes.length || entry.changes.some(change => typeof change !== 'string' || change.trim().length < 12 || change.length > 1000)) throw new Error('Describe the changes in release notes for ' + moduleId + ' v' + entry.version)
  if (entry.sourceCommit !== undefined && (typeof entry.sourceCommit !== 'string' || !/^[0-9a-f]{40}$/.test(entry.sourceCommit))) throw new Error('Invalid source commit for ' + moduleId)
  if (entry.announce !== undefined && typeof entry.announce !== 'boolean') throw new Error('Invalid announcement opt-in for ' + moduleId)
  if (entry.safety !== undefined && (typeof entry.safety !== 'string' || entry.safety.trim().length < 12 || entry.safety.length > 300)) throw new Error('Describe the safety fix in one sentence for ' + moduleId + ' v' + entry.version)
  return { version: entry.version, date: entry.date, changes: entry.changes as string[], ...(entry.sourceCommit ? { sourceCommit: entry.sourceCommit as string } : {}), ...(entry.announce === undefined ? {} : { announce: entry.announce }), ...(entry.safety ? { safety: entry.safety as string } : {}) }
}
