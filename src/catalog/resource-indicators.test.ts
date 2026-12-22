import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { MODULE_DOCUMENTS } from './documents'
import { parseModuleDocument, parseModuleResourceImpact } from './module-contract'
import { dspCharge, moduleResourceIndicators } from './resource-indicators'
import { chargedFrameCost, measuredInUseCpu, readDspLoad, readTrackedMemory } from './octatrack-resource-measurements'
import { parseRetainedResourceImpacts, requireModuleResourceImpact } from './resource-impact'
import { resourceImpactFixture } from './test-fixtures/resource-impact'
import example from '../../public/module-repository.example.json'
import directDspEvidence from '../../docs/verification/2026-11-21-octatrack-direct-dsp-code.json'
import poolEvidence from '../../docs/verification/2026-11-21-octatrack-module-pool-allocation.json'
import baseline from '../../sdk/approvals/module-qualification-baseline.json'
import retained from '../../sdk/module-resource-estimates.json'
import waivers from '../../sdk/approvals/module-release-waivers.json'
import sdkCatalog from '../../sdk/catalog.json'
import packageManifest from '../engine/assets/octatrack-module-packages.json'
import dspCosts from '../../sdk/machines/octatrack/dsp-costs.json'

// Every owner-approved update in sdk/approvals/, so a new approval needs no edit here.
const ownerApproved = new Set(Object.values(import.meta.glob<{ kind: string, id: string }>('../../sdk/approvals/*-build-approval.json', { eager: true, import: 'default' }))
  .filter(approval => approval.kind === 'owner-approved-update').map(approval => approval.id))

const draft = () => parseModuleDocument(example)
const rated = () => parseModuleDocument({ ...example, resources: { ...example.resources, impact: resourceImpactFixture() } })

describe('module resource gauges', () => {
  it('populates CPU, DSP and memory for every current version without inventing measurements', () => {
    expect(MODULE_DOCUMENTS).toHaveLength(sdkCatalog.modules.length)
    // Only versions under an owner exception may go without a qualification record; none is invented for them.
    const exempt = new Set([...[...baseline.modules, ...waivers.modules].map(module => module.id), ...ownerApproved])
    for (const document of MODULE_DOCUMENTS) {
      const indicators = moduleResourceIndicators(document)
      expect(indicators.map(indicator => indicator.id)).toEqual(['cpu', 'dsp', 'memory'])
      for (const indicator of indicators) {
        const price = document.resources.cpuPrice
        const booked = ['machines', 'effects'].includes(document.category) ? chargedFrameCost(document) : undefined
        if (indicator.id === 'cpu' && booked) {
          // a machine or an effect shows what admission charges (frame-costs.json), not its descriptor price or its average
          expect(indicator).toMatchObject({ value: booked.first + '%', score: booked.first, maximum: 100, fill: booked.first, source: booked.source })
          expect(indicator.valueText).toContain(booked.each + '% for each further one')
        } else if (indicator.id === 'cpu' && price) {
          const top = price.measure !== 'machine-render' && (measuredInUseCpu(document)?.points ?? 0) > price.value ? measuredInUseCpu(document)!.points : undefined
          expect(indicator).toMatchObject({
            value: price.value + (top ? '–' + top : '') + '%', score: price.value, maximum: 100, fill: price.value, fillTo: top,
            source: 'sdk/octatrack/modules/' + document.id + '/' + price.source,
          })
          expect(indicator.description).toContain(price.conditions)
          if (price.measure === 'machine-render') expect(indicator.valueText).toContain('per playing track')
        } else if (indicator.score === null) {
          expect(indicator.valueText).toBeTruthy()
          expect(indicator.fill).toBe(0)
        } else if (indicator.maximum === 100) {
          expect(indicator.valueText).toBeTruthy()
          expect(indicator.fill).toBe(indicator.score)
          expect(indicator.score).toBeGreaterThanOrEqual(0)
          expect(indicator.score).toBeLessThanOrEqual(100)
        } else {
          expect(['Minimal', 'Low', 'Moderate', 'High']).toContain(indicator.value)
          expect(indicator.fill).toBeGreaterThan(0)
          expect(indicator.status).toBe('Estimated')
        }
        expect(indicator.description.length).toBeGreaterThan(20)
      }
      if(document.id==='sidechain-compressor') expect(document.tests.hardwareStatus).toBe('reported')
      if(document.id==='tapehead') expect(document.tests.hardwareStatus).toBe('reported')
      if(!document.tests.qualification) expect(exempt, document.id + ' needs tests.qualification').toContain(document.id)
    }
  })

  it('draws ordinal load tiers without using a CPU or DSP capacity denominator', () => {
    const document = rated()
    document.resources.impact!.cpu.basis = 'measured-comparison'
    const [cpu, dsp, memory] = moduleResourceIndicators(document)
    expect(cpu).toMatchObject({ value: 'Minimal', score: 1, fill: 25, status: 'Estimated' })
    expect(dsp).toMatchObject({ value: 'High', score: 4, fill: 100, status: 'Estimated' })
    expect(memory).toMatchObject({ value: 'Moderate', score: 3, fill: 75 })
    expect(document.resources.processing.method).toBe('unmeasured')
    expect(document.resources.processing.value).toBeNull()
  })

  it('shows only the reported eleven-stem hardware peak for the card build', () => {
    const stems = MODULE_DOCUMENTS.find(document => document.id === 'stem-rec')!
    expect(moduleResourceIndicators(stems)[0]).toMatchObject({
      value: '14.6%', status: 'Reported peak · 11 stems', score: 14.6, maximum: 100, fill: 14.6,
      source: 'sdk/octatrack/modules/stem-rec/TESTING.md',
    })
    expect(moduleResourceIndicators({ ...stems, version: '0.2.0' })[0].status).toBe('Estimated')
  })

  it('uses hardware DSP readings and keeps software benchmarks in the evidence', () => {
    const lofi = MODULE_DOCUMENTS.find(document => document.id === 'lofi2')!
    const outputMatrix = MODULE_DOCUMENTS.find(document => document.id === 'output-matrix')!
    const bbd = MODULE_DOCUMENTS.find(document => document.id === 'bbd')!
    const chorus = MODULE_DOCUMENTS.find(document => document.id === 'airwindows-chorus')!
    // What the base charges (dsp-costs.json): measured, whatever the package declares.
    const price = (id: string) => dspCosts.packages.find(entry => entry.id === id)!.cycles
    const lofiPrice = price(lofi.id), bbdPrice = price(bbd.id)
    expect(dspCharge({ cycles: 400, cyclesKind: 'executed', sha256: 'another build' })).toBe(700)
    expect(dspCharge({ cycles: 400, cyclesKind: 'hardware', sha256: 'another build' })).toBe(400)
    const hookPrice = outputMatrix.tests.qualification!.cycles.find(cycle => cycle.processor === 'dsp')!
    const memory = lofi.tests.qualification!.memory
    const [, lofiDsp, lofiMemory] = moduleResourceIndicators(lofi)
    expect(lofiDsp).toMatchObject({
      value: lofiPrice + ' cycles', status: 'cycles/sample · Hardware-based', score: 20, maximum: 100, fill: 20,
      benchmark: { value: '+10.3 percentage points of DSP core load', basis: 'Measured · T1–4' },
    })
    expect(lofiMemory).toMatchObject({ value: '11.926 kB', status: 'Accounted total', score: null })
    expect(lofiMemory.description).toContain((memory.sharedBytes / 1000) + ' kB shared')
    expect(lofiMemory.description).toContain((memory.perInstanceBytes / 1000) + ' kB per instance')
    expect(moduleResourceIndicators(outputMatrix)[1]).toMatchObject({
      value: '+6.8 pp', status: 'Measured · T5–8', score: 6.8, maximum: 100, fill: 6.8,
      benchmark: { value: hookPrice.worstCase + ' cycles per sample for one instance', source: 'sdk/octatrack/modules/output-matrix/' + hookPrice.report },
    })
    expect(moduleResourceIndicators(outputMatrix)[0].benchmark?.value).toBe('13.1% of a frame added with ALL routes in MATRIX mode')
    expect(moduleResourceIndicators(bbd)[1]).toMatchObject({
      value: bbdPrice + ' cycles', status: 'cycles/sample · Hardware-based',
      benchmark: { value: '+10.8 percentage points of DSP core load', basis: 'Measured · T1–4' },
    })
    expect(moduleResourceIndicators(chorus)[1]).toMatchObject({ value: '567 cycles', benchmark: { value: '+10.8 percentage points of DSP core load', source: 'sdk/octatrack/modules/airwindows-chorus/TESTING.md' } })
    // a charge over its reading is said to be one, never called measured
    const comb = moduleResourceIndicators(MODULE_DOCUMENTS.find(document => document.id === 'tuned-comb')!)[1]
    expect(comb).toMatchObject({ value: price('tuned-comb') + ' cycles', status: 'cycles/sample · With margin' })
    expect(comb.description).toContain('Charged with a safety margin')
    expect(comb.description).not.toContain('Measured on')
    const future = { ...rated(), id: lofi.id, version: '99.0.0' }
    expect(moduleResourceIndicators(future)[1]).toMatchObject({ value: 'High', status: 'Estimated' })
  })

  it('spans a price read at rest to the CPU the module takes in use', () => {
    const usb = MODULE_DOCUMENTS.find(module => module.id === 'usb-audio-out-tracks-main-cue')!
    const [cpu] = moduleResourceIndicators(usb)
    expect(cpu).toMatchObject({ value: '0.1–6.6%', fill: 0.1, fillTo: 6.6, status: 'Measured · at rest to in use' })
    expect(measuredInUseCpu({ ...usb, version: '99.0.0' })).toBeUndefined()
  })

  it('shows a machine by what the base charges its pick, with the measured active CPU load beside it', () => {
    const analog = MODULE_DOCUMENTS.find(module => module.id === 'analog-bassdrum')!
    for (const [id, first, active] of [
      // Analog BD 0.1.8: its active load was read on an earlier version
      ['analog-bassdrum', '24.4%', ''], ['vector', '0.2%', '0.6%'],
    ]) {
      const document = MODULE_DOCUMENTS.find(module => module.id === id)!
      const [cpu] = moduleResourceIndicators(document)
      expect(cpu, id).toMatchObject({ value: first, status: 'Measured · first track' })
      if (active) expect(cpu.benchmark?.value, id).toContain(active + ' of a frame added with')
      else expect(cpu.benchmark, id).toBeUndefined()
    }
    // POLY8's booked curve was read on 0.3.4, not the published 0.3.3, and the unit is charged it all the same: shown, and said
    const [poly8] = moduleResourceIndicators(MODULE_DOCUMENTS.find(module => module.id === 'poly8')!)
    expect(poly8).toMatchObject({ value: '51%', status: 'Read on another version · first track' })
    for (const [id, first] of [['amiga', '26.6%'], ['synth', '17.4%'], ['cx-osc', '20.2%'], ['grain', '16.1%']]) {
      const [cpu, dsp] = moduleResourceIndicators(MODULE_DOCUMENTS.find(module => module.id === id)!)
      expect(cpu, id).toMatchObject({ value: first, status: 'Read on another version · first track' })
      expect(dsp.valueText, id).toMatch(id === 'amiga' ? /^[\d,]+ cycles/ : /^[\d,]+ cycles per sample per track$/)
    }
    // a voice's DSP charge: 7/4 of its engine package's price (hook_engines.py's 172 + 3)
    expect(moduleResourceIndicators(analog)[1]).toMatchObject({ value: '307 cycles', status: 'cycles/sample · Emulator' })
    // the active reading is bound to its version; a base-bound module's booked cost is the base's, whatever version it runs
    expect(moduleResourceIndicators({ ...analog, version: '99.0.0' })[0]).toMatchObject({ value: '24.4%', benchmark: undefined })
    const syntiz = MODULE_DOCUMENTS.find(module => module.id === 'syntiz')!
    expect(moduleResourceIndicators(syntiz)[0].status).toBe('Measured · first track')
    expect(moduleResourceIndicators({ ...syntiz, version: '99.0.0' })[0].status).not.toContain('first track')
  })

  it('shows an effect by what the base charges its pick, not by its average', () => {
    // Glitchbox read 0 % on average and was refused at 4.6
    for (const [id, first, average] of [['glitchbox', '4.6%', '0%'], ['echohall', '3.5%', '0%'], ['scat-johnson', '5.8%', '1.7%']]) {
      const [cpu] = moduleResourceIndicators(MODULE_DOCUMENTS.find(module => module.id === id)!)
      expect(cpu, id).toMatchObject({ value: first, benchmark: { value: average + ' of an audio frame on average' } })
      expect(cpu.status, id).toMatch(/· first slot$/)
      expect(cpu.valueText, id).toContain('for its first slot on a Part')
    }
  })

  it('binds zero direct DSP cycles to the audited packages and preserves active DSP paths', () => {
    for (const record of directDspEvidence.modules) {
      const document = MODULE_DOCUMENTS.find(module => module.id === record.module)
      if (document?.version !== record.version) continue
      expect(moduleResourceIndicators(document)[1]).toMatchObject({
        value: '0 cycles', status: 'Module code · ColdFire', score: null, source: record.source,
      })
      expect(moduleResourceIndicators({ ...document, version: '99.0.0' })[1].status).toBe('Estimated')
      if (!record.packageSha256) continue
      const entry = record.module === 'usb-audio-out-tracks-main-cue' ? packageManifest.usbAudio.configurable
        : packageManifest.packages.find(pkg => pkg.id === record.module)!
      const bytes = readFileSync('public/' + entry.path)
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(record.packageSha256)
      expect(bytes.readUInt32BE(32)).toBe(0)
    }
    for (const id of ['analog-bassdrum', 'output-matrix', 'sidechain-compressor']) {
      const document = MODULE_DOCUMENTS.find(module => module.id === id)!
      expect(moduleResourceIndicators(document)[1].value).not.toBe('0 cycles')
    }
  })

  it('uses the selected track’s core and the tracked pools from the same clean trial', () => {
    const document = rated()
    const before = { skipped: 0, dsp1to4: 30, dsp5to8: 31, allocation: {
      modulePoolBytes: 0, dspProgramWordsT1to4: 50, dspProgramWordsT5to8: 80,
    } }
    const inUse = { skipped: 0, dsp1to4: 29.9, dsp5to8: 42, allocation: {
      modulePoolBytes: 512, dspProgramWordsT1to4: 50, dspProgramWordsT5to8: 192,
    } }
    const result = { id: document.id, version: document.version, rolledBack: true, before, inUse, inUseOn: 'T5 FX2' }
    const record = { module: document.id, version: document.version, base: 'test base', scene: 'saved scratch Part', result }
    expect(readDspLoad(document, record)).toMatchObject({ before: 31, after: 42, core: 'T5–8', slot: 'T5 FX2' })
    expect(readTrackedMemory(document, record)).toMatchObject({ poolBytes: 512, dspWordsT1to4: 0, dspWordsT5to8: 112 })
    expect(readDspLoad(document, { ...record, version: '99.0.0' })).toBeUndefined()
    expect(readDspLoad(document, { ...record, result: { ...result, repetitions: [{
      before, inUse: { ...inUse, dsp5to8: 39 },
    }] } })).toBeUndefined()
    expect(readTrackedMemory(document, { ...record, result: { ...result, inUse: { ...inUse, skipped: 1 } } })).toBeUndefined()
    expect(readTrackedMemory(document, { ...record, result: { ...result, before: {
      ...before, allocation: { ...before.allocation, modulePoolBytes: 128 },
    } } })).toBeUndefined()
  })

  it.each([
    ['cc-map', '1.568 kB'],
    ['playmodes', '17.168 kB'],
    ['recorder-loop-fix', '2.208 kB'],
    ['previewvol', '0.944 kB'],
  ])('shows the hardware-verified module pool for %s at its measured version', (id, value) => {
    const document = MODULE_DOCUMENTS.find(module => module.id === id)!
    // The 21 November readings are of the then-current packages: a later version shows no measured figure until its own pool is read.
    if (poolEvidence.measurements.find(record => record.module === id)!.version !== document.version) {
      return expect(moduleResourceIndicators(document)[2].status).not.toMatch(/^Measured/)
    }
    expect(moduleResourceIndicators(document)[2]).toMatchObject({
      value, status: 'Measured · module pool', score: null,
      source: 'docs/verification/2026-11-21-octatrack-module-pool-allocation.json',
    })
    expect(moduleResourceIndicators({ ...document, version: '99.0.0' })[2].status).toBe('Estimated')
  })

  it('includes Kits’ observed sample lease with the measured module pool, on the version it was read on', () => {
    const kits = MODULE_DOCUMENTS.find(module => module.id === 'kits')!
    const memory = moduleResourceIndicators(kits)[2]
    // The 21 November reading is Kits 0.1.0's package: a later version shows no measured figure until its own pool is read.
    if (poolEvidence.measurements.find(record => record.module === 'kits')!.version !== kits.version) return expect(memory.status).not.toMatch(/^Measured/)
    expect(memory).toMatchObject({ value: '2,085.232 kB', status: 'Measured · two pools', score: null })
    expect(memory.description).toContain('51.568 kB in the module pool and 2,033.664 kB in leased sample RAM')
  })

  it('shows the incremental Sidechain DSP load against stock compression', () => {
    const sidechain = MODULE_DOCUMENTS.find(module => module.id === 'sidechain-compressor')!
    expect(moduleResourceIndicators(sidechain)[1]).toMatchObject({ value: '+1.8 pp', status: 'Measured · T5–8' })
    expect(moduleResourceIndicators(sidechain)[1].description).toContain('compared with stock COMPRESSOR')
  })

  it('keeps drafts parseable but blocks releases and gauge rendering without ratings', () => {
    expect(draft().resources.impact).toBeUndefined()
    expect(() => requireModuleResourceImpact(draft())).toThrow('release requires populated CPU, DSP core and memory gauges')
    expect(() => moduleResourceIndicators(draft())).toThrow('release requires populated')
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
