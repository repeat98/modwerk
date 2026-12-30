// SPDX-License-Identifier: GPL-3.0-or-later
// scripts/base-snapshot.mjs answers what the module gates asked Git once per folder before. Each answer is compared here with
// the old command on a repository that holds the awkward cases: names that Git quotes, a binary file, every kind of change
// (added, removed, staged only, unstaged only, untracked, a rename inside a folder and across two, a type change, a file kept
// on disk after `git rm --cached`, an ignored one, an unmerged path), a large file, a base that is not an ancestor.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { baseSnapshot, printedName } from './base-snapshot.mjs'
import { checkModuleChangelogs } from './module-changelogs.mjs'

const git = (root, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
const text = (root, ...args) => git(root, ...args).toString('utf8')
const put = (root, path, bytes = path + '\n') => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), bytes) }
const lines = output => output.split('\n').filter(Boolean)
// The Git processes a block of work starts, as scripts/work-units.mjs counts them.
function spawns(work) {
  const folder = mkdtempSync(resolve(tmpdir(), 'modwerk-units.')), file = resolve(folder, 'units.jsonl')
  const before = process.env.MODWERK_WORK_UNITS
  process.env.MODWERK_WORK_UNITS = file
  try { work() } finally { if (before === undefined) delete process.env.MODWERK_WORK_UNITS; else process.env.MODWERK_WORK_UNITS = before }
  let records = ''
  try { records = readFileSync(file, 'utf8') } catch { /* nothing counted */ } finally { rmSync(folder, { recursive: true, force: true }) }
  return lines(records).map(line => JSON.parse(line)).filter(record => record.unit === 'gitSpawns').reduce((sum, record) => sum + record.n, 0)
}

const A = 'sdk/digitakt/modules/alpha/', B = 'sdk/digitakt/modules/beta/', SUB = 'sdk/digitakt/modules/_submissions/'
const AWKWARD = ['with space.txt', 'café.txt', 'quo"te.txt', 'back\\slash.txt', 'new\nline.txt', 'tab\tname.txt']
const MANIFESTS = /^sdk\/(?:(?:drafts|octatrack\/modules)\/[^/]*\/octamod\.module\.json|[^/]*\/modules\/[^/]*\/modwerk\.module\.json)$/
const SPECS = [':(glob)sdk/drafts/*/octamod.module.json', ':(glob)sdk/octatrack/modules/*/octamod.module.json', ':(glob)sdk/*/modules/*/modwerk.module.json']
let root, base

beforeAll(() => {
  root = mkdtempSync(resolve(tmpdir(), 'modwerk-base-snapshot.'))
  git(root, 'init', '--quiet', '-b', 'main')
  put(root, '.gitignore', '*.log\n')
  for (const folder of [A, B]) {
    put(root, folder + 'modwerk.module.json', JSON.stringify({ id: folder.split('/').at(-2), version: '0.1.0' }) + '\n')
    for (const name of AWKWARD) put(root, folder + 'files/' + name)
  }
  put(root, A + 'source.c', 'int main(void) { return 0; }\n'.repeat(40))
  put(root, A + 'notes.txt', 'notes about alpha\n'.repeat(40))
  put(root, A + 'moving.txt', 'this file moves to beta\n'.repeat(40))
  put(root, A + 'binary.bin', Buffer.from([0, 255, 1, 254, 0, 10, 13, 0x80]))
  put(root, A + 'large.txt', 'x'.repeat(5 * 1024 * 1024))
  put(root, A + 'link-later', 'becomes a symbolic link\n')
  put(root, A + 'kept.log', 'tracked before the ignore rule\n')
  put(root, A + 'kept.txt', 'kept on disk\n')
  put(root, A + 'unstaged.txt', 'before\n')
  put(root, A + 'conflict.txt', 'base\n')
  put(root, B + 'retired.txt', 'retired from beta\n'.repeat(40))
  put(root, 'sdk/drafts/gamma/octamod.module.json', '{"id":"gamma","version":"0.1.0"}\n')
  put(root, 'sdk/octatrack/modules/delta/octamod.module.json', '{"id":"delta","version":"0.1.0"}\n')
  git(root, 'add', '--force', '.')
  git(root, 'commit', '--quiet', '-m', 'base')
  base = text(root, 'rev-parse', 'HEAD').trim()
  // A commit on the branch, then an unmerged path against a side branch.
  git(root, 'checkout', '--quiet', '-b', 'side')
  put(root, A + 'conflict.txt', 'side\n')
  git(root, 'commit', '--quiet', '-am', 'side')
  git(root, 'checkout', '--quiet', 'main')
  put(root, A + 'conflict.txt', 'main\n')
  git(root, 'commit', '--quiet', '-am', 'main')
  try { git(root, 'merge', '--quiet', 'side') } catch { /* the conflict is the point */ }
  // The working tree's changes.
  put(root, A + 'modwerk.module.json', JSON.stringify({ id: 'alpha', version: '0.2.0' }) + '\n')
  put(root, A + 'files/café.txt', 'changed\n')
  put(root, A + 'files/new\nline.txt', 'changed\n')
  mkdirSync(resolve(root, A + 'media'))
  git(root, 'mv', A + 'notes.txt', A + 'media/notes.txt')
  git(root, 'mv', A + 'moving.txt', B + 'moving.txt')
  // beta removes a file too, so one difference over both folders pairs moving.txt across them.
  git(root, 'rm', '--quiet', B + 'retired.txt')
  git(root, 'rm', '--quiet', '--cached', A + 'kept.log', A + 'kept.txt')
  git(root, 'rm', '--quiet', A + 'source.c')
  put(root, A + 'added.c', 'a new file\n')
  git(root, 'add', A + 'added.c')
  put(root, A + 'staged.txt', 'staged\n')
  git(root, 'add', A + 'staged.txt')
  put(root, A + 'staged.txt', 'staged, then edited\n')
  put(root, A + 'unstaged.txt', 'after\n')
  rmSync(resolve(root, A + 'link-later'))
  symlinkSync('binary.bin', resolve(root, A + 'link-later'))
  put(root, B + 'untracked té.txt')
  put(root, B + 'ignored.log')
  put(root, SUB + 'new/README.md')
  git(root, 'mv', 'sdk/drafts/gamma', 'sdk/octatrack/modules/gamma')
  put(root, 'sdk/octatrack/modules/delta/octamod.module.json', '{"id":"delta","version":"0.2.0"}\n')
  put(root, 'sdk/drafts/epsilon/octamod.module.json', '{"id":"epsilon","version":"0.1.0"}\n')
})
afterAll(() => { if (root) rmSync(root, { recursive: true, force: true }) })

describe('a snapshot of the base', () => {
  it('answers has, text and files as ls-tree, cat-file -e and show do, binary and large files included', () => {
    const snapshot = baseSnapshot(root, base)
    const paths = [...text(root, 'ls-tree', '-r', '-t', '--name-only', '-z', base).split('\0').filter(Boolean), A + 'missing.txt', 'sdk/nothing']
    for (const path of paths) {
      let exists = true
      try { git(root, 'cat-file', '-e', base + ':' + path) } catch { exists = false }
      expect(snapshot.has(path), path).toBe(exists)
    }
    for (const path of [A + 'binary.bin', A + 'large.txt', A + 'files/café.txt', A + 'files/new\nline.txt', A + 'modwerk.module.json']) {
      expect(snapshot.bytes(path).equals(git(root, 'show', base + ':' + path)), path).toBe(true)
      expect(snapshot.text(path)).toBe(text(root, 'show', base + ':' + path))
    }
    expect(snapshot.text(A + 'missing.txt')).toBe(null)
    expect(() => snapshot.text('sdk/digitakt')).toThrow('is not a file')
    const listed = new Map(text(root, 'ls-tree', '-rz', base, '--', A).split('\0').filter(Boolean).map(row => [row.slice(row.indexOf('\t') + 1), row.split(' ')[2].split('\t')[0]]))
    expect(new Map(snapshot.files(A))).toEqual(listed)
  })

  it('names what changed under a folder as git diff --name-only and git ls-files --others printed it, renames included', () => {
    const snapshot = baseSnapshot(root, base)
    for (const prefix of [A, B, A + 'files/', A + 'media/', SUB, 'sdk/octatrack/modules/gamma/', 'sdk/drafts/gamma/', 'sdk/octatrack/modules/delta/']) {
      const old = lines(text(root, 'diff', '--name-only', base, '--', prefix) + text(root, 'ls-files', '--others', '--exclude-standard', '--', prefix))
      expect([...new Set(snapshot.changedUnder(prefix))].sort(), prefix).toEqual([...new Set(old)].sort())
    }
    // The rename inside alpha names only its new path, as git diff did; the one to beta names alpha's old path.
    expect(snapshot.changedUnder(A)).toContain(A + 'media/notes.txt')
    expect(snapshot.changedUnder(A)).not.toContain(A + 'notes.txt')
    expect(snapshot.changedUnder(A)).toContain(A + 'moving.txt')
  })

  it('lists added or modified manifests as the old diff with --diff-filter=AM did: a promotion by git mv is no addition', () => {
    const snapshot = baseSnapshot(root, base)
    const old = [...new Set(lines(text(root, 'diff', '--name-only', '--diff-filter=AM', base, '--', ...SPECS) + text(root, 'ls-files', '--others', '--exclude-standard', '--', ...SPECS)))]
    expect(snapshot.addedOrModified(SPECS, path => MANIFESTS.test(path))).toEqual(old)
    expect(old).not.toContain('sdk/octatrack/modules/gamma/octamod.module.json')
    expect(old).toContain('sdk/drafts/epsilon/octamod.module.json')
  })

  it('lists what is not a removal as the old submissions check did, and the index and unstaged files as ls-files and diff do', () => {
    const snapshot = baseSnapshot(root, base)
    for (const prefix of [SUB, A, B]) {
      const old = lines(text(root, 'diff', '--name-only', '--diff-filter=d', base, '--', prefix) + text(root, 'ls-files', '--others', '--exclude-standard', '--', prefix))
      expect(snapshot.notRemoved(path => path.startsWith(prefix)), prefix).toEqual(old)
    }
    // The file kept on disk after git rm --cached is untracked; the ignored one is not.
    expect(snapshot.notRemoved(path => path.startsWith(A))).toContain(A + 'kept.txt')
    expect(snapshot.notRemoved(path => path.startsWith(A))).not.toContain(A + 'kept.log')
    const index = new Map(text(root, 'ls-files', '-sz').split('\0').filter(Boolean).map(row => [row.slice(row.indexOf('\t') + 1), row.split(' ')[1]]))
    expect(snapshot.index()).toEqual(index)
    for (const prefix of [A, B]) expect(snapshot.unstaged().filter(path => path.startsWith(prefix)).map(snapshot.printed)).toEqual(lines(text(root, 'diff', '--name-only', '--', prefix)))
    // The cases are there: an unmerged path (named above as the old commands named it) and a type change.
    expect(text(root, 'ls-files', '-u')).toContain(A + 'conflict.txt')
    expect(snapshot.changed().find(entry => entry.path === A + 'link-later').status).toBe('T')
  })

  it('quotes names as core.quotePath says, and refuses a base Git does not know', () => {
    expect(printedName('café', true)).toBe('"caf\\303\\251"')
    expect(printedName('café', false)).toBe('café')
    expect(printedName('new\nline\u007f', false)).toBe('"new\\nline\\177"')
    const other = mkdtempSync(resolve(tmpdir(), 'modwerk-quote-path.'))
    try {
      git(other, 'init', '--quiet')
      git(other, 'config', 'core.quotePath', 'false')
      put(other, 'sdk/x/modules/m/café.txt', 'one\n')
      git(other, 'add', '.')
      git(other, 'commit', '--quiet', '-m', 'base')
      put(other, 'sdk/x/modules/m/café.txt', 'two\n')
      expect(baseSnapshot(other, 'HEAD').changedUnder('sdk/x/modules/m/')).toEqual(lines(text(other, 'diff', '--name-only', 'HEAD', '--', 'sdk/x/modules/m/')))
    } finally { rmSync(other, { recursive: true, force: true }) }
    expect(() => baseSnapshot(root, 'no-such-commit')).toThrow()
  })

  it('answers the same for a base that is not an ancestor of HEAD, and tells the caller', () => {
    const side = text(root, 'rev-parse', 'side').trim(), told = []
    const snapshot = baseSnapshot(root, side, { warn: message => told.push(message) })
    expect([...new Set(snapshot.changedUnder(A))].sort()).toEqual([...new Set(lines(text(root, 'diff', '--name-only', side, '--', A) + text(root, 'ls-files', '--others', '--exclude-standard', '--', A)))].sort())
    expect(told.join('\n')).toMatch(/not an ancestor/)
  })

  it('starts the same number of Git processes for 3 folders as for 30, each with a rename, a removal and an addition', () => {
    const counts = []
    for (const count of [3, 30]) {
      const other = mkdtempSync(resolve(tmpdir(), 'modwerk-flat.'))
      try {
        const prefixes = Array.from({ length: count }, (_, index) => 'sdk/digitakt/modules/m' + index + '/')
        git(other, 'init', '--quiet', '-b', 'main')
        for (const prefix of prefixes) {
          put(other, prefix + 'modwerk.module.json', JSON.stringify({ id: prefix.split('/').at(-2), version: '0.1.0' }) + '\n')
          put(other, prefix + 'old-note.md', ('a note of ' + prefix + '\n').repeat(20))
          put(other, prefix + 'gone.c', ('int gone_' + prefix.length + '(void);\n').repeat(20))
        }
        git(other, 'add', '.')
        git(other, 'commit', '--quiet', '-m', 'base')
        for (const prefix of prefixes) {
          git(other, 'mv', prefix + 'old-note.md', prefix + 'new-note.md')
          git(other, 'rm', '--quiet', prefix + 'gone.c')
          put(other, prefix + 'fresh.c', 'something else entirely\n')
          git(other, 'add', prefix + 'fresh.c')
        }
        const ask = () => {
          const snapshot = baseSnapshot(other, 'HEAD')
          snapshot.load(prefixes.map(prefix => prefix + 'modwerk.module.json'))
          for (const prefix of prefixes) {
            snapshot.has(prefix + 'modwerk.module.json'); snapshot.text(prefix + 'modwerk.module.json')
            // The rename names its new path alone, as git diff did for the folder.
            expect(snapshot.changedUnder(prefix)).toEqual(lines(text(other, 'diff', '--name-only', 'HEAD', '--', prefix) + text(other, 'ls-files', '--others', '--exclude-standard', '--', prefix)))
          }
          snapshot.addedOrModified(SPECS, path => MANIFESTS.test(path))
        }
        counts.push(spawns(ask))
      } finally { rmSync(other, { recursive: true, force: true }) }
    }
    expect(counts[0]).toBeGreaterThan(0)
    expect(counts[1]).toBe(counts[0])
  }, 60_000) // two scratch repositories of 3 and 30 folders: 6 s on a CI runner
})

it('holds a module new to the library to one release-notes entry, reading the base through a snapshot (scripts/module-changelogs.mjs)', async () => {
  const other = mkdtempSync(resolve(tmpdir(), 'modwerk-first-release.')), notes = 'src/community/module-changelogs/'
  const entry = version => ({ version, date: '2026-10-05', changes: ['Fixed: the fixture.'] })
  try {
    git(other, 'init', '--quiet', '-b', 'main')
    put(other, 'src/catalog/module-documents.json', JSON.stringify({ modules: [{ id: 'fuzzbox', version: '0.2.0' }, { id: 'tiempos', version: '0.1.0' }] }) + '\n')
    put(other, 'src/catalog/machine-modules.json', JSON.stringify({ modules: [] }) + '\n')
    put(other, notes + 'tiempos.json', JSON.stringify([entry('0.1.0')]) + '\n')
    git(other, 'add', '.')
    git(other, 'commit', '--quiet', '-m', 'without fuzzbox')
    const without = text(other, 'rev-parse', 'HEAD').trim()
    put(other, notes + 'fuzzbox.json', JSON.stringify([entry('0.2.0'), entry('0.1.0')]) + '\n')
    const refused = /^fuzzbox is new to the library, so src\/community\/module-changelogs\/fuzzbox\.json holds one entry, for v0\.2\.0/
    await expect(checkModuleChangelogs(other, without)).rejects.toThrow(refused)
    // A base Git does not know holds no notes: every module counts as new.
    await expect(checkModuleChangelogs(other, 'no-such-commit')).rejects.toThrow(refused)
    git(other, 'add', '.')
    git(other, 'commit', '--quiet', '-m', 'with fuzzbox')
    await expect(checkModuleChangelogs(other, 'HEAD')).resolves.toEqual({ modules: 2, releases: 3 })
    // Without a base the rule does not run.
    await expect(checkModuleChangelogs(other, null)).resolves.toEqual({ modules: 2, releases: 3 })
  } finally { rmSync(other, { recursive: true, force: true }) }
})
