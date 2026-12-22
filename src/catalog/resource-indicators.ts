import type { ModuleDocument } from './module-contract'
import packageManifest from '../engine/assets/octatrack-module-packages.json'
import dspCosts from '../../sdk/machines/octatrack/dsp-costs.json'
import { measuredActiveCpu, measuredDspLoad, measuredInUseCpu, chargedFrameCost, measuredModulePool, measuredTrackedMemory, verifiedNoModuleDspCode } from './octatrack-resource-measurements'
import { requireModuleResourceImpact } from './resource-impact'

const packagesById = new Map(packageManifest.packages.map(entry => [entry.id, entry]))
const measuredDsp = new Map(dspCosts.packages.map(entry => [entry.sha256, entry]))
/** A DSP machine's price a voice (its engine package's header, hook_engines.py), always the emulator's count. */
const voicePrices = new Map(Object.values(import.meta.glob<{ moduleId: string; perVoice: number; perCoreWhileEnabled: number; kind: string }>(
  '../../sdk/machines/octatrack/module-adapters/*_dsp_price.json', { eager: true, import: 'default' })).map(entry => [entry.moduleId, entry]))
const packageDspEvidence = {
  hardware: { basis: 'Hardware-based', description: 'The release package’s own hardware timing.' },
  executed: { basis: 'Emulator', description: '7/4 of the instructions the emulator executed, until the package is measured on a unit.' },
  modeled: { basis: 'Modeled', description: '7/4 of a static cycle model’s figure, until the package is measured on a unit.' },
} as const
/** What each DSP has for effects and machine voices: the ceiling's share of a sample less stock's own work (build_core.py, dsp_allowance). */
const dspRoom = (own: number) => dspCosts.frame * dspCosts.ceiling / 100 - own
/** What the base charges a released package's effect (dsp.c, chip_cycles): its measured cycles, else its own declaration. */
export const dspCharge = (entry: { cycles: number; cyclesKind: string; sha256: string }) =>
  measuredDsp.get(entry.sha256)?.cycles ?? (entry.cyclesKind === 'hardware' ? entry.cycles : Math.floor((entry.cycles * 7 + 3) / 4))
const qualificationDspBasis = { hardware: 'Measured', emulator: 'Emulator', static: 'Modeled' } as const
const count = (value: number) => value.toLocaleString('en-US')
const kilobytes = (bytes: number) => (bytes / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 })

const share = (charge: number, own: number) => Math.round(100 * charge / dspRoom(own))
/** The dial: the charge's share of the room on T1–T4. */
const chargeDial = (charge: number) => {
  const score = share(charge, dspCosts.ownWork.tracks1to4)
  return { score, maximum: 100, fill: score, ariaLabel: 'DSP charge', charged: true }
}
const shares = (charge: number) =>
  `${share(charge, dspCosts.ownWork.tracks1to4)}% of the room T1–T4’s DSP has for effects, ${share(charge, dspCosts.ownWork.tracks5to8)}% of T5–T8’s.`

function dspIndicator(document: ModuleDocument) {
  const entry = packagesById.get(document.id)
  const voice = entry?.version === document.version ? voicePrices.get(document.id) : undefined
  if (voice) {
    const executed = voice.perVoice + voice.perCoreWhileEnabled
    const charge = dspCharge({ cycles: executed, cyclesKind: voice.kind.replace('-instructions', ''), sha256: '' }), value = count(charge)
    return {
      value, ...chargeDial(charge), status: 'cycles/sample · Emulator', hardware: false,
      valueText: value + ' cycles per sample per track',
      description: `7/4 of the ${executed} instructions the emulator executed. What the base charges each track that plays it: ` + shares(charge),
      source: 'sdk/machines/octatrack/module-adapters', sourceInModwerk: true,
    }
  }
  if (entry?.version === document.version && 'cycles' in entry && typeof entry.cycles === 'number' && 'cyclesKind' in entry) {
    const evidence = packageDspEvidence[entry.cyclesKind as keyof typeof packageDspEvidence]
    if (evidence) {
      // The charge is the reading itself, or more than it where the reading missed the dearest case (its `why`), as MODULE COST's ~.
      const row = measuredDsp.get(entry.sha256), measured = row !== undefined && row.cycles - row.read < 1
      const charge = dspCharge(entry), value = count(charge)
      return {
        value, ...chargeDial(charge), status: 'cycles/sample · ' + (measured ? 'Hardware-based' : row ? 'With margin' : evidence.basis),
        hardware: row !== undefined || entry.cyclesKind === 'hardware',
        valueText: value + ' cycles per sample per instance',
        description: (measured ? 'Measured on an Octatrack MKII at its dearest settings.'
          : row ? 'Charged with a safety margin: an Octatrack MKII read ' + count(Math.ceil(row.read)) + ', and that reading may have missed its dearest case.' : evidence.description) +
          ' What the base charges each instance: ' + shares(charge),
        source: 'src/engine/assets/octatrack-module-packages.json',
        sourceInModwerk: true,
      }
    }
  }
  const cycle = document.tests.qualification?.cycles.find(record => record.processor === 'dsp')
  if (!cycle) return
  const value = count(cycle.worstCase)
  const basis = qualificationDspBasis[cycle.method]
  return {
    value, score: null, fill: 0, status: cycle.unit + ' · ' + basis, charged: false, hardware: cycle.method === 'hardware',
    valueText: value + ' ' + cycle.unit.replace('/', ' per ') + ' for one instance',
    description: 'Worst-case DSP count for one instance in the qualification record. ' + cycle.conditions.maxLoad,
    source: 'sdk/octatrack/modules/' + document.id + '/' + cycle.report,
    sourceInModwerk: true,
  }
}

export function moduleResourceIndicators(document: ModuleDocument) {
  const impact = requireModuleResourceImpact(document)
  const price = document.resources.cpuPrice
  const activeCpu = measuredActiveCpu(document)
  const inUse = measuredInUseCpu(document)
  const dsp = dspIndicator(document)
  const dspLoad = measuredDspLoad(document)
  const memory = document.tests.qualification?.memory
  const tracked = memory ? undefined : measuredTrackedMemory(document)
  // The card build reports an observed interrupt peak for eleven stems, with the full configuration still estimated.
  const stemPeak = document.id === 'stem-rec' && document.version === '0.1.0-experimental'
    ? document.tests.qualification?.cycles.find(record => record.processor === 'coldfire' && record.method === 'hardware' && record.unit === 'cycles/block')
    : undefined
  const levels = { minimal: { score: 1, label: 'Minimal' }, low: { score: 2, label: 'Low' }, moderate: { score: 3, label: 'Moderate' }, high: { score: 4, label: 'High' } }
  // A machine or an effect shows what the base charges its pick, the figure admission refuses by (owner, 26 November 2026:
  // the card's descriptor price, FM Synth's 4 % a playing track, was not what a track of it costs a Part; Glitchbox read
  // 0 % on average and is refused at 4.6). An effect's average on the frame is the benchmark beside it.
  const machine = document.category === 'machines'
  const booked = machine || document.category === 'effects' ? chargedFrameCost(document) : undefined
  return (['cpu', 'dsp', 'memory'] as const).map(id => {
    if (id === 'cpu' && booked) {
      const value = booked.first + '%', first = machine ? 'first track' : 'first slot'
      return {
        id, label: 'CPU', ariaLabel: 'CPU cost', value, score: booked.first, maximum: 100, fill: booked.first,
        status: (booked.carried ? 'Read on another version · ' : 'Measured · ') + first,
        valueText: value + ' of an audio frame for its ' + first + ' on a Part and ' + booked.each + '% for each further one: what the base charges when you pick it',
        description: 'The longest audio frame\'s rise with one, two and more ' + (machine ? 'tracks' : 'slots') + ' of it on a medium pattern, measured on hardware: ' + booked.measured,
        source: booked.source,
        sourceInModwerk: true,
        benchmark: activeCpu ? {
          value: activeCpu.delta + '% of a frame added with ' + activeCpu.workload,
          basis: 'Active hardware measurement', source: activeCpu.source,
        } : !machine && price ? {
          value: price.value + '% of an audio frame on average', basis: 'Measured · ' + price.date,
          source: 'sdk/octatrack/modules/' + document.id + '/' + price.source,
        } : undefined,
      }
    }
    if (id === 'cpu' && price) {
      const perTrack = price.measure === 'machine-render'
      // A price is read at rest; the gauge spans it to what the module takes at work when that was measured higher.
      const top = !perTrack && inUse && inUse.points > price.value ? inUse.points : undefined
      const value = price.value + (top ? '–' + top : '') + '%'
      return {
        id, label: 'CPU', ariaLabel: 'CPU price', value, score: price.value, maximum: 100, fill: price.value, fillTo: top,
        status: perTrack ? 'Frame budget · per track' : top ? 'Measured · at rest to in use' : 'Measured · of frame',
        valueText: perTrack
          ? value + ' of an audio frame per playing track, budget based on hardware measurements'
          : top ? price.value + '% of an audio frame at rest, up to ' + top + ' points of the CPU meter in use, measured on hardware'
            : value + ' of an audio frame, measured on hardware',
        description: (perTrack ? 'The base budgets this share for one playing track.' : 'Added frame-interrupt time in the test.')
          + ' Measured on ' + price.date + '. ' + price.conditions
          + (top && inUse ? ' In use it took ' + top + ' points of the CPU meter: ' + inUse.method : ''),
        source: 'sdk/octatrack/modules/' + document.id + '/' + price.source,
        sourceInModwerk: true,
        benchmark: activeCpu ? {
          value: activeCpu.delta + '% of a frame added with ' + activeCpu.workload,
          basis: 'Active hardware measurement', source: activeCpu.source,
        } : undefined,
      }
    }
    if (id === 'cpu' && stemPeak?.budget) {
      const percent = Number((100 * stemPeak.worstCase / stemPeak.budget).toFixed(1))
      const value = percent + '%'
      return {
        id, label: 'CPU', ariaLabel: 'Reported peak CPU load', value, score: percent, maximum: 100, fill: percent,
        status: 'Reported peak · 11 stems',
        valueText: value + ' peak share of an audio block while recording eleven stems',
        description: 'Yves Rosius reported a peak of ' + count(stemPeak.worstCase) + ' of ' + count(stemPeak.budget)
          + ' cycles per audio block in two eleven-stem, 24-bit takes on an Octatrack MKII. The fourteen-stem measurement is pending. '
          + 'The relative CPU tier is ' + levels[impact.cpu.level].label + ' (estimated).',
        source: 'sdk/octatrack/modules/stem-rec/' + stemPeak.report, sourceInModwerk: true,
      }
    }
    if (id === 'cpu' && activeCpu) {
      const value = activeCpu.delta + '%'
      const change = Math.abs(activeCpu.delta)
      return {
        id, label: 'CPU', ariaLabel: 'Measured CPU load', value, score: change, maximum: 100, fill: change,
        status: 'Measured · in use', valueText: value + ' of an audio frame added in the test',
        description: 'Frame-interrupt load went from ' + activeCpu.before + '% to ' + activeCpu.after + '% with '
          + activeCpu.workload + '. ' + activeCpu.scene + ' The relative CPU tier is ' + levels[impact.cpu.level].label
          + ' (estimated) while the release price is pending.',
        source: activeCpu.source, sourceInModwerk: true,
      }
    }
    const delta = dspLoad ? dspLoad.delta ?? Math.round((dspLoad.after - dspLoad.before) * 10) / 10 : 0
    // What the base charges first: the figure a pick is judged by. The load a pattern showed is beside it.
    if (id === 'dsp' && dsp?.charged) {
      return { id, label: 'DSP core', ...dsp, value: dsp.value + ' cycles', benchmark: dspLoad ? {
        value: (delta > 0 ? '+' : '') + delta + ' percentage points of DSP core load', basis: 'Measured · ' + dspLoad.core, source: dspLoad.source,
      } : undefined }
    }
    if (id === 'dsp' && dspLoad) {
      const value = (delta > 0 ? '+' : '') + delta
      const change = Math.abs(delta)
      return {
        id, label: 'DSP core', ariaLabel: 'DSP core load change', value: value + ' pp',
        score: change, maximum: 100, fill: change, status: 'Measured · ' + dspLoad.core,
        valueText: value + ' percentage points of DSP core load',
        description: 'Core ' + dspLoad.core + ' went from ' + dspLoad.before + '% to ' + dspLoad.after + '%. The test used '
          + dspLoad.slot + '. ' + dspLoad.scene + ' Base ' + dspLoad.base + '.',
        source: dspLoad.source, sourceInModwerk: true,
        benchmark: dsp ? { value: dsp.valueText, basis: dsp.status, source: dsp.source } : undefined,
      }
    }
    if (id === 'dsp' && dsp?.hardware) return { id, label: 'DSP core', ...dsp, value: dsp.value + ' cycles' }
    if (id === 'dsp') {
      const direct = verifiedNoModuleDspCode(document)
      if (direct) {
        return {
          id, label: 'DSP core', value: '0 cycles', score: null, fill: 0, status: 'Module code · ColdFire',
          valueText: 'Zero cycles of module code on the DSP cores',
          description: 'This version runs its code on the ColdFire. Stock playback and effects can still change the load on the DSP cores.',
          source: direct.source, sourceInModwerk: true,
        }
      }
    }
    if (id === 'memory' && memory) {
      const total = kilobytes(memory.totalBytes)
      return {
        id, label: 'Memory', value: total + ' kB', score: null, fill: 0, status: 'Accounted total',
        valueText: total + ' kilobytes at the supported instance limit',
        description: kilobytes(memory.sharedBytes) + ' kB shared plus ' + kilobytes(memory.perInstanceBytes)
          + ' kB per instance. The total covers up to ' + memory.maxInstances + ' instances. ' + memory.conditions,
        source: 'sdk/octatrack/modules/' + document.id + '/' + memory.report,
        sourceInModwerk: true,
      }
    }
    if (id === 'memory' && tracked) {
      const dspBytes = 3 * (tracked.dspWordsT1to4 + tracked.dspWordsT5to8)
      const total = kilobytes(tracked.poolBytes + dspBytes)
      return {
        id, label: 'Memory', value: total + ' kB', score: null, fill: 0, status: 'Tracked allocation',
        valueText: total + ' kilobytes of tracked allocation',
        description: kilobytes(tracked.poolBytes) + ' kB in the module pool and ' + kilobytes(dspBytes) + ' kB of DSP program storage across both cores. '
          + 'This count covers the measured pools ' + (tracked.slot ? 'with the effect on ' + tracked.slot : 'with the module installed and unused')
          + '. ' + tracked.scene + ' Base ' + tracked.base + '.',
        source: tracked.source, sourceInModwerk: true,
      }
    }
    if (id === 'memory') {
      const pool = measuredModulePool(document)
      if (pool) {
        const total = kilobytes(pool.bytes + (pool.sampleBytes ?? 0))
        const scope = pool.sampleBytes ? 'the module pool and leased sample RAM' : 'the module pool'
        const allocation = pool.sampleBytes ? kilobytes(pool.bytes) + ' kB in the module pool and ' + kilobytes(pool.sampleBytes) + ' kB in leased sample RAM. ' : ''
        return {
          id, label: 'Memory', value: total + ' kB', score: null, fill: 0,
          status: pool.sampleBytes ? 'Measured · two pools' : 'Measured · module pool',
          valueText: total + ' kilobytes in ' + scope + ' for one installed module',
          description: 'Two trials on an ' + pool.device + ' each matched the package’s full loader allocation. '
            + allocation + pool.scene + ' Base ' + pool.base.slice(0, 16) + '.'
            + (pool.sampleBytes ? '' : ' DSP memory and sample RAM have separate pools.'),
          source: pool.source, sourceInModwerk: true,
        }
      }
    }
    const estimate = impact[id]
    const level = levels[estimate.level]
    return {
      id, label: id === 'cpu' ? 'CPU' : id === 'dsp' ? 'DSP core' : 'Memory',
      value: level.label, score: level.score, fill: level.score / 4 * 100,
      status: 'Estimated',
      description: estimate.rationale, source: estimate.source,
      benchmark: id === 'dsp' && dsp ? { value: dsp.valueText, basis: dsp.status, source: dsp.source } : undefined,
    }
  })
}
