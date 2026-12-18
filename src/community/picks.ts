// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// Shared by the Worker and the site: no catalogue imports here, so the Worker stays small.

/** At most this many modules in one maintainer's picks. */
export const MAX_PICKS = 12

/** One maintainer's picks for one device, as `/api/community/picks` returns them. `username`, `displayName` and `avatar` are the forum
 *  profile that acts as the maintainer's GitHub account (GitHub sign-in with that account, or the link in Creator
 *  settings, which wins); null when there is none. */
export type DevicePicks = { device: string; login: string; username: string | null; displayName: string | null; avatar: string | null; moduleIds: string[]; updatedAt: string | null }

/** The ids a maintainer saves: a list of distinct module ids, at most MAX_PICKS. Whether each exists is checked by the caller. */
export function pickIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80)) throw new Error('Choose modules from this device’s library.')
  if (new Set(value).size !== value.length) throw new Error('Pick each module once.')
  if (value.length > MAX_PICKS) throw new Error('Pick at most ' + MAX_PICKS + ' modules.')
  return value as string[]
}
