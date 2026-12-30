#!/usr/bin/env node
// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// What a module costs an Octatrack, measured on a unit: the frame interrupt's share, the CPU meter and both DSPs,
// before the module, with it installed but used nowhere (at rest), and for an effect on one slot (in use).
//   npm run device:price -- [--memory] [--out FILE.json] [--base ID --scene TEXT] [--seconds 8] [--readings 3] [--key-bus live|silent] [--slot T1] [--fx-name ID=NAME…] ID|FILE.mwrm…   (none: every USB package)
//   Each state (before, at rest, in use) is --readings readings of --seconds: the record keeps their means, the highest longest
//   frame and DSP peak, and each figure's spread. --key-bus says whether the scene plays into the key bus a key-bus effect reads.
//   --curve T1,T3,T6,T7 [--pick-pattern 2] [--measure-pattern 1] [--admission-pattern N] [--limit 125] [--write-costs]: what the longest frame gains with the module on
//   1, 2, 3… of those empty tracks (machines) or their slots (effects), each picked on the empty pattern and read on the medium one
//   (under MEDIUM_FLOOR with stock alone, it takes or grid-records one, and clears the one it recorded at the end: mediumPattern),
//   and the next-instance cost from it (curveFit: `first`, then `each`); it stops at the first skipped render or past --limit % (lower it
//   for a run nobody watches: a frame interrupt past about 130 % can stop the DSP frames until a power cycle); --write saves it as the module's evidence/frame-cost.json, --write-costs into the base's own frame-costs-base.json;
//   either regenerates frame-costs.json (as npm run modules:generate does), which admission charges.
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
// Each test restores the starting set. Base-bound packages are left out:
// a twin does not trust them (docs/OCTATRACK_DRIVING.md).
// A machine's in-use cost is read only by --curve, as the only module of its test (its row in the list is then the sixth).
// shortcut: a machine's price for octamod.module.json is not written here, read it with `cpu` on the track. Nor is its meter cost
// (resources.cpuMeter): read `health` against the track on Flex by hand (docs/MODULE_PERFORMANCE.md); add it with the same step.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { connect } from 'node:net'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { CPU_PRICE_PENDING_PATH, CPU_PRICE_RECORD, FRAME_COSTS_BASE_PATH, FRAME_COSTS_PATH, FRAME_COST_RECORD, frameCostsJson, generateFrameCosts, machineDescriptors, manifestJson, measuredPrice, curveProblem, MEDIUM_FLOOR } from './module-cpu-price.mjs'
import { takeUnitTurn } from './unit-queue.mjs'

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
  const core1 = /^core 1 \(T1-4\): (\d+) of \d+ words/m.exec(text)
  const core0 = /^core 0 \(T5-8\): (\d+) of \d+ words/m.exec(text)
  if (!pool || !core1 || !core0) return { unavailable: 'The development base did not report the module pool and both DSP program arenas.' }
  return { modulePoolBytes: Number(pool[1]), dspProgramWordsT1to4: Number(core1[1]), dspProgramWordsT5to8: Number(core0[1]) }
}
// Both test and test-set print this after activation and USB settlement. A progress line says nothing about the FX slot.
export const testStartedIn = log => /^test: [0-9a-f]{16}… running$/m.test(log)
/** Whether a test's output shows it rolled back: `test` says so on SIGINT, `device -- recover` by leaving the test for normal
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
/** A reading the transport stopped in is taken once more. After test:procedure's soak (MIDI START and STOP, program changes) and
 *  its Part RELOAD, the next PLAY on the author's MKII stopped by itself after 2 to 3 s, once, with no module installed (3 December
 *  2026), so step 9 failed every run. A module that stops the transport stops the second reading too, and nothing is priced. */
export const READING_TRIES = 2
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

/** A file test uses the package header for its name and slots (loader.c). Its runtime id
 * also identifies a published module when the filename is a version or was renamed. */
export function priceFileTarget(file, data, catalogue) {
  if (data.length < 68 || data.toString('ascii', 0, 4) !== 'MWRM') throw new Error('Not an Octatrack runtime package: ' + file)
  const digest = createHash('sha256').update(data).digest('hex')
  const row = catalogue.find(entry => entry.module === data.toString('hex', 28, 32) || entry.sha256 === digest)
  const id = row?.id ?? basename(file, '.mwrm')
  const name = data.toString('latin1', 50, 66).split('\0', 1)[0] || row?.name || id
  const slots = data.readUInt32BE(32) ? { 1: 'fx1', 2: 'fx2', 3: 'both' }[data[39]] : undefined
  const version = row && digest === row.sha256 ? row.version : 'file'
  return { id, name, slots, module: data.toString('hex', 28, 32), version, file }
}
/** The live FX id is the installed module's inventory handle, not its package ID or descriptor name. */
export const effectHandleIn = (inventory, moduleId) => inventory.find(module => module.module === moduleId && module.handle !== 0xff)?.handle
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
// A module machine's row in the machine list when it is the only one installed: STATIC, FLEX, THRU, NEIGHBOR, PICKUP, then it.
export const machinePick = (track, row = 5) => `NO w200 ${track} w300 ${track} ${track} w500 LEFT w400 UP*12 w200 DOWN*${row} w200 YES w800 NO w300`
export const machineToStatic = track => `NO w200 ${track} w300 ${track} ${track} w500 LEFT w400 UP*12 w200 YES w800 NO w300`
/** Where track `track` (0 to 7) keeps its machine in the current Part (`part`, 0 to 3, as 0x80000003 holds it) of the bank at
 *  `bank`, as machine_registry.c's owner() reads it: the type byte (FLEX or STATIC, 0 or 1, under a module machine), then
 *  the three signature bytes that name the module's machine. */
export const trackMachineAt = (bank, part, track) => {
  const at = bank + 0x8ed80 + (part & 3) * 6322 // PART_OFF, PART_STRIDE
  return { type: at + 0x22 + track, signature: at + 60 + 30 * track } // SIG
}
// The medium pattern --curve builds when the measure pattern reads under MEDIUM_FLOOR (owner, 7 December 2026; built by hand
// that day it read 78.1 % of a frame with stock alone): a trig on steps 1, 5, 9 and 13 of T1 to T6, grid-recorded on an empty
// pattern of the bank, and cleared when the run ends (clearMedium), so that a later project save cannot keep it. A trig on a track with no sample loads the frame but makes no sound.
export const MEDIUM_TRACKS = [1, 2, 3, 4, 5, 6], MEDIUM_STEPS = [1, 5, 9, 13]
/** A pattern's eight trig masks (hex, as `mem` answers) -> how many trigs each track has. */
export const trigCounts = masks => masks.map(hex => [...BigInt('0x' + (hex.replace(/[^0-9a-f]/gi, '') || '0')).toString(2)].filter(bit => bit === '1').length)
const builtMedium = counts => counts.every((count, i) => count === (MEDIUM_TRACKS.includes(i + 1) ? MEDIUM_STEPS.length : 0))
/** The medium pattern on the current bank: one built earlier, else built now on the first empty pattern not in `skip`.
 *  `masksOf(pattern)` reads a pattern's eight trig masks. -> { pattern, built }, or throws why there is none. A remote REC can
 *  be lost (docs/OCTATRACK_DRIVING.md), so the first trig shows that grid recording is on before the rest go in. */
export async function mediumPattern({ send, masksOf, skip = [] }) {
  let empty
  for (let pattern = 1; pattern <= 16; pattern++) {
    if (skip.includes(pattern)) continue
    const counts = trigCounts(await masksOf(pattern))
    if (builtMedium(counts)) return { pattern, built: false }
    if (!empty && counts.every(count => count === 0)) empty = pattern
  }
  if (!empty) throw new Error('no empty pattern in this bank to build the medium pattern on: clear one, or pass --measure-pattern with a medium one (docs/TEST_PROCEDURE.md#a-test-bank)')
  await send(`PATTERN+TRIG${empty} w600`)
  for (let tries = 0; trigCounts(await masksOf(empty))[0] !== 1; tries++) {
    if (tries === 3) throw new Error(`grid recording did not take on pattern ${empty}: T1 has no single trig after three REC presses. Look at the unit (REC may still be on)`)
    await send('REC w300 T1 w150 TRIG1 w150')
  }
  await send(MEDIUM_TRACKS.map(track => `T${track} w150 ` + MEDIUM_STEPS.filter(step => track > 1 || step > 1).map(step => 'TRIG' + step).join(' ')).join(' w150 ') + ' w150 REC w300')
  const counts = trigCounts(await masksOf(empty))
  if (!builtMedium(counts)) throw new Error(`pattern ${empty} took the wrong trigs (${counts.map((count, i) => `T${i + 1} ${count}`).join(', ')}; ${MEDIUM_STEPS.length} each on T1-T6 wanted). Look at the unit (REC may still be on), clear the pattern and run again`)
  return { pattern: empty, built: true }
}
/** Empties the pattern mediumPattern built: the same trigs toggled off. One that no longer holds exactly those is left alone,
 *  since toggling would add trigs to it. Throws unless the pattern ends empty. */
export async function clearMedium({ send, masksOf, pattern }) {
  const counts = async () => trigCounts(await masksOf(pattern)), byHand = `clear pattern ${pattern} by hand, or reload the project without saving it`
  if (!builtMedium(await counts())) throw new Error(`pattern ${pattern} no longer holds just the medium pattern's trigs, so they were left: ${byHand}`)
  await send(`PATTERN+TRIG${pattern} w600`)
  for (let tries = 0; (await counts())[0] !== MEDIUM_STEPS.length - 1; tries++) {
    if (tries === 3) throw new Error(`grid recording did not take, so pattern ${pattern} still holds the medium pattern's trigs: ${byHand}`)
    await send('REC w300 T1 w150 TRIG1 w150')
  }
  await send(MEDIUM_TRACKS.map(track => `T${track} w150 ` + MEDIUM_STEPS.filter(step => track > 1 || step > 1).map(step => 'TRIG' + step).join(' ')).join(' w150 ') + ' w150 REC w300')
  if ((await counts()).some(count => count)) throw new Error(`pattern ${pattern} still holds trigs (REC may still be on): ${byHand}`)
}
/** Whether a machine pick took, from the track's machine (its type byte and signature, as hex) before and after it: it took
 *  when they changed and the type is FLEX or STATIC. Undefined when either could not be read. */
export const machineTook = (was, now) => was === undefined || now === undefined ? undefined : now !== was && /^0[01]/.test(now)
/** A machine pick's verdict, from the guard's refusal count before and after it (`before`, `after`) and the track's machine
 *  (`was`, `now`). A pick refused for the CPU budget moves the count. A package not bound to the running base is refused
 *  at the pick without moving it (MKI, 6 December 2026), so only the track's machine says so. */
export const pickVerdict = ({ before, after, was, now }) => {
  if (before !== undefined && after !== undefined && after !== before) return { admitted: false, why: 'refused' }
  const took = machineTook(was, now)
  if (took === false) return { admitted: false, why: 'refused without a count: the track does not run the machine (is the package bound to the running base?)' }
  if (took === undefined && (before === undefined || after === undefined)) return { admitted: null, why: 'not verified: no symbols for the running base, and the track\'s machine could not be read' }
  return { admitted: true }
}

/** Where a module's records go: its listed folder, else its draft (sdk/drafts/<id>), so a draft's price and curve travel with
 *  it into its release (Mackity, 25 November 2026, had both copied in by hand). Null when it has neither. */
export function moduleFolder(root, id) {
  for (const at of ['sdk/octatrack/modules', 'sdk/drafts']) if (existsSync(resolve(root, at, id, 'octamod.module.json'))) return resolve(root, at, id)
  return null
}
/** Why a result has no folder to write into: a package not in the catalogue takes its id from its file name (priceFileTarget). */
export const noFolder = id => 'no sdk/octatrack/modules/' + id + ' or sdk/drafts/' + id + ' (a package not in the catalogue takes its id from its file name: name the file <module id>.mwrm)'
/** Where a curve goes: 'folder' (the module's evidence) on --write, 'base' (frame-costs-base.json) only on --write-costs, else
 *  null: a --write with no folder writes nothing, since the shared base table is not a module run's to change. */
export const curveWriteTo = ({ write, writeCosts, folder }) => write && folder ? 'folder' : writeCosts ? 'base' : null
/** One module's clean result as its price: { record } for CPU_PRICE_RECORD and { cpuPrice } for resources.cpuPrice, or
 *  { problem } saying why not. Writes nothing (module:qualify drafts from it too). */
export function priceRecord({ document, result, base, scene, seconds, measuredAt, readings = 1, inputs, machine = false }) {
  if (result.refused || !result.rolledBack || result.restore || result.inUseError || result.notPlayed || !result.atRestAdds) return { problem: 'the run was not clean' }
  if (document.compatibility?.location === 'Track machine' || machine) return { problem: 'a machine\'s price is what one playing track adds ("machine-render"), read on a track (docs/MODULE_PERFORMANCE.md)' }
  if (document.compatibility?.effectId != null && !result.inUseAdds) return { problem: 'an effect is priced on a slot too, and this run has no reading on one' }
  if (result.version !== 'file' && result.version !== document.version) return { problem: 'this measured the published ' + result.version + ' but the manifest is ' + document.version + '; measure the new build\'s .mwrm' }
  const record = { module: document.id, version: document.version, base, scene, ...(inputs ? { inputs } : {}), seconds, ...(readings > 1 ? { readings } : {}), measuredAt, result }
  const { before, atRest, inUse } = result
  const cpuPrice = { value: measuredPrice(result), unit: 'percent-of-frame', measure: 'frame-interrupt', tool: 'npm run device:price -- --write', date: measuredAt.slice(0, 10),
    conditions: (scene + '; base ' + base + '; ' + (readings > 1 ? readings + ' readings of ' + seconds + ' s a state' : seconds + ' s per reading') + '. Frame interrupt ' + before.frame + ' % before, ' + atRest.frame + ' % installed and used nowhere' + (inUse ? ', ' + inUse.frame + ' % on ' + result.inUseOn : '') +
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
  return { record: { module: result.id, version, base, scene, seconds, measuredAt, tracks, rest: restCost(result.before, result.atRest), first, each, points, adds, admission, notes } }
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
  if (!folder) return 'not written: ' + noFolder(id)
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
    slot: { type: 'string', default: 'T1' }, 'fx-name': { type: 'string', multiple: true }, base: { type: 'string' }, scene: { type: 'string' }, write: { type: 'boolean' }, memory: { type: 'boolean' },
    curve: { type: 'string' }, 'pick-pattern': { type: 'string', default: '2' }, 'measure-pattern': { type: 'string', default: '1' }, 'admission-pattern': { type: 'string' }, limit: { type: 'string', default: String(OVERLOAD) }, 'write-costs': { type: 'boolean' }, stock: { type: 'boolean' }, socket: { type: 'string', default: process.env.MODWERK_DEV_SOCKET ?? '/tmp/modwerk-dev.sock' }, share: { type: 'string', default: '/tmp/modwerk-share.sock' },
    readings: { type: 'string', default: String(READINGS) }, 'key-bus': { type: 'string' } } })
  // Admission is judged on the bank's medium pattern, the curve read on one with room (owner, 23 November 2026): by default the same.
  let admissionPattern = args['admission-pattern'] ?? args['measure-pattern']
  const root = resolve(import.meta.dirname, '..'), seconds = Number(args.seconds), measuredAt = new Date().toISOString()
  const readings = Number(args.readings), inputs = priceInputs(args['key-bus'])
  if (!Number.isInteger(readings) || readings < 1 || readings > 9) throw new Error('--readings takes 1 to 9 readings a state')
  const fxNames = new Map((args['fx-name'] ?? []).map(pair => { const at = pair.indexOf('='); if (at < 1) throw new Error('--fx-name takes ID=NAME, the name the FX chooser shows'); return [pair.slice(0, at), pair.slice(at + 1)] }))
  if ((args.write || args['write-costs']) && !(args.base && args.scene)) throw new Error('--write and --write-costs need --base and --scene: the price names the base and what played (model, project, pattern)')
  if (args['write-costs'] && !args.curve) throw new Error('--write-costs writes a curve (--curve T1,T3,T6,T7)')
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
  // All the readings are one turn on the unit (scripts/unit-queue.mjs); the tests below run inside it.
  await takeUnitTurn({ note: 'device:price ' + chosen.map(row => row.id).join(' ').slice(0, 100), command: 'npm run device:price -- ' + process.argv.slice(2).join(' ').slice(0, 300),
    expectMs: Math.max(10, (2 + readings) * chosen.length) * 60000 })
  const wait = ms => new Promise(done => setTimeout(done, ms))
  const send = line => new Promise((done, fail) => { // one line to the session, its whole reply
    let reply = ''; const socket = connect(args.socket, () => socket.write(line + '\n'))
    socket.setTimeout(30000, () => socket.destroy(new Error('The session did not answer "' + line + '" in 30 s.')))
    socket.on('data', chunk => { reply += chunk }).on('end', () => done(reply)).on('error', fail)
  })
  const effectHandle = async row => {
    const inventory = JSON.parse((await send('inventory')).trim().split('\n').at(-1))
    if (!Array.isArray(inventory)) throw new Error('The base did not return an installed-module inventory.')
    const handle = effectHandleIn(inventory, row.module)
    if (handle === undefined) throw new Error('No installed FX id in inventory for ' + row.id)
    return handle
  }
  const runningEffect = async (track, fx) => parseInt((await send(`mem:0x${(0x80000ec4 + 8 * (Number(fx) - 1) + Number(track.slice(1)) - 1).toString(16)}:1`)).trim(), 16)
  // `count` readings of one state (--readings for the before, at-rest and in-use states; the curve, the admission runs and
  // --stock take one a point). Each is STOP, PLAY, a new guard window, a meter reading about every second, the window, STOP.
  // STOP first: PLAY on a unit that is already playing pauses it, and that reading would be the stopped frame (frame 24 %,
  // longest 32 % where the pattern plays at 75 %: the first module of a run read a false rest of 13 to 18, 23 November 2026).
  const measure = async (count = 1) => {
    const taken = []
    for (let n = 0; n < count; n++) {
      for (let attempt = 1; ; attempt++) {
        await send('STOP w500 PLAY w2000 guard')
        let text = '', stopped = 0
        const samples = Math.max(3, Math.round(seconds))
        for (let i = 0; i < samples; i++) { await wait(seconds * 1000 / samples); text += await send('stats'); if (notPlaying(await send('state'))) stopped++ }
        const text2 = await send('guard')
        await send('STOP w500')
        if (stopped && attempt < READING_TRIES) { console.log(`the transport stopped at ${stopped} of ${samples} checks during a reading: taking it again`); continue }
        if (stopped) throw new NotPlayed(`the transport was stopped at ${stopped} of ${samples} checks during ${READING_TRIES} readings, so it measured no pattern: nothing was priced`)
        taken.push(reading(text2 + text))
        break
      }
    }
    const load = combined(taken)
    if (!args.memory) return load
    try {
      return { ...load, allocation: allocationReading(await send('memory')) }
    } catch {
      return { ...load, allocation: { unavailable: 'The development base did not answer the allocation read.' } }
    }
  }
  // The guard's refusal count, from the symbols of the build `boot DIR` last started (device.mjs keeps its path): a pick the
  // CPU budget refuses shows nothing else over USB (other refusals leave it, so pickMachine reads the track's machine too).
  // Undefined when that build is not the one running.
  const refusals = async () => {
    try {
      const dir = readFileSync(resolve(homedir(), '.cache/modwerk-octatrack/last-boot'), 'utf8').trim()
      const at = JSON.parse(readFileSync(resolve(dir, 'symbols.json'), 'utf8'))['core:mw_cpu_refusals']
      const word = (await send('mem:0x' + at.toString(16) + ':4')).trim()
      return /^[0-9a-f]{8}$/.test(word) ? parseInt(word, 16) : undefined
    } catch { return undefined }
  }
  // The trig masks of a pattern of the current bank (1 to 16; machine_registry.c's PATTERN_STRIDE and PATTERN_TRACK): a module
  // that writes trigs (VECTOR) leaves them after its test's rollback, and the next reading would measure them as stock.
  const masksOf = async pattern => {
    const bank = parseInt((await send('mem:0x46c82456:4')).trim(), 16), masks = []
    for (let track = 0; track < 8; track++) masks.push((await send('mem:0x' + (bank + (Number(pattern) - 1) * 0x8ed8 + track * 0x91a).toString(16) + ':8')).trim())
    return masks
  }
  const trigMasks = async pattern => (await masksOf(pattern)).join(' ')
  // Track T1-T8's machine in the current Part (trackMachineAt): its type byte and signature as hex, undefined unread.
  const trackMachine = async track => {
    try {
      const bank = parseInt((await send('mem:0x46c82456:4')).trim(), 16), part = parseInt((await send('mem:0x80000003:1')).trim(), 16)
      const at = trackMachineAt(bank, part, Number(track.slice(1)) - 1)
      const bytes = (await send('mem:0x' + at.type.toString(16) + ':1')).trim() + (await send('mem:0x' + at.signature.toString(16) + ':3')).trim()
      return /^[0-9a-f]{8}$/.test(bytes) ? bytes : undefined
    } catch { return undefined }
  }
  // A machine pick, judged (pickVerdict); a refused one puts the track back on STATIC.
  const pickMachine = async track => {
    const before = await refusals(), was = await trackMachine(track)
    await send(machinePick(track))
    const verdict = pickVerdict({ before, after: await refusals(), was, now: await trackMachine(track) })
    if (verdict.admitted === false) await send(machineToStatic(track))
    return verdict
  }
  const patternTrigs = async () => { let all = ''; for (const pattern of new Set([args['pick-pattern'], args['measure-pattern'], admissionPattern])) all += (await trigMasks(pattern)) + ' | '; return all }
  // --curve: the module on 1, 2, 3… of these empty tracks (their slots for an effect), each picked on the empty pattern
  // (--pick-pattern, where admission has room) and read on the busy one (--measure-pattern): what the longest frame gains.
  const curve = async (row, result) => {
    const tracks = args.curve.split(',').map(track => track.trim().toUpperCase()), fx = { fx1: '1', fx2: '2', both: '2' }[row.slots]
    const machine = !fx && machineDescriptors({ root, id: row.id }).length > 0
    if (!fx && !machine) return { error: 'not an effect or a machine: no curve' }
    const was = {}, points = [result.atRest.frameMax], placed = [], notes = [], handle = fx ? await effectHandle(row) : undefined
    if (fx) for (const track of tracks) was[track] = await runningEffect(track, fx)
    let skipped = result.atRest.skipped // the guard's count runs since boot: a reading skipped only when it grew
    let notPlayed
    // A machine's further instances are judged by the Part's CPU allowance too, by the price its descriptor carries (Grain 0.1.3:
    // 35 a track against 45, owner 26 November 2026), whatever the table books: the curve's picks run at 400 % (eight tracks at 50; --limit and the stop at a dropped render
    // still guard the unit), and the
    // allowance it had is back before the admission runs, which judge as a player's pick is judged.
    const allowed = machine ? allowanceOf(await send('cpu')) : undefined
    if (allowed !== undefined) { await send('cpu:400'); notes.push(`the Part's CPU allowance at 400 % for the curve's picks, back to ${allowed} % for the admission runs`) }
    for (const track of tracks) {
      // Stopped, admission judges a pick by what the unit last played: play the empty pattern first, so it has room.
      await send(`PATTERN+TRIG${args['pick-pattern']} w600 PLAY w5000 STOP w600`)
      if (fx) { const failed = pickFailure(await send(`pickid:${track}:FX${fx}:${handle}`)); if (failed) { notes.push(track + ': ' + failed); break } }
      else {
        const pick = await pickMachine(track)
        if (pick.admitted === null) notes.push(track + ': ' + pick.why)
        else if (!pick.admitted) { notes.push(track + ': ' + pick.why); break }
      }
      placed.push(track)
      await send(`PATTERN+TRIG${args['measure-pattern']} w600`)
      let load
      try { load = await measure() } catch (error) { if (!(error instanceof NotPlayed)) throw error; notPlayed = track + ': ' + error.message; notes.push(notPlayed); break }
      points.push(load.frameMax)
      // Past where renders drop the guard's skips distort the reading, and the unit should not sit in overload: stop there.
      const dropped = load.skipped - skipped; skipped = load.skipped
      if (dropped > 0 || load.frameMax > Number(args.limit)) { notes.push(`stopped after ${track}: longest frame ${load.frameMax} %, ${dropped} renders skipped`); break }
    }
    for (const track of placed) {
      if (!fx) { await send(machineToStatic(track)); continue }
      const back = await send(`pickid:${track}:FX${fx}:${was[track]}`)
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
      if (fx) { const failed = pickFailure(await send(`pickid:${track}:FX${fx}:${handle}`)); run.admitted = !failed; if (failed) run.why = failed }
      else { const pick = await pickMachine(track); run.admitted = pick.admitted; if (pick.why) run.why = pick.why }
      if (run.admitted) {
        const was0 = await troubles()
        let load
        try { load = await measure() } catch (error) { if (!(error instanceof NotPlayed)) throw error; notPlayed ??= pattern + ' admission: ' + error.message; run.admitted = null; run.why = error.message }
        const now = await troubles()
        if (load) Object.assign(run, { frameMax: load.frameMax, frame: load.frame, dropped: load.skipped - skipped, stalls: was0 === undefined || now === undefined ? null : now - was0 })
        if (load) skipped = load.skipped
        if (!fx) await send(machineToStatic(track))
        else { const back = await send(`pickid:${track}:FX${fx}:${was[track]}`); if (pickFailure(back)) notes.push('restore ' + track + ': ' + pickFailure(back)) }
      }
      admission.push(run)
    }
    await send(`PATTERN+TRIG${args['measure-pattern']} w600`)
    const adds = points.slice(1).map(point => tenth(point - points[0]))
    return { tracks: placed, points, adds, ...curveFit(adds), notes, admission, ...(notPlayed ? { notPlayed } : {}) }
  }
  // --stock: what stock alone takes: the longest frame on the empty pattern, on the busy one (eight tracks playing samples,
  // the caller's scene) with the delays quiet, and with every delay's send open. It only prints: the reserve in the base's
  // table has a step for each number of tracks that trig (`reserveBySteps`), read one track at a time. The Part is reloaded
  // after, so run it on a Part whose working copy equals its saved one.
  if (args.stock) {
    await send(`PATTERN+TRIG${args['pick-pattern']} w600`); const empty = await measure()
    await send(`PATTERN+TRIG${args['measure-pattern']} w600`); const quiet = await measure()
    await send([1, 2, 3, 4, 5, 6, 7, 8].map(t => `T${t} w150 FX2 w250 encF+40 w150`).join(' ') + ' w2000')
    const awake = await measure()
    await send('reload'); await send('part2 part1')
    console.log(`stock: empty ${empty.frameMax} %, eight tracks ${quiet.frameMax} %, delays awake ${awake.frameMax} %` +
      (awake.skipped > quiet.skipped ? ' (the delays-awake reading skipped renders: the scene is past what stock holds)' : ''))
    if (!positionals.length) process.exit(0)
  }
  const results = []
  // The medium pattern this run recorded is cleared however the run ends, except over a test that did not roll back
  // (`testOpen`): the unit may show a dialog, and has to be recovered first.
  const startPattern = args['measure-pattern']
  let recorded, testOpen = false
  const clearRecorded = async () => {
    if (!recorded) return
    try {
      if (testOpen) throw new Error(`pattern ${recorded} keeps the medium pattern's trigs, as the test did not roll back: recover the unit, then clear the pattern by hand or reload the project without saving it`)
      await send('STOP w500')
      await clearMedium({ send, masksOf, pattern: recorded })
      await send(`PATTERN+TRIG${startPattern} w600`)
      console.log(`medium pattern: pattern ${recorded} cleared again`)
    } catch (error) { console.error('not put back: ' + error.message); process.exitCode = 1 }
  }
  try {
  if (args.curve) await send(`PATTERN+TRIG${args['measure-pattern']} w600`) // the baseline on the pattern the curve is read on
  // A curve read under MEDIUM_FLOOR does not carry a release: on a lighter measure pattern, use or build the medium one.
  const stockAlone = args.curve ? (await measure()).frameMax : undefined
  if (stockAlone < MEDIUM_FLOOR) {
    const bank = 'ABCDEFGHIJKLMNOP'[parseInt((await send('mem:0x800065bd:1')).trim(), 16) & 15]
    const { pattern, built } = await mediumPattern({ send, masksOf, skip: [Number(args['pick-pattern'])] })
    if (built) recorded = pattern
    await send(`PATTERN+TRIG${pattern} w600`)
    const now = (await measure()).frameMax, name = bank + String(pattern).padStart(2, '0')
    const note = `${name} ${built ? 'grid-recorded as' : 'taken as'} the medium pattern (T1-T6 a trig on steps 1, 5, 9 and 13), ${now} % with stock alone`
    console.log(`medium pattern: ${bank}${String(args['measure-pattern']).padStart(2, '0')} read ${stockAlone} % with stock alone, under ${MEDIUM_FLOOR} %; ${note}`)
    if (now < MEDIUM_FLOOR) throw new Error(`${name} reads ${now} % with stock alone, still under ${MEDIUM_FLOOR} %: give more of T1-T6 a sample, or pass --measure-pattern with a medium pattern (docs/TEST_PROCEDURE.md#a-test-bank)`)
    if (!args['admission-pattern']) admissionPattern = String(pattern)
    args['measure-pattern'] = String(pattern)
    args.scene = [args.scene, note].filter(Boolean).join('; ')
  }
  for (const row of chosen) {
    const packagePath = row.file ?? resolve(root, 'public', row.path)
    const packageSha256 = createHash('sha256').update(readFileSync(packagePath)).digest('hex')
    if (row.sha256 && packageSha256 !== row.sha256) throw new Error('Package SHA-256 differs from the release catalogue for ' + row.id)
    const trigs = await patternTrigs(), before = await measure(readings), result = { id: row.id, version: row.version, packageSha256, before }
    // A curve: one-package set with the measuring table (measuringCosts, the header); otherwise a plain test, which sends none.
    const measuring = args.curve ? measuringCosts(costList, row.id) : null, costsFile = resolve(tmpdir(), `modwerk-price-costs-${process.pid}.json`)
    if (measuring) writeFileSync(costsFile, JSON.stringify(measuring))
    const device = (...rest) => spawn(process.execPath, [resolve(root, 'scripts/device.mjs'), ...rest, '--socket', args.share])
    const check = measuring ? device('test-set', packagePath, '--costs', costsFile, '--seconds', '600') : device('test', packagePath, '--seconds', '600')
    testOpen = true
    let log = ''; check.stdout.on('data', chunk => { log += chunk }); check.stderr.on('data', chunk => { log += chunk })
    const ended = new Promise(done => check.on('exit', done))
    // A large package uploads for a minute: wait for the test or the test's own end, never cut an upload short
    // (a 30 s limit here once interrupted Tape Echo's at 57 % and left the unit's sync dialog standing).
    let over = false; ended.then(() => { over = true })
    for (let i = 0; i < 600 && !over && !testStartedIn(log); i++) await wait(500)
    if (!testStartedIn(log)) {
      result.refused = log.split('\n').find(line => /refused|rejected/i.test(line))?.trim().slice(0, 200)
      if (!over || !result.refused) { // not a plain refusal: the unit may hold half an upload
        console.log(row.id + ': the test neither started nor was refused. Stopped; run `npm run device -- recover --socket ' + args.share + '`.\n' + log.slice(-400))
        break
      }
    }
    if (!result.refused) try {
      await wait(2000)
      result.atRest = await measure(readings); result.atRestAdds = added(before, result.atRest)
      const fx = { fx1: '1', fx2: '2', both: '2' }[row.slots]
      if (fx) try { // an effect: on the slot, measured, and the slot's own effect picked back
        const was = await runningEffect(args.slot, fx), handle = await effectHandle(row)
        // The chooser shows the effect descriptor's name, which can differ from the package's (Ring SC: "RINGMOD SC", its
        // package "SC Ringmod"): --fx-name ID=NAME names it. A pick that fails must not be measured as the effect in use.
        const name = fxNames.get(row.id) ?? row.name, failed = pickFailure(await send(`pickid:${args.slot}:FX${fx}:${handle}`))
        if (failed) throw new Error('picking ' + name + ': ' + failed)
        result.inUse = await measure(readings); result.inUseAdds = added(before, result.inUse); result.inUseOn = args.slot + ' FX' + fx
        const back = await send(`pickid:${args.slot}:FX${fx}:${was}`)
        if (/error|refus|timed out/i.test(back)) result.restore = 'picking ' + was + ' back: ' + back.trim().slice(0, 120)
      } catch (error) { result.inUseError = error.message.slice(0, 200) }
      if (args.curve) {
        result.curve = await curve(row, result)
        if (result.curve.notes?.some(note => note.startsWith('restore'))) result.restore = result.curve.notes.join('; ')
        if (result.curve.notPlayed) result.notPlayed = result.curve.notPlayed
      }
    } catch (error) { // the at-rest reading did not play: roll the test back below, then stop
      if (!(error instanceof NotPlayed)) throw error
      result.notPlayed = 'at rest: ' + error.message; delete result.atRestAdds
    }
    await send('STOP w500')
    check.kill('SIGINT') // rolls the test back
    await ended
    // Windows sends a child no SIGINT: kill() ends it before its handler rolls back, and the test stays on the unit.
    // Roll it back as `npm run device -- recover` does, which finds the test and leaves it for normal.
    if (!result.refused && !rolledBackIn(log) && process.platform === 'win32') {
      const recover = device('recover'); recover.stdout.on('data', chunk => { log += chunk }); recover.stderr.on('data', chunk => { log += chunk })
      await new Promise(done => recover.on('exit', done))
    }
    result.rolledBack = rolledBackIn(log) || Boolean(result.refused) // a refused module was never in
    testOpen = !result.rolledBack
    // The measuring table outlives the rollback: offer the package once more with this checkout's table and roll it back a second later.
    if (measuring && /frame costs/.test(log)) {
      let back = ''; const again = device('test-set', packagePath, '--seconds', '1')
      again.stdout.on('data', chunk => { back += chunk }); again.stderr.on('data', chunk => { back += chunk })
      await new Promise(done => again.on('exit', done))
      if (!/frame costs/.test(back) || !/rolled back/.test(back)) result.restore = `the unit may still judge ${row.id} by the measuring table (each 0): ` +
        `put this checkout's table back with npm run device -- test-set ${packagePath} --seconds 1 --socket ${args.share}`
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
      (result.restore ? '; ' + result.restore : '') + (result.rolledBack ? '' : '; RESTORATION FAILED. Stop and check the unit.')))
    if (!result.rolledBack || result.restore || result.notPlayed) break // never go on over a unit left in a state nobody chose
  }
  } finally { await clearRecorded() }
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
    const folder = moduleFolder(root, result.id), to = curveWriteTo({ write: args.write, writeCosts: args['write-costs'], folder })
    if (!to) { console.log(result.id.padEnd(28) + 'curve not written: ' + noFolder(result.id) + '; only --write-costs writes ' + FRAME_COSTS_BASE_PATH); continue }
    const version = folder ? JSON.parse(readFileSync(resolve(folder, 'octamod.module.json'), 'utf8')).version : result.version
    const made = curveRecord({ result, version, base: args.base, scene: args.scene, seconds, measuredAt, wanted })
    if (made.problem) { console.log(result.id.padEnd(28) + 'curve not written: ' + made.problem); continue }
    const measured = `${result.id} ${version} on ${tracks.join(' ')}: ${args.scene}; base ${args.base}; ${seconds} s a reading; ${measuredAt.slice(0, 10)} (npm run device:price -- --curve)`
    let wrote
    if (to === 'folder') { // the release's own record, which module:doctor and modules:check hold its version to
      const record = resolve(folder, FRAME_COST_RECORD)
      mkdirSync(dirname(record), { recursive: true })
      writeFileSync(record, JSON.stringify(made.record, null, 2) + '\n')
      wrote = 'wrote first ' + first + ', each ' + each + ' into ' + relative(root, record)
    } else { // --write-costs: the base's own list (a base-bound module, or the base owner's reading of a published version)
      const path = resolve(root, FRAME_COSTS_BASE_PATH), list = JSON.parse(readFileSync(path, 'utf8'))
      writeFileSync(path, frameCostsJson({ ...list, costs: { ...list.costs, [result.id]: { version, measuredAt, rest, first, each, points: adds, measured } } }))
      wrote = 'wrote first ' + first + ', each ' + each + ' into ' + FRAME_COSTS_BASE_PATH
    }
    writeFileSync(resolve(root, FRAME_COSTS_PATH), generateFrameCosts(root)) // as npm run modules:generate would
    console.log(result.id.padEnd(28) + wrote + ', and regenerated ' + FRAME_COSTS_PATH)
  }
}
