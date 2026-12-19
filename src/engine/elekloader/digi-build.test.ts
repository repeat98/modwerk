import { describe, expect, it, vi } from 'vitest'
import { DIGI_MODS } from '../../devices/digi-mods'
import MACHINES from '../../devices/machines.generated.json'
import { BUILDER_CATALOG, BUILDER_SOURCE, buildLogText, buildStep, builderReleases, planBuild, prepareBuild, type Builder } from './digi-build'
import type { Catalog } from '../elektron/builder-catalog'
import { DIGI_DOWNLOADS_ENABLED, digiDownloadsEnabled, digiDownloadsOpen, isCoreBuildPreview } from './protocol'
import { MACHINE_DEVICE, baseVariant, rytmVariant } from './machine-build'
import { BETA_BASES, withoutBetaBases } from './beta-bases'
import { planBuild as kitPlanBuild } from '../elektron/builder-catalog'
import DT2_BASE from '../../../sdk/machines/digitakt-ii/base-binding.json'
import RYTM_BASE from '../../../sdk/machines/analog-rytm-mkii/base-binding.json'
import CYCLES_BASE from '../../../sdk/machines/model-cycles/base-binding.json'

const PLAIN = 'modwerk-base-analog-rytm-mkii-' + RYTM_BASE.variants.plain.slice(0, 8) + '.elemod'
const SEND_BUS = 'modwerk-base-analog-rytm-mkii-' + RYTM_BASE.variants['send-bus'].slice(0, 8) + '.elemod'
const VOICES = 'modwerk-base-analog-rytm-mkii-' + RYTM_BASE.variants.voices.slice(0, 8) + '.elemod'
const DT2 = 'modwerk-base-digitakt-ii-' + DT2_BASE.identity.slice(0, 8) + '.elemod'
const CYCLES = 'modwerk-base-model-cycles-' + CYCLES_BASE.identity.slice(0, 8) + '.elemod'

describe('the vendored elekloader catalog', () => {
  it('pins a core for every supported Digitakt and Digitone release', () => {
    for (const machine of ['digitakt', 'digitone'] as const) {
      const releases = (MACHINES as { id: string; firmware?: { releases: { version: string }[] } }[]).find(item => item.id === machine)!.firmware!.releases.map(item => item.version)
      for (const release of releases) expect(planBuild(machine, release, []).core?.file, machine + ' ' + release).toMatch(/^core-/)
    }
  })
  it('has the pinned release file for every library module on each release it lists', () => {
    for (const mod of DIGI_MODS) expect(builderReleases(mod.device, mod.id).sort(), mod.device + ' ' + mod.id).toEqual([...mod.releases].sort())
    expect(BUILDER_CATALOG.mods.every(item => /^[a-f0-9]{64}$/.test(item.sha256) && /^[\w.-]+\.elemod$/.test(item.file))).toBe(true)
    // Saved backups name it; npm run elekloader:check verifies the catalog is the upstream catalog plus the module records.
    expect(BUILDER_CATALOG.revision).toMatch(/^[0-9a-f]{64}$/)
  })
  it('plans the released Digitakt II mods on the pinned Modwerk base', () => {
    expect(planBuild('digitakt-ii', '1.17', ['perform-direct', 'perform-levels'])).toMatchObject({
      core: { file: DT2, sha256: DT2_BASE.identity, id: 'core', version: '1.1', device: 'digitakt-mk2', os: '1.17' },
      mods: [
        { id: 'perform-direct', file: 'perform-direct-1.0.elemod', device: 'digitakt-mk2', os: '1.17' },
        { id: 'perform-levels', file: 'perform-levels-1.0.elemod', device: 'digitakt-mk2', os: '1.17' },
      ],
      missing: [],
    })
    expect(planBuild('digitakt-ii', '1.17', []).core?.file).toBe(DT2)
    expect(planBuild('digitakt-ii', '1.16', []).core).toBeUndefined()
    expect(planBuild('digitakt-ii', '1.16', ['perform-direct']).missing).toEqual(['perform-direct'])
  })
  it('plans the Model:Cycles core build on the pinned Modwerk base, not core-mc 0.3', () => {
    expect(planBuild('model-cycles', '1.13', [])).toMatchObject({
      core: { file: CYCLES, sha256: CYCLES_BASE.identity, id: 'core', version: '0.3', device: 'model-cycles', os: '1.13' },
      mods: [], missing: [],
    })
    expect(baseVariant('model-cycles', [])).toBe('base')
    // released with its first module (3 December 2026): downloads open to everyone, no longer a core build preview
    expect(isCoreBuildPreview('model-cycles')).toBe(false)
    expect(digiDownloadsEnabled('model-cycles')).toBe(true)
    expect(digiDownloadsOpen('model-cycles', false)).toBe(true)
    // the beta list opens nothing else, and a released machine stays open without the beta
    expect(digiDownloadsOpen('digitakt-ii', true)).toBe(false)
    expect(digiDownloadsOpen('digitakt', false)).toBe(true)
    expect(digiDownloadsOpen('constructor', true)).toBe(false)
  })
  it('reports modules without a file for the chosen release', () => {
    expect(planBuild('digitakt', '1.53', ['fx-track', 'digiperform'])).toMatchObject({ missing: ['fx-track'], mods: [{ id: 'digiperform', os: '1.53' }] })
  })
  it('refuses to fall back to the original Digitakt II core when the base pin is missing', () => {
    const catalog: Catalog = {
      ...BUILDER_CATALOG,
      cores: BUILDER_CATALOG.cores.filter(core => core.sha256 !== DT2_BASE.identity),
    }
    expect(catalog.cores.some(core => core.device === 'digitakt-mk2' && core.file === 'core-1.0.elemod')).toBe(true)
    expect(planBuild('digitakt-ii', '1.17', ['perform-direct'], catalog)).toMatchObject({
      core: undefined,
      mods: [{ id: 'perform-direct', file: 'perform-direct-1.0.elemod', device: 'digitakt-mk2', os: '1.17' }],
      missing: [],
    })
    expect(builderReleases('digitakt-ii', 'perform-direct', catalog)).toEqual(['1.17'])
  })
  it('plans the Analog Rytm MKII on Modwerk\'s plain base when the set holds no send effect', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', [])).toMatchObject({
      core: { file: PLAIN, sha256: RYTM_BASE.variants.plain, device: 'analog-rytm-mk2', os: '1.74', version: '0.7.1' },
      mods: [], missing: [],
    })
    expect(planBuild('analog-rytm-mkii', '1.73', []).core).toBeUndefined()
  })
  it('plans Filter Hz from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['filter-hz'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [{ id: 'filter-hz', file: 'filter-hz-1.3.1-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.3.1' }],
      missing: [],
    })
  })
  it('plans MIDI Engine from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['midi-engine'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [{ id: 'midi-engine', file: 'midi-engine-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' }],
      missing: [],
    })
  })
  it('plans Loop Sync, a storage mod, from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['loop-sync'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [{ id: 'loop-sync', file: 'loop-sync-0.2.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.0-experimental' }],
      missing: [],
    })
  })
  it('builds a set with a digital voice machine on the voices base, or on send-bus beside a send effect', () => {
    expect(rytmVariant(['filter-hz', 'my-voice'], ['chorus'], ['my-voice'])).toBe('voices')
    expect(rytmVariant(['my-voice', 'chorus'], ['chorus'], ['my-voice'])).toBe('send-bus')
    expect(rytmVariant(['filter-hz', 'chorus'], ['chorus'], ['my-voice'])).toBe('send-bus')
    expect(rytmVariant(['filter-hz'], ['chorus'], ['my-voice'])).toBe('plain')
    expect(rytmVariant([], ['chorus'], ['my-voice'])).toBe('plain')
  })
  it('plans Analog BD, a voice machine, on the voices base, and beside a send effect on send-bus', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['analog-bd', 'filter-hz'])).toMatchObject({
      core: { file: VOICES, sha256: RYTM_BASE.variants.voices, version: '0.7.1' },
      mods: [{ id: 'analog-bd' }, { id: 'filter-hz' }], missing: [],
    })
    expect(planBuild('analog-rytm-mkii', '1.74', ['analog-bd', 'chorus']).core?.file).toBe(SEND_BUS)
    expect(baseVariant('analog-rytm-mkii', ['analog-bd'])).toBe('voices')
  })

  it('plans a set with a send effect on the send-bus base, and only then', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['loop-sync', 'chorus'])).toMatchObject({
      core: { file: SEND_BUS, sha256: RYTM_BASE.variants['send-bus'], version: '0.7.1' },
      mods: [{ id: 'loop-sync' }, { id: 'chorus' }], missing: [],
    })
    expect(planBuild('analog-rytm-mkii', '1.74', ['loop-sync']).core?.file).toBe(PLAIN)
    // irpina's core-ar2 0.7 stays in the catalogue as the release machine:base checks the base against, never built on
    expect(BUILDER_CATALOG.cores.some(core => core.file === 'core-ar2-0.7.elemod')).toBe(true)
    expect(baseVariant('analog-rytm-mkii', ['chorus'])).toBe('send-bus')
    expect(baseVariant('digitakt', ['chorus'])).toBeUndefined()
  })
  it('builds the Digitakt and Digitone mk1 on Modwerk\'s base with the beta interface only', () => {
    const plain = withoutBetaBases(BUILDER_CATALOG)
    for (const machine of ['digitakt', 'digitone'] as const) {
      const releases = (MACHINES as { id: string; firmware?: { releases: { version: string }[] } }[]).find(item => item.id === machine)!.firmware!.releases.map(item => item.version)
      const ids = [...new Set(DIGI_MODS.filter(mod => mod.device === machine).map(mod => mod.id))]
      for (const release of releases) for (const selection of [[], ...ids.map(id => [id])]) {
        // without the beta: what the catalogue gave before its beta bases, package for package
        expect(planBuild(machine, release, selection), `${machine} ${release} ${selection}`).toEqual(kitPlanBuild(plain, MACHINE_DEVICE[machine], release, selection))
        const beta = planBuild(machine, release, selection, undefined, true)
        if (BETA_BASES[machine].identities[release as never]) expect(beta.core?.sha256, `${machine} ${release} ${selection}`).toBe(BETA_BASES[machine].identities[release as never])
      }
    }
    expect(planBuild('digitakt', '1.54', ['digistring'], undefined, true)).toMatchObject({
      core: { file: 'modwerk-base-digitakt-0e922f15.elemod', version: '5.0' },
      mods: [{ file: 'machine-pages-2.0-os1.54.elemod' }, { id: 'digistring' }], missing: [],
    })
    expect(planBuild('digitone', '1.44', ['kitbank'], undefined, true).core?.file).toBe('modwerk-base-digitone-532ae3d0.elemod')
    expect([baseVariant('digitakt', [], true), baseVariant('digitone', [], true), baseVariant('digitone', [])]).toEqual(['base', 'base', undefined])
  })
  it('fails closed when the catalogue does not serve the variant a set needs', () => {
    const catalog: Catalog = { ...BUILDER_CATALOG, cores: BUILDER_CATALOG.cores.filter(core => core.sha256 !== RYTM_BASE.variants['send-bus']) }
    expect(planBuild('analog-rytm-mkii', '1.74', ['chorus'], catalog).core).toBeUndefined()
    expect(planBuild('analog-rytm-mkii', '1.74', [], catalog).core?.file).toBe(PLAIN)
  })
  it('plans Improved SMPL (with Ping Pong Loop folded in) and Silent Pad+Trig together from their pinned source-only packages on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['sample-rate', 'silent-pad-trig'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'sample-rate', file: 'sample-rate-0.7.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.7.0-experimental' },
        { id: 'silent-pad-trig', file: 'silent-pad-trig-0.9.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.9.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Main RMS beside Filter Hz and Temp Save from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['filter-hz', 'main-rms', 'temp-save'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'filter-hz', file: 'filter-hz-1.3.1-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.3.1' },
        { id: 'main-rms', file: 'main-rms-1.0.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.0.0' },
        { id: 'temp-save', file: 'temp-save-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Quick Mod Assign beside Sample RATE and Silent Pad+Trig from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['quick-velocity-aftertouch-assign', 'sample-rate', 'silent-pad-trig'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'quick-velocity-aftertouch-assign', file: 'quick-velocity-aftertouch-assign-0.8.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.8.0-experimental' },
        { id: 'sample-rate', file: 'sample-rate-0.7.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.7.0-experimental' },
        { id: 'silent-pad-trig', file: 'silent-pad-trig-0.9.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.9.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Quick Trig Conditions beside Quick Mod Assign and Silent Pad+Trig from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['quick-fill-trig-condition', 'quick-velocity-aftertouch-assign', 'silent-pad-trig'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'quick-fill-trig-condition', file: 'quick-fill-trig-condition-0.2.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.0-experimental' },
        { id: 'quick-velocity-aftertouch-assign', file: 'quick-velocity-aftertouch-assign-0.8.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.8.0-experimental' },
        { id: 'silent-pad-trig', file: 'silent-pad-trig-0.9.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.9.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Improved Machine Browser beside Quick Trig Conditions and Temp Save from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['improved-machine-browser', 'quick-fill-trig-condition', 'temp-save'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'improved-machine-browser', file: 'improved-machine-browser-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
        { id: 'quick-fill-trig-condition', file: 'quick-fill-trig-condition-0.2.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.0-experimental' },
        { id: 'temp-save', file: 'temp-save-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Improved AMP beside Improved Machine Browser and Temp Save from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['improved-amp', 'improved-machine-browser', 'temp-save'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'improved-amp', file: 'improved-amp-0.1.3-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.3-experimental' },
        { id: 'improved-machine-browser', file: 'improved-machine-browser-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
        { id: 'temp-save', file: 'temp-save-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Improved FLTR beside Filter Hz and Improved AMP from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['filter-hz', 'improved-amp', 'improved-fltr'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'filter-hz', file: 'filter-hz-1.3.1-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.3.1' },
        { id: 'improved-amp', file: 'improved-amp-0.1.3-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.3-experimental' },
        { id: 'improved-fltr', file: 'improved-fltr-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Improved Compressor beside Filter Hz and Improved AMP from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['filter-hz', 'improved-amp', 'improved-comp'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'filter-hz', file: 'filter-hz-1.3.1-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.3.1' },
        { id: 'improved-amp', file: 'improved-amp-0.1.3-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.3-experimental' },
        { id: 'improved-comp', file: 'improved-comp-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Improved Modulation (with QPER) beside Live Rec Retrig Fix and Temp Save from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['live-rec-retrig-fix', 'quick-velocity-aftertouch-assign', 'temp-save'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'live-rec-retrig-fix', file: 'live-rec-retrig-fix-0.2.2-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.2-experimental' },
        { id: 'quick-velocity-aftertouch-assign', file: 'quick-velocity-aftertouch-assign-0.8.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.8.0-experimental' },
        { id: 'temp-save', file: 'temp-save-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Env Reset Amp beside Filter Hz and Temp Save from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['env-reset-amp', 'filter-hz', 'temp-save'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'env-reset-amp', file: 'env-reset-amp-1.0.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.0.0' },
        { id: 'filter-hz', file: 'filter-hz-1.3.1-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.3.1' },
        { id: 'temp-save', file: 'temp-save-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Temp Save beside Quick Trig Conditions and Silent Pad+Trig from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['quick-fill-trig-condition', 'silent-pad-trig', 'temp-save'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'quick-fill-trig-condition', file: 'quick-fill-trig-condition-0.2.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.0-experimental' },
        { id: 'silent-pad-trig', file: 'silent-pad-trig-0.9.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.9.0-experimental' },
        { id: 'temp-save', file: 'temp-save-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Ctrl All beside Env Reset Amp and Filter Hz from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['ctrl-all', 'env-reset-amp', 'filter-hz'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'ctrl-all', file: 'ctrl-all-1.2.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.2.0' },
        { id: 'env-reset-amp', file: 'env-reset-amp-1.0.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.0.0' },
        { id: 'filter-hz', file: 'filter-hz-1.3.1-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.3.1' },
      ],
      missing: [],
    })
  })
  it('plans Control In Actions beside Sample RATE and Silent Pad+Trig from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['control-in-actions', 'sample-rate', 'silent-pad-trig'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'control-in-actions', file: 'control-in-actions-0.1.2-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.2-experimental' },
        { id: 'sample-rate', file: 'sample-rate-0.7.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.7.0-experimental' },
        { id: 'silent-pad-trig', file: 'silent-pad-trig-0.9.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.9.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Audio In FX beside Improved SMPL and Silent Pad+Trig from their pinned source-only packages on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['audio-in-fx', 'sample-rate', 'silent-pad-trig'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: expect.arrayContaining([
        expect.objectContaining({ id: 'audio-in-fx', file: 'audio-in-fx-0.3.2-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.3.2-experimental' }),
      ]),
      missing: [],
    })
  })
  it('plans Slice Loop beside Env Reset Amp and Quick Trig Conditions from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['env-reset-amp', 'quick-fill-trig-condition', 'slice-loop'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'env-reset-amp', file: 'env-reset-amp-1.0.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.0.0' },
        { id: 'quick-fill-trig-condition', file: 'quick-fill-trig-condition-0.2.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.0-experimental' },
        { id: 'slice-loop', file: 'slice-loop-1.0.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.0.0' },
      ],
      missing: [],
    })
  })
  it('plans MIDI Mute beside Filter Hz, Loop Sync and MIDI Feedback from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['filter-hz', 'loop-sync', 'midi-feedback', 'midi-mute'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: [
        { id: 'filter-hz', file: 'filter-hz-1.3.1-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.3.1' },
        { id: 'loop-sync', file: 'loop-sync-0.2.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.0-experimental' },
        { id: 'midi-feedback', file: 'midi-feedback-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
        { id: 'midi-mute', file: 'midi-mute-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental' },
      ],
      missing: [],
    })
  })
  it('plans Live Rec Retrig Fix beside Improved SMPL and Silent Pad+Trig from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['live-rec-retrig-fix', 'sample-rate', 'silent-pad-trig'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: expect.arrayContaining([
        expect.objectContaining({ id: 'live-rec-retrig-fix', file: 'live-rec-retrig-fix-0.2.2-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.2.2-experimental' }),
      ]),
      missing: [],
    })
  })
  it('plans Euclid Accents beside Improved SMPL and Silent Pad+Trig from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['euclid-accents', 'sample-rate', 'silent-pad-trig'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: expect.arrayContaining([
        expect.objectContaining({ id: 'euclid-accents', file: 'euclid-accents-1.2.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.2.0' }),
      ]),
      missing: [],
    })
  })
  it('plans Velocity Humanise beside Improved SMPL and Silent Pad+Trig from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['sample-rate', 'silent-pad-trig', 'velocity-humanise'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: expect.arrayContaining([
        expect.objectContaining({ id: 'velocity-humanise', file: 'velocity-humanise-1.2.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.2.0' }),
      ]),
      missing: [],
    })
  })
  it('plans Voice DAC beside Filter Hz from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['voice-dac', 'filter-hz'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: expect.arrayContaining([
        expect.objectContaining({ id: 'voice-dac', file: 'voice-dac-1.4.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.4.0' }),
      ]),
      missing: [],
    })
  })
  it('plans LFO RND beside Loop Sync and Velocity Humanise from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['lfo-rnd', 'loop-sync', 'velocity-humanise'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: expect.arrayContaining([
        expect.objectContaining({ id: 'lfo-rnd', file: 'lfo-rnd-1.2.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.2.0' }),
      ]),
      missing: [],
    })
  })
  it('plans Compressor Preview beside Improved SMPL and Velocity Humanise from its pinned source-only package on the plain base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['comp-preview', 'sample-rate', 'velocity-humanise'])).toMatchObject({
      core: { file: PLAIN, version: '0.7.1' },
      mods: expect.arrayContaining([
        expect.objectContaining({ id: 'comp-preview', file: 'comp-preview-1.1.0-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '1.1.0' }),
      ]),
      missing: [],
    })
  })
  it('plans CHORUS, a send effect, from its pinned source-only package on the send-bus base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['chorus'])).toMatchObject({
      core: { file: SEND_BUS, version: '0.7.1' },
      mods: [{ id: 'chorus', file: 'chorus-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental', needs_core: '0.7' }],
      missing: [],
    })
  })
  it('plans FLANGER, a send effect, from its pinned source-only package on the send-bus base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['flanger'])).toMatchObject({
      core: { file: SEND_BUS, version: '0.7.1' },
      mods: [{ id: 'flanger', file: 'flanger-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental', needs_core: '0.7' }],
      missing: [],
    })
  })
  it('plans PHASER, a send effect, from its pinned source-only package on the send-bus base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['phaser'])).toMatchObject({
      core: { file: SEND_BUS, version: '0.7.1' },
      mods: [{ id: 'phaser', file: 'phaser-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental', needs_core: '0.7' }],
      missing: [],
    })
  })
  it('plans PHASER LT, a send effect, from its pinned source-only package on the send-bus base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['phaser-lite'])).toMatchObject({
      core: { file: SEND_BUS, version: '0.7.1' },
      mods: [{ id: 'phaser-lite', file: 'phaser-lite-0.3.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.3.0-experimental', needs_core: '0.7' }],
      missing: [],
    })
  })
  it('plans WAVEFOLDER, a send effect, from its pinned source-only package on the send-bus base', () => {
    expect(planBuild('analog-rytm-mkii', '1.74', ['wavefolder'])).toMatchObject({
      core: { file: SEND_BUS, version: '0.7.1' },
      mods: [{ id: 'wavefolder', file: 'wavefolder-0.1.0-experimental-os1.74.elemod', device: 'analog-rytm-mk2', os: '1.74', version: '0.1.0-experimental', needs_core: '0.7' }],
      missing: [],
    })
  })
  it('keeps download approval specific to each device', () => {
    expect(DIGI_DOWNLOADS_ENABLED).toEqual({ digitakt: true, 'digitakt-ii': false, digitone: true, 'analog-rytm-mkii': true, 'model-cycles': true })
    expect(digiDownloadsEnabled('digitakt-ii')).toBe(false)
    expect(digiDownloadsEnabled('analog-rytm-mkii')).toBe(true)
    expect(digiDownloadsEnabled('unknown-device')).toBe(false)
    expect(digiDownloadsEnabled('constructor')).toBe(false)
  })
})

function fakeClient(overrides: Partial<Record<keyof Builder, (...args: never[]) => unknown>> = {}) {
  const ticks: string[][] = []
  const client = {
    load: vi.fn(async () => ({})),
    setStock: vi.fn(async () => ({ ok: true, file: 'Digitakt_OS1.53.syx', device: 'Digitakt mk1', os: '1.53', dev: { key: 'digitakt-mk1', name: 'Digitakt mk1', releases: ['1.53'], version_len: 4, exact_len: true, recovery: 'FUNC at power-on', default_version: '2.0a' } })),
    addCatalogMod: vi.fn(async (file: string) => ({ ok: true, mod: { path: '/work/mods/' + file, file, id: 'x', version: '1', label: 'x' } })),
    mods: vi.fn(async () => ['2.1', '4.4'].map(version => ({ path: `/work/core/core-${version}.elemod`, file: `core-${version}.elemod`, id: 'core', version, label: 'core', builtin: true, fits: true }))),
    tick: vi.fn(async (enabled: string[], path: string) => { ticks.push(enabled); return [...new Set([...enabled, path, '/work/core/core-4.4.elemod'])].sort() }),
    check: vi.fn(async () => ({ ok: true })),
    version: vi.fn(), build: vi.fn(), dispose: vi.fn(),
    ...overrides,
  }
  return { client: client as unknown as Builder, raw: client as typeof client & { addCatalogMod: ReturnType<typeof vi.fn<(file: string) => Promise<unknown>>> }, ticks }
}

describe('preparing a build', () => {
  const stock = new File([new Uint8Array(4)], 'Digitakt_OS1.53.syx')
  it('adds each catalog file and ticks the catalog\'s core for the release', async () => {
    const { client, raw } = fakeClient()
    const prepared = await prepareBuild(client, { machine: 'digitakt', release: '1.53', stock, moduleIds: ['digiperform', 'midi-retrig'] })
    expect(prepared.ok).toBe(true)
    expect(raw.addCatalogMod.mock.calls.map(call => call[0])).toEqual(['digiperform-0.1.4-experimental-os1.53.elemod', 'midi-retrig-2.0.1-os1.53.elemod'])
    expect(prepared.ok && prepared.enabled).toEqual(['/work/core/core-4.4.elemod', '/work/mods/digiperform-0.1.4-experimental-os1.53.elemod', '/work/mods/midi-retrig-2.0.1-os1.53.elemod'])
  })
  it('builds the core alone when nothing is selected', async () => {
    const { client, raw } = fakeClient()
    const prepared = await prepareBuild(client, { machine: 'digitakt', release: '1.53', stock, moduleIds: [] })
    expect(raw.addCatalogMod).not.toHaveBeenCalled()
    expect(prepared.ok && prepared.enabled).toEqual(['/work/core/core-4.4.elemod'])
  })
  it('takes the next older core when the mods do not combine with the newest', async () => {
    const check = vi.fn(async (enabled: string[]) => enabled.includes('/work/core/core-4.4.elemod') ? { ok: false, headline: 'Conflicts: the firmware cannot be built', problems: ['core 4.4 and midi-retrig patch the same bytes'] } : { ok: true })
    const { client } = fakeClient({ check })
    const prepared = await prepareBuild(client, { machine: 'digitakt', release: '1.53', stock, moduleIds: ['midi-retrig'] })
    expect(prepared.ok && prepared.enabled).toEqual(['/work/core/core-2.1.elemod', '/work/mods/midi-retrig-2.0.1-os1.53.elemod'])
    expect(check).toHaveBeenCalledTimes(2)
  })
  it('answers the newest core\'s refusal when no core takes the mods', async () => {
    const check = vi.fn(async (enabled: string[]) => ({ ok: false, headline: 'Conflicts on ' + enabled[0] }))
    const { client } = fakeClient({ check })
    expect(await prepareBuild(client, { machine: 'digitakt', release: '1.53', stock, moduleIds: ['midi-retrig'] })).toMatchObject({ ok: false, error: 'Conflicts on /work/core/core-4.4.elemod' })
    expect(check).toHaveBeenCalledTimes(2)
  })
  it('passes on the builder’s refusals without building', async () => {
    const refused = fakeClient({ check: vi.fn(async () => ({ ok: false, headline: 'Conflicts: the firmware cannot be built', problems: ['STRING and Euclidean Sequencing patch the same bytes'] })) })
    expect(await prepareBuild(refused.client, { machine: 'digitakt', release: '1.53', stock, moduleIds: ['digistring', 'euclidean'] })).toMatchObject({ ok: false, error: 'Conflicts: the firmware cannot be built' })
    const stockRefused = fakeClient({ setStock: vi.fn(async () => ({ ok: false, error: 'Not a known stock OS file.' })) })
    expect(await prepareBuild(stockRefused.client, { machine: 'digitakt', release: '1.53', stock, moduleIds: [] })).toEqual({ ok: false, error: 'Not a known stock OS file.' })
    const otherOs = fakeClient()
    expect(await prepareBuild(otherOs.client, { machine: 'digitakt', release: '1.54', stock, moduleIds: [] })).toMatchObject({ ok: false, error: 'This OS file is Digitakt mk1 1.53, not the digitakt-mk1 OS 1.54 chosen.' })
    const missing = fakeClient()
    expect(await prepareBuild(missing.client, { machine: 'digitakt', release: '1.53', stock, moduleIds: ['fx-track'] })).toMatchObject({ ok: false })
    expect(missing.raw.load).not.toHaveBeenCalled()
  })
})

// elekloader's log of a Digitakt 1.53 build with DIGISLICER, as its engine writes it (times in seconds)
const LOG: [number, string][] = [
  [0.01, 'stock: Digitakt mk1 OS 1.53 (9bdd44bb6102fb25c143cfab97bc92b7a89c463f795d3112dce89771e29bcc92)'],
  [0.01, 'mod core 2.1                 39 sites  (file sha256 f38b0c193677a060)'],
  [0.02, 'mod digislicer 2.1           26 sites, blob 81234 bytes  (file sha256 351bfb3a7c8bbbc8)'],
  [0.03, 'the mods combine: no overlaps, stock bytes as expected, code sites whole instructions'],
  [0.03, 'linked core 2.1, digislicer 2.1: RAM 0x47be0000-0x47bf4a70 (12345 bytes spare), .fast to 0x8000f700 (2304 spare), blob 81234 bytes'],
  [0.21, 'packed the main OS: 2477028 -> 1085494 bytes (0.2 s)'],
  [0.40, 'verified: sections 2, 4, 5, 8, byte for byte; the main OS depacks to the patched image in place (min gap 697433 bytes); flash ends 0x1b2510 (1891056 bytes spare)'],
]

describe('the build log', () => {
  it('follows the Octatrack page\'s three steps through the engine\'s lines', () => {
    const steps: string[] = []
    let step = buildStep(LOG[0][1])
    for (const [, line] of LOG) { step = buildStep(line, step); steps.push(step) }
    expect(steps).toEqual(['composing', 'composing', 'composing', 'composing', 'packing', 'verifying', 'verifying'])
  })
  it('saves what was built, by which builder, and every line with its time, without the stock file\'s name', () => {
    const result = { ok: true as const, files: [{ name: 'custom-2.0a-digislicer.syx', path: '/work/out/custom-2.0a-digislicer.syx', bytes: 1520000, sha256: '01be49ea'.padEnd(64, '0'), data: new ArrayBuffer(0) }], sha256: '01be49ea'.padEnd(64, '0'), bytes: 1520000, version: '2.0a', mods: ['core 2.1', 'digislicer 2.1'], recovery: '', device: 'Digitakt mk1', os: '1.53', seconds: 0.4, log: LOG }
    const text = buildLogText({ device: 'Digitakt mk1', release: '1.53', version: '2.0a', enabled: ['/work/core/core-2.1.elemod', '/work/mods/digislicer-2.1.elemod'], result })
    const lines = text.split('\n')
    expect(lines[0]).toBe('Modwerk build log: Digitakt mk1, OS 1.53')
    expect(lines[1]).toContain('Modwerk builder ' + BUILDER_SOURCE.version + ' (protocol ' + BUILDER_SOURCE.protocol)
    expect(lines[1]).toContain('catalog ' + BUILDER_SOURCE.catalogRevision)
    expect(text).toContain('Mods: core 2.1, digislicer 2.1\n')
    expect(text).toContain('Result: built and verified in 0.40 s\n')
    expect(text).toContain('  custom-2.0a-digislicer.syx  1520000 bytes  sha256 01be49ea')
    expect(text).toContain('\n   0.21 s  packed the main OS: 2477028 -> 1085494 bytes (0.2 s)\n')
    expect(text.trimEnd().split('\n').slice(-LOG.length)).toHaveLength(LOG.length)
    expect(text).not.toContain('Digitakt_OS')
  })
  it('keeps the log of a build that failed, with its error and the files that were ticked', () => {
    const text = buildLogText({ device: 'Digitone mk1', release: '1.43', version: '2.0a', enabled: ['/work/core/core-dn1-2.0a.elemod', '/work/mods/digihealth-1.1.elemod'], result: { ok: false, error: 'the output failed verification: section 3', log: LOG.slice(0, 2) } })
    expect(text).toContain('Mods: core-dn1-2.0a.elemod, digihealth-1.1.elemod\n')
    expect(text).toContain('Result: failed: the output failed verification: section 3\n')
    expect(text.trimEnd().split('\n').at(-1)).toBe('   0.01 s  mod core 2.1                 39 sites  (file sha256 f38b0c193677a060)')
  })
})
