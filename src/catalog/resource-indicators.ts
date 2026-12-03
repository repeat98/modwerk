import type { ModuleDocument } from './module-contract'
import { lastPricedVersion, pricingRun, type PriceReading } from './octatrack-resource-measurements'

/** The module page's three gauges, the same for every module (owner, 3 December 2026): each reads this version's pricing run
 *  (`npm run device:price -- --write`, evidence/cpu-price.json; a machine's is its curve run, evidence/frame-cost.json) and shows what the module takes installed and unused, then
 *  with one instance in use (`resources.inUse` names how the run put it in use). The CPU is the frame interrupt's mean share
 *  of an audio frame and the DSP core its load, both in percent of capacity; the DSP memory is what the priced package
 *  places for one instance, which loads only when it is picked. A figure the run did not read says so, never an estimate,
 *  and an earlier version's run is not shown as this one's. */
export type ResourceGauge = {
  id: 'cpu' | 'dsp' | 'memory'; label: string; ariaLabel?: string; value: string; status: string
  score: number | null; maximum?: number; from?: number; fill: number; valueText?: string
  description: string; source?: string; sourceInModwerk?: boolean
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

const NO_RUN = 'No pricing run of this version records these readings yet: npm run device:price -- --write on a unit (a machine with --curve), which reads it at rest and in use.'
const noRun = (id: ResourceGauge['id'], document: ModuleDocument) => {
  const last = lastPricedVersion(document)
  return notRead(id, NO_RUN + (last ? ' The last run was of v' + last + ', a different package.' : ''))
}

/** "rest → in use", "at rest only" or "rest = in use": the one status every gauge uses. */
function stage(run: PriceReading, read: boolean) {
  return read ? 'rest → in use' : run.workload?.kind === 'same' ? 'rest = in use' : 'at rest only'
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
  if (!run) return noRun('cpu', document)
  const rest = run.atRestAdds.frame, use = run.inUseAdds?.frame, same = run.workload?.kind === 'same'
  return percentGauge('cpu', rest, use ?? rest, '%', 'Measured · ' + stage(run, use !== undefined),
    tenth(Math.max(0, rest)) + '% of an audio frame at rest, ' + (use !== undefined ? tenth(Math.max(0, use)) + '% in use with ' + run.inUseOn
      : same ? 'the same in use' : 'not read in use'),
    'Frame-interrupt load ' + run.before.frame + '% before the module, ' + run.atRest.frame + '% installed and used nowhere'
      + (use !== undefined ? ', ' + run.inUse!.frame + '% with ' + run.inUseOn + '. '
        : same ? '. In use it does no more: ' + run.workload!.name + '. ' : '. The run did not put it in use, so this is not what it costs while it works. ')
      + run.conditions, run.source)
}

function dspGauge(run: PriceReading | undefined, document: ModuleDocument): ResourceGauge {
  if (!run) return noRun('dsp', document)
  // The core the in-use reading loads: the track an effect or a machine was read on names it; a workload's is the core that rose more.
  const slot = /^T([1-8])\b/.exec(run.inUseOn ?? '')
  const use = run.inUseAdds
  const first = slot ? Number(slot[1]) <= 4 : !use || use.dsp1to4 >= use.dsp5to8
  const key = first ? 'dsp1to4' : 'dsp5to8', core = first ? 'T1–4' : 'T5–8'
  // A package without DSP code adds no DSP work: a change of the cores is the readings' scatter, so the gauge reads 0.
  const none = run.dspMemory === null
  const rest = none ? 0 : run.atRestAdds[key], inUse = none ? (use ? 0 : undefined) : use?.[key]
  const peak = run.inUse?.[first ? 'dsp1to4Peak' : 'dsp5to8Peak']
  return percentGauge('dsp', rest, inUse ?? rest, ' pp', 'Measured · ' + core + ' ' + stage(run, inUse !== undefined),
    span(Math.max(0, rest), Math.max(0, rest, inUse ?? rest), ' percentage points') + ' of DSP core ' + core + ' load',
    (none ? 'The priced package carries no DSP code, so it adds no DSP work; the run’s readings of the core are their own scatter. ' : '')
      + 'Core ' + core + ' load ' + run.before[key] + '% before the module, ' + run.atRest[key] + '% installed and used nowhere'
      + (run.inUse ? ', ' + run.inUse[key] + '% with ' + run.inUseOn + (peak === undefined ? '' : ' (its busiest block ' + peak + '%)') + '. ' : '; the run did not put it in use. ')
      + run.conditions, run.source)
}

function memoryGauge(run: PriceReading | undefined, document: ModuleDocument): ResourceGauge {
  if (!run) return noRun('memory', document)
  const memory = run.dspMemory
  if (memory === undefined) return notRead('memory', 'The run predates the DSP memory record and its package is not published: the next pricing run reads it.')
  const status = 'Package · rest → in use'
  if (memory === null) {
    return {
      id: 'memory', label: LABELS.memory, value: '0 kB', status, score: null, fill: 0,
      valueText: 'No DSP memory: the priced package carries no DSP code',
      description: 'The priced package carries no DSP code, so it takes no DSP program, data or buffer memory at rest or in use. Its ColdFire code runs from the module pool.',
      source: run.source, sourceInModwerk: true,
    }
  }
  const parts = count(memory.codeWords) + ' words of code' + (memory.claimWords ? ', ' + count(memory.claimWords) + ' claimed' : '')
    + (memory.stateWords ? ', ' + count(memory.stateWords) + ' of state' : '') + (memory.bufferWords ? ' and the slot’s ' + count(memory.bufferWords) + '-word delay buffer' : '')
  const most = memory.slots ? ' At most, with its code on both cores and an instance in every slot it can take (' + memory.instances + '), ' + count(memory.high) + ' words.'
    : ' An engine runs once, on ' + (memory.cores === 2 ? 'both cores' : 'one core') + '.'
  return {
    id: 'memory', label: LABELS.memory, value: kilobytes(memory.low) + ' kB', status, score: null, fill: 0,
    valueText: 'None at rest, ' + kilobytes(memory.low) + ' kilobytes of DSP memory in use',
    description: 'None at rest: the base loads DSP code only when it is picked. In use, ' + count(memory.low) + ' 24-bit DSP words: '
      + parts + '.' + most + ' Read from the priced package, three bytes a word.',
    source: run.source, sourceInModwerk: true,
  }
}

/** The gauges for a given run (tests, previews); the page passes the module's own. */
export function moduleResourceIndicatorsFor(document: ModuleDocument, run: PriceReading | undefined): ResourceGauge[] {
  return [cpuGauge(document, run), dspGauge(run, document), memoryGauge(run, document)]
}

export const moduleResourceIndicators = (document: ModuleDocument) => moduleResourceIndicatorsFor(document, pricingRun(document))
