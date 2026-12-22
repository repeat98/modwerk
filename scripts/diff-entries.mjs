// SPDX-License-Identifier: GPL-3.0-or-later
// What a change changed, read once and the same way for everything that plans or scopes checks from a diff: the planner
// (scripts/change-scope.mjs) and the changed set (scripts/changed-modules.mjs).
//
// The definition is readChangeScope's: the two-dot difference between the base commit and the head (a commit, or the
// working tree with its staged, unstaged and untracked files when no head is given), with renames shown as a removal and
// an addition. Each entry carries its status and both file modes, which is what the planner's "wide" rule asks about.
// Every Git process it starts is counted as gitSpawns (scripts/work-units.mjs) under the step that called it.
import { execFileSync, spawnSync } from 'node:child_process'
import { count } from './work-units.mjs'

/**
 * { commit, head, entries, behind }: entries are { path, status ('A', 'M', 'D', 'T' or 'U'), oldMode, newMode, untracked },
 * one per path in Git's order with the untracked files last. `behind` is true when the base is not an ancestor of the head
 * (the branch lacks commits of its base, so their changes show up reversed in this difference), false when it is, and null
 * when Git cannot tell (a shallow clone, whose history stops before the base); `warn` is told in the first and last case.
 */
export function diffEntries({ root, base, head = null, warn = console.warn }) {
  const git = (...args) => { count('gitSpawns'); return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }) }
  const commit = git('rev-parse', '--verify', base + '^{commit}').trim()
  const headCommit = head ? git('rev-parse', '--verify', head + '^{commit}').trim() : null
  const entries = new Map()
  const raw = git('diff', '--raw', '--no-renames', '--no-abbrev', '-z', commit, ...(headCommit ? [headCommit] : []), '--').split('\0')
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const fields = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z])\d*$/.exec(raw[i])
    if (!fields) throw new Error('Unexpected git diff --raw line: ' + raw[i])
    // An unmerged path is listed once per stage: one entry, and the status that says so.
    const path = raw[i + 1], seen = entries.get(path)
    entries.set(path, seen ? { ...seen, status: 'U' } : { path, status: fields[3], oldMode: fields[1], newMode: fields[2], untracked: false })
  }
  if (!headCommit) for (const path of git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean)) {
    if (!entries.has(path)) entries.set(path, { path, status: 'A', oldMode: '000000', newMode: null, untracked: true })
  }
  count('gitSpawns')
  const ancestor = spawnSync('git', ['merge-base', '--is-ancestor', commit, headCommit ?? 'HEAD'], { cwd: root, stdio: 'ignore' }).status
  // A shallow clone's history ends at its boundary, so Git answers "not an ancestor" there for a base it cannot reach.
  const behind = ancestor === 0 ? false : ancestor === 1 && git('rev-parse', '--is-shallow-repository').trim() !== 'true' ? true : null
  if (behind) warn('The base ' + commit.slice(0, 9) + ' is not an ancestor of ' + (head ?? 'HEAD') + ': the difference also holds what the base changed since the branch left it. Merge the base into the branch first.')
  else if (behind === null) warn('Git cannot tell whether the base ' + commit.slice(0, 9) + ' is an ancestor of ' + (head ?? 'HEAD') + ' (a shallow clone?): the difference may hold changes that are not this branch\'s.')
  return { commit, head: headCommit, entries: [...entries.values()], behind }
}
