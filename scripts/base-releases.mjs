// SPDX-License-Identifier: GPL-3.0-or-later
// sdk/machines/octatrack/base-releases.json: the UTC day each published Octatrack base version was released, which the admin
// Stability charts mark (src/engine/elekloader/base-variants.test.ts refuses a version after 0.7.5 without one).
// octatrack-base.mjs --write dates a version main does not have yet with the day of the build, a rebuilt draft again; the
// owner corrects it to the merge day if the base ships later (docs/OWNER_OPERATIONS.md).

/**
 * The file's text with `version` dated `day` (YYYY-MM-DD) when main has not published it (`onMain` false) and it has no
 * date yet or this build is `written`; otherwise the text unchanged. A version main already has keeps its date, and so
 * does a draft that is only checked, so a check on a later day still matches.
 */
export function datedReleases(text, version, onMain, day, written = false) {
  const file = JSON.parse(text)
  if (onMain || (file.releases[version] && !written)) return text
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Not a UTC day: ' + day)
  return JSON.stringify({ ...file, releases: { ...file.releases, [version]: day } }, null, 1) + '\n'
}
