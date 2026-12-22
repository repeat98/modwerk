// SPDX-License-Identifier: GPL-3.0-or-later
// Offline evidence for RELEASE_TESTS.md. A recommendation never passes a unit step.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual as same, parseArgs } from 'node:util'
import { crc32 } from 'node:zlib'
import { publishedDigitaktII } from './digitakt-ii-hosted.mjs'
import { DT2_HOSTED, DT2_PIN } from '../src/engine/elektron/dt2-base-catalog.ts'
import { ELE3_DEVICES, mainImage, readEle3Syx } from '../src/engine/elektron/ele3.ts'
import { dt2ControllerBlock, linkDt2Image } from '../src/engine/elekloader/dt2-link.ts'

const sha = data => createHash('sha256').update(data).digest('hex')
const device = ELE3_DEVICES['digitakt-ii']
const root = new URL('../', import.meta.url)
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const binding = 'sdk/machines/digitakt-ii/base-binding.json'
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !same(a[k], b[k])).sort()

// This list limits what a reviewer can narrow. A filename alone cannot establish
// that a storage, menu or machine change is safe during playback.
const reviewable = new Set(['version.c', 'intro.c', 'spiral-entry.s', 'spiral.c', 'menu.c', 'menu.s',
  'runtime-rows.c', 'setstore.c', 'setstore-fs.c', 'machines.c', 'machines-entry.s'])
const hooks = new Set(['sym:mw_intro_request', 'sym:mw_intro_resume', 'sym:core_machine_group'])

export function recommend(before, after) {
  const reasons = []
  const sources = changed(before.sources, after.sources)
  const sections = changed(before.sections, after.sections)
  if (!before.target?.syx_sha256 || !before.toolchain?.gcc || !before.builder || !same(before.target, after.target) ||
      !same(before.toolchain, after.toolchain) || before.builder !== after.builder) reasons.push('Unverified OS, target, builder or toolchain')
  if (!before.sections[7]?.sha256 || !before.sections[device.mainSection] || !after.sections[device.mainSection] ||
      !same(sections, [String(device.mainSection)]))
    reasons.push('Expected only MAIN to change, with identical sound-chip section 7')
  if (!same(before.layout, after.layout) || before.layout?.version !== 3 || !before.layout.sends ||
      before.layout.slots?.length !== 14 || new Set(before.layout.slots).size !== 14)
    reasons.push('FX slot or send contract changed or missing')
  if (!same(before.packages, after.packages) || !before.packages?.count) reasons.push('Module packages or USB identities changed or missing')
  if (!before.shared?.length || !same(before.shared, after.shared)) reasons.push('Shared runtime or machine headers changed')
  if (!sources.length || sources.some(name => !reviewable.has(name) || !after.sources[name])) reasons.push('Unclassified controller change')
  const added = after.sites.filter(site => !before.sites.some(old => same(old, site)))
  if (!before.sites.length || before.sites.some(site => !after.sites.some(now => same(now, site))) ||
      added.some(site => site.relocs?.length !== 1 || !hooks.has(site.relocs[0][2])))
    reasons.push('Removed, modified or unclassified controller hook')
  return {
    recommendation: reasons.length ? 'full' : 'focused', reasons, sections, sources,
    addedHooks: added.map(site => site.relocs?.[0]?.[2]), hardware: 'not run',
    next: reasons.length ? 'Run the full release tests.' :
      'Review the complete controller diff before using the focused plan. Any uncertainty requires full testing.',
    guide: 'sdk/machines/digitakt-ii/RELEASE_TESTS.md',
  }
}

function snapshot(revision, image, pkg, build) {
  const file = readEle3Syx(image)
  if (file.deviceId !== device.sysexId || pkg.target.device !== DT2_PIN.device || pkg.target.syx_sha256 !== build.stock)
    throw new Error('Unverified device or stock OS')
  const tree = path => git('rev-parse', revision + ':' + path)
  // The compiler records translation units only. Include internal headers in
  // the comparison, leaving the preference declarations for controller review.
  const source = 'sdk/machines/digitakt-ii/elekloader/'
  const headers = git('ls-tree', '-r', revision, '--', source).split('\n')
    .filter(row => /\.(h|inc)$/.test(row) && !row.endsWith('\t' + source + 'base/setstore.h'))
  // Ignore catalogue-only estimates such as runtimeBytes. Include the member
  // download identity as well as the public Midiverb engine.
  const manifest = JSON.parse(git('show', revision + ':src/engine/assets/digitakt-ii-module-packages.json'))
  const pins = manifest.packages.map(({ id, version, module, sha256 }) => [id, version, module, sha256]).sort()
  const packages = { count: pins.length, identities: sha(JSON.stringify(pins)), files: tree('public/digitakt-ii-modules'),
    member: tree('src/engine/elektron/dt2-midiverb.ts') }
  return {
    revision, image: sha(image), target: pkg.target, builder: build.builder, toolchain: build.toolchain,
    sections: Object.fromEntries(file.table.map(({ id, destination }) => [id, { destination, sha256: sha(file.stored.get(id)) }])),
    layout: pkg.build.dt2_inserts, sources: pkg.build.sources, sites: pkg.sites, packages,
    shared: [tree('sdk/runtime'), tree('sdk/machines/digitakt-ii/include'), sha(headers.join('\n'))],
  }
}

async function main() {
  const { values: { from, stock, candidate } } = parseArgs({ options: {
    from: { type: 'string' }, stock: { type: 'string' }, candidate: { type: 'string' },
  } })
  if (!stock || !candidate || !/^[0-9a-f]{7,40}$/.test(from ?? ''))
    throw new Error('Use --from RELEASE_COMMIT --stock OS1.17.syx --candidate PRIVATE_DIRECTORY')
  const prior = git('rev-parse', '--verify', from + '^{commit}')
  const previous = JSON.parse(git('show', prior + ':' + binding))
  const note = JSON.parse(readFileSync(join(candidate, 'candidate.json')))
  if (previous.identity !== DT2_HOSTED.identity || !/^[0-9a-f]{40}$/.test(note.revision) ||
      !/^[0-9a-f]{64}$/.test(note.base.identity) || basename(note.file) !== note.file || !note.file.endsWith('.syx'))
    throw new Error('Expected the published base revision and a private candidate record')
  git('merge-base', '--is-ancestor', prior, note.revision)
  const os = new Uint8Array(readFileSync(stock))
  const { bin } = await publishedDigitaktII(os)
  const old = JSON.parse(readFileSync(new URL(DT2_PIN.source.path, root)))
  const name = 'modwerk-base-digitakt-ii-' + note.base.identity.slice(0, 8) + '.elemod'
  const bytes = new Uint8Array(readFileSync(join(candidate, name)))
  const image = readFileSync(join(candidate, note.file))
  if (sha(bytes) !== note.base.identity || sha(image) !== note.image || image.length !== note.size)
    throw new Error('Candidate files differ from candidate.json')
  const pkg = JSON.parse(Buffer.from(bytes))
  if (note.installed !== 0 || ['mw_link_ramboot_go', 'dt2_test_machine', 'mw_link_held'].some(key => key in pkg.symbols))
    throw new Error('Expected a base-only release candidate')
  const { syx, layout } = await linkDt2Image(os, [{ name, bytes }], readEle3Syx(bin).version)
  const run = dt2ControllerBlock(mainImage(readEle3Syx(syx), device), layout)
  if (sha(syx) !== note.image || run.length !== note.run.bytes || crc32(run).toString(16).padStart(8, '0') !== note.run.crc32)
    throw new Error('Cannot reproduce candidate controller or image')
  const before = snapshot(prior, bin, old, previous.built)
  const after = snapshot(note.revision, syx, pkg, note.base.built)
  const evidence = ({ revision, image, sections, packages, layout }) => ({ revision, image, dsp: sections[7]?.sha256, packages, layout })
  console.log(JSON.stringify({ ...recommend(before, after), previous: evidence(before), candidate: evidence(after), run: note.run }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(error => { console.error('Full testing required. ' + error.message); process.exitCode = 1 })
