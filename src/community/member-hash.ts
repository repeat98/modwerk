// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
/** Shared by the site's default avatars (ForumIdentity.tsx) and the activity email, so a member keeps one colour everywhere. */
export function memberHash(seed: string) {
  let hash = 2166136261
  for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  // Mix the bits once more: plain FNV gives short, similar names the same low bits, and so the same colours.
  hash = Math.imul(hash ^ hash >>> 16, 0x85ebca6b); hash = Math.imul(hash ^ hash >>> 13, 0xc2b2ae35); return (hash ^ hash >>> 16) >>> 0
}
/** The eight category inks of the module sleeves (docs/MODULE_SLEEVES.md). */
export const SPOTS = ['#e0543a', '#e3a428', '#7d8f2c', '#138a7a', '#2f8fcf', '#3a52c4', '#7d58b0', '#dc5a8a']
