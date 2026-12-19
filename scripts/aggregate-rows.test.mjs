// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AGGREGATES, aggregate, assemble, fieldDiff } from './aggregate-rows.mjs'
import { PACKAGE_FILES } from './module-source.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'buffer', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
const shallow = git('rev-parse', '--is-shallow-repository').toString().trim() === 'true'
const has = commit => { try { git('cat-file', '-e', commit + '^{commit}'); return true } catch { return false } }
const at = (commit, path) => { try { return git('show', commit + ':' + path) } catch { return null } }
const reproduces = (path, bytes) => {
  const { header, rows } = aggregate(path).split(bytes.toString('utf8'))
  return Buffer.from(assemble(header, rows), 'utf8').equals(bytes)
}
// The tree the design measured, and the releases whose own rows must keep a run with its module.
const MEASURED = 'c19125398'
const RELEASES = [
  ['#2806 Scat Johnson 0.1.3', '19a7e9ff7346ac2ff19041ae8d48a704b3b6bfa2', 'scat-johnson'],
  ['#2799 Scat Johnson 0.1.2', '0b89871002fcbb0ba35335ba05c4f48eada59cea', 'scat-johnson'],
  ['#2792 Songbook 0.2.1', '3994f8fb3ba1ad3bccf629d2f64c864ba7352594', 'songbook'],
  ['#2775 Scat Johnson 0.1.1', '2ba4261dac04f5c7c7fb96aa0a91f263f07543b5', 'scat-johnson'],
  ['#2653 Fuzzbox 0.2.0', 'f1f8f371886cc322c9043e20815f90345e8830b5', 'fuzzbox'],
]

describe('the listed aggregates rebuild from their rows', () => {
  it.each(AGGREGATES)('%s: header and rows assemble to the committed bytes, and every byte has one owner or is header', path => {
    const bytes = readFileSync(resolve(root, path)), text = bytes.toString('utf8')
    let parts
    // A file that stops reproducing leaves the list in scripts/aggregate-rows.mjs (a change to it then means the whole
    // library) until its rows are described again; it must not stay listed.
    try { parts = aggregate(path).split(text) } catch (error) { throw new Error(path + ' cannot be split (' + error.message + '): remove it from the list in scripts/aggregate-rows.mjs or describe its rows', { cause: error }) }
    // These hold for any file the cut accepts: they show the cut, not that rows suffice. The release test below shows that.
    expect(Buffer.from(assemble(parts.header, parts.rows), 'utf8').equals(bytes), path + ' reassembles').toBe(true)
    const headerLength = parts.header.filter(part => typeof part === 'string').reduce((sum, part) => sum + part.length, 0)
    const rowLength = [...parts.rows.values()].flat().reduce((sum, row) => sum + row.length, 0)
    expect(headerLength + rowLength).toBe(text.length)
    // One slot per row, each naming its owner: no byte is counted for two modules.
    expect(parts.header.filter(part => typeof part !== 'string')).toHaveLength([...parts.rows.values()].flat().length)
    expect(parts.rows.size).toBeGreaterThan(0)
    for (const owner of parts.rows.keys()) expect(owner).toMatch(/^[a-z0-9][a-z0-9-]*$/)
    console.log(path + ': ' + parts.rows.size + ' owners, ' + rowLength + ' row characters, ' + headerLength + ' of header')
  })

  it.skipIf(shallow || !has(MEASURED))('each also rebuilds from the tree the design measured', () => {
    for (const path of AGGREGATES) expect(reproduces(path, at(MEASURED, path)), path + ' at ' + MEASURED).toBe(true)
  })

  it('leaves the package files it cannot attribute unlisted, so a change to one means the whole library', () => {
    const unlisted = PACKAGE_FILES.map(name => 'src/engine/assets/' + name).filter(path => !aggregate(path))
    console.log('Unlisted package files (a change means every module): ' + unlisted.join(', '))
    expect(unlisted).toEqual(expect.arrayContaining(['src/engine/assets/coldfire-packages.json', 'src/engine/assets/utility-packages.json', 'src/engine/assets/usb-audio-packages.json']))
    expect(aggregate('sdk/machines/octatrack/unused-hooks.json')).toBeNull()
    expect(aggregate('sdk/machines/octatrack/module-adapters/machine-recipes.json')).toBeNull()
  })

  it('refuses a row that names no module instead of handing it to nobody', () => {
    const text = JSON.stringify({ schemaVersion: 1, sourceRevision: 'a'.repeat(40), modules: [{ id: 'alpha', version: '1' }, { version: '2' }] }, null, 2) + '\n'
    expect(() => aggregate('sdk/catalog.json').split(text)).toThrow(/modules row 1 names no module/)
    expect(() => assemble(['{', { owner: 'alpha' }, '}'], new Map())).toThrow(/no row left for alpha/)
    expect(() => assemble(['{}'], new Map([['alpha', ['x']]]))).toThrow(/a row of alpha has no place/)
  })
})

describe('what stands between these files and per-module records', () => {
  it('names the fields that depend on more than one module', () => {
    const shared = AGGREGATES.flatMap(path => aggregate(path).shared.map(item => path + ': ' + (item.row ? 'in every row, ' + item.row.source : 'header ' + item.header.source) + ' (' + item.why + ')'))
    console.log('Fields that depend on more than one module (two releases conflict on these lines):\n  ' + shared.join('\n  '))
    expect(shared.join('\n')).toMatch(/standalone-recipes\.json: in every row/)
    expect(shared.join('\n')).toMatch(/module-build\.json: header/)
  })

  // What a real release changes outside its own rows is exactly what the table declares as shared: a new such field
  // (a new cross-module pin) shows here, in the pull request that adds it.
  it.skipIf(shallow || !RELEASES.every(([, commit]) => has(commit)))('finds no other cross-module field in five real releases', () => {
    const wrap = row => row.startsWith('"') ? Object.values(JSON.parse('{' + row + '}'))[0] : JSON.parse(row)
    const seen = []
    let rebuilt = 0
    for (const [name, commit, module] of RELEASES) {
      const paths = git('diff', '--name-only', '--no-renames', commit + '^1', commit).toString().split('\n').filter(path => aggregate(path))
      for (const path of paths) {
        const listed = aggregate(path), before = at(commit + '^1', path).toString('utf8'), after = at(commit, path).toString('utf8')
        const difference = listed.rowDiff(before, after)
        expect(difference.all, name + ' ' + path).toBeUndefined()
        const old = listed.split(before), a = old.rows, b = listed.split(after).rows
        // The file after the release, rebuilt from the header before it and the rows after it: only rows (and the build
        // stamp) may have changed. Where a module gained or lost a row its slots differ, and assemble cannot place them.
        if ([...new Set([...a.keys(), ...b.keys()])].every(owner => a.get(owner)?.length === b.get(owner)?.length)) {
          expect(listed.withoutStamps(assemble(old.header, b)), name + ': ' + path + ' rebuilt from the header before and the rows after').toBe(listed.withoutStamps(after))
          rebuilt++
        }
        for (const owner of difference.owners.filter(owner => owner !== module)) {
          const fields = a.get(owner).flatMap((row, index) => fieldDiff(wrap(row), wrap(b.get(owner)[index])))
          for (const field of fields) {
            seen.push(name + ' ' + path + ' ' + owner + '.' + field)
            expect(listed.shared.some(item => item.row?.test(field)), name + ': ' + path + ' row of ' + owner + ' changed in ' + field + ', which scripts/aggregate-rows.mjs does not list as shared').toBe(true)
          }
        }
      }
    }
    console.log('Rows of other modules a release rewrote:\n  ' + seen.join('\n  ') + '\nFiles rebuilt from the header before a release and the rows after it: ' + rebuilt)
    // 36 files on 8 December 2026: none of the five gained or lost a row, so none was left out.
    expect(rebuilt).toBeGreaterThanOrEqual(36)
    // Every one of these releases rewrote the two standalone ports' pin of the DSP package file.
    expect(seen.filter(line => line.includes('sources.src/engine/assets/dsp-packages.json')).length).toBeGreaterThanOrEqual(8)
  })
})

describe('rowDiff tells a module row from everything else', () => {
  const catalog = aggregate('sdk/catalog.json'), build = aggregate('src/engine/assets/module-build.json')
  const catalogText = modules => JSON.stringify({ schemaVersion: 1, sourceRevision: 'a'.repeat(40), modules }, null, 2) + '\n'
  const rows = [{ id: 'alpha', version: '0.1.0' }, { id: 'beta', version: '0.1.0' }, { id: 'gamma', version: '0.1.0' }]
  const base = catalogText(rows)
  const buildText = (change = {}) => JSON.stringify({ schemaVersion: 1, kind: 'source-packages', sourceCommit: 'c'.repeat(40), nativeRevision: 'a'.repeat(40),
    sourceTreeSha256: 'd'.repeat(64), compilerSha256: 'e'.repeat(64), moduleVersions: { alpha: '0.1.0', beta: '0.1.0' },
    files: { 'dsp-packages.json': { bytes: 10, sha256: 'f'.repeat(64) } }, approval: null, qualification: 'none', ...change }, null, 2) + '\n'

  it('names the owner of a changed, an added and a removed row', () => {
    expect(catalog.rowDiff(base, base)).toEqual({ owners: [] })
    expect(catalog.rowDiff(base, catalogText([rows[0], { id: 'beta', version: '0.2.0' }, rows[2]]))).toEqual({ owners: ['beta'] })
    expect(catalog.rowDiff(base, catalogText([...rows, { id: 'delta', version: '0.1.0' }]))).toEqual({ owners: ['delta'] })
    expect(catalog.rowDiff(base, catalogText([rows[0], rows[2]]))).toEqual({ owners: ['beta'] })
    expect(catalog.rowDiff(base, catalogText([rows[0]]))).toEqual({ owners: ['beta', 'gamma'] })
    // A renamed row is one module gone and one new.
    expect(catalog.rowDiff(base, catalogText([rows[0], { id: 'beta-two', version: '0.1.0' }, rows[2]]))).toEqual({ owners: ['beta', 'beta-two'] })
    // A row reformatted by hand is its owner's change.
    expect(catalog.rowDiff(base, base.replace('"id": "beta",', '"id":  "beta",'))).toEqual({ owners: ['beta'] })
  })

  it.each([
    ['a header value', text => text.replace('a'.repeat(40), 'b'.repeat(40)), /header changed/],
    ['header formatting', text => text.replace('"schemaVersion": 1', '"schemaVersion":  1'), /header changed/],
    ['a key the table does not know', text => text.replace('"schemaVersion": 1,', '"schemaVersion": 1,\n  "extra": [],'), /unknown key "extra"/],
    ['the separator between rows', text => text.replaceAll('},\n    {', '},\n\n    {'), /separator between rows changed/],
    ['one uneven separator', text => text.replace('},\n    {', '},\n\n    {'), /not separated the same way/],
    ['text after the document', text => text + '{}', /text after the document/],
    ['a row that names no module', text => text.replace('"id": "gamma"', '"name": "gamma"'), /names no module/],
    ['broken JSON', text => text.slice(0, -4), /./],
    ['a file without its rows', () => '{\n  "schemaVersion": 1,\n  "sourceRevision": "' + 'a'.repeat(40) + '"\n}\n', /missing key "modules"/],
  ])('answers all for %s', (_, change, reason) => {
    const result = catalog.rowDiff(base, change(base))
    expect(result.owners).toBeUndefined()
    expect(result.all).toMatch(reason)
  })

  it('answers all for rows in a new order, an emptied list and a file that was added or removed', () => {
    expect(catalog.rowDiff(base, catalogText([rows[1], rows[0], rows[2]])).all).toMatch(/rows changed order/)
    // ... also when the moved row changed too: the others still stand in their order, and the moved one is its owner's.
    expect(catalog.rowDiff(base, catalogText([{ id: 'beta', version: '0.2.0' }, rows[0], rows[2]]))).toEqual({ owners: ['beta'] })
    expect(catalog.rowDiff(base, catalogText([])).all).toMatch(/header changed/)
    expect(catalog.rowDiff(null, base).all).toMatch(/added or removed/)
    expect(catalog.rowDiff(base, null).all).toMatch(/added or removed/)
  })

  it('reads the build stamp as a stamp: its commit, source tree and file hashes may differ, nothing else', () => {
    expect(build.rowDiff(buildText(), buildText({ sourceCommit: '1'.repeat(40), sourceTreeSha256: '2'.repeat(64), moduleVersions: { alpha: '0.1.0', beta: '0.2.0' },
      files: { 'dsp-packages.json': { bytes: 12, sha256: '3'.repeat(64) } } }))).toEqual({ owners: ['beta'] })
    expect(build.rowDiff(buildText(), buildText({ sourceCommit: null }))).toEqual({ owners: [] })
    expect(build.rowDiff(buildText(), buildText({ compilerSha256: '4'.repeat(64) })).all).toMatch(/header changed/)
    expect(build.rowDiff(buildText(), buildText({ nativeRevision: '5'.repeat(40) })).all).toMatch(/header changed/)
    expect(build.rowDiff(buildText(), buildText({ approval: { by: 'someone' } })).all).toMatch(/header changed/)
    // A package file joining or leaving the build is not one module's change.
    expect(build.rowDiff(buildText(), buildText({ files: { 'dsp-packages.json': { bytes: 10, sha256: 'f'.repeat(64) }, 'new-packages.json': { bytes: 1, sha256: '6'.repeat(64) } } })).all).toMatch(/header changed/)
    expect(build.rowDiff(buildText(), buildText({ files: {} })).all).toMatch(/header changed/)
    // The rebuild the release test makes: the header before, the rows after. A stamp may differ; any other header byte shows.
    const rebuild = change => build.withoutStamps(assemble(build.split(buildText()).header, build.split(buildText(change)).rows)) === build.withoutStamps(buildText(change))
    expect(rebuild({ sourceCommit: '1'.repeat(40), files: { 'dsp-packages.json': { bytes: 12, sha256: '3'.repeat(64) } }, moduleVersions: { alpha: '0.2.0', beta: '0.1.0' } })).toBe(true)
    expect(rebuild({ compilerSha256: '4'.repeat(64) })).toBe(false)
    expect(catalog.withoutStamps(base)).toBe(base)
  })

  it('answers all when a list of one row grows, since the new separator belongs to no row', () => {
    const one = catalogText([rows[0]]), two = catalogText(rows.slice(0, 2))
    expect(catalog.rowDiff(one, two).all).toMatch(/a list of one row grew/)
    expect(catalog.rowDiff(one, two.replace(',\n    {', '   ,\n\n\n         {')).all).toMatch(/a list of one row grew/)
    // Shrinking to one row brings no new bytes, and one row that changes is its owner's.
    expect(catalog.rowDiff(two, one)).toEqual({ owners: ['beta'] })
    expect(catalog.rowDiff(one, catalogText([{ id: 'alpha', version: '0.2.0' }]))).toEqual({ owners: ['alpha'] })
  })

  it('keeps rows of two sections apart and counts several rows of one module', () => {
    const requested = aggregate('src/engine/assets/requested-packages.json')
    const text = (objects, groups, bootstrap = { bytes: 1 }) => JSON.stringify({ schema: 1, revision: 'a'.repeat(40), objects, groups, composition: {}, analog: {}, bootstrap }, null, 2) + '\n'
    const objects = [{ label: 'one', moduleId: 'alpha' }, { label: 'two', moduleId: 'alpha' }, { label: 'three', moduleId: 'beta' }], groups = [{ moduleId: 'alpha' }, { moduleId: 'beta' }]
    const before = text(objects, groups)
    expect(requested.rowDiff(before, text([objects[0], { label: 'two', moduleId: 'alpha', bytes: 4 }, objects[2]], groups))).toEqual({ owners: ['alpha'] })
    expect(requested.rowDiff(before, text(objects, [groups[0], { moduleId: 'beta', pokes: [] }]))).toEqual({ owners: ['beta'] })
    expect(requested.rowDiff(before, text([...objects, { label: 'four', moduleId: 'beta' }], groups))).toEqual({ owners: ['beta'] })
    expect(requested.rowDiff(before, text(objects, groups, { bytes: 2 })).all).toMatch(/header changed/)
    const { header, rows } = requested.split(before)
    expect(rows.get('alpha')).toHaveLength(3)
    expect(assemble(header, rows)).toBe(before)
  })
})
