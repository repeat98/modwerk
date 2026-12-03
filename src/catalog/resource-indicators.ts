import type { ModuleDocument } from './module-contract'
import { curveMemory, measuredActiveCpu, pricedFrameCost, pricingRun, type PriceReading } from './octatrack-resource-measurements'

/** The module page's three gauges, read from the module's pricing run (`npm run device:price`, evidence/cpu-price.json and,
 *  for a machine, its curve in frame-costs.json): the CPU (the frame interrupt's share) and the DSP core load from at rest to
 *  in use, and the DSP memory of the priced package from one instance to every slot it can take. A gauge shows the last run
 *  even when it was of an earlier version, and says which; a figure the run did not read says so instead of an estimate
 *  (owner, 3 December 2026). */
export type ResourceGauge = {
  id: 'cpu' | 'dsp' | 'memory'; label: string; ariaLabel?: string; value: string; status: string
  score: number | null; maximum?: number; from?: number; fill: number; valueText?: string
  description: string; source?: string; sourceInModwerk?: boolean
  benchmark?: { value: string; basis: string; source: string }
}

const LABELS = { cpu: 'CPU', dsp: 'DSP core', memory: 'DSP memory' } as const
const tenth = (value: number) => Math.round(value * 10) / 10
const kilobytes = (words: number) => (words * 3 / 1000).toLocaleString('en-US', { maximumFractionDigits: words * 3 >= 10000 ? 0 : 1 })
const count = (value: number) => value.toLocaleString('en-US')
/** "0.1–9.5" or one figure when both ends round to the same tenth. */
const span = (low: number, high: number, unit: string) => tenth(low) === tenth(high) ? tenth(low) + unit : tenth(low) + '–' + tenth(high) + unit
const clamp = (value: number) => Math.max(0, Math.min(100, value))

function notRead(id: ResourceGauge['id'], why: string): ResourceGauge {
  return { id, label: LABELS[id], value: '–', status: 'Not in the run', score: null, fill: 0, valueText: 'Not measured: ' + why, description: why }
}

function percentGauge(id: 'cpu' | 'dsp', low: number, high: number, unit: string, status: string, valueText: string, description: string, source: string): ResourceGauge {
  const from = clamp(Math.max(0, low)), to = clamp(Math.max(from, high))
  return {
    id, label: LABELS[id], ariaLabel: id === 'cpu' ? 'CPU load' : 'DSP core load change', value: span(Math.max(0, low), Math.max(0, low, high), unit), status,
    score: tenth(Math.max(0, low, high)), maximum: 100, from: tenth(from), fill: tenth(to),
    valueText, description, source, sourceInModwerk: true,
  }
}

function cpuGauge(document: ModuleDocument, run: PriceReading | undefined): ResourceGauge {
  const booked = document.category === 'machines' ? pricedFrameCost(document) : undefined
  if (booked) {
    const four = tenth(booked.first + 3 * booked.each)
    const gauge = percentGauge('cpu', booked.first, four, '%', 'Booked · 1 → 4 tracks' + booked.of,
      booked.first + '% of an audio frame for its first track on a Part, ' + four + '% for four: what the base charges when you pick it',
      'The longest audio frame’s rise with one, two and more tracks of it on a medium pattern, measured on hardware: ' + booked.first
        + '% for the first track and ' + booked.each + '% for each further one. ' + booked.measured, booked.source)
    const active = measuredActiveCpu(document)
    return active ? { ...gauge, benchmark: { value: active.delta + '% of a frame added with ' + active.workload, basis: 'Active hardware measurement', source: active.source } } : gauge
  }
  if (!run) {
    const price = document.resources.cpuPrice
    if (!price) return notRead('cpu', 'This version has no pricing run yet (npm run device:price on a unit).')
    return percentGauge('cpu', price.value, price.value, '%', 'Measured · ' + price.date, price.value + '% of an audio frame, measured on hardware',
      'Measured on ' + price.date + '. ' + price.conditions, 'sdk/octatrack/modules/' + document.id + '/' + price.source)
  }
  const rest = run.atRestAdds.frame, use = run.inUseAdds?.frame
  if (use === undefined) {
    const same = run.workload?.kind === 'same'
    return percentGauge('cpu', rest, rest, '%', (same ? 'Measured · rest = in use' : 'Measured · at rest only') + run.of,
      tenth(Math.max(0, rest)) + '% of an audio frame installed and unused' + (same ? ', which is also its cost in use' : '; the run did not read it in use'),
      'Frame-interrupt load ' + run.before.frame + '% before the module, ' + run.atRest.frame + '% installed and used nowhere. '
        + (same ? 'In use it does no more: ' + run.workload!.name + '. ' : 'The run did not put it in use, so this is not what it costs while it works. ') + run.conditions, run.source)
  }
  return percentGauge('cpu', rest, use, '%', 'Measured · rest → in use' + run.of,
    tenth(Math.max(0, rest)) + '% of an audio frame at rest, ' + tenth(Math.max(0, use)) + '% in use with ' + run.inUseOn,
    'Frame-interrupt load ' + run.before.frame + '% before the module, ' + run.atRest.frame + '% installed and used nowhere, '
      + run.inUse!.frame + '% with ' + run.inUseOn + '. ' + run.conditions, run.source)
}

const noDspCode = (of: string, source: string, read = ''): ResourceGauge => ({
  id: 'dsp', label: LABELS.dsp, value: '0 pp', status: 'No DSP code' + of, score: 0, maximum: 100, from: 0, fill: 0,
  valueText: 'No DSP core load: the priced package carries no DSP code',
  description: 'The priced package carries no DSP code, so it adds no work to the DSP cores.' + read, source, sourceInModwerk: true,
})

function dspGauge(document: ModuleDocument, run: PriceReading | undefined): ResourceGauge {
  if (!run) {
    const curve = curveMemory(document) // a machine priced by its curve
    return curve?.dspMemory === null ? noDspCode(curve.of, curve.source) : notRead('dsp', 'This version has no pricing run yet (npm run device:price on a unit).')
  }
  // The core the in-use reading loads: an effect's slot names it; a workload's is the core that rose more.
  const slot = /^T([1-8]) FX[12]$/.exec(run.inUseOn ?? '')
  const use = run.inUseAdds
  const first = slot ? Number(slot[1]) <= 4 : !use || use.dsp1to4 >= use.dsp5to8
  const key = first ? 'dsp1to4' : 'dsp5to8', core = first ? 'T1–4' : 'T5–8'
  const rest = run.atRestAdds[key], inUse = use?.[key]
  const peak = run.inUse?.[first ? 'dsp1to4Peak' : 'dsp5to8Peak']
  const high = inUse ?? rest
  // No DSP code and nothing read in use: a change of the DSP cores at rest is the readings' scatter, not the module's.
  if (run.dspMemory === null && inUse === undefined) return noDspCode(run.of, run.source, ' At rest the run read core ' + core + ' at '
    + run.before[key] + '% before and ' + run.atRest[key] + '% after it was installed: the readings’ own scatter. ' + run.conditions)
  return percentGauge('dsp', rest, high, ' pp', 'Measured · ' + core + (inUse === undefined ? ' at rest' : ' rest → in use') + run.of,
    span(Math.max(0, rest), Math.max(0, rest, high), ' percentage points') + ' of DSP core ' + core + ' load',
    'Core ' + core + ' load ' + run.before[key] + '% before the module, ' + run.atRest[key] + '% installed and used nowhere'
      + (inUse === undefined ? '; the run did not put it in use. ' : ', ' + run.inUse![key] + '% with ' + run.inUseOn + (peak === undefined ? '' : ' (its busiest block ' + peak + '%)') + '. ')
      + run.conditions, run.source)
}

function memoryGauge(document: ModuleDocument, priced: PriceReading | undefined): ResourceGauge {
  // A machine is priced by its curve: its record carries the package's DSP memory too.
  const run: Pick<PriceReading, 'dspMemory' | 'source' | 'of'> | undefined = priced ?? curveMemory(document)
  if (!run) return notRead('memory', 'This version has no pricing run yet (npm run device:price on a unit).')
  const memory = run.dspMemory
  if (memory === undefined) return notRead('memory', 'The run predates the DSP memory record and its package is not published: the next pricing run reads it.')
  if (memory === null) {
    return {
      id: 'memory', label: LABELS.memory, value: '0 kB', status: 'No DSP code' + run.of, score: 0, maximum: 100, from: 0, fill: 0,
      valueText: 'No DSP memory: the priced package carries no DSP code',
      description: 'The priced package carries no DSP code, so it takes no DSP program, data or buffer memory. Its ColdFire code runs from the module pool.',
      source: run.source, sourceInModwerk: true,
    }
  }
  const one = 'one instance: ' + count(memory.codeWords) + ' words of code' + (memory.claimWords ? ', ' + count(memory.claimWords) + ' claimed' : '')
    + (memory.stateWords ? ', ' + count(memory.stateWords) + ' of state' : '') + (memory.bufferWords ? ' and the slot’s ' + count(memory.bufferWords) + '-word delay buffer' : '')
  const every = memory.slots ? 'With the code on both cores and an instance in every slot it can take (' + memory.instances + '): ' + count(memory.high) + ' words.'
    : 'An engine at the base’s hook sites: loaded once on ' + (memory.cores === 2 ? 'both cores' : 'one core') + '.'
  return {
    id: 'memory', label: LABELS.memory, value: memory.low === memory.high ? kilobytes(memory.low) + ' kB' : kilobytes(memory.low) + '–' + kilobytes(memory.high) + ' kB',
    status: (memory.slots ? 'Package · 1 → ' + memory.instances + ' slots' : 'Package · engine') + run.of, score: null, fill: 0,
    valueText: kilobytes(memory.low) + (memory.low === memory.high ? '' : ' to ' + kilobytes(memory.high)) + ' kilobytes of DSP memory',
    description: count(memory.low) + ' 24-bit DSP words for ' + one + '. ' + every + ' Read from the priced package, three bytes a word.',
    source: run.source, sourceInModwerk: true,
  }
}

/** The gauges for a given run (tests, previews); the page passes the module's own. */
export function moduleResourceIndicatorsFor(document: ModuleDocument, run: PriceReading | undefined): ResourceGauge[] {
  return [cpuGauge(document, run), dspGauge(document, run), memoryGauge(document, run)]
}

export const moduleResourceIndicators = (document: ModuleDocument) => moduleResourceIndicatorsFor(document, pricingRun(document))
