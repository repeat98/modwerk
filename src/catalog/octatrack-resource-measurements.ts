import type { ModuleDocument } from './module-contract'
import activeLoadEvidence from '../../docs/verification/2026-11-21-octatrack-active-load.json'
import stackedCpuEvidence from '../../docs/verification/2026-11-21-octatrack-stacked-cpu-limits.json'
import packageManifest from '../engine/assets/octatrack-module-packages.json'
import frameCosts from '../../sdk/machines/octatrack/frame-costs.json'

type AllocationReading = { modulePoolBytes: number; dspProgramWordsT1to4: number; dspProgramWordsT5to8: number }
type LoadReading = {
  frame: number; cpu: number; skipped: number; dsp1to4: number; dsp5to8: number; dsp1to4Peak?: number; dsp5to8Peak?: number
  allocation?: Partial<AllocationReading>
}
type Adds = { frame: number; cpu: number; dsp1to4: number; dsp5to8: number }
/** The priced package's DSP memory (scripts/module-dsp-memory.mjs): null for a package without DSP code. */
export type DspMemory = { codeWords: number; claimWords: number; stateWords: number; bufferWords: number; slots: number; cores: number; instances: number; low: number; high: number }
type InUseWorkload = { kind: 'host' | 'keys' | 'same'; name: string }
type DevicePriceRecord = {
  module?: string
  version?: string
  base?: string
  scene?: string
  measuredAt?: string
  result?: {
    id?: string
    version?: string
    releaseSourceVersion?: string
    releaseSourceCommit?: string
    packageSha256?: string
    rolledBack?: boolean
    refused?: string
    restore?: string
    inUseError?: string
    notPlayed?: string
    inUseOn?: string
    inUseWorkload?: InUseWorkload
    atRestAdds?: Adds
    inUseAdds?: Adds
    dspMemory?: DspMemory | null
    before?: LoadReading
    atRest?: LoadReading
    inUse?: LoadReading
    repetitions?: { before?: LoadReading; inUse?: LoadReading }[]
  }
}
type ActivePhase = { frame: number; frames: number; skipped: number; dsp1to4: number; dsp5to8: number }
type ActiveWorkload = {
  name: string
  core?: string
  cpuGauge?: boolean
  readings: { before: ActivePhase; after: ActivePhase }[]
}
type ActiveRecord = {
  module: string
  version: string
  releasePackageSha256: string
  reboundReleasePackageSha256?: string
  packageSha256: string
  scene: string
  restoration: { liveInventoryRestored: boolean }
  workloads: ActiveWorkload[]
}

const records = import.meta.glob<DevicePriceRecord>(
  '../../sdk/octatrack/modules/*/evidence/cpu-price.json',
  { eager: true, import: 'default' },
)
type FrameCostRecord = { module?: string; version?: string; base?: string; scene?: string; first?: number; each?: number; rest?: number; points?: number[]; dspMemory?: DspMemory | null }
const frameCostRecords = import.meta.glob<FrameCostRecord>(
  '../../sdk/octatrack/modules/*/evidence/frame-cost.json',
  { eager: true, import: 'default' },
)
const activeLoadReadings = new Map<string, ActiveRecord>(activeLoadEvidence.measurements.map(record => [record.module, record]))
const stackedCpuReadings = new Map(stackedCpuEvidence.measurements.map(record => [record.module, record]))
const resourcePackage = (id: string) => id === 'usb-audio-out-tracks-main-cue' ? packageManifest.usbAudio.configurable
  : packageManifest.packages.find(pkg => pkg.id === id)

const evidencePath = (id: string) => 'sdk/octatrack/modules/' + id + '/evidence/cpu-price.json'
const recordedPrice = (id: string) => records['../../' + evidencePath(id)]
const versionNote = (document: ModuleDocument, version: string | undefined) => !version || version === document.version ? '' : ' · v' + version.replace(/-experimental$/, '')
const tenth = (value: number) => Math.round(value * 10) / 10
const adds = (before: LoadReading, after: LoadReading): Adds => ({ frame: tenth(after.frame - before.frame), cpu: tenth(after.cpu - before.cpu),
  dsp1to4: tenth(after.dsp1to4 - before.dsp1to4), dsp5to8: tenth(after.dsp5to8 - before.dsp5to8) })

export type PriceReading = {
  before: LoadReading; atRest: LoadReading; inUse?: LoadReading; atRestAdds: Adds; inUseAdds?: Adds; inUseOn?: string
  workload?: InUseWorkload; dspMemory?: DspMemory | null; conditions: string; source: string
  /** ' · v0.1.6' when the run was of an earlier version than the one listed; '' when it is this version's own. */
  of: string
}

/** The module's last clean pricing run (npm run device:price -- --write: evidence/cpu-price.json), whichever version it was
 *  of: the gauges keep showing it, and say which version, until the next release is priced (owner, 3 December 2026). */
export function readPricingRun(document: ModuleDocument, record: DevicePriceRecord | undefined): PriceReading | undefined {
  const result = record?.result
  if (!record || !result || record.module !== document.id || result.id !== document.id || result.rolledBack !== true
    || result.refused || result.restore || result.inUseError || result.notPlayed || !result.before || !result.atRest) return
  const inUse = result.inUse && result.inUse.skipped === result.before.skipped ? result.inUse : undefined
  return {
    before: result.before, atRest: result.atRest, inUse, inUseOn: inUse ? result.inUseOn : undefined, workload: result.inUseWorkload,
    atRestAdds: result.atRestAdds ?? adds(result.before, result.atRest), inUseAdds: inUse ? result.inUseAdds ?? adds(result.before, inUse) : undefined,
    dspMemory: result.dspMemory,
    conditions: [record.scene, record.base && 'base ' + record.base, record.measuredAt && 'measured ' + record.measuredAt.slice(0, 10)].filter(Boolean).join('; ') + '.',
    source: evidencePath(document.id), of: versionNote(document, record.version),
  }
}
export const pricingRun = (document: ModuleDocument) => readPricingRun(document, recordedPrice(document.id))
/** A machine's curve record (evidence/frame-cost.json) carries the DSP memory of the package it measured. */
export function curveMemory(document: ModuleDocument) {
  const source = 'sdk/octatrack/modules/' + document.id + '/evidence/frame-cost.json', record = frameCostRecords['../../' + source]
  if (record?.module !== document.id || record.dspMemory === undefined) return
  return { dspMemory: record.dspMemory, source, of: versionNote(document, record.version) }
}
const activeEvidencePath = 'docs/verification/2026-11-21-octatrack-active-load.json'

function currentActiveLoad(document: ModuleDocument) {
  const record = activeLoadReadings.get(document.id)
  const entry = resourcePackage(document.id)
  if (record?.version !== document.version || entry?.version !== document.version
    || !/^[a-f0-9]{64}$/.test(record.packageSha256) || !record.restoration.liveInventoryRestored) return
  if (record.releasePackageSha256 === entry.sha256) return record
  if (record.reboundReleasePackageSha256 === entry.sha256) {
    return { ...record, scene: record.scene + ' Measured on development base ' + activeLoadEvidence.developmentBase.slice(0, 8)
      + '. Only the controller addresses changed in this release package.' }
  }
}

function pairedLoad(workload: ActiveWorkload, metric: 'frame' | 'dsp1to4' | 'dsp5to8') {
  const pairs = workload.readings
  if (pairs.length < 2 || pairs.some(({ before, after }) => before.skipped !== after.skipped || before.frames <= 0 || after.frames <= 0)) return
  const starts = pairs.map(pair => pair.before[metric])
  const ends = pairs.map(pair => pair.after[metric])
  const changes = ends.map((value, index) => value - starts[index])
  if (![...starts, ...ends].every(value => Number.isFinite(value) && value >= 0 && value <= 100)
    || Math.max(...changes) - Math.min(...changes) > 1) return
  const mean = (values: number[]) => Math.round(values.reduce((sum, value) => sum + Math.round(value * 100), 0) / (10 * values.length)) / 10
  return { before: mean(starts), after: mean(ends), delta: mean(changes) }
}

export function measuredActiveCpu(document: ModuleDocument) {
  const active = currentActiveLoad(document)
  const workload = active?.workloads.find(workload => workload.cpuGauge)
  if (active && workload) {
    const load = pairedLoad(workload, 'frame')
    if (load) return { ...load, workload: workload.name, scene: active.scene, source: activeEvidencePath }
  }
  // The exact release ran beside the same drum break on FLEX on an MKII.
  if (document.id === 'amiga' && document.version === '0.3.0-experimental'
    && resourcePackage(document.id)?.sha256 === 'acae3fef97f85a941c3215e1065353c94967ff44bb9528c22135c611a8edc32e') {
    return {
      before: 29.1, after: 36.5, delta: 7.4, workload: 'one Amiga track at its defaults',
      scene: 'Octatrack MKII, development base 1e66b504, nine seconds per reading. T1 played a FLEX drum break at 121 BPM in both cases.',
      source: 'sdk/octatrack/modules/amiga/TESTING.md',
    }
  }
}

/** What the base charges a pick of the module, from its last curve whichever version it was read on, and which version
 *  (the gauges keep it until the next release is measured; module cautions use measuredFrameCost, this version's only). */
export function pricedFrameCost(document: ModuleDocument) {
  const cost = (frameCosts.costs as Record<string, { first?: number; each?: number; measured?: string }>)[document.id]
  const { first, each, measured = '' } = cost ?? {}
  if (typeof first !== 'number' || typeof each !== 'number' || !(first >= each && each >= 0 && first <= 100)) return
  const record = 'sdk/octatrack/modules/' + document.id + '/evidence/frame-cost.json'
  const own = frameCostRecords['../../' + record]
  if (own && own.module !== document.id) return
  const version = own?.version ?? /\b(\d+\.\d+\.\d+(?:-[a-z]+)?)\b/.exec(measured.slice(measured.indexOf(document.id)))?.[1]
  const based = !own && (resourcePackage(document.id) as { requiredBase?: unknown } | undefined)?.requiredBase
  return { first, each, measured, source: own ? record : 'sdk/machines/octatrack/frame-costs-base.json', of: based ? '' : versionNote(document, version) }
}

/** What the base charges a pick of the module (frame-costs.json, generated from its instance curve: `first` for its first
 * track or slot on a Part, `each` for every further one), the figure a musician pays, whatever its first reading was
 * (owner, 26 November 2026). Only when it was read on this version: the module's own curve record, or the base's entry
 * naming the version (a base-bound module's is the base's, whatever its version). */
export function measuredFrameCost(document: ModuleDocument) {
  const cost = (frameCosts.costs as Record<string, { first?: number; each?: number; measured?: string }>)[document.id]
  const { first, each, measured = '' } = cost ?? {}
  if (typeof first !== 'number' || typeof each !== 'number' || !(first >= each && each >= 0 && first <= 100)) return
  const record = 'sdk/octatrack/modules/' + document.id + '/evidence/frame-cost.json'
  const own = frameCostRecords['../../' + record]
  if (own ? own.module !== document.id || own.version !== document.version
    : !measured.includes(document.id + ' ' + document.version) && !(resourcePackage(document.id) as { requiredBase?: unknown } | undefined)?.requiredBase) return
  return { first, each, measured, source: own ? record : 'sdk/machines/octatrack/frame-costs-base.json' }
}

export function measuredStackedCpuLimit(document: ModuleDocument) {
  const record = stackedCpuReadings.get(document.id)
  const entry = resourcePackage(document.id)
  if (record?.version === document.version && entry?.version === document.version && record.releasePackageSha256 === entry.sha256
    && ((record.skippedRenders ?? 0) > 0 || (record.cpuFullOnInstance ?? 0) > 1)) return record
}

