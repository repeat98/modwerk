// SPDX-License-Identifier: GPL-3.0-or-later
// sdk/machines/octatrack/base-releases.json: the UTC day each published Octatrack base version was released, which the admin
// Stability charts mark (src/engine/elekloader/base-variants.test.ts refuses a version after 0.7.5 without one).
// octatrack-base.mjs --write dates a version main does not have yet with the day of the build; the owner corrects it to
// the merge day if the base ships later (docs/OWNER_OPERATIONS.md).

/**
 * The file's text with `version` dated `day` (YYYY-MM-DD) when main has not published it (`onMain` false) and it has no
 * date yet; otherwise the text unchanged. A date already set is never moved, and nothing is added for a version main
 * already has, so rebuilding a published base never dates it again.
 */
export function datedReleases(text, version, onMain, day) {
  const file = JSON.parse(text)
  if (onMain || file.releases[version]) return text
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Not a UTC day: ' + day)
  return JSON.stringify({ ...file, releases: { ...file.releases, [version]: day } }, null, 1) + '\n'
}
