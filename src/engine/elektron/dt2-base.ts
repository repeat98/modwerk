// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II base the site builds and offers (sdk/machines/digitakt-ii/elekloader/base/version.c): a unit on an
// older one is asked to update before a sync. dt2-base.test.ts keeps this in step with version.c.
export const DT2_BASE_VERSION = '0.2.0'

/** `digitakt-ii@0.1` and the like (dt2-unit-link.ts dt2BaseName): older than the base the site offers. */
export function dt2BaseOutdated(base?: string) {
  const version = base?.startsWith('digitakt-ii@') ? base.slice(12).split('.').map(Number) : null
  if (!version) return false
  const wanted = DT2_BASE_VERSION.split('.').map(Number), i = wanted.findIndex((n, k) => (version[k] ?? 0) !== n)
  return i >= 0 && (version[i] ?? 0) < wanted[i]
}
