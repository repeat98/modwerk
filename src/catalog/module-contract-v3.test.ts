import zoomApprovals from '../../sdk/approvals/zoom-release-waivers.json'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import MACHINES from '../devices/machines.generated.json'
import type { MachineProfile } from '../devices/machine-contract'
import { LIBRARY_CATEGORIES, libraryClassification } from './library-classification'
import { MODULE_V3_CATEGORIES, compareCoreVersions, digiReleaseWaiver, parseElemodBuild, parseElemodDependency, parseModwerkModule, requireDigiReleaseWaiver, requireModwerkPublication, type DigiReleaseWaivers, type ModwerkModule } from './module-contract-v3'

const machines = MACHINES as MachineProfile[]
const template = (machine = 'digitakt') => JSON.parse(readFileSync(resolve('sdk/templates/elemod/modwerk.module.json'), 'utf8')
  .replaceAll('__ID__', 'proof').replaceAll('__NAME__', 'Proof').replaceAll('__KEY__', 'PROOF').replaceAll('__MACHINE__', machine)
  .replaceAll('__AUTHOR__', 'example-author').replaceAll('__RELEASE__', machine === 'digitone' ? '1.44' : '1.54').replaceAll('__CORE__', '2.1'))
const sha = 'a'.repeat(64)
const published = (): Record<string, unknown> => ({
  ...template(),
  access: { location: 'SRC machine list', steps: ['Press SRC and choose PROOF.'], screenshots: ['media/location.png'] },
  resources: { memoryBytes: 2048, fastBytes: null, load: { display: 'About 3% of the render', method: 'hardware', conditions: 'Eight tracks playing with parameters modulated.' } },
  evidence: { tier: 'author-hardware', moduleVersion: '0.1.0-experimental', sourceSha256: sha, reports: ['TESTING.md'], hardware: { model: 'Digitakt mk1', release: '1.54', testedOn: '2026-10-04', tester: 'example-author', durationMinutes: 60, summary: 'Ran a full project for an hour without dropouts.', limitations: [] }, verifiedBy: null },
  media: [...template().media, { path: 'media/location.png', kind: 'screenshot', caption: 'Where PROOF appears', alt: 'SRC page listing PROOF', credit: 'example-author', license: 'GPL-3.0-or-later', source: 'Captured on a Digitakt mk1', capture: { release: '1.54', moduleVersion: '0.1.0-experimental', imageSha256: sha, setup: 'Empty project, track 1.' } }],
})
const parse = (value: unknown) => parseModwerkModule(value, machines)

describe('module contract v3', () => {
  it('keeps contributor attribution separate from maintained module access', () => {
    const value = template(), contributors = [{ github: 'bryantysinger', name: 'Bryan Tysinger' }, { github: 'tester-two' }]
    value.author.contributors = contributors
    const document = parse(value)
    expect(document.author.contributors).toEqual(contributors)
    expect(document.maintainers).toEqual(['example-author'])
    value.author.contributors = [{ github: 'EXAMPLE-AUTHOR' }]
    expect(() => parse(value)).toThrow('credit each person once')
  })
  it('keeps a declared documentation tutorial and its captures tied to the displayed module version', () => {
    const value = published() as ReturnType<typeof template>
    const steps = ['Select PROOF.', 'Move a control.', 'Play and stop the pattern.']
    value.presentation.usage = steps
    value.tests.documentation = { tutorial: { title: 'Quick tutorial', steps }, screenshots: ['media/location.png'], captureRecord: 'media/capture.json' }
    value.media[1].capture.type = 'emulator'
    expect(parse(value).tests.documentation?.tutorial.steps).toEqual(steps)
    for (const mutate of [
      (doc: typeof value) => { doc.tests.documentation.tutorial.steps = steps.slice(0, 2) },
      (doc: typeof value) => { doc.presentation.usage = [...steps].reverse() },
      (doc: typeof value) => { doc.tests.documentation.screenshots = ['media/missing.png'] },
      (doc: typeof value) => { doc.media[1].capture.moduleVersion = '0.0.1' },
      (doc: typeof value) => { delete doc.media[1].capture.type },
    ]) {
      const invalid = structuredClone(value); mutate(invalid)
      expect(() => parse(invalid)).toThrow()
    }
  })

  it('publishes an emulator-tested version with retained captures only under the owner’s waiver for that exact package', () => {
    const value = published() as ReturnType<typeof template>
    const steps = ['Select PROOF.', 'Move a control.', 'Play and stop the pattern.']
    value.version = '0.1.1-experimental'
    value.presentation.usage = steps
    value.tests.documentation = { tutorial: { title: 'Quick tutorial', steps }, screenshots: ['media/location.png'], captureRecord: 'media/capture.json', retainedUiVersion: '0.1.0-experimental' }
    value.media[1].capture.type = 'emulator'
    value.evidence = { tier: 'emulator', moduleVersion: '0.1.1-experimental', sourceSha256: sha, reports: ['TESTING.md'], hardware: null, verifiedBy: null }
    const document = parse(value), pkg = 'b'.repeat(64)
    const waivers: DigiReleaseWaivers = { approvedBy: 'repeat98', modules: { 'digitakt/proof': { version: '0.1.1-experimental', approvedOn: '2026-12-19', packageSha256: pkg, waived: ['author-hardware', 'current-version-screenshots'], retainedUiVersion: '0.1.0-experimental', ownerStatement: 'Release without a hardware test.' } } }
    const pin = digiReleaseWaiver(document, waivers, pkg)
    expect(() => requireDigiReleaseWaiver(document, pin)).not.toThrow()
    expect(() => requireModwerkPublication(document, undefined, pin)).not.toThrow()
    // Without the waiver, or with one for another package or version, both gates hold.
    for (const other of [digiReleaseWaiver(document, undefined, pkg), digiReleaseWaiver(document, waivers, 'c'.repeat(64)), digiReleaseWaiver({ ...document, version: '0.1.2-experimental' }, waivers, pkg), digiReleaseWaiver(document, { ...waivers, approvedBy: 'someone' }, pkg)]) {
      expect(other).toBeNull()
      expect(() => requireDigiReleaseWaiver(document, other)).toThrow('retainedUiVersion')
      expect(() => requireModwerkPublication(document, undefined, other)).toThrow('author-hardware')
    }
    // A waiver that keeps the hardware test still needs current captures, and claims no hardware.
    const hardwareOnly = digiReleaseWaiver(document, { ...waivers, modules: { 'digitakt/proof': { ...waivers.modules['digitakt/proof'], waived: ['author-hardware'], retainedUiVersion: undefined } } }, pkg)
    expect(() => requireDigiReleaseWaiver(document, hardwareOnly)).toThrow('retainedUiVersion')
    expect(() => requireDigiReleaseWaiver({ ...document, evidence: { ...document.evidence, tier: 'author-hardware' } } as ModwerkModule, pin)).toThrow('claims no hardware')
    // Captures from this version or a later one are not retained captures.
    for (const later of ['0.1.1-experimental', '0.2.0']) {
      const invalid = structuredClone(value); invalid.tests.documentation.retainedUiVersion = later; invalid.media[1].capture.moduleVersion = later
      expect(() => parse(invalid)).toThrow('earlier')
    }
  })

  it('accepts the SDK template as an unpublished draft', () => {
    const document = parse(template())
    expect(document).toMatchObject({ machine: 'digitakt', exclusive: false, maintainers: ['example-author'], evidence: { tier: 'none' } })
    expect(() => requireModwerkPublication(document)).toThrow('measure the module’s memory')
    expect(parseElemodBuild(JSON.parse(readFileSync(resolve('sdk/templates/elemod/build.json'), 'utf8').replace('__RELEASE__', '1.54')), document).subscribe).toEqual([{ event: 'ev_draw', fn: '__SYMBOL___draw', order: 50 }])
  })

  it('can display every manifest category in the library, including standalone firmware', () => {
    for (const category of MODULE_V3_CATEGORIES) {
      const [browseCategory, type] = libraryClassification('digitakt', { id: 'example', category, presentation: { family: 'Example type' } })
      expect(LIBRARY_CATEGORIES).toContain(browseCategory)
      expect(browseCategory).toBe(category === 'scenes' ? 'performance' : category)
      expect(type).toBe('Example type')
    }
  })

  it('publishes measured modules with the author’s hardware report', () => {
    const document = parse(published())
    expect(() => requireModwerkPublication(document)).not.toThrow()
    expect(() => requireModwerkPublication({ ...document, evidence: { ...document.evidence, tier: 'emulator', hardware: null } } as ModwerkModule)).toThrow('author-hardware')
  })

  it('binds each tier to what it claims', () => {
    const value = published() as { evidence: Record<string, unknown> }
    expect(() => parse({ ...value, evidence: { ...value.evidence, moduleVersion: '0.0.9' } })).toThrow('this module version')
    expect(() => parse({ ...value, evidence: { ...value.evidence, hardware: null } })).toThrow('hardware report')
    expect(() => parse({ ...value, evidence: { ...value.evidence, tier: 'owner-verified' } })).toThrow('name the owner')
    expect(() => parse({ ...value, evidence: { ...value.evidence, verifiedBy: 'repeat98' } })).toThrow('only owner-verified')
  })

  it('lets a framework name an older core than its machine\'s', () => {
    const digitakt = machines.find(machine => machine.id === 'digitakt')!
    const document = JSON.parse(readFileSync(resolve('sdk/digitakt/dependencies/dt-support/dependency.json'), 'utf8'))
    expect(parseElemodDependency(document, digitakt).platform.core).toBe('2.1')
    const platform = { ...document.document.platform }
    delete platform.core
    expect(parseElemodDependency({ ...document, document: { ...document.document, platform } }, digitakt).platform.core).toBe(digitakt.sdk!.core!.version)
    expect(() => parseElemodDependency({ ...document, document: { ...document.document, platform: { ...platform, core: 'new' } } }, digitakt)).toThrow('core release')
  })

  it('preserves zero, unknown and absent Kit data declarations', () => {
    const value = template()
    expect(parse(value).resources.kitDataBytes).toBeUndefined()
    expect(parse({ ...value, resources: { ...value.resources, kitDataBytes: 0 } }).resources.kitDataBytes).toBe(0)
    expect(parse({ ...value, resources: { ...value.resources, kitDataBytes: null } }).resources.kitDataBytes).toBeNull()
    expect(() => parse({ ...value, resources: { ...value.resources, kitDataBytes: -1 } })).toThrow('module.resources.kitDataBytes')
  })

  it('checks the module against its machine profile', () => {
    expect(() => parse({ ...template(), machine: 'syntakt' })).toThrow('no SDK yet')
    expect(() => parse({ ...template(), machine: 'octatrack' })).toThrow('octabam')
    expect(() => parse({ ...template(), compatibility: { ...template().compatibility, releases: ['1.30'] } })).toThrow('not a Digitakt OS release')
    expect(() => parse({ ...template(), resources: { ...template().resources, memoryBytes: 300000 } })).toThrow('exceed the Digitakt budget')
    expect(() => parse({ ...template(), platform: { ...template().platform, core: '9.0' } })).toThrow('newer than the machine’s core')
  })

  it('keeps maintainers, paths and standalone firmware honest', () => {
    expect(() => parse({ ...template(), maintainers: ['someone-else'] })).toThrow('include the author')
    expect(() => parse({ ...template(), license: { ...template().license, file: '../LICENSE' } })).toThrow('inside the module folder')
    expect(() => parse({ ...template(), tests: { ...template().tests, report: 'out/firmware.syx' } })).toThrow('not accepted')
    expect(() => parse({ ...template(), category: 'standalone' })).toThrow('exclusive')
    expect(() => parse({ ...template(), category: 'standalone', exclusive: true })).toThrow('does not link with the core')
    expect(parse({ ...template(), category: 'standalone', exclusive: true, platform: { ...template().platform, events: [] } }).exclusive).toBe(true)
    expect(() => parse({ ...template(), surprise: true })).toThrow('unknown field')
  })

  it('compares core releases numerically', () => {
    expect(compareCoreVersions('2.10', '2.9')).toBeGreaterThan(0)
    expect(compareCoreVersions('2.1', '2.1')).toBe(0)
  })

  it('validates generated string symbols and explicitly supported local derivation ports', () => {
    const document = parse(template())
    const build = JSON.parse(readFileSync(resolve('sdk/templates/elemod/build.json'), 'utf8').replace('__RELEASE__', '1.54'))
    expect(parseElemodBuild({ ...build, strings: { str_name: 'Proof 1.0' } }, document).strings).toEqual({ str_name: 'Proof 1.0' })
    expect(() => parseElemodBuild({ ...build, strings: { 'bad symbol': 'Proof' } }, document)).toThrow('C symbol')
    const derive = { kind: 'fast_audio', note: 'Synthetic', release: '1.54', releases: ['1.53'], block: ['0x40001000', '0x40001008'], sram: ['0x80003360', '0x80008000'], callSites: [] }
    expect(() => parseElemodBuild({ ...build, derive }, document)).toThrow('supported releases including the base')
  })

  it('takes a machine module\'s sound-chip player for the machine types it claims', () => {
    const base = parse(template())
    const document = { ...base, platform: { ...base.platform, claims: ['machine:7'] } } as typeof base
    const build = { ...JSON.parse(readFileSync(resolve('sdk/templates/elemod/build.json'), 'utf8').replace('__RELEASE__', '1.54')), claims: ['machine:7'] }
    const sharc = { source: 'src/player.sharc', players: [{ type: 7, entry: 'grain_player' }] }
    expect(parseElemodBuild({ ...build, sharc }, document).sharc).toEqual(sharc)
    expect(parseElemodBuild(build, document).sharc).toBeUndefined()
    expect(() => parseElemodBuild({ ...build, sharc: { ...sharc, players: [{ type: 8, entry: 'grain_player' }] } }, document)).toThrow('machine:8')
    expect(() => parseElemodBuild({ ...build, sharc: { ...sharc, players: [{ type: 3, entry: 'grain_player' }] } }, document)).toThrow('7 to 10')
    expect(() => parseElemodBuild({ ...build, sharc: { ...sharc, source: 'src/player.s' } }, document)).toThrow('.sharc source')
  })
})

describe('module contract v3, zdl (Zoom effect files)', () => {
  const zdl = (): ReturnType<typeof template> => ({
    ...published(), machine: 'zoom-ms-70cdr', category: 'effects',
    compatibility: { releases: ['2.10'], requires: [], conflicts: [], limitations: [] },
    resources: { memoryBytes: 26546, fastBytes: null, load: { display: 'DSP 8 of 225 per patch', method: 'static', conditions: 'The cost the effect declares; the pedal adds it up per patch.' } },
    platform: {
      kind: 'zdl', file: 'Loop.ZDL', effectId: { gid: 8, fxid: 467 }, effectVersion: '0.03', dspCost: 8,
      binary: { sha256: sha, bytes: 26546, release: { repository: 'https://github.com/repeat98/ZoomMultistompZDL', tag: 'loop-0.03', asset: 'Loop.ZDL' } },
      screen: 'live',
      pedals: [{ machine: 'zoom-ms-70cdr', firmware: '2.10', status: 'confirmed', report: 'TESTING.md' }, { machine: 'zoom-ms-50g', firmware: '3.10', status: 'untested', report: null }],
    },
    media: (published().media as ReturnType<typeof template>[]).map(item => item.capture ? { ...item, capture: { ...item.capture, release: '2.10' } } : item),
  })
  it('reads an effect file pinned to its release, with each pedal’s status', () => {
    const document = parse(zdl())
    expect(document.platform).toMatchObject({ kind: 'zdl', file: 'Loop.ZDL', effectId: { gid: 8, fxid: 467 }, screen: 'live' })
    expect(() => requireModwerkPublication(document)).not.toThrow()
  })
  it('limits the MS-70CDR release exception to the approved source, version, file and reported evidence', () => {
    const value = zdl()
    const hash = '7982e70502a23cf3f7862f7f5c4e83a2aaf8a26e115444a98e97db47d75ffd71'
    Object.assign(value, { id: 'spiral', version: '1.0.0', source: {
      repository: 'https://github.com/themanro/ZoomMultistompZDL', path: 'src/custom/spiral',
      revision: 'aee98c53d7b568cbb55bb927aefbdc9b4e739f3e',
    } })
    Object.assign(value.evidence, { tier: 'emulator', moduleVersion: value.version, hardware: null, verifiedBy: null, sourceSha256: hash })
    value.platform.binary.sha256 = hash
    value.platform.pedals = [{ machine: value.machine, firmware: '2.10', status: 'untested', report: null }]
    const document = parse(value)
    expect(() => requireModwerkPublication(document)).toThrow('author-hardware')
    expect(() => requireModwerkPublication(document, zoomApprovals)).not.toThrow()
    for (const change of [
      { id: 'other' }, { version: '1.0.1' }, { source: { ...value.source, revision: '0'.repeat(40) } },
      { source: { ...value.source, path: 'src/custom/other' } }, { source: { ...value.source, repository: 'https://github.com/other/effects' } },
      { platform: { ...value.platform, binary: { ...value.platform.binary, sha256: sha } } },
      { evidence: { ...value.evidence, sourceSha256: sha } }, { evidence: { ...value.evidence, tier: 'none' } },
      { platform: { ...value.platform, pedals: [{ ...value.platform.pedals[0], firmware: '1.00' }] } },
      { resources: { ...value.resources, memoryBytes: null } },
    ]) expect(() => requireModwerkPublication({ ...document, ...change } as ModwerkModule, zoomApprovals)).toThrow()
  })
  it('refuses what the pedal can’t take or Modwerk can’t list', () => {
    const with_ = (change: (value: ReturnType<typeof template>) => void) => { const value = zdl(); change(value); return () => parse(value) }
    expect(with_(value => { value.platform.file = 'LoopLonger.ZDL' })).toThrow('at most 8 letters')
    expect(with_(value => { value.platform.effectId.fxid = 1000 })).toThrow('local IDs')
    expect(with_(value => { value.platform.effectId.fxid = 409 })).toThrow('Spool.ZDL and TEcho4.ZDL')
    expect(with_(value => { value.platform.effectId.fxid = 490 })).toThrow('Matujuice’s effects')
    expect(with_(value => { value.platform.effectId.fxid = 501 })).toThrow('Matujuice’s effects')
    expect(with_(value => { value.id = 'carillon'; value.platform.effectId.fxid = 492 })).toThrow('Matujuice’s effects')
    expect(with_(value => { value.id = 'carillon'; value.platform.effectId.fxid = 497 })).not.toThrow()
    expect(with_(value => { value.platform.effectId.fxid = 484 })).not.toThrow()
    expect(with_(value => { value.author.github = value.maintainers[0] = 'matujuice'; value.platform.effectId.fxid = 490 })).not.toThrow()
    expect(with_(value => { value.platform.effectVersion = '3' })).toThrow('version in the file')
    expect(with_(value => { value.platform.binary.bytes = 40000; value.resources.memoryBytes = 40000 })).toThrow('at most 32126 bytes')
    expect(with_(value => { value.resources.memoryBytes = 2048 })).toThrow('the effect file’s size')
    expect(with_(value => { value.platform.pedals[0].report = null })).toThrow('needs the report')
    expect(with_(value => { value.platform.pedals = [value.platform.pedals[1]] })).toThrow('include MS-70CDR')
    expect(with_(value => { value.platform.pedals[1].firmware = '9.99' })).toThrow('not a MS-50G release')
    expect(with_(value => { value.platform.binary.release.repository = 'https://example.com/x' })).toThrow('GitHub repository')
    expect(with_(value => { value.platform = { ...template().platform } })).toThrow('expected zdl')
    const reported = zdl(); reported.platform.pedals[0].status = 'reported'
    expect(() => requireModwerkPublication(parse(reported))).toThrow('confirmed hardware report on zoom-ms-70cdr')
  })
})
