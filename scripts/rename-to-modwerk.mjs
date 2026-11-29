// SPDX-License-Identifier: GPL-3.0-or-later
// Renames the elemod format to Modwerk's own name: the .modwerk extension, the modwerk platform kind, and every
// elemod-named folder, script, symbol, npm script and CI job. Idempotent: a second run changes nothing, so rerunning
// it after other branches merge refreshes the rename. Run with `npm run rename:modwerk`.
//
// What it does, in order:
//   1. git-mv every tracked path whose name carries the old name (incl. all *.elemod package files; bytes unchanged,
//      so every sha256 pin stays valid), except the KEEP list below.
//   2. Rewrites tracked text files with the replacement table (elemod->modwerk in all three case spellings), except
//      the KEEP list and any line carrying the marker "legacy-elemod" (the hand-written dual readers keep old names).
//   3. Rewrites the "file" pins in sdk/imports/elekloader-*.json and vendor/elekloader/upstream-catalog.json and the
//      "path" pins of module records in sdk/imports/*.json to the renamed package files. source.{path,tag} stays:
//      those name files at pinned commits and in external releases, which keep their old names forever.
//   4. Regenerates the catalog section of vendor/elekloader/elekloader.lock.json (same shape as catalogLock in
//      scripts/elekloader-update.ts), since the upstream catalog's bytes change.
//
// KEEP (never moved or rewritten) — dated history, hash-pinned bytes and upstream-owned names:
//   - changelog/, CHANGELOG.md, docs/verification/, docs/VERIFICATION.md, docs/DECISIONS.md, docs/decisions/,
//     docs/OCTATRACK_ELEKLOADER_MIGRATION.md, docs/SYNTAKT_OS_RESEARCH.md (dated records)
//   - src/community/module-changelogs/ (published release notes), */evidence/* and module TESTING.md/README.md
//     (recorded hardware evidence)
//   - sdk/imports record FILE NAMES and all record fields except the pins of step 3 (dated import records)
//   - *.elemod / *.modwerk package CONTENTS (sha256-pinned; renamed only) — except src/engine/assets/*.elemod,
//     which keep their NAMES too: the hash-pinned loader names them (see PROTECT below)
//   - vendor/elekloader/kit/ (hash-locked upstream kit), sdk/octabam/ (generated copy)
//   - sdk/machines/octatrack/elekloader/{build_core,build_ports,check_flash_safety,check_stock_free}.py and
//     sdk/machines/octatrack/module-adapters/{standalone,candidate}-recipes.json (upstream elekloader interface:
//     the upstream module is named elemod and its builds write *.elemod)
//   - sdk/octatrack/modules/ (qualification-pinned sources and records), sdk/runtime/loader/
//     (owner-reviewed recipe records pin its tools' bytes), package-lock.json and this script
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const MARKER = 'legacy-elemod'
const TABLE = [['an elemod', 'a modwerk'], ['An elemod', 'A modwerk'], ['elemod', 'modwerk'], ['Elemod', 'Modwerk'], ['ELEMOD', 'MODWERK']]
const rename = text => TABLE.reduce((out, [from, to]) => out.replaceAll(from, to), text)
// Dated import-record file names keep the old name (KEEP), so references to them in living docs stay as they are.
// The three committed base packages under src/engine/assets also keep their names: the owner-reviewed, hash-pinned
// loader (sdk/runtime/loader/build.py) names octatrack-base.elemod, so they rename with the next loader-pin refresh.
const PROTECT = /(elemod-\d{4}-\d{2}-\d{2}|octatrack-base(?:-step)?\\?\.elemod|(?<![\w.$-])base\\?\.elemod)/g // \\? spares the escaped spelling in test regexes
const renameLine = line => line.split(PROTECT).map((part, i) => i % 2 ? part : rename(part)).join('')

const KEEP_CONTENT = [
  /^changelog\//, /^CHANGELOG\.md$/,
  /^docs\/verification\//, /^docs\/VERIFICATION\.md$/, /^docs\/DECISIONS\.md$/, /^docs\/decisions\//,
  /^docs\/OCTATRACK_ELEKLOADER_MIGRATION\.md$/, /^docs\/SYNTAKT_OS_RESEARCH\.md$/,
  /^src\/community\/module-changelogs\//,
  /\/evidence\//, /^sdk\/[^/]+\/modules\/[^/]+\/(TESTING|README)\.md$/, /^sdk\/drafts\/[^/]+\/(TESTING|README|HANDOFF)\.md$/,
  /^vendor\/elekloader\/kit\//, /^vendor\/elekloader\/upstream-catalog\.json$/, /^vendor\/elekloader\/elekloader\.lock\.json$/,
  /^sdk\/imports\//, /\.(elemod|modwerk)$/,
  /^sdk\/machines\/octatrack\/elekloader\/(build_core|build_ports|check_flash_safety|check_stock_free)\.py$/,
  /^sdk\/machines\/octatrack\/module-adapters\/(standalone|candidate)-recipes\.json$/,
  /^sdk\/octatrack\/modules\//, // qualification pins hash these sources; their evidence binds to the old names
  /^sdk\/[^/]+\/modules\/[^/]+\/(src|shared|tools|upstream|media)\//, // import records, evidence.sourceSha256 and TESTING.md bind these bytes; a rewrite also trips the version gate
  /^sdk\/firmware_builder\//, /^sdk\/tests\/test_own_builder_[^/]+\.py$/, // the own-builder package keeps the format key the kept upstream interface imports
  /^scripts\/machine-base\.py$/, // drives the hash-locked upstream kit, which names its outputs *.elemod
  /^sdk\/runtime\/loader\//, // owner-reviewed recipe records and the base source record pin these tools' bytes; its README documents them
  /^sdk\/octabam\//, /^package-lock\.json$/, /^scripts\/rename-to-modwerk\.mjs$/,
]
const KEEP_RENAME = [/^changelog\//, /^sdk\/imports\/[^/]+\.json$/, /^docs\/verification\//, /^vendor\/elekloader\/kit\//, /^sdk\/octabam\//, /^src\/engine\/assets\//, /^sdk\/firmware_builder\//, /^sdk\/tests\/test_own_builder_[^/]+\.py$/]

const kept = (path, list) => list.some(pattern => pattern.test(path))
const tracked = () => git('ls-files', '-z').split('\0').filter(Boolean)
const summary = { moved: 0, rewritten: 0, pins: 0, keptNames: [], keptContent: 0, lock: 'unchanged' }

// 1. Renames.
for (const path of tracked()) {
  const to = rename(path)
  if (to === path) continue
  if (kept(path, KEEP_RENAME)) { summary.keptNames.push(path); continue }
  mkdirSync(resolve(root, dirname(to)), { recursive: true })
  git('mv', path, to)
  summary.moved++
}

// 2. Content rewrites, two-phase: nothing is written while any unmarked format-key line would be rewritten.
// A line that reads or writes the container's format key is a dual-reader decision, never a mechanical rename:
// it must carry the legacy-elemod marker (kept) or be flipped by hand first.
const KEY_PATTERNS = [/['"]elemod['"]\s*:\s*\d/, /\belemod\s*:\s*\d/, /\.elemod\s*\?\?/, /KEY.*['"]elemod['"]/]
const violations = [], writes = []
for (const path of tracked()) {
  if (kept(path, KEEP_CONTENT)) { summary.keptContent++; continue }
  const bytes = readFileSync(resolve(root, path))
  if (bytes.includes(0)) continue // binary
  const text = bytes.toString('utf8')
  if (!/elemod/i.test(text)) continue
  text.split('\n').forEach((line, index) => {
    if (!line.includes(MARKER) && KEY_PATTERNS.some(pattern => pattern.test(line))) violations.push(path + ':' + (index + 1))
  })
  const next = text.split('\n').map(line => line.includes(MARKER) ? line : renameLine(line)).join('\n')
  if (next !== text) writes.push([path, next])
}
if (violations.length) throw new Error('rename-to-modwerk refuses to rewrite format-key lines without a legacy-elemod marker; mark each dual reader or flip its key by hand, then rerun:\n  ' + violations.join('\n  '))
for (const [path, next] of writes) { writeFileSync(resolve(root, path), next); summary.rewritten++ }

// 3. Pin rewrites in records. Guard first: regenerating the lock is only safe when it pins the upstream
// catalog as it stands; anything else means an unresolved vendored state that a rename must not paper over.
{
  const upstreamText = readFileSync(resolve(root, 'vendor/elekloader/upstream-catalog.json'), 'utf8')
  const upstream = JSON.parse(upstreamText)
  const lock = JSON.parse(readFileSync(resolve(root, 'vendor/elekloader/elekloader.lock.json'), 'utf8'))
  if (lock.catalog.sha256 !== createHash('sha256').update(upstreamText).digest('hex') || lock.catalog.revision !== upstream.revision
    || lock.catalog.cores !== upstream.cores.length || lock.catalog.mods !== upstream.mods.length)
    throw new Error('vendor/elekloader/elekloader.lock.json does not pin the current upstream-catalog.json: resolve the lock first, then rerun rename:modwerk.')
}
// Pin rewrites in records. Quoted whole-value replacement keeps each record's own formatting; source.path and
// source.tag keep the old names (pinned commits and external release assets are immutable).
function rewritePins(path, take) {
  const file = resolve(root, path), text = readFileSync(file, 'utf8')
  const values = []
  const walk = (value, key, inSource) => {
    if (Array.isArray(value)) return value.forEach(item => walk(item, key, inSource))
    if (value && typeof value === 'object') return Object.entries(value).forEach(([k, item]) => walk(item, k, inSource || k === 'source'))
    if (typeof value === 'string' && !inSource && value.endsWith('.elemod') && take(key, value)) values.push(value)
  }
  walk(JSON.parse(text), '', false)
  let next = text
  for (const value of values) {
    const quoted = '"' + value + '"'
    if (!next.includes(quoted)) throw new Error(path + ': cannot find pin ' + quoted)
    next = next.replaceAll(quoted, '"' + value.slice(0, -'.elemod'.length) + '.modwerk"')
    summary.pins++
  }
  if (next !== text) writeFileSync(file, next)
}
for (const path of tracked()) {
  if (/^sdk\/imports\/[^/]+\.json$/.test(path)) rewritePins(path, (key, value) => key === 'file' || (key === 'path' && value.startsWith('sdk/imports/packages/')))
}
rewritePins('vendor/elekloader/upstream-catalog.json', key => key === 'file')

// 4. The lock pins the upstream catalog's bytes, which step 3 changed: regenerate its catalog section exactly as
// catalogLock (scripts/elekloader-update.ts) writes it. The kit files are untouched, so their pins stay.
{
  const upstreamText = readFileSync(resolve(root, 'vendor/elekloader/upstream-catalog.json'), 'utf8')
  const upstream = JSON.parse(upstreamText)
  const lockPath = resolve(root, 'vendor/elekloader/elekloader.lock.json')
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  const next = JSON.stringify({ ...lock, catalog: { revision: upstream.revision, sha256: createHash('sha256').update(upstreamText).digest('hex'), cores: upstream.cores.length, mods: upstream.mods.length } }, null, 1) + '\n'
  if (next !== readFileSync(lockPath, 'utf8')) { writeFileSync(lockPath, next); summary.lock = 'regenerated' }
}

console.log(`rename-to-modwerk: moved ${summary.moved} paths, rewrote ${summary.rewritten} files, renamed ${summary.pins} pins, lock ${summary.lock}.`)
console.log(`Kept (history/pinned): ${summary.keptContent} files' contents, and the names of ${summary.keptNames.length ? summary.keptNames.join(', ') : 'nothing new'}.`)
console.log('Afterwards run: npm run modules:generate && npm run machines:generate && npm run licenses:generate && npm run prepare')
