#!/usr/bin/env node
// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// What a module costs an Octatrack, measured on a unit: the frame interrupt's share, the CPU meter and both DSPs,
// before the module, with it installed but used nowhere (at rest), and for an effect on one slot (in use).
//   npm run device:price -- [--memory] [--out FILE.json] [--base ID --scene TEXT] [--seconds 8] [--readings 3] [--key-bus live|silent] [--slot T1] [--fx-name ID=NAME…] ID|FILE.mwrm…   (none: every USB package)
//   Each state (before, at rest, in use) is --readings readings of --seconds: the record keeps their means, the highest longest
//   frame and DSP peak, and each figure's spread. --key-bus says whether the scene plays into the key bus a key-bus effect reads.
//   --curve T1,T3,T6,T7 [--pick-pattern 2] [--measure-pattern 1] [--admission-pattern N] [--limit 125] [--write-costs]: what the longest frame gains with the module on
//   1, 2, 3… of those empty tracks (machines) or their slots (effects), each picked on the empty pattern and read on the busy one,
//   and the next-instance cost from it (curveFit: `first`, then `each`); it stops at the first skipped render or past --limit % (lower it
//   for a run nobody watches: a frame interrupt past about 130 % can stop the DSP frames until a power cycle); --write saves it as the module's evidence/frame-cost.json, --write-costs into the base's own frame-costs-base.json;
//   either regenerates frame-costs.json (as npm run modules:generate does), which admission charges.
//   --in-use host:COMMAND|keys:STEPS|same:REASON --in-use-name TEXT [--in-use-undo STEPS]: what puts a module that is not an
//   effect in use for its in-use reading (an effect is read on --slot). host: a command on this computer runs for the reading
//   (USB Audio: a recording of every channel it streams); keys: session steps that switch the module's feature on (undone
//   with --in-use-undo); same: the module does nothing more in use than at rest, and why. One module a run.
//   Every reading also reads the memory map (the module pool and each DSP core's code arena), and the record carries the
//   priced package's DSP memory (result.dspMemory, scripts/module-dsp-memory.mjs): the module page's gauges read all of it.
//   --write (needs --base and --scene): each module measured cleanly gets its price in octamod.module.json (resources.cpuPrice) and
//   its readings in evidence/cpu-price.json, and leaves the pending list; modules:check recomputes the price from those readings.
//   A module not listed yet gets them in its draft, sdk/drafts/<id>, curve included (moduleFolder).
// It needs a development twin of the base (the guard request) behind `npm run device -- serve --share
// /tmp/modwerk-share.sock`, and the scene is the caller's: select the pattern, leave the transport stopped, and say in
// the record which (--scene). The unit takes a module only while stopped, so each reading is STOP, PLAY, the reading, STOP, and a
// reading during which `state` says stopped is refused and ends the run. Read it on the medium pattern even when the module takes
// it past CURVE_ROOM: a lighter pattern reads a machine low (owner, 26 November 2026), and such a release needs the owner's
// release-cost waiver (curveProblem).
// The unit judges picks, and hushes machines while it plays, by the cost table the last v2 set sent, kept through rollbacks
// and power cycles. So a curve installs its module as a one-package set with this checkout's table, the module's `each`
// booked at 0 (measuringCosts): a booked guess must not refuse or hush the further instances the curve is there to read
// (Grain 0.1.3, 24 November 2026: each = first = 33.3 refused T3). Its first instance and the admission runs are judged as
// booked. After the rollback the same package goes once more with this checkout's own table, which the unit then keeps.
// Each module runs as a trial that is rolled back; nothing is kept. Base-bound packages are left out:
// a twin does not trust them (docs/OCTATRACK_DRIVING.md).
// A machine's in-use cost is read only by --curve, as the only module of its trial (its row in the list is then the sixth); its first
// track is the machine in use, written with the curve's readings as its record's `result`, which the module page's gauges read.
// shortcut: a machine's price for octamod.module.json is not written here, read it with `cpu` on the track. Nor is its meter cost
// (resources.cpuMeter): read `health` against the track on Flex by hand (docs/MODULE_PERFORMANCE.md); add it with the same step.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { connect } from 'node:net'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { CPU_PRICE_PENDING_PATH, CPU_PRICE_RECORD, FRAME_COSTS_BASE_PATH, FRAME_COSTS_PATH, FRAME_COST_RECORD, frameCostsJson, generateFrameCosts, machineDescriptors, manifestJson, measuredPrice, curveProblem } from './module-cpu-price.mjs'
import { takeUnitTurn } from './unit-queue.mjs'
import { dspMemory } from './module-dsp-memory.mjs'

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length, tenth = value => Math.round(value * 10) / 10
/** One reading from the session's `guard` line and `stats` lines: percent of a frame, percent of the meter, percent of a DSP.
 * A `stats` line gives each core's mean and peak (status.c: the busiest frame of its last 1,024-frame window); the reading
 * keeps the means' mean and the highest peak, since admission has to hold the worst block, not the average one. */
export function reading(text) {
  const guard = /frame max ([\d.]+) %, latest start ([\d.]+) %, in the frame interrupt ([\d.]+) % over (\d+) frames, skipped (\d+)/.exec(text)
  const stats = [...text.matchAll(/stats cpu (\d+) T1-4 (\d+)\/(\d+) T5-8 (\d+)\/(\d+)/g)]
  if (!guard || !stats.length) throw new Error('No guard and stats reading in: ' + text.slice(0, 200))
  const meanOf = at => tenth(mean(stats.map(m => m[at] / 10))), peakOf = at => tenth(Math.max(...stats.map(m => m[at] / 10)))
  return { frame: Number(guard[3]), frameMax: Number(guard[1]), frames: Number(guard[4]), skipped: Number(guard[5]),
    cpu: meanOf(1), dsp1to4: meanOf(2), dsp5to8: meanOf(4), dsp1to4Peak: peakOf(3), dsp5to8Peak: peakOf(5) }
}
/** The figures a reading averages and the ones it keeps the highest of. */
const MEANS = ['frame', 'cpu', 'dsp1to4', 'dsp5to8'], PEAKS = ['frameMax', 'dsp1to4Peak', 'dsp5to8Peak']
/** Several readings of one state as one record: the means averaged, the peaks the highest any reading saw, `frames` summed,
 * `skipped` and the allocation the last reading's (the guard counts skips since boot), and, from two readings on, `readings`
 * and each figure's `spread` (highest less lowest), so a record shows how far its own readings agreed. One reading is
 * returned as it is, as before 24 November 2026. */
export function combined(readings) {
  if (readings.length < 2) return readings[0]
  const values = key => readings.map(item => item[key]).filter(value => typeof value === 'number')
  const out = { ...readings.at(-1), frames: values('frames').reduce((sum, value) => sum + value, 0) }
  for (const key of MEANS) if (values(key).length) out[key] = tenth(mean(values(key)))
  for (const key of PEAKS) if (values(key).length) out[key] = Math.max(...values(key))
  out.readings = readings.length
  out.spread = Object.fromEntries([...MEANS, ...PEAKS].filter(key => values(key).length).map(key => [key, tenth(Math.max(...values(key)) - Math.min(...values(key)))]))
  return out
}
/** Tracked allocation only. The module pool and each DSP program arena have distinct units and capacities. */
export function allocationReading(text) {
  const pool = /^pool: (\d+) of \d+ bytes used;/m.exec(text)
  const core1 = /^core 1 \(T1-4\): (\d+) of (\d+) words/m.exec(text)
  const core0 = /^core 0 \(T5-8\): (\d+) of (\d+) words/m.exec(text)
  const buffers = /^buffer blocks in use: 0x([0-9a-f]+)/m.exec(text)
  if (!pool || !core1 || !core0) return { unavailable: 'The development base did not report the module pool and both DSP program arenas.' }
  return { modulePoolBytes: Number(pool[1]), dspProgramWordsT1to4: Number(core1[1]), dspProgramWordsT5to8: Number(core0[1]),
    dspArenaWordsT1to4: Number(core1[2]), dspArenaWordsT5to8: Number(core0[2]), ...(buffers ? { bufferBlocks: parseInt(buffers[1], 16) } : {}) }
}
/** The workload a module's manifest names for its in-use reading (resources.inUse), so each release is read the same way. */
export function manifestWorkload(root, id) {
  const folder = moduleFolder(root, id)
  if (!folder) return undefined
  const inUse = JSON.parse(readFileSync(resolve(folder, 'octamod.module.json'), 'utf8')).resources?.inUse
  return inUse ? inUseWorkload(inUse.kind + ':' + (inUse.command ?? inUse.steps ?? inUse.reason ?? ''), inUse.name, inUse.undo) : undefined
}
/** --in-use: { kind, name, steps|command|reason } for the record, or throws saying what is wrong. */
export function inUseWorkload(spec, name, undo) {
  if (!spec) return undefined
  const match = /^(host|keys|same):(.+)$/s.exec(spec)
  if (!match) throw new Error('--in-use takes host:COMMAND, keys:STEPS or same:REASON')
  if (match[1] !== 'same' && !name?.trim()) throw new Error('--in-use needs --in-use-name: what the reading plays, as a player would say it (e.g. "a Mac recording all 16 channels")')
  if (undo && match[1] !== 'keys') throw new Error('--in-use-undo goes with keys:STEPS')
  const kind = match[1], text = match[2].trim()
  return { kind, name: (name?.trim() || text).slice(0, 200), ...(kind === 'host' ? { command: text } : kind === 'keys' ? { steps: text, ...(undo ? { undo } : {}) } : { reason: text }) }
}
/** Whether a trial's output shows it rolled back: `try` says so on SIGINT, `device -- recover` by leaving the trial for normal
 *  ("recovered from trial", then "normal, …"; a served session's recover says "now normal, …"). */
export const rolledBackIn = log => /rolled back/.test(log) || /^recovered from (trial|pending|recovery|publishing)\b/m.test(log) || /^now normal,/m.test(log)
/** What went wrong with a pick, from the session's reply (device.mjs pick's errors), or null when the slot runs it. */
export const pickFailure = reply => /error|refused|not admitted|timed out/i.test(reply) ? reply.trim().split('\n').find(line => /error|refused|not admitted|timed out/i.test(line)).slice(0, 200) : null
/** The session's `state` reply says the transport is stopped (device.mjs: "stopped" or "playing"). */
export const notPlaying = reply => /^\s*stopped\b/.test(reply)
/** The Part's CPU allowance, in percent, from the session's `cpu` reply ("allowance 45 %, booked …"), or undefined. */
export const allowanceOf = reply => { const m = /allowance (\d+) %/.exec(reply); return m ? Number(m[1]) : undefined }
/** A reading taken while the transport stood: it is refused, never priced. */
export class NotPlayed extends Error {}
/** The table a curve installs its module with: `list` (frame-costs.json) with `id`'s `each` at 0, so admission and the
 *  base's hush charge a further instance nothing while the curve reads what it costs, and its `first` and `rest` as booked.
 *  The run's --limit and its stop at a dropped render guard the unit, as for any reading. Null when `id` is not booked:
 *  the unit then charges it by its descriptor, as a module's first curve always was, and the unit's table is left alone. */
export function measuringCosts(list, id) {
  const cost = list?.costs?.[id]
  if (!cost) return null
  return { ...list, costs: { ...list.costs, [id]: { ...cost, each: 0 } } }
}
/** What the second reading added to the first, in points, one decimal: the means, and each core's peak where both have one
 * (a reading taken before 24 November 2026 kept no peak). */
export const added = (before, after) => Object.fromEntries([...MEANS, 'dsp1to4Peak', 'dsp5to8Peak']
  .filter(key => typeof before[key] === 'number' && typeof after[key] === 'number').map(key => [key, tenth(after[key] - before[key])]))
/** What the record says played: device:price reads with the sequencer playing; the key bus's input only when the caller named it. */
export function priceInputs(keyBus) {
  if (keyBus !== undefined && !['live', 'silent'].includes(keyBus)) throw new Error('--key-bus takes live (the scene plays into the key bus) or silent')
  return keyBus ? { transport: 'playing', keyBus } : { transport: 'playing' }
}

/** A file trial uses the package header for its name and slots (loader.c). Its runtime id
 * also identifies a published module when the filename is a version or was renamed. */
export function priceFileTarget(file, data, catalogue) {
  if (data.length < 68 || data.toString('ascii', 0, 4) !== 'MWRM') throw new Error('Not an Octatrack runtime package: ' + file)
  const digest = createHash('sha256').update(data).digest('hex')
  const row = catalogue.find(entry => entry.module === data.toString('hex', 28, 32) || entry.sha256 === digest)
  const id = row?.id ?? basename(file, '.mwrm')
  const name = data.toString('latin1', 50, 66).split('\0', 1)[0] || row?.name || id
  const slots = data.readUInt32BE(32) ? { 1: 'fx1', 2: 'fx2', 3: 'both' }[data[39]] : undefined
  const version = row && digest === row.sha256 ? row.version : 'file'
  return { id, name, slots, version, file }
}
/** Whether --curve can read this package's instances, as curve() below tells them: an effect by its header's slots, a machine by its descriptors. */
export const hasInstances = ({ root, id, data }) => !!priceFileTarget(id, data, []).slots || machineDescriptors({ root, id }).length > 0

const OVERLOAD = 125 // percent of a frame: no skips up to ~115 on an MKII, drops from ~120 (22 Nov 2026)
/** Readings a state by default (--readings): one 8-s reading could not tell a module's cost from the scene's own scatter
 * (±2.5 points of the longest frame between two readings, REST_NOISE below), and its spread now says how far they agree. */
export const READINGS = 3
/** What a module adds to the longest frame while installed on no track or slot (its `rest`), in percent: the reading
 * installed less the one before it. Under REST_NOISE it is the readings' own scatter (±2.5 between two 8-s readings of one
 * scene on the owner's MKII, 22 November 2026) and counts 0, since the base adds every installed module's rest to the
 * reserve: scatter would charge every set. FM Synth 0.1.4 read +20.3 on a medium pattern. */
export const REST_NOISE = 2
export function restCost(before, atRest) {
  const rest = Math.round(((atRest?.frameMax ?? 0) - (before?.frameMax ?? 0)) * 10) / 10
  return rest >= REST_NOISE ? rest : 0
}
/** The next-instance cost from a curve: `adds` is what the longest frame gained with 1, 2, 3… instances. `each` is the
 * steepest step from the third instance on (a lone second step can be steep while later ones are cheap: Tape Echo 9.2,
 * 16.7, 16.8, 20.5 on a busy Part), `first` the least that, with `each` after it, covers every measured point. */
export function curveFit(adds) {
  const c = adds.map(value => Math.max(0, value)), steps = c.slice(2).map((value, i) => value - c[i + 1])
  const each = Math.max(0, steps.length ? Math.max(...steps) : c.length > 1 ? c[1] - c[0] : c[0] ?? 0)
  const first = Math.max(each, ...c.map((value, n) => value - n * each))
  return { first: tenth(first), each: tenth(each) }
}
/** Stock's own room from three longest-frame readings: the reserve is the busy pattern with every delay awake, and one track's
 *  share is what eight playing tracks add over the empty pattern, divided by eight (a machine is charged net of it). */
export const stockFit = ({ empty, quiet, awake }) => ({ reserve: tenth(Math.max(quiet, awake)), trackStock: tenth(Math.max(0, quiet - empty) / 8) })
// A module machine's row in the machine list when it is the only one installed: STATIC, FLEX, THRU, NEIGHBOR, PICKUP, then it.
export const machinePick = (track, row = 5) => `NO w200 ${track} w300 ${track} ${track} w500 LEFT w400 UP*12 w200 DOWN*${row} w200 YES w800 NO w300`
export const machineToStatic = track => `NO w200 ${track} w300 ${track} ${track} w500 LEFT w400 UP*12 w200 YES w800 NO w300`

/** Where a module's records go: its listed folder, else its draft (sdk/drafts/<id>), so a draft's price and curve travel with
 *  it into its release (Mackity, 25 November 2026, had both copied in by hand). Null when it has neither. */
export function moduleFolder(root, id) {
  for (const at of ['sdk/octatrack/modules', 'sdk/drafts']) if (existsSync(resolve(root, at, id, 'octamod.module.json'))) return resolve(root, at, id)
  return null
}
/** One module's clean result as its price: { record } for CPU_PRICE_RECORD and { cpuPrice } for resources.cpuPrice, or
 *  { problem } saying why not. Writes nothing (module:qualify drafts from it too). */
export function priceRecord({ document, result, base, scene, seconds, measuredAt, readings = 1, inputs, machine = false }) {
  if (result.refused || !result.rolledBack || result.restore || result.inUseError || result.notPlayed || !result.atRestAdds) return { problem: 'the run was not clean' }
  if (document.compatibility?.location === 'Track machine' || machine) return { problem: 'a machine\'s price is what one playing track adds ("machine-render"), read on a track (docs/MODULE_PERFORMANCE.md)' }
  if (document.compatibility?.effectId != null && !result.inUseAdds) return { problem: 'an effect is priced on a slot too, and this run has no reading on one' }
  if (result.version !== 'file' && result.version !== document.version) return { problem: 'this measured the published ' + result.version + ' but the manifest is ' + document.version + '; measure the new build\'s .mwrm' }
  if (!result.inUseAdds && result.inUseWorkload?.kind !== 'same') return { problem: 'a module is priced in use too: name what puts it in use in its manifest\'s resources.inUse, or with --in-use host:COMMAND, keys:STEPS or same:REASON (docs/MODULE_PERFORMANCE.md)' + (result.inUseError ? '; the in-use reading failed: ' + result.inUseError : '') }
  if (!result.before?.allocation || result.before.allocation.unavailable || result.dspMemory === undefined) return { problem: 'the run has no memory map or no DSP memory of the package: price it on a development twin that answers `memory`' }
  const record = { module: document.id, version: document.version, base, scene, ...(inputs ? { inputs } : {}), seconds, ...(readings > 1 ? { readings } : {}), measuredAt, result }
  const { before, atRest, inUse } = result
  const cpuPrice = { value: measuredPrice(result), unit: 'percent-of-frame', measure: 'frame-interrupt', tool: 'npm run device:price -- --write', date: measuredAt.slice(0, 10),
    conditions: (scene + '; base ' + base + '; ' + (readings > 1 ? readings + ' readings of ' + seconds + ' s a state' : seconds + ' s per reading') + '. Frame interrupt ' + before.frame + ' % before, ' + atRest.frame + ' % installed and used nowhere' + (inUse ? ', ' + inUse.frame + ' % ' + (result.inUseWorkload ? 'with ' : 'on ') + result.inUseOn : '') +
      '; CPU meter ' + before.cpu + ' % before, ' + atRest.cpu + ' % at rest' + (inUse ? ', ' + inUse.cpu + ' % in use' : '') + '.').slice(0, 1000),
    source: CPU_PRICE_RECORD }
  return { record, cpuPrice }
}
/** One module's clean curve as its FRAME_COST_RECORD, or { problem }. `wanted`: how many tracks the run asked for. Writes nothing. */
export function curveRecord({ result, version, base, scene, seconds, measuredAt, wanted = 3 }) {
  const { first, each, adds, tracks, notes, points, admission } = result.curve
  // Fewer than three placed is fine when the curve stopped at overload: the module costs what it measured up to there.
  const overloaded = notes.some(note => note.startsWith('stopped after'))
  if ((tracks.length < Math.min(3, wanted) && !overloaded) || !tracks.length || !result.rolledBack || result.restore || result.notPlayed) return { problem: 'fewer than three instances, or the run was not clean' }
  if (result.version !== 'file' && result.version !== version) return { problem: 'this measured the published ' + result.version + ' but the manifest is ' + version }
  // The run's readings as a pricing run's result, which the module page's gauges read for a machine (src/catalog/resource-indicators.ts).
  const use = result.curve.inUse, reading = { id: result.id, version: result.version, packageSha256: result.packageSha256, rolledBack: true,
    before: result.before, atRest: result.atRest, atRestAdds: result.atRestAdds,
    ...(use ? { inUse: use.reading, inUseAdds: added(result.before, use.reading), inUseOn: use.on } : {}),
    ...(result.dspMemory !== undefined ? { dspMemory: result.dspMemory } : {}) }
  return { record: { module: result.id, version, base, scene, seconds, measuredAt, tracks, rest: restCost(result.before, result.atRest), first, each, points, adds, admission, notes,
    ...(result.before && result.atRest ? { result: reading } : {}) } }
}

/** --curve must carry a clean curve and admission run, even without --write. */
export function curveRunProblems(results, wanted = 3) {
  if (!results.length) return ['no curve measurement completed']
  return results.flatMap(result => {
    const prefix = result.id + ': '
    if (!result.curve || result.curve.error) return [prefix + (result.curve?.error ?? 'no curve measurement completed')]
    const made = curveRecord({ result, version: result.version, wanted })
    if (made.problem) return [prefix + made.problem]
    const problem = curveProblem({ module: result.id, points: result.curve.points, admission: result.curve.admission })
    return problem ? [prefix + problem] : []
  })
}

/** --write for one module's result: its price into its manifest, its readings beside it, its line off the pending list. What it did.
 *  A draft (sdk/drafts/<id>) gets the same as a listed module. */
export function writePrice({ root, result, base, scene, seconds, measuredAt, readings = 1, inputs }) {
  const id = result.id, folder = moduleFolder(root, id)
  if (!folder) return 'not written: no sdk/octatrack/modules/' + id + ' or sdk/drafts/' + id
  const manifest = resolve(folder, 'octamod.module.json'), text = readFileSync(manifest, 'utf8'), document = JSON.parse(text)
  const made = priceRecord({ document, result, base, scene, seconds, measuredAt, readings, inputs, machine: machineDescriptors({ root, id }).length > 0 })
  if (made.problem) return 'not written: ' + made.problem
  mkdirSync(dirname(resolve(folder, CPU_PRICE_RECORD)), { recursive: true })
  writeFileSync(resolve(folder, CPU_PRICE_RECORD), JSON.stringify(made.record, null, 2) + '\n')
  document.resources.cpuPrice = made.cpuPrice
  // shortcut: a hand-formatted manifest (an object on one line) comes back as plain two-space JSON; keep it if review asks.
  // modules:check strips the price with the same serialiser to see that nothing else changed (manifestWithoutPrice).
  writeFileSync(manifest, manifestJson(document, text))
  const pendingPath = resolve(root, CPU_PRICE_PENDING_PATH), pending = existsSync(pendingPath) ? JSON.parse(readFileSync(pendingPath, 'utf8')) : null
  const wasPending = Boolean(pending?.pending?.[id])
  if (wasPending) { delete pending.pending[id]; writeFileSync(pendingPath, JSON.stringify(pending, null, 1) + '\n') }
  return 'wrote ' + document.resources.cpuPrice.value + ' % of a frame into ' + relative(root, manifest) + ' and its readings into ' + CPU_PRICE_RECORD + (wasPending ? ', and took it off the pending list' : '')
}

if (import.meta.filename === process.argv[1]) {
  const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, seconds: { type: 'string', default: '8' },
    slot: { type: 'string', default: 'T1' }, 'fx-name': { type: 'string', multiple: true }, base: { type: 'string' }, scene: { type: 'string' }, write: { type: 'boolean' }, memory: { type: 'boolean' }, 'in-use': { type: 'string' }, 'in-use-name': { type: 'string' }, 'in-use-undo': { type: 'string' },
    curve: { type: 'string' }, 'pick-pattern': { type: 'string', default: '2' }, 'measure-pattern': { type: 'string', default: '1' }, 'admission-pattern': { type: 'string' }, limit: { type: 'string', default: String(OVERLOAD) }, 'write-costs': { type: 'boolean' }, stock: { type: 'boolean' }, socket: { type: 'string', default: process.env.MODWERK_DEV_SOCKET ?? '/tmp/modwerk-dev.sock' }, share: { type: 'string', default: '/tmp/modwerk-share.sock' },
    readings: { type: 'string', default: String(READINGS) }, 'key-bus': { type: 'string' } } })
  // Admission is judged on the bank's medium pattern, the curve read on one with room (owner, 23 November 2026): by default the same.
  const admissionPattern = args['admission-pattern'] ?? args['measure-pattern']
  const root = resolve(import.meta.dirname, '..'), seconds = Number(args.seconds), measuredAt = new Date().toISOString()
  const readings = Number(args.readings), inputs = priceInputs(args['key-bus'])
  if (!Number.isInteger(readings) || readings < 1 || readings > 9) throw new Error('--readings takes 1 to 9 readings a state')
  const fxNames = new Map((args['fx-name'] ?? []).map(pair => { const at = pair.indexOf('='); if (at < 1) throw new Error('--fx-name takes ID=NAME, the name the FX chooser shows'); return [pair.slice(0, at), pair.slice(at + 1)] }))
  if ((args.write || args['write-costs']) && !(args.base && args.scene)) throw new Error('--write and --write-costs need --base and --scene: the price names the base and what played (model, project, pattern)')
  const workload = inUseWorkload(args['in-use'], args['in-use-name'], args['in-use-undo'])
  if (workload && positionals.length !== 1) throw new Error('--in-use is one module\'s workload: name exactly one module')
  if (args['write-costs'] && !args.curve && !args.stock) throw new Error('--write-costs writes a curve (--curve T1,T3,T6,T7) or the stock reserve (--stock)')
  // --write with --curve also writes each effect's or machine's curve: its evidence/frame-cost.json and its frame-costs.json line.
  const packages = JSON.parse(readFileSync(resolve(root, 'src/engine/assets/octatrack-module-packages.json'), 'utf8')), catalogue = packages.packages
  // USB Audio's releases have rows of their own, without a runtime id: a release file is known by its hash (USB_AUDIO_MODULE, src/config/usb-audio.ts).
  const usbAudio = Object.values(packages.usbAudio ?? {}).map(row => ({ ...row, id: 'usb-audio-out-tracks-main-cue' }))
  // What admission charges now (frame-costs.json): a curve installs its module with it (measuringCosts).
  const costList = existsSync(resolve(root, FRAME_COSTS_PATH)) ? JSON.parse(readFileSync(resolve(root, FRAME_COSTS_PATH), 'utf8')) : null
  // An ID is a catalogue row; a path to a .mwrm is that file, for a build that is not published yet. In the order given.
  const files = positionals.filter(name => name.endsWith('.mwrm')), ids = positionals.filter(name => !name.endsWith('.mwrm'))
  const unknown = ids.filter(id => !catalogue.some(row => row.id === id)).concat(files.filter(file => !existsSync(file)))
  if (unknown.length) throw new Error('No USB package for ' + unknown.join(', '))
  const chosen = positionals.length
    ? positionals.map(name => name.endsWith('.mwrm') ? priceFileTarget(resolve(name), readFileSync(name), [...catalogue, ...usbAudio]) : catalogue.find(row => row.id === name))
    : catalogue.filter(row => !row.requiredBase)
  // All the readings are one turn on the unit (scripts/unit-queue.mjs); the trials below run inside it.
  await takeUnitTurn({ note: 'device:price ' + chosen.map(row => row.id).join(' ').slice(0, 100), command: 'npm run device:price -- ' + process.argv.slice(2).join(' ').slice(0, 300),
    expectMs: Math.max(10, (2 + readings) * chosen.length) * 60000 })
  const wait = ms => new Promise(done => setTimeout(done, ms))
  const send = line => new Promise((done, fail) => { // one line to the session, its whole reply
    let reply = ''; const socket = connect(args.socket, () => socket.write(line + '\n'))
    socket.setTimeout(30000, () => socket.destroy(new Error('The session did not answer "' + line + '" in 30 s.')))
    socket.on('data', chunk => { reply += chunk }).on('end', () => done(reply)).on('error', fail)
  })
  // `count` readings of one state (--readings for the before, at-rest and in-use states; the curve, the admission runs and
  // --stock take one a point). Each is STOP, PLAY, a new guard window, a meter reading about every second, the window, STOP.
  // STOP first: PLAY on a unit that is already playing pauses it, and that reading would be the stopped frame (frame 24 %,
  // longest 32 % where the pattern plays at 75 %: the first module of a run read a false rest of 13 to 18, 23 November 2026).
  const measure = async (count = 1) => {
    const taken = []
    for (let n = 0; n < count; n++) {
      await send('STOP w500 PLAY w2000 guard')
      let text = '', stopped = 0
      const samples = Math.max(3, Math.round(seconds))
      for (let i = 0; i < samples; i++) { await wait(seconds * 1000 / samples); text += await send('stats'); if (notPlaying(await send('state'))) stopped++ }
      const text2 = await send('guard')
      await send('STOP w500')
      if (stopped) throw new NotPlayed(`the transport was stopped at ${stopped} of ${samples} checks during a reading, so it measured no pattern: nothing was priced`)
      taken.push(reading(text2 + text))
    }
    const load = combined(taken) // the memory map on every reading (--memory is kept for older notes: it is always on)
    try {
      return { ...load, allocation: allocationReading(await send('memory')) }
    } catch {
      return { ...load, allocation: { unavailable: 'The development base did not answer the allocation read.' } }
    }
  }
  const slotNames = async (track = args.slot) => /^(.+?)\s{2,}(.+)$/.exec((await send('ui')).split('\n').map(line => line.replace(/^[> ]+/, '')).find(line => line.startsWith(track + ' '))?.slice(track.length + 1).trim() ?? '') ?? [] // [, FX1, FX2]
  // The guard's refusal count, from the symbols of the build `boot DIR` last started (device.mjs keeps its path): a refused
  // machine pick shows nothing else over USB. Undefined when that build is not the one running.
  const refusals = async () => {
    try {
      const dir = readFileSync(resolve(homedir(), '.cache/modwerk-octatrack/last-boot'), 'utf8').trim()
      const at = JSON.parse(readFileSync(resolve(dir, 'symbols.json'), 'utf8'))['core:mw_cpu_refusals']
      const word = (await send('mem:0x' + at.toString(16) + ':4')).trim()
      return /^[0-9a-f]{8}$/.test(word) ? parseInt(word, 16) : undefined
    } catch { return undefined }
  }
  // The trig masks of a pattern of the current bank (1 to 16; machine_registry.c's PATTERN_STRIDE and PATTERN_TRACK): a module
  // that writes trigs (VECTOR) leaves them after its trial's rollback, and the next reading would measure them as stock.
  const trigMasks = async pattern => {
    const bank = parseInt((await send('mem:0x46c82456:4')).trim(), 16), masks = []
    for (let track = 0; track < 8; track++) masks.push((await send('mem:0x' + (bank + (Number(pattern) - 1) * 0x8ed8 + track * 0x91a).toString(16) + ':8')).trim())
    return masks.join(' ')
  }
  const patternTrigs = async () => { let all = ''; for (const pattern of new Set([args['pick-pattern'], args['measure-pattern'], admissionPattern])) all += (await trigMasks(pattern)) + ' | '; return all }
  // --curve: the module on 1, 2, 3… of these empty tracks (their slots for an effect), each picked on the empty pattern
  // (--pick-pattern, where admission has room) and read on the busy one (--measure-pattern): what the longest frame gains.
  const curve = async (row, result) => {
    const tracks = args.curve.split(',').map(track => track.trim().toUpperCase()), fx = { fx1: '1', fx2: '2', both: '2' }[row.slots]
    const machine = !fx && machineDescriptors({ root, id: row.id }).length > 0
    if (!fx && !machine) return { error: 'not an effect or a machine: no curve' }
    const name = (fxNames.get(row.id) ?? row.name).replaceAll(' ', '_'), was = {}, points = [result.atRest.frameMax], placed = [], notes = []
    if (fx) for (const track of tracks) { was[track] = (await slotNames(track))[Number(fx)]; if (!was[track]) return { error: 'could not read what ' + track + ' FX' + fx + ' runs' } }
    let skipped = result.atRest.skipped // the guard's count runs since boot: a reading skipped only when it grew
    let notPlayed
    // A machine's further instances are judged by the Part's CPU allowance too, by the price its descriptor carries (Grain 0.1.3:
    // 35 a track against 45, owner 26 November 2026), whatever the table books: the curve's picks run at 400 % (eight tracks at 50; --limit and the stop at a dropped render
    // still guard the unit), and the
    // allowance it had is back before the admission runs, which judge as a player's pick is judged.
    const allowed = machine ? allowanceOf(await send('cpu')) : undefined
    if (allowed !== undefined) { await send('cpu:400'); notes.push(`the Part's CPU allowance at 400 % for the curve's picks, back to ${allowed} % for the admission runs`) }
    let inUse
    for (const track of tracks) {
      // Stopped, admission judges a pick by what the unit last played: play the empty pattern first, so it has room.
      await send(`PATTERN+TRIG${args['pick-pattern']} w600 PLAY w5000 STOP w600`)
      const before = await refusals()
      if (fx) { const failed = pickFailure(await send(`pick:${track}:FX${fx}:${name}`)); if (failed) { notes.push(track + ': ' + failed); break } }
      else {
        await send(machinePick(track))
        const after = await refusals()
        if (before === undefined || after === undefined) notes.push(track + ': not verified (no symbols for the running base)')
        else if (after !== before) { notes.push(track + ': refused'); await send(machineToStatic(track)); break }
      }
      placed.push(track)
      await send(`PATTERN+TRIG${args['measure-pattern']} w600`)
      let load
      try { load = await measure() } catch (error) { if (!(error instanceof NotPlayed)) throw error; notPlayed = track + ': ' + error.message; notes.push(notPlayed); break }
      points.push(load.frameMax)
      // The first instance is the module in use, read as a pricing run reads it: the gauges of a machine, which no plain run prices.
      if (!inUse) inUse = { reading: load, on: track + (fx ? ' FX' + fx : ' playing it') }
      // Past where renders drop the guard's skips distort the reading, and the unit should not sit in overload: stop there.
      const dropped = load.skipped - skipped; skipped = load.skipped
      if (dropped > 0 || load.frameMax > Number(args.limit)) { notes.push(`stopped after ${track}: longest frame ${load.frameMax} %, ${dropped} renders skipped`); break }
    }
    for (const track of placed) {
      if (!fx) { await send(machineToStatic(track)); continue }
      const back = await send(`pick:${track}:FX${fx}:${was[track].replaceAll(' ', '_')}`)
      if (pickFailure(back)) notes.push('restore ' + track + ': ' + pickFailure(back))
    }
    if (allowed !== undefined) await send('cpu:' + allowed)
    // The admission run (owner, 23 November 2026: a refused pick, a silent module, a stall and a crash all cost the player): the
    // module alone on the first track, picked stopped after the pattern has played, as a player would, on the empty pattern and
    // on the medium one; an admitted pick then plays a reading. modules:check holds a release to both, with nothing dropped.
    const admission = []
    const troubles = async () => { try { const h = JSON.parse((await send('health')).trim().split('\n').pop()).health; return h.stalls + h.stall + h.crash } catch { return undefined } }
    for (const [pattern, number] of [['empty', args['pick-pattern']], ['medium', admissionPattern]]) {
      const track = tracks[0], run = { pattern, number: Number(number), track, seconds }
      await send(`PATTERN+TRIG${number} w600 PLAY w5000 STOP w600`)
      const before = await refusals()
      if (fx) { const failed = pickFailure(await send(`pick:${track}:FX${fx}:${name}`)); run.admitted = !failed; if (failed) run.why = failed }
      else {
        await send(machinePick(track))
        const after = await refusals()
        run.admitted = before === undefined || after === undefined ? null : after === before
        if (run.admitted === null) run.why = 'no symbols for the running base, so a refusal cannot be read'
        if (run.admitted === false) await send(machineToStatic(track))
      }
      if (run.admitted) {
        const was0 = await troubles()
        let load
        try { load = await measure() } catch (error) { if (!(error instanceof NotPlayed)) throw error; notPlayed ??= pattern + ' admission: ' + error.message; run.admitted = null; run.why = error.message }
        const now = await troubles()
        if (load) Object.assign(run, { frameMax: load.frameMax, frame: load.frame, dropped: load.skipped - skipped, stalls: was0 === undefined || now === undefined ? null : now - was0 })
        if (load) skipped = load.skipped
        if (!fx) await send(machineToStatic(track))
        else { const back = await send(`pick:${track}:FX${fx}:${was[track].replaceAll(' ', '_')}`); if (pickFailure(back)) notes.push('restore ' + track + ': ' + pickFailure(back)) }
      }
      admission.push(run)
    }
    await send(`PATTERN+TRIG${args['measure-pattern']} w600`)
    const adds = points.slice(1).map(point => tenth(point - points[0]))
    return { tracks: placed, points, adds, ...curveFit(adds), notes, admission, ...(inUse ? { inUse } : {}), ...(notPlayed ? { notPlayed } : {}) }
  }
  // --stock: what stock alone needs, so module admission leaves it room (owner, 22 November 2026) and a base that makes stock
  // cheaper gives modules more by itself: the longest frame on the empty pattern, on the busy one (eight tracks playing samples,
  // the caller's scene) with the delays quiet, and with every delay's send open (the reserve). The Part is reloaded after, so
  // run it on a Part whose working copy equals its saved one.
  if (args.stock) {
    await send(`PATTERN+TRIG${args['pick-pattern']} w600`); const empty = await measure()
    await send(`PATTERN+TRIG${args['measure-pattern']} w600`); const quiet = await measure()
    await send([1, 2, 3, 4, 5, 6, 7, 8].map(t => `T${t} w150 FX2 w250 encF+40 w150`).join(' ') + ' w2000')
    const awake = await measure()
    await send('reload'); await send('part2 part1')
    const stock = stockFit({ empty: empty.frameMax, quiet: quiet.frameMax, awake: awake.frameMax })
    console.log(`stock: empty ${empty.frameMax} %, eight tracks ${quiet.frameMax} %, delays awake ${awake.frameMax} % -> reserve ${stock.reserve}, a track ${stock.trackStock}` +
      (awake.skipped > quiet.skipped ? ' (the delays-awake reading skipped renders: the scene is past what stock holds)' : ''))
    if (args['write-costs']) {
      const path = resolve(root, FRAME_COSTS_BASE_PATH), list = JSON.parse(readFileSync(path, 'utf8'))
      writeFileSync(path, frameCostsJson({ ...list, stock: { ...list.stock, ...stock, measured: `${args.scene}; base ${args.base}; ${seconds} s a reading; ${measuredAt.slice(0, 10)} (npm run device:price -- --stock)` } }))
      writeFileSync(resolve(root, FRAME_COSTS_PATH), generateFrameCosts(root))
      console.log('stock: wrote the reserve into ' + FRAME_COSTS_BASE_PATH + ' and regenerated ' + FRAME_COSTS_PATH)
    }
    if (!positionals.length) process.exit(0)
  }
  const results = []
  if (args.curve) await send(`PATTERN+TRIG${args['measure-pattern']} w600`) // the baseline on the pattern the curve is read on
  for (const row of chosen) {
    const packagePath = row.file ?? resolve(root, 'public', row.path)
    const packageSha256 = createHash('sha256').update(readFileSync(packagePath)).digest('hex')
    if (row.sha256 && packageSha256 !== row.sha256) throw new Error('Package SHA-256 differs from the release catalogue for ' + row.id)
    const trigs = await patternTrigs(), before = await measure(readings), result = { id: row.id, version: row.version, packageSha256, before }
    try { result.dspMemory = dspMemory(readFileSync(packagePath)) } catch (error) { result.dspMemoryError = error.message.slice(0, 200) }
    // A curve: one-package set with the measuring table (measuringCosts, the header); otherwise a plain trial, which sends none.
    const measuring = args.curve ? measuringCosts(costList, row.id) : null, costsFile = resolve(tmpdir(), `modwerk-price-costs-${process.pid}.json`)
    if (measuring) writeFileSync(costsFile, JSON.stringify(measuring))
    const device = (...rest) => spawn(process.execPath, [resolve(root, 'scripts/device.mjs'), ...rest, '--socket', args.share])
    const trial = measuring ? device('set', packagePath, '--costs', costsFile, '--seconds', '600') : device('try', packagePath, '--seconds', '600')
    let log = ''; trial.stdout.on('data', chunk => { log += chunk }); trial.stderr.on('data', chunk => { log += chunk })
    const ended = new Promise(done => trial.on('exit', done))
    // A large package uploads for a minute: wait for the trial or the try's own end, never cut an upload short
    // (a 30 s limit here once interrupted Tape Echo's at 57 % and left the unit's sync dialog standing).
    let over = false; ended.then(() => { over = true })
    for (let i = 0; i < 600 && !over && !/slot running/.test(log); i++) await wait(500)
    if (!/slot running/.test(log)) {
      result.refused = log.split('\n').find(line => /refused|rejected/i.test(line))?.trim().slice(0, 200)
      if (!over || !result.refused) { // not a plain refusal: the unit may hold half an upload
        console.log(row.id + ': the trial neither started nor was refused. Stopped; run `npm run device -- recover --socket ' + args.share + '`.\n' + log.slice(-400))
        break
      }
    }
    if (!result.refused) try {
      await wait(2000)
      result.atRest = await measure(readings); result.atRestAdds = added(before, result.atRest)
      const fx = { fx1: '1', fx2: '2', both: '2' }[row.slots]
      if (fx) try { // an effect: on the slot, measured, and the slot's own effect picked back
        if (workload) throw new Error('an effect is read on its slot (--slot): --in-use is for a module that is not an effect')
        const was = (await slotNames())[Number(fx)]
        if (!was) throw new Error('could not read what ' + args.slot + ' FX' + fx + ' runs, so nothing was picked')
        // The chooser shows the effect descriptor's name, which can differ from the package's (Ring SC: "RINGMOD SC", its
        // package "SC Ringmod"): --fx-name ID=NAME names it. A pick that fails must not be measured as the effect in use.
        const name = fxNames.get(row.id) ?? row.name, failed = pickFailure(await send(`pick:${args.slot}:FX${fx}:${name.replaceAll(' ', '_')}`))
        if (failed) throw new Error('picking ' + name + ': ' + failed)
        result.inUse = await measure(readings); result.inUseAdds = added(before, result.inUse); result.inUseOn = args.slot + ' FX' + fx
        const back = await send(`pick:${args.slot}:FX${fx}:${was.replaceAll(' ', '_')}`)
        if (/error|refus|timed out/i.test(back)) result.restore = 'picking ' + was + ' back: ' + back.trim().slice(0, 120)
      } catch (error) { result.inUseError = error.message.slice(0, 200) }
      else if (workload ?? manifestWorkload(root, row.id)) try { // anything else: the workload --in-use or its manifest names
        const workload = args['in-use'] ? inUseWorkload(args['in-use'], args['in-use-name'], args['in-use-undo']) : manifestWorkload(root, row.id)
        if (workload.kind === 'same') result.inUseWorkload = workload
        else {
          result.inUseWorkload = workload; result.inUseOn = workload.name
          let host
          if (workload.kind === 'keys') await send(workload.steps)
          else {
            host = spawn(workload.command, { shell: true, stdio: 'ignore' })
            const exited = new Promise(done => host.on('exit', code => done(code ?? 'signal')))
            const early = await Promise.race([exited, wait(3000).then(() => null)])
            if (early !== null) throw new Error('the --in-use command ended before the reading (exit ' + early + ')')
          }
          try { result.inUse = await measure(readings); result.inUseAdds = added(before, result.inUse) }
          finally {
            if (host) { host.kill('SIGINT'); await wait(1000); if (host.exitCode === null) host.kill('SIGTERM') }
            if (workload.undo) await send(workload.undo)
          }
        }
      } catch (error) { result.inUseError = error.message.slice(0, 200) }
      if (args.curve) {
        result.curve = await curve(row, result)
        if (result.curve.notes?.some(note => note.startsWith('restore'))) result.restore = result.curve.notes.join('; ')
        if (result.curve.notPlayed) result.notPlayed = result.curve.notPlayed
      }
    } catch (error) { // the at-rest reading did not play: roll the trial back below, then stop
      if (!(error instanceof NotPlayed)) throw error
      result.notPlayed = 'at rest: ' + error.message; delete result.atRestAdds
    }
    await send('STOP w500')
    trial.kill('SIGINT') // rolls the trial back
    await ended
    // Windows sends a child no SIGINT: kill() ends it before its handler rolls back, and the trial stays on the unit.
    // Roll it back as `npm run device -- recover` does, which finds the trial and leaves it for normal.
    if (!result.refused && !rolledBackIn(log) && process.platform === 'win32') {
      const recover = device('recover'); recover.stdout.on('data', chunk => { log += chunk }); recover.stderr.on('data', chunk => { log += chunk })
      await new Promise(done => recover.on('exit', done))
    }
    result.rolledBack = rolledBackIn(log) || Boolean(result.refused) // a refused module was never in
    // The measuring table outlives the rollback: offer the package once more with this checkout's table and roll it back a second later.
    if (measuring && /frame costs/.test(log)) {
      let back = ''; const again = device('set', packagePath, '--seconds', '1')
      again.stdout.on('data', chunk => { back += chunk }); again.stderr.on('data', chunk => { back += chunk })
      await new Promise(done => again.on('exit', done))
      if (!/frame costs/.test(back) || !/rolled back/.test(back)) result.restore = `the unit may still judge ${row.id} by the measuring table (each 0): ` +
        `put this checkout's table back with npm run device -- set ${packagePath} --seconds 1 --socket ${args.share}`
    }
    if (measuring) try { unlinkSync(costsFile) } catch { /* already gone */ }
    // Both can be needed: keep the table note when the trigs note follows it.
    if ((await patternTrigs()) !== trigs) result.restore = [result.restore, 'it wrote trigs into pattern ' + [...new Set([args['pick-pattern'], args['measure-pattern'], admissionPattern])].join(' or ') +
      ', which its rollback left: clear them (or reload the project without saving) and measure it on a scratch pattern'].filter(Boolean).join('; and ')
    results.push(result)
    // Written after every module: a unit that hangs on the next one must not take the finished readings with it.
    if (args.out) writeFileSync(args.out, JSON.stringify({ base: args.base, scene: args.scene, inputs, seconds, readings, slot: args.slot, measuredAt, results }, null, 1) + '\n')
    const signed = value => (value >= 0 ? '+' : '') + value
    if (result.notPlayed) console.log(row.id.padEnd(28) + 'NOT MEASURED: ' + result.notPlayed + '. Stopped; check that the pattern plays (npm run device -- state) and run it again')
    else console.log(row.id.padEnd(28) + (result.refused ? 'not installed: ' + result.refused : `at rest frame ${signed(result.atRestAdds.frame)}, cpu ${signed(result.atRestAdds.cpu)}` +
      (result.inUseAdds ? `; in use frame ${signed(result.inUseAdds.frame)}, cpu ${signed(result.inUseAdds.cpu)}, DSP ${signed(result.inUseAdds.dsp1to4)}/${signed(result.inUseAdds.dsp5to8)}` + (result.inUseAdds.dsp1to4Peak === undefined ? '' : ` (peak ${signed(result.inUseAdds.dsp1to4Peak)}/${signed(result.inUseAdds.dsp5to8Peak)})`) : '') + (result.inUseError ? '; in use: ' + result.inUseError : '') +
      (result.restore ? '; ' + result.restore : '') + (result.rolledBack ? '' : '; THE TRIAL DID NOT ROLL BACK: stop and look')))
    if (!result.rolledBack || result.restore || result.notPlayed) break // never go on over a unit left in a state nobody chose
  }
  if (args.out) writeFileSync(args.out, JSON.stringify({ base: args.base, scene: args.scene, inputs, seconds, readings, slot: args.slot, measuredAt, results }, null, 1) + '\n')
  if (args.curve) for (const problem of curveRunProblems(results, args.curve.split(',').length)) {
    console.error('curve FAILED: ' + problem)
    process.exitCode = 1
  }
  if (args.write) for (const result of results) console.log(result.id.padEnd(28) + writePrice({ root, result, base: args.base, scene: args.scene, seconds, measuredAt, readings, inputs }))
  for (const result of results.filter(result => result.curve && !result.curve.error)) {
    const { first, each, adds, tracks, notes } = result.curve, wanted = args.curve.split(',').length
    const rest = restCost(result.before, result.atRest)
    console.log(result.id.padEnd(28) + `curve on ${tracks.join(' ')}: +${adds.join(', +')} -> rest ${rest}, first ${first}, each ${each}` + (notes.length ? ' (' + notes.join('; ') + ')' : ''))
    const problem = curveProblem({ module: result.id, points: result.curve.points, admission: result.curve.admission })
    console.log(result.id.padEnd(28) + 'admission: ' + result.curve.admission.map(run => run.pattern + ' ' + (run.admitted ? `admitted, longest frame ${run.frameMax} %, ${run.dropped} dropped, ${run.stalls} stalls` : run.admitted === false ? 'REFUSED' : 'not verified')).join('; ') +
      (problem ? '\n' + ''.padEnd(28) + 'NOT RELEASABLE: ' + problem : ''))
    if (problem) process.exitCode = 1 // the test procedure's step 9 stops here: this build does not carry a release
    if (!args['write-costs'] && !args.write) continue
    // A listed module's folder, else its draft's: the curve travels with the draft (moduleFolder).
    const folder = moduleFolder(root, result.id)
    const version = folder ? JSON.parse(readFileSync(resolve(folder, 'octamod.module.json'), 'utf8')).version : result.version
    const made = curveRecord({ result, version, base: args.base, scene: args.scene, seconds, measuredAt, wanted })
    if (made.problem) { console.log(result.id.padEnd(28) + 'curve not written: ' + made.problem); continue }
    const measured = `${result.id} ${version} on ${tracks.join(' ')}: ${args.scene}; base ${args.base}; ${seconds} s a reading; ${measuredAt.slice(0, 10)} (npm run device:price -- --curve)`
    let wrote
    if (args.write && folder) { // the release's own record, which module:doctor and modules:check hold its version to
      const record = resolve(folder, FRAME_COST_RECORD)
      mkdirSync(dirname(record), { recursive: true })
      writeFileSync(record, JSON.stringify(made.record, null, 2) + '\n')
      wrote = 'wrote first ' + first + ', each ' + each + ' into ' + relative(root, record)
    } else { // --write-costs: the base's own list (a base-bound module, or the base owner's reading of a published version)
      const path = resolve(root, FRAME_COSTS_BASE_PATH), list = JSON.parse(readFileSync(path, 'utf8'))
      writeFileSync(path, frameCostsJson({ ...list, costs: { ...list.costs, [result.id]: { rest, first, each, points: adds, measured } } }))
      wrote = 'wrote first ' + first + ', each ' + each + ' into ' + FRAME_COSTS_BASE_PATH
    }
    writeFileSync(resolve(root, FRAME_COSTS_PATH), generateFrameCosts(root)) // as npm run modules:generate would
    console.log(result.id.padEnd(28) + wrote + ', and regenerated ' + FRAME_COSTS_PATH)
  }
}
