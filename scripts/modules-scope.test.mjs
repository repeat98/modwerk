// SPDX-License-Identifier: GPL-3.0-or-later
// scripts/modules.mjs under both scopes of scripts/check-policy.json. "changed" judges the modules a change reaches and keeps
// the base's rows for the rest; "library" judges every module and works the narrower run out beside it (the shadow). On a
// green base they must agree on every change; on a broken base the library run is red and says the problem is not the
// change's. The fixture is a library of Octatrack modules built as src/catalog/module-publication.test.ts builds one, with
// two Digitakt modules copied from this repository whose patch sites overlap, committed twice: once per scope. A second one
// carries two Rytm machines and two Zoom effects for the rules across those.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { moduleFolderSha256 } from './module-qualification.mjs'
import { resourceImpactFixture } from '../src/catalog/test-fixtures/resource-impact.ts'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// What scripts/modules.mjs imports (the list of src/catalog/module-publication.test.ts).
const GATES = ['scripts/modules.mjs', 'scripts/module-cpu-price.mjs', 'scripts/python.mjs', 'scripts/dsp-source-gates.py', 'sdk/octabam/tools/build/norep.py', 'sdk/octabam/tools/build/nolabelprefix.py', 'scripts/machine-modules.mjs', 'src/config/usb-audio.ts', 'scripts/conflict-ids.mjs', 'scripts/zdl-binaries.mjs', 'src/engine/zoom/zoom-protocol.ts', 'src/catalog/zoom-effect-ids.ts', 'scripts/elemod-dependencies.mjs', 'scripts/change-scope.mjs', 'scripts/base-size.mjs', 'scripts/machine-folders.mjs', 'src/devices/machines.generated.json', 'scripts/module-source.mjs', 'scripts/synth-release.mjs', 'scripts/module-qualification.mjs', 'scripts/digitakt-ii-runtime-pin.mjs', 'src/engine/elektron/dt2-midiverb.ts', 'src/engine/elektron/bytes.ts', 'scripts/retained-evidence.mjs', 'scripts/engine-asset.mjs', 'scripts/module-documentation.mjs', 'src/catalog/module-contract.ts', 'src/catalog/module-contract-v3.ts', 'src/catalog/module-authors.ts', 'src/devices/machine-contract.ts', 'src/catalog/versions.ts', 'src/release/author-updates.ts', 'src/catalog/module-folder.ts', 'src/catalog/resource-impact.ts', 'src/devices/retired-digi-modules.ts', 'sdk/approvals/module-release-waivers.json',
  'scripts/base-snapshot.mjs', 'scripts/diff-entries.mjs', 'scripts/work-units.mjs', 'scripts/checks.mjs', 'scripts/changed-modules.mjs', 'scripts/aggregate-rows.mjs', 'scripts/pr-check-plan.mjs', 'scripts/check-policy.mjs', 'scripts/check-policy.json', 'scripts/owed.mjs']
// Two Digitakt modules of this repository that patch overlapping bytes on one release; live-looper flags ram-machines.
const DIGITAKT = ['sdk/machines/digitakt', 'sdk/digitakt/core', 'sdk/digitakt/dependencies', 'sdk/digitakt/modules/live-looper', 'sdk/digitakt/modules/ram-machines']
const LOOPER = 'sdk/digitakt/modules/live-looper/modwerk.module.json'
// Two Rytm machines that subscribe a handler each and name a section slot each, and two Zoom effects with their files.
const RYTM = 'sdk/analog-rytm-mkii/modules/', ZOOM = 'sdk/zoom/modules/'
const RYTM_ZOOM = ['sdk/machines/analog-rytm-mkii', 'sdk/analog-rytm-mkii/core-profile', RYTM + 'mono-synth', RYTM + 'rave-stab', 'sdk/machines/zoom-ms-70cdr', ZOOM + 'arrakis', ZOOM + 'carillon', 'public/zoom-effects/arrakis', 'public/zoom-effects/carillon', 'sdk/approvals/zoom-release-waivers.json']
const POLICY = 'scripts/check-policy.json', DOCUMENTS = 'src/catalog/module-documents.json', BASELINE = 'sdk/approvals/module-qualification-baseline.json'
const STALE = 'Generated catalog is stale: run `npm run modules:generate` and commit the result.'
const SUFFIX = '(not from your change: main is broken or the branch is behind)'
const example = JSON.parse(readFileSync(resolve(REPO, 'public/module-repository.example.json'), 'utf8'))
const cpuPrice = { value: 0.4, unit: 'percent-of-frame', measure: 'frame-interrupt', tool: 'npm run device:price', date: '2026-11-16', conditions: 'Fixture', source: 'TESTING.md' }

const git = (root, ...args) => execFileSync('git', ['-c', 'user.name=Scope test', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const put = (root, path, value) => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), value) }
const read = (root, path) => readFileSync(resolve(root, path), 'utf8')
const edit = (root, path, change) => { const value = JSON.parse(read(root, path)); change(value); put(root, path, JSON.stringify(value, null, 2) + '\n') }
// public/module-media as path -> bytes (base64), empty folders included as path/ -> null.
function tree(root, at = 'public/module-media') {
  const found = {}
  for (const entry of readdirSync(resolve(root, at), { withFileTypes: true })) {
    const path = at + '/' + entry.name, inner = path.slice('public/module-media/'.length)
    if (entry.isDirectory()) { const below = tree(root, path); Object.assign(found, Object.keys(below).length ? below : { [inner + '/']: null }) } else found[inner] = readFileSync(resolve(root, path)).toString('base64')
  }
  return found
}
const id = n => 'fixture-' + String(n).padStart(2, '0')
const folder = n => 'sdk/octatrack/modules/' + id(n) + '/'
function run(root, args, env = {}) {
  const units = resolve(root, '.git/units.jsonl')
  rmSync(units, { force: true })
  const result = spawnSync(process.execPath, ['scripts/modules.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, MODWERK_EVIDENCE_PENDING: '0', MODWERK_GENERATE_ONLY: '', MODWERK_WORK_STEP: '', GITHUB_ACTIONS: '', MODWERK_WORK_UNITS: units, ...env } })
  let records = ''
  try { records = readFileSync(units, 'utf8') } catch { /* nothing counted */ }
  const counted = {}
  for (const line of records.split('\n').filter(Boolean)) { const { unit, n } = JSON.parse(line); counted[unit] = (counted[unit] ?? 0) + n }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, counted }
}
const setPolicy = (root, scope) => edit(root, POLICY, value => { value.scope = scope })
// The base commit once per scope: `library` with the policy this repository ships, `changed` the same tree with "changed".
function commitBases(root, message) {
  setPolicy(root, 'library')
  git(root, 'add', '-A')
  git(root, 'commit', '--quiet', '--allow-empty', '-m', message)
  const library = git(root, 'rev-parse', 'HEAD').trim()
  setPolicy(root, 'changed')
  git(root, 'commit', '--quiet', '-am', message + ' (changed scope)')
  const changed = git(root, 'rev-parse', 'HEAD').trim()
  git(root, 'checkout', '--quiet', '--detach', library)
  return { library, changed }
}

/** A library of `count` Octatrack modules (fixture-03 flags fixture-02), with the folders of this repository in `copy`. */
async function library(count, { copy = [] } = {}) {
  const root = mkdtempSync(resolve(tmpdir(), 'modwerk-scope.'))
  git(root, 'init', '--quiet', '-b', 'main')
  for (const path of [...GATES, ...copy]) cpSync(resolve(REPO, path), resolve(root, path), { recursive: true })
  const baseline = { schemaVersion: 1, recorded: '2026-10-02', modules: [] }, catalog = { schemaVersion: 1, sourceRevision: 'a'.repeat(40), modules: [] }
  for (let n = 1; n <= count; n++) {
    const document = { ...structuredClone(example), id: id(n), access: { ...example.access, screenshots: [] }, resources: { ...example.resources, cpuPrice, impact: resourceImpactFixture() } }
    if (n === 3) document.compatibility = { ...document.compatibility, conflicts: [id(2)] }
    put(root, folder(n) + 'octamod.module.json', JSON.stringify(document, null, 2) + '\n')
    for (const path of ['manifest.py', 'README.md', 'TESTING.md', 'LICENSE']) put(root, folder(n) + path, 'Fixture document\n')
    put(root, folder(n) + 'notes/old-note.md', ('Notes on ' + id(n) + '\n').repeat(20))
    baseline.modules.push({ id: document.id, version: document.version, folderSha256: await moduleFolderSha256(resolve(root, folder(n))) })
    catalog.modules.push({ id: document.id, version: document.version, addedAt: '2026-10-05T12:00:00Z' })
  }
  put(root, BASELINE, JSON.stringify(baseline) + '\n')
  put(root, 'sdk/module-resource-estimates.json', JSON.stringify({ schemaVersion: 1, modules: [] }) + '\n')
  put(root, 'sdk/catalog.json', JSON.stringify(catalog, null, 2) + '\n')
  setPolicy(root, 'library')
  const generated = run(root, ['--write'])
  if (generated.status !== 0) { rmSync(root, { recursive: true, force: true }); throw new Error('The fixture library does not pass: ' + generated.stderr) }
  return { root, ...commitBases(root, 'Fixture library') }
}

/** Both scopes on one change: the change is made on the library base, checked, then carried to the changed base and checked. */
function bothScopes(fixture, change, { env = {}, bases = fixture } = {}) {
  const { root } = fixture
  git(root, 'checkout', '--quiet', '--force', '--detach', bases.library)
  git(root, 'clean', '-fdq')
  change(root)
  const library = run(root, ['--base', bases.library], env)
  git(root, 'checkout', '--quiet', '--detach', bases.changed)
  const changed = run(root, ['--base', bases.changed], env)
  for (const [result, base] of [[library, bases.library], [changed, bases.changed]]) for (const key of ['stdout', 'stderr']) result[key] = result[key].replaceAll(base, '<base>')
  return { library, changed }
}
const verdict = ({ status, stdout, stderr }) => ({ status, stdout, stderr })
// The same verdict, messages and output in both scopes, and no shadow line, which the library run prints only when they differ.
function agree({ library, changed }) {
  expect(verdict(changed)).toEqual(verdict(library))
  expect(library.stderr).not.toContain('scope shadow')
  expect(library.counted.scopeShadow ?? 0).toBe(0)
  return library
}
// A base with this break in modules the change does not touch.
async function brokenBases(fixture, plant) {
  const { root } = fixture
  git(root, 'checkout', '--quiet', '--force', '--detach', fixture.library)
  git(root, 'clean', '-fdq')
  await plant(root)
  return commitBases(root, 'Main broken')
}
// The baseline as the base would hold it for an edited module, so its qualification still passes and the rule is what fails.
async function requalify(root, n) {
  const folderSha256 = await moduleFolderSha256(resolve(root, folder(n)))
  edit(root, BASELINE, value => { value.modules.find(item => item.id === id(n)).folderSha256 = folderSha256 })
}
// Red under both scopes, with the message, for a change that leaves the broken modules alone.
function redInBoth({ library, changed }, message) {
  for (const result of [library, changed]) {
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(message)
  }
}
// Release notes dated before the instance curve was required (scripts/module-cpu-price.mjs FRAME_COST_FROM): the fixture has none.
const releaseNotes = root => put(root, 'src/community/module-changelogs/' + id(1) + '.json', JSON.stringify([{ version: '0.1.0', date: '2026-10-05', changes: ['Fixed: the fixture.'] }], null, 2) + '\n')

describe('scripts/modules.mjs under both scopes', () => {
  let fixture
  beforeAll(async () => { fixture = await library(4, { copy: DIGITAKT }) }, 60000)
  afterAll(() => { if (fixture) rmSync(fixture.root, { recursive: true, force: true }) })

  it('agrees on a clean change, judging one module under "changed"', () => {
    const scopes = bothScopes(fixture, releaseNotes)
    expect(agree(scopes).status).toBe(0)
    // fixture-01 alone; every module, the two Digitakt ones included, under "library".
    expect(scopes.changed.counted.judgedFolders).toBe(1)
    expect(scopes.library.counted.judgedFolders).toBe(6)
  }, 60000)

  it('agrees on a hand-edited row of a module the change does not touch', () => {
    const result = agree(bothScopes(fixture, root => edit(root, DOCUMENTS, value => { value.modules.find(row => row.id === id(2)).name = 'Edited by hand' })))
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(STALE)
  }, 60000)

  it('agrees on a changed module whose row was not generated again', () => {
    // A draft: the changed folder's qualification is owed, so the run reaches the generated catalog.
    const result = agree(bothScopes(fixture, root => edit(root, folder(1) + 'octamod.module.json', value => { value.name += ' renamed' }), { env: { MODWERK_EVIDENCE_PENDING: '1' } }))
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('Release evidence still to come (draft): ' + id(1) + ': ')
    expect(result.stderr).toContain(STALE)
  }, 60000)

  it('agrees on a code change without a version bump', () => {
    const result = agree(bothScopes(fixture, root => put(root, folder(1) + 'manifest.py', 'Fixture document\n# changed\n')))
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(id(1) + ': every code change (source, native manifest, build fields) requires a greater module version than 0.1.0')
  }, 60000)

  it('agrees on an edited frozen file', () => {
    const result = agree(bothScopes(fixture, root => edit(root, BASELINE, value => { value.modules[1].folderSha256 = 'f'.repeat(64) })))
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('The existing-module qualification baseline is frozen')
  }, 60000)

  it('agrees on a draft whose new version has no TESTING.md line', () => {
    const draft = { MODWERK_EVIDENCE_PENDING: '1' }
    const result = agree(bothScopes(fixture, root => {
      put(root, folder(1) + 'manifest.py', 'Fixture document\n# changed\n')
      edit(root, folder(1) + 'octamod.module.json', value => { value.version = '0.1.1' })
      edit(root, 'sdk/catalog.json', value => { value.modules[0].version = '0.1.1' })
      // The pull request carries its generated catalog; this run stops at the missing line after writing it.
      expect(run(root, ['--base', 'HEAD', '--write'], draft).stderr).toContain('TESTING.md does not name 0.1.1')
    }, { env: draft }))
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain(folder(1) + 'TESTING.md does not name 0.1.1.')
    expect(result.stderr).not.toContain(STALE)
  }, 60000)

  it('agrees on an undeclared hook overlap between a changed and an unchanged module', () => {
    // A flag is no code change (scripts/change-scope.mjs), so live-looper needs no new version to drop it.
    const result = agree(bothScopes(fixture, root => edit(root, LOOPER, value => { value.compatibility.conflicts = value.compatibility.conflicts.filter(name => name !== 'ram-machines') })))
    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/digitakt\/live-looper and ram-machines both patch 0x[0-9a-f]+ on OS [\d.]+, but neither names the other in compatibility\.conflicts/)
  }, 60000)

  it('agrees on a retired module still named in another\'s conflicts', () => {
    const result = agree(bothScopes(fixture, root => {
      rmSync(resolve(root, folder(2)), { recursive: true })
      edit(root, 'sdk/catalog.json', value => { value.modules = value.modules.filter(item => item.id !== id(2)) })
    }))
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('octatrack/' + id(3) + ': compatibility.conflicts names ' + id(2) + ', which is not a octatrack module')
  }, 60000)

  it('is red under "library" for a module broken on the base, says so and reports the shadow; "changed" does not judge it', async () => {
    const broken = await brokenBases(fixture, root => rmSync(resolve(root, folder(2) + 'LICENSE')))
    const { library, changed } = bothScopes(fixture, releaseNotes, { bases: broken })
    expect(library.status).not.toBe(0)
    expect(library.stderr).toContain(SUFFIX)
    expect(library.stderr).toContain('LICENSE')
    expect(library.stderr).toContain('scope shadow: differs (' + folder(2).slice(0, -1) + ' is outside the change)')
    expect(library.counted.scopeShadow).toBe(1)
    expect(changed.status).toBe(0)
    expect(changed.stderr).not.toContain('scope shadow')
  }, 60000)

  // The rules across modules and the walk for binaries see every folder in both scopes, so a break of them in modules the
  // change does not touch stays red under "changed" too.
  it.each([
    ['an Octatrack conflict that names no module', root => { edit(root, folder(4) + 'octamod.module.json', value => { value.compatibility.conflicts = ['ghost'] }); return requalify(root, 4) }, 'octatrack/' + id(4) + ': compatibility.conflicts names ghost'],
    ['an Octatrack binary file', root => put(root, folder(4) + 'blob.bin', 'x'), 'Prohibited firmware/binary file: ' + id(4) + '/blob.bin'],
    ['a module without a CPU price', root => { edit(root, folder(4) + 'octamod.module.json', value => { delete value.resources.cpuPrice }); return requalify(root, 4) }, 'CPU price (1): '],
    ['a catalog pin of another version', root => edit(root, 'sdk/catalog.json', value => { value.modules[3].version = '0.0.9' }), 'Catalog must pin each included module exactly once at its declared version: ' + id(4)],
    ['a Digitakt conflict that names no module', root => edit(root, 'sdk/digitakt/modules/ram-machines/modwerk.module.json', value => { value.compatibility.conflicts.push('ghost') }), 'digitakt/ram-machines: compatibility.conflicts names ghost'],
    ['a Digitakt binary file', root => put(root, 'sdk/digitakt/modules/ram-machines/blob.bin', 'x'), 'Prohibited firmware/binary file: digitakt/ram-machines/blob.bin'],
    ['an undeclared hook overlap of two unchanged modules', root => edit(root, LOOPER, value => { value.compatibility.conflicts = value.compatibility.conflicts.filter(name => name !== 'ram-machines') }), 'digitakt/live-looper and ram-machines both patch'],
    ['a thumbnail copied between two modules', async root => {
      for (const n of [3, 4]) { put(root, folder(n) + 'presentation/thumbnail.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>\n'); await requalify(root, n) }
    }, folder(4) + 'presentation/thumbnail.svg is the same file as ' + folder(3) + 'presentation/thumbnail.svg'],
    ['a USB package no row names', root => {
      put(root, 'src/engine/assets/octatrack-module-packages.json', JSON.stringify({ packages: [] }) + '\n')
      put(root, 'public/octatrack-modules/' + id(4) + '/' + id(4) + '-0.1.0.mwrm', 'stale')
    }, 'public/octatrack-modules/' + id(4) + '/' + id(4) + '-0.1.0.mwrm: no package row names this any more'],
    // In the copy scripts/mirror-octatrack-modules.mjs keeps, which the DSP source gates read.
    ['a DSP label that prefixes another', root => put(root, 'sdk/octabam/modules/' + id(4) + '/dsp/clash.asm', 'loop:\n\tnop\nloop2:\n\tnop\n'), 'sdk/octabam/modules/' + id(4) + '/dsp/clash.asm: label prefix loop / loop2'],
  ])('is red under both scopes for %s on the base', async (_, plant, message) => {
    redInBoth(bothScopes(fixture, releaseNotes, { bases: await brokenBases(fixture, plant) }), message)
  }, 60000)

  it('is red under both scopes for a change that adds to _submissions/', () => {
    const scopes = bothScopes(fixture, root => put(root, 'sdk/digitakt/modules/_submissions/newcomer/modwerk.module.json', '{}\n'))
    redInBoth(scopes, 'sdk/digitakt/modules/_submissions/newcomer/modwerk.module.json: _submissions/ takes no new modules or changes')
  }, 60000)

  it('writes without judging under MODWERK_GENERATE_ONLY=1, only with --write, and still fails a folder that does not parse', () => {
    const { root } = fixture
    git(root, 'checkout', '--quiet', '--force', '--detach', fixture.library)
    git(root, 'clean', '-fdq')
    const only = { MODWERK_GENERATE_ONLY: '1' }
    // A renamed module: a draft passes and writes its row; judged as ready, its qualification is missing.
    edit(root, folder(1) + 'octamod.module.json', value => { value.name += ' renamed' })
    expect(run(root, ['--base', 'HEAD', '--write'], { MODWERK_EVIDENCE_PENDING: '1' }).status).toBe(0)
    const written = read(root, DOCUMENTS), media = tree(root)
    git(root, 'checkout', '--quiet', '--', DOCUMENTS)
    expect(read(root, DOCUMENTS)).not.toBe(written)
    expect(run(root, ['--base', 'HEAD', '--write']).stderr).toMatch(/fixture-01\.\w+: publication requires/)
    git(root, 'checkout', '--quiet', '--', DOCUMENTS)
    const generated = run(root, ['--base', 'HEAD', '--write'], only)
    expect(generated.status).toBe(0)
    expect(read(root, DOCUMENTS)).toBe(written)
    expect(tree(root)).toEqual(media)
    expect(generated.counted.judgedFolders).toBe(0)
    // Without --write the variable is ignored: the run judges.
    expect(run(root, ['--base', 'HEAD'], only).stderr).toMatch(/fixture-01\.\w+: publication requires/)
    put(root, folder(1) + 'octamod.module.json', '{')
    expect(run(root, ['--base', 'HEAD', '--write'], only).status).not.toBe(0)
  }, 60000)

  it('brings public/module-media to what --write makes with --sync-media, and only after a check against a base', () => {
    const { root } = fixture
    git(root, 'checkout', '--quiet', '--force', '--detach', fixture.library)
    git(root, 'clean', '-fdq')
    const media = tree(root), paths = Object.keys(media)
    expect(paths.some(path => path.endsWith('.card.svg'))).toBe(true)
    rmSync(resolve(root, 'public/module-media', paths[0]))
    put(root, 'public/module-media/' + paths.find(path => path.endsWith('.card.svg')), '<svg/>')
    put(root, 'public/module-media/gone/0.1.0/media/old.png', 'stale')
    expect(run(root, ['--sync-media']).stderr).toContain('--sync-media updates public/module-media after a check against a base')
    const synced = run(root, ['--base', 'HEAD', '--sync-media'])
    expect(synced.status).toBe(0)
    expect(tree(root)).toEqual(media)
    expect(git(root, 'status', '--porcelain', '--untracked-files=all', '--', 'public/module-media')).toBe('')
  }, 60000)
})

// The rules across Rytm machines and Zoom effects, and the Zoom file pin, likewise see every folder in both scopes.
describe('scripts/modules.mjs under both scopes, Rytm and Zoom modules', () => {
  let fixture
  beforeAll(async () => { fixture = await library(2, { copy: RYTM_ZOOM }) }, 60000)
  afterAll(() => { if (fixture) rmSync(fixture.root, { recursive: true, force: true }) })
  const build = (root, change) => edit(root, RYTM + 'rave-stab/build.json', change)

  it.each([
    ['a handler two Rytm modules export', root => build(root, value => { value.subscribe.find(entry => entry.fn === 'ra_amp_follow').fn = 'ms_amp_follow' }), 'analog-rytm-mkii/mono-synth and rave-stab both export the handler ms_amp_follow'],
    ['a section slot two Rytm modules name', root => build(root, value => { value.contribute.find(entry => entry.to === 'mw_machine_sections').data = '280b0000' }), 'analog-rytm-mkii/rave-stab: mono-synth already names the section of machine slot 40'],
    ['a Zoom effect file that is not its pin', root => put(root, 'public/zoom-effects/carillon/0.4.0/Carillon.ZDL', 'not the release'), 'zoom-ms-70cdr/carillon: public/zoom-effects/carillon/0.4.0/Carillon.ZDL is not the pinned release file'],
    ['a Zoom effect file no module names', root => put(root, 'public/zoom-effects/carillon/0.3.0/Carillon.ZDL', 'an older release'), 'public/zoom-effects/carillon/0.3.0/Carillon.ZDL: no Zoom effect module names this any more'],
    ['two Zoom effects with one file and effect ID', root => {
      cpSync(resolve(root, ZOOM + 'arrakis'), resolve(root, ZOOM + 'dune'), { recursive: true })
      for (const path of ['modwerk.module.json', 'media/capture.json']) edit(root, ZOOM + 'dune/' + path, value => { if (value.id) value.id = 'dune'; else value.moduleId = 'dune' })
      cpSync(resolve(root, 'public/zoom-effects/arrakis'), resolve(root, 'public/zoom-effects/dune'), { recursive: true })
    }, 'zoom/dune and arrakis have the same file ARRAKIS.ZDL'],
  ])('is red under both scopes for %s on the base', async (_, plant, message) => {
    redInBoth(bothScopes(fixture, releaseNotes, { bases: await brokenBases(fixture, plant) }), message)
  }, 60000)
})

it('starts as many Git processes for 30 modules as for 3, each folder holding a removal and an addition', async () => {
  const counts = []
  for (const count of [3, 30]) {
    const fixture = await library(count)
    try {
      // A note moved inside every module folder: documentation, so no module needs a new version. A draft, so the screenshots
      // a changed module owes are reported and every folder is judged to the end.
      const { library: result } = bothScopes(fixture, root => {
        releaseNotes(root)
        for (let n = 1; n <= count; n++) git(root, 'mv', folder(n) + 'notes/old-note.md', folder(n) + 'notes/new-note.md')
      }, { env: { MODWERK_EVIDENCE_PENDING: '1' } })
      expect(result.stderr).toContain('Release evidence still to come (draft): ' + id(count) + ': ')
      expect(result.status).toBe(0)
      expect(result.counted.judgedFolders).toBe(count)
      counts.push(result.counted.gitSpawns)
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  }
  expect(counts[0]).toBeGreaterThan(0)
  expect(counts[1]).toBe(counts[0])
}, 120000)
