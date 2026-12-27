// SPDX-License-Identifier: GPL-3.0-or-later
// What the module gates ask Git about a base commit, read in a fixed number of Git processes however many modules there are.
// Before this file each gate asked per module folder (does the manifest exist at the base, what did it say, what changed
// under this folder, what is untracked there): about four `git` starts a folder, 741 for 180 folders.
//
//   const snapshot = baseSnapshot(root, base)
//   snapshot.commit              the base commit
//   snapshot.has(path)           whether the base holds anything at that path             (was: git ls-tree, git cat-file -e)
//   snapshot.text(path)          the file's text at the base, null when it holds none     (was: git show)
//   snapshot.files(prefix)       [path, blob id] of every file under a folder at the base (was: git ls-tree -r)
//   snapshot.changed()           what differs from the base, untracked files included     (was: git diff + git ls-files --others)
//   snapshot.changedUnder(dir)   the names `git diff --name-only <base> -- dir` and `git ls-files --others -- dir` printed
//   snapshot.addedOrModified(specs, test)  ... and `git diff --name-only --diff-filter=AM <base> -- specs` with the untracked files
//   snapshot.index()             path -> blob id of the index                             (was: git ls-files -s)
//   snapshot.unstaged()          the paths whose working file differs from the index      (was: git diff --name-only)
//   snapshot.printed(path)       a path as those commands print it without -z
//   snapshot.load(paths)         reads these files of the base in one Git process, so the text() calls that follow start none
//
// One `git ls-tree -r` lists the base, one `git cat-file --batch` reads the files asked for, one difference
// (scripts/diff-entries.mjs, the planner's own definition, which counts its own Git processes) says what changed. Each part
// is read when first asked for and once. The base's tree and files never change, so they are kept per commit for the life of
// the process; the difference and the index are the working tree's and belong to one snapshot: make a new snapshot after the
// working tree changed.
//
// The names are the old commands', renames included. `git diff` without --no-renames pairs a removal and an addition among
// the paths it was asked about and then names only the new path; the planner's difference shows both. So one `git diff`
// over every module folder that holds both says which removals a rename inside its folder took (one process however many
// folders), a folder that a rename pairs with another asks `git diff` for itself alone, and the manifest questions run the
// old command once per set of paths. Names are quoted as core.quotePath quotes them.
import { execFileSync } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { diffEntries } from './diff-entries.mjs'
import { count } from './work-units.mjs'

const MAX = 512 * 1024 * 1024
const trees = new Map(), blobs = new Map(), quotePaths = new Map()
// The module or draft folder a path lies in: sdk/drafts/<id>/, sdk/<machine>/modules/<id>/ or .../modules/_submissions/<id>/.
const MODULE_FOLDER = /^sdk\/(?:drafts|[^/]+\/modules(?:\/_submissions)?)\/[^/]+\//

/** Runs Git and counts the start (scripts/work-units.mjs, unit gitSpawns). */
export function git(root, args, input) {
  count('gitSpawns')
  return execFileSync('git', args, { cwd: root, input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], maxBuffer: MAX })
}

/** A path as `git diff --name-only` and `git ls-files` print it without -z: in double quotes with C escapes when it holds a
 * control character, a quote, a backslash or DEL, and, with core.quotePath on (`fully`, Git's default), a byte above 0x7f.
 * The gates compared and classified these printed names before this file, so the names they see stay the same ones. */
export function printedName(path, fully = true) {
  const named = { 7: 'a', 8: 'b', 9: 't', 10: 'n', 11: 'v', 12: 'f', 13: 'r', 34: '"', 92: '\\' }
  const bytes = Buffer.from(path, 'utf8'), out = []
  let quoted = false
  for (const byte of bytes) {
    if (named[byte]) { out.push(...Buffer.from('\\' + named[byte])); quoted = true }
    else if (byte < 0x20 || byte === 0x7f || (byte > 0x7f && fully)) { out.push(...Buffer.from('\\' + byte.toString(8).padStart(3, '0'))); quoted = true }
    else out.push(byte)
  }
  return quoted ? '"' + Buffer.from(out).toString('utf8') + '"' : path
}

/** core.quotePath of the repository at `root`, asked once and only when a name holds a byte above 0x7f. */
function quotePath(root) {
  if (!quotePaths.has(root)) {
    let fully = true
    // Unset (exit 1) means Git's default, on.
    try { fully = git(root, ['config', '--type=bool', '--get', 'core.quotePath']).toString('utf8').trim() !== 'false' } catch { /* unset */ }
    quotePaths.set(root, fully)
  }
  return quotePaths.get(root)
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

/** The snapshot of `base` (a commit or anything that names one) in the repository at `root`, which is the repository's top.
 * `warn` is told when the base is not an ancestor of HEAD (scripts/diff-entries.mjs); silent by default, because several gates
 * of one run read one base. */
export function baseSnapshot(root, base, { warn = () => {} } = {}) {
  const commit = git(root, ['rev-parse', '--verify', base + '^{commit}']).toString('utf8').trim()
  const key = resolve(root) + '\0' + commit
  const tree = () => { if (!trees.has(key)) trees.set(key, readTree(root, commit)); return trees.get(key) }
  const blob = path => { const entry = tree().get(path); return entry?.type === 'blob' ? entry.id : null }
  const asked = new Map()
  // `git diff --name-only <commit> <args>` as Git names the paths (renames as configured), raw; once per set of arguments.
  const diffNames = args => {
    const name = args.join('\0')
    if (!asked.has(name)) asked.set(name, git(root, ['diff', '--name-only', '-z', commit, ...args]).toString('utf8').split('\0').filter(Boolean))
    return asked.get(name)
  }
  let entries = null, index = null, unstaged = null, renames = null
  // The renames `git diff` finds in one difference over every module folder holding a tracked removal and addition:
  // { folders, pairs: [[old path, new path]] }. shortcut: with many such folders a removal may lose its partner in its own
  // folder to Git's limits (four candidates a path, diff.renameLimit) and is then named too, so a gate is stricter, never
  // weaker; ask per folder if that ever turns a pull request red.
  const folderRenames = () => {
    if (!renames) {
      const statuses = new Map()
      for (const entry of snapshot.changed()) {
        const folder = !entry.untracked && ['A', 'D'].includes(entry.status) ? MODULE_FOLDER.exec(entry.path)?.[0] : null
        if (folder) statuses.set(folder, (statuses.get(folder) ?? '') + entry.status)
      }
      const folders = [...statuses].filter(([, seen]) => seen.includes('A') && seen.includes('D')).map(([folder]) => folder), pairs = []
      const out = folders.length ? git(root, ['diff', '--name-status', '-z', commit, '--', ...folders.map(folder => ':(literal)' + folder)]).toString('utf8').split('\0') : []
      for (let at = 0; at < out.length - 1;) {
        const status = out[at++]
        if (/^[RC]/.test(status)) { if (status[0] === 'R') pairs.push([out[at], out[at + 1]]); at += 2 } else at++
      }
      renames = { folders, pairs }
    }
    return renames
  }
  // What `git ls-files --others --exclude-standard` lists among the paths the test accepts, in its order (by bytes).
  const others = test => snapshot.changed().filter(entry => (entry.untracked || entry.present) && test(entry.path)).map(entry => entry.path).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))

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
    printed: path => printedName(path, /[^\p{ASCII}]/u.test(path) ? quotePath(root) : true),
    /** { path, status, oldMode, newMode, untracked, present }: `present` marks a path that left the index while a file still
     * stands there and `git ls-files --others --exclude-standard` lists it (diff-entries.mjs lists such a path once, as removed).
     * Git is asked only when such a file stands there (`git rm --cached`). */
    changed() {
      if (!entries) {
        entries = diffEntries({ root, base: commit, warn }).entries
        const kept = entries.filter(entry => entry.status === 'D' && exists(root, entry.path)).map(entry => entry.path)
        const others = new Set(kept.length ? git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', ...kept.map(path => ':(literal)' + path)]).toString('utf8').split('\0') : [])
        entries = entries.map(entry => ({ ...entry, present: entry.status === 'D' && others.has(entry.path) }))
      }
      return entries
    },
    changedUnder(prefix) {
      const under = snapshot.changed().filter(entry => entry.path.startsWith(prefix)), tracked = under.filter(entry => !entry.untracked)
      // Only a removal and an addition under this folder can be one rename to `git diff`, which then names the new path alone.
      let names = tracked.map(entry => entry.path)
      if (tracked.some(entry => entry.status === 'D') && tracked.some(entry => entry.status === 'A')) {
        const { folders, pairs } = folderRenames(), inside = path => path.startsWith(prefix)
        const covered = tracked.every(entry => !['A', 'D'].includes(entry.status) || folders.some(folder => entry.path.startsWith(folder)))
        // A rename between this folder and another, or a folder the difference did not cover: `git diff` for this folder alone.
        if (!covered || pairs.some(([from, to]) => inside(from) !== inside(to))) names = diffNames(['--', prefix])
        else { const taken = new Set(pairs.filter(([from]) => inside(from)).map(([from]) => from)); names = names.filter(path => !taken.has(path)) }
      }
      return [...names, ...under.filter(entry => entry.untracked).map(entry => entry.path)].map(snapshot.printed)
    },
    /** What the gates asked with `git diff --name-only --diff-filter=AM <base> -- specs` and `git ls-files --others
     * --exclude-standard -- specs`, in that order and once each: a manifest renamed among the specs is no addition there.
     * `test` accepts the paths the specs match. */
    addedOrModified(specs, test) {
      return [...new Set([...diffNames(['--diff-filter=AM', '--', ...specs]), ...others(test)].map(snapshot.printed))]
    },
    /** ... and those of `git diff --diff-filter=d` with the untracked files: everything but a removal. A rename among these
     * paths names its new path either way, so the planner's difference gives the same names. */
    notRemoved(test) { return [...snapshot.changed().filter(entry => !entry.untracked && entry.status !== 'D' && test(entry.path)).map(entry => entry.path), ...others(test)].map(snapshot.printed) },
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
      // Working files against the index. shortcut: one difference for the whole tree, so a file added with `git add -N` may pair
      // with a removal in another folder; only a folder moved since the base asks (none since 12 November 2026).
      unstaged ??= git(root, ['diff', '--name-only', '-z', '--']).toString('utf8').split('\0').filter(Boolean)
      return unstaged
    },
  }
  return snapshot
}

function exists(root, path) {
  try { lstatSync(resolve(root, path)); return true } catch { return false }
}
