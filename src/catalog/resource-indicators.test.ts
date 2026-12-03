import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { MODULE_DOCUMENTS } from './documents'
import { parseModuleDocument, parseModuleResourceImpact } from './module-contract'
import { moduleResourceIndicators, moduleResourceIndicatorsFor } from './resource-indicators'
import { readPricingRun } from './octatrack-resource-measurements'
// @ts-expect-error a plain JavaScript module of the scripts
import { dspMemory } from '../../scripts/module-dsp-memory.mjs'
import { parseRetainedResourceImpacts, requireModuleResourceImpact } from './resource-impact'
import { resourceImpactFixture } from './test-fixtures/resource-impact'
import example from '../../public/module-repository.example.json'
import baseline from '../../sdk/approvals/module-qualification-baseline.json'
import retained from '../../sdk/module-resource-estimates.json'
import waivers from '../../sdk/approvals/module-release-waivers.json'
import synthApproval from '../../sdk/approvals/synth-build-approval.json'
import muteApproval from '../../sdk/approvals/mute-modes-build-approval.json'
import recorderApproval from '../../sdk/approvals/recorder-loop-fix-build-approval.json'
import airChorusApproval from '../../sdk/approvals/airwindows-chorus-build-approval.json'
import poly8Approval from '../../sdk/approvals/poly8-build-approval.json'
import everbApproval from '../../sdk/approvals/everb-build-approval.json'
import playmodesApproval from '../../sdk/approvals/playmodes-build-approval.json'
import amigaApproval from '../../sdk/approvals/amiga-build-approval.json'
import tempSaveApproval from '../../sdk/approvals/temp-save-build-approval.json'
import kitsApproval from '../../sdk/approvals/kits-build-approval.json'
import grainApproval from '../../sdk/approvals/grain-build-approval.json'
import syntizApproval from '../../sdk/approvals/syntiz-build-approval.json'
import ungemachApproval from '../../sdk/approvals/ungemach-build-approval.json'
import sdkCatalog from '../../sdk/catalog.json'

const draft = () => parseModuleDocument(example)
const rated = () => parseModuleDocument({ ...example, resources: { ...example.resources, impact: resourceImpactFixture() } })

describe('module resource gauges', () => {
  const byId = (id: string) => MODULE_DOCUMENTS.find(document => document.id === id)!

  it('reads every gauge from the pricing run and never shows an estimate tier', () => {
    expect(MODULE_DOCUMENTS).toHaveLength(sdkCatalog.modules.length)
    const exempt = new Set([...baseline.modules, ...waivers.modules, synthApproval, muteApproval, recorderApproval, airChorusApproval, poly8Approval, everbApproval, playmodesApproval, amigaApproval, tempSaveApproval, kitsApproval, grainApproval, syntizApproval, ungemachApproval].map(module => module.id))
    for (const document of MODULE_DOCUMENTS) {
      const indicators = moduleResourceIndicators(document)
      expect(indicators.map(indicator => indicator.id)).toEqual(['cpu', 'dsp', 'memory'])
      for (const indicator of indicators) {
        expect(['Minimal', 'Low', 'Moderate', 'High'], document.id).not.toContain(indicator.value)
        expect(indicator.status, document.id).not.toBe('Estimated')
        expect(indicator.description.length, document.id).toBeGreaterThan(20)
        if (indicator.score === null) { expect(indicator.fill).toBe(0); continue }
        expect(indicator.maximum).toBe(100)
        expect(indicator.from ?? 0).toBeGreaterThanOrEqual(0)
        expect(indicator.fill).toBeGreaterThanOrEqual(indicator.from ?? 0)
        expect(indicator.fill).toBeLessThanOrEqual(100)
      }
      if (!document.tests.qualification) expect(exempt, document.id + ' needs tests.qualification').toContain(document.id)
    }
  })

  it('shows USB Audio from its run: next to nothing at rest, and says it was not read streaming', () => {
    const [cpu] = moduleResourceIndicators(byId('usb-audio-out-tracks-main-cue'))
    expect(cpu).toMatchObject({ value: '0.1%', status: 'Measured · at rest only', score: 0.1, from: 0.1, fill: 0.1, source: 'sdk/octatrack/modules/usb-audio-out-tracks-main-cue/evidence/cpu-price.json' })
    expect(cpu.description).toContain('not what it costs while it works')
  })

  it('draws an effect from rest to in use on the core of its slot', () => {
    const [cpu, dsp] = moduleResourceIndicators(byId('euclid'))
    expect(cpu).toMatchObject({ value: '2.5–7.2%', status: 'Measured · rest → in use', from: 2.5, fill: 7.2, score: 7.2 })
    expect(cpu.valueText).toBe('2.5% of an audio frame at rest, 7.2% in use with T1 FX2')
    expect(dsp).toMatchObject({ status: 'Measured · T1–4 rest → in use' })
    expect(dsp.value).toMatch(/^[\d.]+(–[\d.]+)? pp$/)
  })

  it('shows the priced package\'s DSP memory in use, and no DSP load for a package without DSP code', () => {
    const document = byId('euclid'), real = JSON.parse(readFileSync('sdk/octatrack/modules/euclid/evidence/cpu-price.json', 'utf8'))
    const memory = dspMemory(readFileSync('public/octatrack-modules/euclid/0.1.5-experimental.mwrm'))
    const run = (dspMemory: unknown, result = {}) => readPricingRun(document, { ...real, result: { ...real.result, dspMemory, ...result } })!
    expect(run(memory).dspMemory).toEqual(memory)
    const [, , euclidMemory] = moduleResourceIndicatorsFor(document, run(memory))
    expect(euclidMemory).toMatchObject({ value: '1.4 kB', status: 'Package · rest → in use', score: null })
    expect(euclidMemory.description).toContain('396 words of code')
    expect(euclidMemory.description).toContain('every slot it can take (16), 1,816 words')
    const [, noDsp, noMemory] = moduleResourceIndicatorsFor(document, run(null))
    expect(noDsp).toMatchObject({ value: '0 pp', status: 'Measured · T1–4 rest → in use', from: 0, fill: 0 })
    expect(noMemory).toMatchObject({ value: '0 kB', status: 'Package · rest → in use' })
  })

  it('reads every module the same way: a machine by its own run, not by what the base books', () => {
    // Synth has only an admission curve, no pricing run: its gauges say so.
    for (const gauge of moduleResourceIndicators(byId('synth'))) expect(gauge.status).toBe('Not in the run')
    // Play Modes is a machine with a run read at rest: the same status as any other module's.
    expect(moduleResourceIndicators(byId('playmodes'))[0].status).toMatch(/^Measured · (at rest only|rest = in use|rest → in use)$/)
    // No manifest figure stands in for a missing run.
    expect(moduleResourceIndicators(byId('repitch'))[0].status).toBe('Not in the run')
  })

  it('reads a machine from its curve run as it reads any other run', () => {
    const document = byId('synth'), at = (frame: number, dsp1to4: number) => ({ frame, cpu: 50, skipped: 0, dsp1to4, dsp5to8: 31 })
    const curve = { module: 'synth', version: document.version, base: 'twin', scene: 'A01', result: { id: 'synth', version: document.version, rolledBack: true,
      before: at(30, 20), atRest: at(30, 20), inUse: at(48.5, 21), inUseOn: 'T1 playing it', dspMemory: null } }
    const [cpu, dsp] = moduleResourceIndicatorsFor(document, readPricingRun(document, curve, 'sdk/octatrack/modules/synth/evidence/frame-cost.json'))
    expect(cpu).toMatchObject({ value: '0–18.5%', status: 'Measured · rest → in use', source: 'sdk/octatrack/modules/synth/evidence/frame-cost.json' })
    expect(dsp).toMatchObject({ value: '0 pp', status: 'Measured · T1–4 rest → in use' })
  })

  it('prices a version only by its own run', () => {
    const later = { ...byId('euclid'), version: '9.9.9-experimental' }
    const [cpu, dsp, memory] = moduleResourceIndicators(later)
    for (const gauge of [cpu, dsp, memory]) expect(gauge.status).toBe('Not in the run')
    expect(cpu.description).toContain('The last run was of v0.1.5')
    expect(moduleResourceIndicators(byId('tapeecho'))[0].status).toBe('Not in the run')
  })

  it('says what the run did not read instead of estimating it', () => {
    const document = rated()
    const [cpu, dsp, memory] = moduleResourceIndicators(document)
    for (const gauge of [cpu, dsp, memory]) expect(gauge).toMatchObject({ value: '–', status: 'Not in the run', score: null, fill: 0 })
    const record = { module: document.id, version: document.version, base: 'twin', scene: 'C04', result: {
      id: document.id, version: document.version, rolledBack: true,
      before: { frame: 30, cpu: 50, skipped: 0, dsp1to4: 30, dsp5to8: 31 }, atRest: { frame: 30.1, cpu: 50, skipped: 0, dsp1to4: 30, dsp5to8: 31 },
      inUse: { frame: 31, cpu: 51, skipped: 0, dsp1to4: 30, dsp5to8: 42, dsp5to8Peak: 44 }, inUseOn: 'T5 FX2',
    } }
    const run = readPricingRun(document, record)!
    expect(run).toMatchObject({ atRestAdds: { frame: 0.1 }, inUseAdds: { frame: 1, dsp5to8: 11 } })
    expect(run.dspMemory).toBeUndefined()
    expect(readPricingRun(document, { ...record, result: { ...record.result, inUseError: 'pick failed' } })).toBeUndefined()
    expect(readPricingRun(document, { ...record, result: { ...record.result, inUse: { ...record.result.inUse, skipped: 1 } } })?.inUse).toBeUndefined()
  })

  it('carries the DSP memory of the exact package each run priced', () => {
    for (const document of MODULE_DOCUMENTS) {
      const path = 'sdk/octatrack/modules/' + document.id + '/evidence/cpu-price.json'
      if (!existsSync(path)) continue
      const record = JSON.parse(readFileSync(path, 'utf8'))
      if (!record?.result || !('dspMemory' in record.result)) continue
      const sha = record.result.packageSha256, dir = 'public/octatrack-modules/' + document.id + '/'
      const file = sha ? readdirSync(dir).map(name => dir + name).find(path => createHash('sha256').update(readFileSync(path)).digest('hex') === sha)
        : dir + record.result.version + '.mwrm'
      expect(file, document.id).toBeTruthy()
      expect(record.result.dspMemory, document.id).toEqual(dspMemory(readFileSync(file!)))
    }
  })

  it('keeps drafts parseable but blocks releases and gauge rendering without ratings', () => {
    expect(draft().resources.impact).toBeUndefined()
    expect(() => requireModuleResourceImpact(draft())).toThrow('release requires populated CPU, DSP core and memory gauges')
    expect(moduleResourceIndicators(draft())[0].status).toBe('Not in the run')
    for (const key of ['cpu', 'dsp', 'memory', 'conditions']) {
      const impact = { ...resourceImpactFixture() } as Record<string, unknown>
      delete impact[key]
      expect(() => parseModuleResourceImpact(impact)).toThrow('required field')
    }
  })

  it('rejects placeholders, unknown fields and estimates without rationale or local provenance', () => {
    for (const change of [{ level: null }, { level: 'unknown' }, { level: 50 }, { basis: 'hardware-percentage' }, { rationale: '' }, { source: '../README.md' }, { source: 'firmware.bin' }, { extra: true }]) {
      const impact = resourceImpactFixture()
      expect(() => parseModuleResourceImpact({ ...impact, cpu: { ...impact.cpu, ...change } })).toThrow()
    }
    expect(() => parseModuleResourceImpact({ ...resourceImpactFixture(), conditions: '' })).toThrow()
    expect(() => parseModuleResourceImpact({ ...resourceImpactFixture(), budget: 100 })).toThrow('unknown field')
  })

  it('limits companion estimates to exact versions and hashes in the existing frozen baseline', () => {
    const records = parseRetainedResourceImpacts(retained, baseline.modules)
    expect(records.size).toBe(11)
    const record = retained.modules[0]
    for (const change of [{ id: 'new-module' }, { version: '999.0.0' }, { folderSha256: 'f'.repeat(64) }, { extra: true }]) {
      expect(() => parseRetainedResourceImpacts({ ...retained, modules: [{ ...record, ...change }] }, baseline.modules)).toThrow('unchanged existing versions')
    }
    expect(() => parseRetainedResourceImpacts({ ...retained, modules: [record, record] }, baseline.modules)).toThrow('unique')
    expect(() => parseRetainedResourceImpacts({ ...retained, override: true }, baseline.modules)).toThrow('schema')
  })

  it('rejects absent or outdated companion ratings and gives current manifest ratings precedence', () => {
    const record = { id: example.id, version: example.version, folderSha256: 'a'.repeat(64), impact: resourceImpactFixture() }
    const records = parseRetainedResourceImpacts({ schemaVersion: 1, modules: [record] }, [record])
    expect(requireModuleResourceImpact(draft(), records)).toEqual(record.impact)
    const updated = draft()
    updated.version = '99.0.0'
    expect(() => requireModuleResourceImpact(updated, records)).toThrow('release requires populated')
    expect(() => requireModuleResourceImpact(draft(), new Map())).toThrow('release requires populated')
    const document = rated()
    document.resources.impact!.cpu.level = 'low'
    expect(requireModuleResourceImpact(document, records).cpu.level).toBe('low')
  })
})
