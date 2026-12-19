// SPDX-License-Identifier: GPL-3.0-or-later
import type { Dt2Status, Dt2StatusEvent, Dt2Signal } from './octatrack-diagnostics-contract'
import { dt2RestoreState, type Dt2Observation, type Dt2Reading } from '../engine/elektron/dt2-unit-link'
import { DT2_DSP_BLOCK_CYCLES } from '../engine/elektron/mc-link'
import published from '../engine/assets/digitakt-ii-module-packages.json'
import { MIDIVERB_USB } from '../engine/elektron/dt2-midiverb'

const packages = published.packages.map(row => row.id === MIDIVERB_USB.id ? MIDIVERB_USB : row)
const cycles = (n: number) => Math.round(n * 1000 / DT2_DSP_BLOCK_CYCLES)
const PERIOD = 300_000
type Sample = Pick<Dt2StatusEvent, 'set' | 'machine'> & { dt2: Omit<Dt2Status, 'signal' | 'ageSeconds'> }

/** Project only public IDs. A matching runtime ID alone cannot identify the installed version.
 * The reported hash prefix stays on this computer, including for a private build. */
function snapshot(read: Dt2Reading, fresh: boolean): Sample | undefined {
  const { identity, set, load } = read
  if (!identity.set) return
  const dt2: Sample['dt2'] = { ticks: identity.counts.ticks }
  if (load) dt2.windows = load.windows
  const restore = identity.fx?.failed ? 'effect-failed' : identity.stored?.result === 'skipped (SETTINGS held)' ? 'skipped' : dt2RestoreState(identity)
  if (restore) dt2.restore = restore
  if (identity.playing !== undefined) dt2.playing = identity.playing
  if (set) {
    dt2.modules = set.flatMap(({ id, on, live, sha }) => {
      const row = packages.find(p => p.module === id)
      if (!row) return []
      const matched = sha.length === 32 && row.sha256.startsWith(sha)
      return [{ id: row.id, on, live, ...(matched ? { version: row.version } : {}) }]
    })
    dt2.unknown = set.length - dt2.modules.length
  }
  if (fresh && load?.windows) {
    if (load.windowPercent !== null && load.windowPeakPercent !== null)
      dt2.cpu = { mean: Math.round(load.windowPercent * 10), peak: Math.round(load.windowPeakPercent * 10) }
    const dsp = load.dsp
    if (dsp && dsp.measured <= 750) {
      dt2.dsp = { measured: dsp.measured }
      if (dsp.measured && dsp.windowPeakCycles !== null) dt2.dsp.peak = cycles(dsp.windowPeakCycles)
      if (dsp.measured === 750 && dsp.windowCycles !== null) dt2.dsp.mean = cycles(dsp.windowCycles)
    }
  }
  return { machine: 'digitakt-ii', set: { crc: identity.set.crc, bytes: identity.set.bytes }, dt2 }
}

export type Dt2Reporter = (event: Dt2StatusEvent) => void
/** Observe the ordinary Status polls. A vanished MIDI pair, two missed replies and a
 * backwards uptime counter are different observations. None proves a crash. */
export function observeDt2(reporter: () => Dt2Reporter | undefined) {
  let last: Sample | undefined, previous: Dt2Reporter | undefined
  let key = '', at = 0, sent = 0, missed = 0, window: number | undefined, moved = 0
  let lost = false, stalled = false, highAt = -Infinity
  return (reading: Dt2Observation) => {
    const send = reporter(), now = Date.now()
    if (previous !== send) {
      previous = send
      highAt = -Infinity
      last = undefined
      missed = 0
      lost = stalled = false
    }
    if (!send) return
    const emit = (signal: Dt2Signal) => {
      if (!last) return
      sent = now
      send({ event: 'dt2_status', phase: 'ready', ...last,
        dt2: { ...last.dt2, signal, ageSeconds: Math.min(86400, Math.max(0, Math.round((now - at) / 1000))) } })
    }
    if (typeof reading === 'string') {
      if (last && !lost && (reading === 'disconnected' || ++missed >= 2)) {
        lost = true
        emit(reading)
      }
      return
    }
    missed = 0
    const set = reading.identity.set
    if (!set) { last = undefined; return }
    const same = last && last.set.crc === set.crc && last.set.bytes === set.bytes
    const reset = same && last && reading.identity.counts.ticks < last.dt2.ticks
    const fresh = !same || reset || window !== reading.load?.windows
    if (reset && !lost) emit('before-reset')
    if (!same || reset) highAt = -Infinity
    if (fresh) moved = now
    window = reading.load?.windows
    const stuck = !!window && now - moved >= 6000
    const sample = snapshot(reading, !!fresh)
    if (!sample) return
    const inventory = JSON.stringify([sample.dt2.modules, sample.dt2.unknown, sample.dt2.restore])
    const high = (sample.dt2.cpu?.peak ?? 0) >= 900 || (sample.dt2.dsp?.peak ?? 0) >= 900
    const signal = !same ? 'connected' : reset ? 'counter-reset' : lost ? 'resumed'
      : stuck && !stalled ? 'meter-stalled' : stalled && fresh && window ? 'meter-resumed'
      : key !== inventory ? 'changed' : high && now - highAt >= PERIOD ? 'high-load'
      : now - sent >= PERIOD ? 'sample' : undefined
    last = sample
    at = now
    key = inventory
    lost = false
    stalled = stuck
    if (signal && high) highAt = now
    if (signal) emit(signal)
  }
}
