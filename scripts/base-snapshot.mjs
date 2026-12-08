// SPDX-License-Identifier: GPL-3.0-or-later
// What the module gates ask Git about a base commit, read in a fixed number of Git processes however many modules there are.
// Before this file each gate asked per module folder (does the manifest exist at the base, what did it say, what changed
// under this folder, what is untracked there): about ten `git` starts a folder, 741 for 180 folders.
//
//   const snapshot = baseSnapshot(root, base)
//   snapshot.commit              the base commit
//   snapshot.has(path)           whether the base holds anything at that path             (was: git ls-tree, git cat-file -e)
//   snapshot.text(path)          the file's text at the base, null when it holds none     (was: git show)
//   snapshot.files(prefix)       [path, blob id] of every file under a folder at the base (was: git ls-tree -r)
//   snapshot.changed()           what differs from the base, untracked files included     (was: git diff + git ls-files --others)
//   snapshot.changedUnder(dir)   the names of those under a folder, as `git diff --name-only` prints them
//   snapshot.index()             path -> blob id of the index                             (was: git ls-files -s)
//   snapshot.unstaged()          the paths whose working file differs from the index      (was: git diff --name-only)
//   snapshot.load(paths)         reads these files of the base in one Git process, so the text() calls that follow start none
//
// One `git ls-tree -r` lists the base, one `git cat-file --batch` reads the files asked for, one difference
// (scripts/diff-entries.mjs, the planner's own definition) says what changed. Each part is read when first asked for and
// once. The base's tree and files never change, so they are kept per commit for the life of the process; the difference
// and the index are the working tree's and belong to one snapshot: make a new snapshot after the working tree changed.
import { execFileSync } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { diffEntries } from './diff-entries.mjs'
import { count } from './work-units.mjs'

const MAX = 512 * 1024 * 1024
const trees = new Map(), blobs = new Map()

/** Runs Git and counts the start (scripts/work-units.mjs, unit gitSpawns). */
export function git(root, args, input) {
  count('gitSpawns')
  return execFileSync('git', args, { cwd: root, input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], maxBuffer: MAX })
}

/** A path as `git diff --name-only` and `git ls-files` print it without -z (core.quotePath at its default): in double quotes
 * with C escapes when it holds a control character, a quote, a backslash or a byte outside ASCII. The gates compared and
 * classified these printed names before this file, so the names they see stay the same ones. */
export function printedName(path) {
  const named = { 7: 'a', 8: 'b', 9: 't', 10: 'n', 11: 'v', 12: 'f', 13: 'r', 34: '"', 92: '\\' }
  let out = '', quoted = false
  for (const byte of Buffer.from(path, 'utf8')) {
    if (named[byte]) { out += '\\' + named[byte]; quoted = true }
    else if (byte < 0x20 || byte >= 0x7f) { out += '\\' + byte.toString(8).padStart(3, '0'); quoted = true }
    else out += String.fromCharCode(byte)
  }
  return quoted ? '"' + out + '"' : path
}

function readTree(root, commit) {
  const entries = new Map()
  for (const row of git(root, ['ls-tree', '-r', '-t', '-z', commit]).toString('utf8').split('\0')) {
    if (!row) continue
    const tab = row.indexOf('\t'), [, type, id] = row.slice(0, tab).split(' ')
    entries.set(row.slice(tab + 1), { type, id })
  }
  return entries
}

/** Reads blobs by id in one `git cat-file --batch`; ids already read are skipped. */
function readBlobs(root, ids) {
  const wanted = [...new Set(ids)].filter(id => !blobs.has(id))
  if (!wanted.length) return
  const out = git(root, ['cat-file', '--batch'], wanted.join('\n') + '\n')
  let at = 0
  for (const id of wanted) {
    const end = out.indexOf(10, at), header = out.toString('ascii', at, end).split(' '), size = Number(header[2])
    if (end < at || header[0] !== id || header[1] !== 'blob' || !Number.isSafeInteger(size) || size < 0 || end + size + 2 > out.length || out[end + size + 1] !== 10) throw new Error('Unexpected answer from git cat-file for ' + id)
    blobs.set(id, out.subarray(end + 1, end + 1 + size))
    at = end + size + 2
  }
}

/** The snapshot of `base` (a commit or anything that names one) in the repository at `root`. `warn` is told when the base is
 * not an ancestor of HEAD (scripts/diff-entries.mjs); silent by default, because several gates of one run read one base. */
export function baseSnapshot(root, base, { warn = () => {} } = {}) {
  const commit = git(root, ['rev-parse', '--verify', base + '^{commit}']).toString('utf8').trim()
  const key = resolve(root) + '\0' + commit
  const tree = () => { if (!trees.has(key)) trees.set(key, readTree(root, commit)); return trees.get(key) }
  const blob = path => { const entry = tree().get(path); return entry?.type === 'blob' ? entry.id : null }
  let difference = null, entries = null, index = null, unstaged = null

  const snapshot = {
    commit,
    has: path => tree().has(path),
    isFile: path => blob(path) !== null,
    load(paths) { readBlobs(root, paths.map(blob).filter(Boolean)) },
    bytes(path) {
      const entry = tree().get(path)
      if (!entry) return null
      if (entry.type !== 'blob') throw new Error(path + ' is not a file at ' + commit.slice(0, 9) + ' (a ' + entry.type + ')')
      readBlobs(root, [entry.id])
      return blobs.get(entry.id)
    },
    text: path => snapshot.bytes(path)?.toString('utf8') ?? null,
    files(prefix) { return [...tree()].filter(([path, entry]) => entry.type !== 'tree' && path.startsWith(prefix)).map(([path, entry]) => [path, entry.id]) },
    /** Every path under the base's tree that the test accepts (files only). */
    paths(test) { return [...tree()].filter(([path, entry]) => entry.type === 'blob' && test(path)).map(([path]) => path) },
    /** Whether the base is not an ancestor of HEAD: true, false, or null when Git cannot tell. */
    behind() { snapshot.changed(); return difference.behind },
    /** { path, status, oldMode, newMode, untracked, present }: `present` marks a path that left the index while a file still
     * stands there, which `git ls-files --others` lists as untracked. */
    changed() {
      if (!entries) {
        // diff-entries.mjs starts four Git processes (the commit, the difference, the untracked files, the ancestor test).
        difference = diffEntries({ root, base: commit, warn })
        entries = difference.entries.map(entry => ({ ...entry, present: entry.status === 'D' && exists(root, entry.path) }))
      }
      return entries
    },
    changedUnder(prefix) { return snapshot.changed().filter(entry => entry.path.startsWith(prefix)).map(entry => printedName(entry.path)) },
    /** The changed paths `git diff --diff-filter=AM` and `git ls-files --others` named together: added, modified or untracked. */
    addedOrModified(test) { return snapshot.changed().filter(entry => (entry.status === 'A' || entry.status === 'M' || entry.present) && test(entry.path)).map(entry => entry.path) },
    /** ... and those of `git diff --diff-filter=d` with the untracked files: everything but a removal. */
    notRemoved(test) { return snapshot.changed().filter(entry => (entry.status !== 'D' || entry.present) && test(entry.path)).map(entry => entry.path) },
    index() {
      if (!index) {
        index = new Map()
        for (const row of git(root, ['ls-files', '-s', '-z']).toString('utf8').split('\0')) {
          if (!row) continue
          const tab = row.indexOf('\t')
          index.set(row.slice(tab + 1), row.slice(0, tab).split(' ')[1])
        }
      }
      return index
    },
    unstaged() {
      // Working files against the index: no file is added there, so no rename can be found and --no-renames changes nothing.
      unstaged ??= git(root, ['diff', '--name-only', '--no-renames', '-z', '--']).toString('utf8').split('\0').filter(Boolean)
      return unstaged
    },
  }
  return snapshot
}

function exists(root, path) {
  try { lstatSync(resolve(root, path)); return true } catch { return false }
}

/** Whether the clone at `root` is shallow (history cut off), as Git says it; false when Git cannot say. */
export function shallowRepository(root) {
  try { return git(root, ['rev-parse', '--is-shallow-repository']).toString('utf8').trim() === 'true' } catch { return false }
}
