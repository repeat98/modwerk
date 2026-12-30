// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { frameCostTable } from '../src/engine/elekloader/set-package.ts'
import { READING_TRIES, added, allocationReading, clearMedium, combined, curveFit, curveRunProblems, measuringCosts, notPlaying, priceInputs, restCost, REST_NOISE, machinePick, machineToStatic, pickFailure, pickVerdict, machineTook, trackMachineAt, priceFileTarget, effectHandleIn, reading, writePrice, allowanceOf, hasInstances, testStartedIn, rolledBackIn, curveWriteTo, mediumPattern, trigCounts } from './octatrack-price.mjs'

function runtimeEffect(slots) {
  const data = Buffer.alloc(76)
  data.write('MWRM')
  data.writeUInt16BE(8, 4)
  data.writeUInt32BE(0xa01e9876, 28)
  data.writeUInt32BE(2, 32)
  data[39] = slots
  data.write('ECHO WIDE', 50)
  return data
}

it.each([[1, 'fx1'], [2, 'fx2'], [3, 'both'], [0, undefined]])('prices a private file using the package slots %i', (mask, slots) => {
  const data = runtimeEffect(mask)
  expect(priceFileTarget('wide-echo.mwrm', data, [])).toEqual({
    id: 'wide-echo', name: 'ECHO WIDE', slots, module: 'a01e9876', version: 'file', file: 'wide-echo.mwrm',
  })
})

it('uses the installed inventory FX handle, not a package id or descriptor name', () => {
  const inventory = [{ module: 'a01e9876', handle: 31, layout: 1 }, { module: 'deadbeef', handle: 0xff, layout: 0 }]
  expect(effectHandleIn(inventory, 'a01e9876')).toBe(31)
  expect(effectHandleIn(inventory, 'deadbeef')).toBeUndefined()
})

it('finds a published package by runtime id even when its file is named after the version', () => {
  const data = runtimeEffect(2), version = '0.1.0-experimental'
  const catalogue = [{ id: 'wide-echo', module: 'a01e9876', version, sha256: createHash('sha256').update(data).digest('hex') }]
  const file = version + '.mwrm'
  expect(priceFileTarget(file, data, catalogue)).toMatchObject({ id: 'wide-echo', version, slots: 'fx2', file })
  const update = runtimeEffect(1)
  expect(priceFileTarget(file, update, catalogue)).toMatchObject({ id: 'wide-echo', version: 'file', slots: 'fx1' })
})

it('reads the guard window and the mean of the meter readings, and what a module added', () => {
  const guard = share => `frame max 112.2 %, latest start 12.2 %, in the frame interrupt ${share} % over 22000 frames, skipped 2 on T1 T3, share 80.0 %\n`
  const before = reading(guard('41.1') + 'stats cpu 640 T1-4 328/338 T5-8 419/420 passes 1.0 2.0\nstats cpu 660 T1-4 330/352 T5-8 419/420 passes 1.0 2.0\n')
  expect(before).toEqual({ frame: 41.1, frameMax: 112.2, frames: 22000, skipped: 2, cpu: 65, dsp1to4: 32.9, dsp5to8: 41.9, dsp1to4Peak: 35.2, dsp5to8Peak: 42 })
  const after = reading(guard('64.5') + 'stats cpu 750 T1-4 428/438 T5-8 419/420 passes 1.0 2.0\n')
  expect(added(before, after)).toEqual({ frame: 23.4, cpu: 10, dsp1to4: 9.9, dsp5to8: 0, dsp1to4Peak: 8.6, dsp5to8Peak: 0 })
  expect(() => reading('stats cpu 1 T1-4 1/1 T5-8 1/1')).toThrow('No guard')
})

it('keeps no peak in what a module added when the reading before it kept none (a record from before the peaks)', () => {
  const old = { frame: 41, frameMax: 74.2, cpu: 60.5, dsp1to4: 38.4, dsp5to8: 45.6 }
  expect(added(old, { ...old, dsp1to4: 45.9, dsp1to4Peak: 50, dsp5to8Peak: 47 })).toEqual({ frame: 0, cpu: 0, dsp1to4: 7.5, dsp5to8: 0 })
})

it('takes several readings of one state as one: means averaged, peaks the highest, and how far they spread', () => {
  const one = (frame, frameMax, dsp1to4, dsp1to4Peak, skipped) => ({ frame, frameMax, frames: 22000, skipped, cpu: 60, dsp1to4, dsp5to8: 40, dsp1to4Peak, dsp5to8Peak: 44 })
  const a = one(41, 74.2, 45.9, 52.1, 0)
  expect(combined([a])).toBe(a) // one reading is the record it always was: no count, no spread
  expect(combined([a, one(41.4, 76.9, 46.3, 58.4, 0), one(40.9, 75, 45.6, 51, 1)])).toEqual({
    frame: 41.1, frameMax: 76.9, frames: 66000, skipped: 1, cpu: 60, dsp1to4: 45.9, dsp5to8: 40, dsp1to4Peak: 58.4, dsp5to8Peak: 44,
    readings: 3, spread: { frame: 0.5, cpu: 0, dsp1to4: 0.7, dsp5to8: 0, frameMax: 2.7, dsp1to4Peak: 7.4, dsp5to8Peak: 0 },
  })
  const allocation = { modulePoolBytes: 0, dspProgramWordsT1to4: 1, dspProgramWordsT5to8: 2 }
  expect(combined([a, { ...a, allocation }]).allocation).toEqual(allocation) // the last reading's, read after them
})

it('records what played: the transport always, the key bus only when the caller says', () => {
  expect(priceInputs(undefined)).toEqual({ transport: 'playing' })
  expect(priceInputs('live')).toEqual({ transport: 'playing', keyBus: 'live' })
  expect(() => priceInputs('on')).toThrow(/--key-bus takes live/)
})

it('records the module pool and each DSP program arena in their own units', () => {
  const report = [
    'pool: 128 of 10912 bytes used; free 10784, largest free run 10784 (100 % of free)',
    'core 1 (T1-4): 388 of 399 words in 1 blocks [id 2 @0+388]; holes 0 words, largest free run 11 of 11 free',
    'core 0 (T5-8): 0 of 399 words in 0 blocks []; holes 0 words, largest free run 399 of 399 free',
    'buffer blocks in use: 0x1',
  ].join('\n')
  expect(allocationReading(report)).toEqual({ modulePoolBytes: 128, dspProgramWordsT1to4: 388, dspProgramWordsT5to8: 0 })
  expect(allocationReading('error: unavailable')).toHaveProperty('unavailable')
})

it('writes a clean reading as the module\'s price, its readings beside it, and takes it off the pending list', async () => {
  const { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } = await import('node:fs')
  const { join } = await import('node:path'), { tmpdir } = await import('node:os')
  const { parseModuleCpuPrice } = await import('../src/catalog/module-contract.ts')
  const root = mkdtempSync(join(tmpdir(), 'price-write-'))
  try {
    mkdirSync(join(root, 'sdk/octatrack/modules/echo'), { recursive: true })
    const manifest = join(root, 'sdk/octatrack/modules/echo/octamod.module.json')
    writeFileSync(manifest, '{\n  "id": "echo",\n  "version": "0.2.0",\n  "author": {\n    "name": "Jannik A\\u00dffalg"\n  },\n  "compatibility": {\n    "location": "FX2"\n  },\n  "resources": {\n    "recorded": "x"\n  }\n}\n')
    writeFileSync(join(root, 'sdk/module-cpu-prices-pending.json'), JSON.stringify({ about: 'a', pending: { echo: 'price not yet measured', other: 'price not yet measured' } }, null, 1) + '\n')
    const at = (frame, cpu) => ({ frame, cpu }), adds = frame => ({ frame, cpu: 0, dsp1to4: 0, dsp5to8: 0 })
    const result = { id: 'echo', version: 'file', before: at(30.1, 50), atRest: at(30.3, 50.2), atRestAdds: adds(0.2), inUse: at(31.4, 51), inUseAdds: adds(1.3), inUseOn: 'T1 FX2', rolledBack: true }
    const write = changes => writePrice({ root, result: { ...result, ...changes }, base: '945cc074', scene: 'MKII, bank C pattern C01', seconds: 8, measuredAt: '2026-11-17T20:00:00.000Z' })
    expect(write({ refused: 'NO ROOM' })).toMatch(/not clean/)
    expect(write({ notPlayed: 'at rest: the transport was stopped' })).toMatch(/not clean/)
    expect(write({ version: '0.1.0' })).toMatch(/published 0.1.0 but the manifest is 0.2.0/)
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('"FX2"', '"FX2",\n    "effectId": 15'))
    expect(write({ inUse: undefined, inUseAdds: undefined })).toMatch(/priced on a slot too/)
    expect(write({})).toMatch(/1.3 % of a frame.*pending list/)
    const text = readFileSync(manifest, 'utf8'), price = JSON.parse(text).resources.cpuPrice
    expect(text).toContain('A\\u00dffalg')
    expect(parseModuleCpuPrice(price)).toMatchObject({ value: 1.3, measure: 'frame-interrupt', date: '2026-11-17', source: 'evidence/cpu-price.json' })
    expect(price.conditions).toBe('MKII, bank C pattern C01; base 945cc074; 8 s per reading. Frame interrupt 30.1 % before, 30.3 % installed and used nowhere, 31.4 % on T1 FX2; CPU meter 50 % before, 50.2 % at rest, 51 % in use.')
    expect(JSON.parse(readFileSync(join(root, 'sdk/octatrack/modules/echo/evidence/cpu-price.json'), 'utf8'))).toMatchObject({ module: 'echo', version: '0.2.0', base: '945cc074', result: { inUseAdds: { frame: 1.3 } } })
    expect(JSON.parse(readFileSync(join(root, 'sdk/module-cpu-prices-pending.json'), 'utf8')).pending).toEqual({ other: 'price not yet measured' })
    // Three readings a state and a named key bus: the record says so, and so do the price's conditions.
    expect(writePrice({ root, result, base: '945cc074', scene: 'MKII, bank C pattern C01', seconds: 8, measuredAt: '2026-11-24T10:00:00.000Z', readings: 3, inputs: priceInputs('live') })).toMatch(/1.3 % of a frame/)
    expect(JSON.parse(readFileSync(manifest, 'utf8')).resources.cpuPrice.conditions).toMatch(/^MKII, bank C pattern C01; base 945cc074; 3 readings of 8 s a state\. Frame interrupt 30.1 % before/)
    expect(JSON.parse(readFileSync(join(root, 'sdk/octatrack/modules/echo/evidence/cpu-price.json'), 'utf8'))).toMatchObject({ readings: 3, inputs: { transport: 'playing', keyBus: 'live' }, seconds: 8 })
    writeFileSync(manifest, JSON.stringify({ id: 'echo', version: '0.2.0', compatibility: { location: 'Track machine' }, resources: {} }))
    expect(write({})).toMatch(/machine-render/)
    // A package named for its version, not in the catalogue, takes its file name as its id: nothing to write into, and it says why.
    expect(write({ id: '0.2.0-test' })).toMatch(/^not written: no sdk\/octatrack\/modules\/0\.2\.0-test .*name the file <module id>\.mwrm/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('takes a failed pick for a failure, so the slot is not measured as the effect in use', () => {
  expect(pickFailure('error: No SC Ringmod in the FX2 chooser.\n')).toBe('error: No SC Ringmod in the FX2 chooser.')
  expect(pickFailure('error: RINGMOD SC refused on T1 FX2 (the loader said no; its screen: /tmp/x.png)\n')).toContain('refused')
  expect(pickFailure('T1 FX2 RINGMOD SC (running 119 ms after YES)\n')).toBeNull()
})

it('fits the next-instance cost to a curve without undercharging any measured point', () => {
  // Tape Echo on a busy Part (owner's MKII, 22 Nov 2026): a steep second instance, then cheap ones.
  expect(curveFit([9.2, 16.7, 16.8, 20.5])).toEqual({ first: 13, each: 3.7 })
  // A machine whose voices add up: each track its own render.
  expect(curveFit([19.7, 39.1, 58.9])).toEqual({ first: 19.8, each: 19.8 }) // never below each: the wire sends first - each
  // One or two points: the step there, never below 0; a negative reading counts 0.
  expect(curveFit([5.6])).toEqual({ first: 5.6, each: 5.6 })
  expect(curveFit([9.7, 17.2])).toEqual({ first: 9.7, each: 7.5 })
  expect(curveFit([-0.4, 0.2, 0.1])).toEqual({ first: 0.2, each: 0 })
  for (const adds of [[9.2, 16.7, 16.8, 20.5], [19.7, 39.1, 58.9], [3, 1, 8]]) {
    const { first, each } = curveFit(adds)
    adds.forEach((value, n) => expect(first + n * each).toBeGreaterThanOrEqual(value - 0.05))
  }
})

it('picks a machine by its row and puts the track back on STATIC', () => {
  expect(machinePick('T3')).toContain('T3 T3 w500 LEFT w400 UP*12 w200 DOWN*5 w200 YES')
  expect(machineToStatic('T3')).toMatch(/UP\*12 w200 YES/)
  expect(machineToStatic('T3')).not.toMatch(/DOWN/)
})

it('counts a module at rest from REST_NOISE up, the readings\' scatter below it as 0', () => {
  expect(restCost({ frameMax: 81 }, { frameMax: 101.3 })).toBe(20.3) // FM Synth 0.1.4 on a medium pattern
  expect(restCost({ frameMax: 80 }, { frameMax: 82.5 })).toBe(2.5)
  expect(restCost({ frameMax: 80.6 }, { frameMax: 79.3 })).toBe(0)  // lower than before: scatter
  expect(restCost({ frameMax: 80 }, { frameMax: 80 + REST_NOISE - 0.1 })).toBe(0)
  expect(restCost(undefined, { frameMax: 90 })).toBe(90 >= REST_NOISE ? 90 : 0)
})

it('refuses a reading the transport did not play, from the session\'s state reply', () => {
  expect(notPlaying('stopped \n')).toBe(true)
  expect(notPlaying('stopped recording\n')).toBe(true)
  expect(notPlaying('playing \n')).toBe(false)
  expect(notPlaying('playing recording\n')).toBe(false)
  expect(notPlaying('error: no answer\n')).toBe(false) // an unknown reply is not counted as stopped
  expect(READING_TRIES).toBe(2) // one more reading after a stop, never a loop that hides a module stopping the transport
})

it('reads a curve with the module\'s each booked at 0 and every other figure as booked', () => {
  const list = { about: 'x', stock: { line: 95 }, costs: { grain: { first: 33.3, each: 33.3, rest: 0, points: [33.3] }, amiga: { first: 26.6, each: 4, rest: 0.1 } } }
  const measuring = measuringCosts(list, 'grain')
  expect(measuring.costs.grain).toEqual({ first: 33.3, each: 0, rest: 0, points: [33.3] })
  expect(measuring.costs.amiga).toBe(list.costs.amiga)
  expect(measuring.stock).toBe(list.stock)
  expect(list.costs.grain.each).toBe(33.3) // the checkout's table is not changed
  // What the unit is sent: a further instance adds 0 per mille, the first still its booked 33.3 (wake).
  expect(frameCostTable({ grain: measuring.costs.grain }, null)).toEqual([{ module: frameCostTable({ grain: list.costs.grain }, null)[0].module, use: 0, wake: 333, rest: 0 }])
  // Unbooked: the unit charges it by its descriptor, and its table is left alone.
  expect(measuringCosts(list, 'syntiz')).toBeNull()
  expect(measuringCosts(null, 'grain')).toBeNull()
})

it('reads the rollback from try on SIGINT and from recover (Windows sends a child no SIGINT)', () => {
  expect(rolledBackIn('  12s: ticks 3752, value 0x0, slot running\ninterrupted: rolling back\nrolled back\n')).toBe(true)
  expect(rolledBackIn('  12s: ticks 3752, value 0x0, slot running\nfound trial, generation 3, active a8bcdca3ac910e22…\nnow normal, generation 4, active 4c7eb79b844c8139…\n')).toBe(true)
  expect(rolledBackIn('  12s: ticks 3752, value 0x0, slot running\nrecovered from trial \nnormal, generation 4, active 4c7eb79b844c8139…\n')).toBe(true)
  expect(rolledBackIn('  12s: ticks 3752, value 0x0, slot running\n')).toBe(false)
  expect(rolledBackIn('nothing to recover \nnormal, generation 4, active 4c7eb79b844c8139…\n')).toBe(false)
  expect(rolledBackIn('found trial, generation 3\nnow trial, generation 3\n')).toBe(false)
})

it('reads the Part\'s CPU allowance from the session\'s cpu reply, so a curve can put it back', () => {
  expect(allowanceOf('allowance 45 %, booked 35 %, refused -\nguarded renders, longest since the last read: T1 53.2\n')).toBe(45)
  expect(allowanceOf('allowance 400 %, booked 0 %, refused T3\n')).toBe(400)
  expect(allowanceOf('error: this base does not answer CPU\n')).toBeUndefined() // then the curve leaves the allowance alone
})


it('names a file by its runtime id, or by its hash for a release row without one (USB Audio)', () => {
  const data = Buffer.alloc(68); data.write('MWRM', 0, 'ascii'); data.write('USB Audio', 50, 'latin1')
  const sha256 = createHash('sha256').update(data).digest('hex')
  const usb = { id: 'usb-audio-out-tracks-main-cue', name: 'USB Audio', version: '0.4.2-experimental', sha256 }
  expect(priceFileTarget('/p/0.4.2-experimental.mwrm', data, [usb])).toMatchObject({ id: 'usb-audio-out-tracks-main-cue', version: '0.4.2-experimental' })
  expect(priceFileTarget('/p/0.4.2-experimental.mwrm', data, [])).toMatchObject({ id: '0.4.2-experimental', version: 'file' }) // unknown: the file's name
})

it('tells which packages have instances to curve: an effect by its header, a machine by its descriptors', () => {
  const header = slots => { const data = Buffer.alloc(68); data.write('MWRM', 0, 'ascii'); if (slots) { data.writeUInt32BE(1, 32); data[39] = slots } return data }
  expect(hasInstances({ root: '.', id: 'no-such-module', data: header(1) })).toBe(true) // an FX1 effect
  expect(hasInstances({ root: '.', id: 'grain', data: header(0) })).toBe(true) // a machine
  expect(hasInstances({ root: '.', id: 'usb-audio-out-tracks-main-cue', data: header(0) })).toBe(false) // neither: priced at rest alone
})

it('fails a requested curve when an unpublished renamed file measured only its rest', () => {
  // Observed output: dev.mwrm was not resolved to a draft machine; old CLI exited0.
  const result = { id: 'dev', version: 'file', before: { frameMax: 68 }, atRest: { frameMax: 73.3 },
    atRestAdds: { frame: 0 }, rolledBack: true, curve: { error: 'not an effect or a machine: no curve' } }
  expect(curveRunProblems([result], 4)).toEqual(['dev: not an effect or a machine: no curve'])
  expect(curveRunProblems([])).toEqual(['no curve measurement completed'])
  expect(curveRunProblems([{ ...result, curve: undefined }])).toEqual(['dev: no curve measurement completed'])
})

it('requires the same clean curve as the record, preserving single-track and overload rules', () => {
  const run = pattern => ({ pattern, admitted: true, frameMax: 80, dropped: 0, stalls: 0, seconds: 8 })
  const result = { id: 'echo', version: 'file', before: { frameMax: 30 }, atRest: { frameMax: 31 }, rolledBack: true,
    curve: { first: 10, each: 5, adds: [10, 15, 20], tracks: ['T1', 'T3', 'T6'], notes: [], points: [80, 90, 95, 100], admission: [run('empty'), run('medium')] } }
  expect(curveRunProblems([result], 4)).toEqual([])
  const one = { ...result, curve: { ...result.curve, tracks: ['T1'], adds: [10], points: [80, 90] } }
  expect(curveRunProblems([one], 1)).toEqual([])
  expect(curveRunProblems([one], 4)[0]).toContain('fewer than three')
  const firstOver = { ...one, curve: { ...one.curve, first: 95, each: 95, adds: [46], points: [80, 126], notes: ['stopped after T1: longest frame126%,0 renders skipped'] } }
  expect(curveRunProblems([firstOver], 4)[0]).toContain('first instance')
  expect(curveRunProblems([{ ...result, curve: { ...result.curve, points: [31, 41, 46, 51] } }], 4)[0]).toContain('stock alone took 31 %') // a light pattern
  const laterOver = { ...result, curve: { ...result.curve, first: 10, each: 85, tracks: ['T1', 'T3'], adds: [10, 46], points: [80, 90, 126], notes: ['stopped after T3: longest frame126%,0 renders skipped'] } }
  expect(curveRunProblems([laterOver], 4)).toEqual([])
  for (const change of [{ rolledBack: false }, { restore: 'Part differs' }, { notPlayed: 'transport stopped' }])
    expect(curveRunProblems([{ ...result, ...change }])[0]).toContain('run was not clean')
  for (const change of [{ admitted: false, why: 'CPU FULL' }, { dropped: 1 }, { stalls: 1 }]) {
    const failed = { ...result, curve: { ...result.curve, admission: [run('empty'), { ...run('medium'), ...change }] } }
    expect(curveRunProblems([failed])).toHaveLength(1)
  }
})

it('writes a curve into the module\'s folder on --write, and into the shared base table only on --write-costs', () => {
  // A test procedure's --write on a package with no folder wrote the base table and dropped other modules' figures.
  expect(curveWriteTo({ write: true, folder: '/m/echo' })).toBe('folder')
  expect(curveWriteTo({ write: true, folder: null })).toBeNull()
  expect(curveWriteTo({ writeCosts: true, folder: null })).toBe('base')
  expect(curveWriteTo({ writeCosts: true, folder: '/m/echo' })).toBe('base')
  expect(curveWriteTo({ write: true, writeCosts: true, folder: null })).toBe('base')
})

it('takes a machine pick that left the track as it was for a refusal, counted or not', () => {
  // machine_registry.c: the current Part's track machines start at bank + 0x8ed80 + part * 6322, type bytes at 0x22, signatures at 60 + 30 * track.
  expect(trackMachineAt(0x46000000, 1, 4)).toEqual({ type: 0x46000000 + 0x8ed80 + 6322 + 0x22 + 4, signature: 0x46000000 + 0x8ed80 + 6322 + 60 + 120 })
  // The track took a module machine: its signature changed and its type is FLEX or STATIC.
  expect(machineTook('01000000', '01425003')).toBe(true)
  expect(machineTook('00000000', '00425003')).toBe(true)
  // Unchanged (refused), or moved to a stock machine such as PICKUP (the list had no module row): not taken.
  expect(machineTook('01000000', '01000000')).toBe(false)
  expect(machineTook('01000000', '04000000')).toBe(false)
  expect(machineTook(undefined, '01425003')).toBeUndefined()
  // A CPU budget refusal moves the guard's count.
  expect(pickVerdict({ before: 3, after: 4, was: '01000000', now: '01000000' })).toEqual({ admitted: false, why: 'refused' })
  // A package not bound to the running base: refused at the pick, the count unmoved (MKI, 6 December 2026).
  expect(pickVerdict({ before: 3, after: 3, was: '01000000', now: '01000000' })).toMatchObject({ admitted: false, why: expect.stringMatching(/^refused without a count/) })
  expect(pickVerdict({ before: 3, after: 3, was: '01000000', now: '01425003' })).toEqual({ admitted: true })
  // Either reading alone decides; neither: not verified.
  expect(pickVerdict({ was: '01000000', now: '01425003' })).toEqual({ admitted: true })
  expect(pickVerdict({ was: '01000000', now: '01000000' }).admitted).toBe(false)
  expect(pickVerdict({ before: 3, after: 3 })).toEqual({ admitted: true })
  expect(pickVerdict({}).admitted).toBeNull()
})

/** A bank the grid-recording keys play on: patterns of eight hex trig masks, REC toggling grid recording (`lost` RECs never
 *  arrive), T1-T8 selecting the track, TRIG1-16 toggling a step there while recording. */
function fakeBank(masks, lost = 0) {
  const unit = { masks, recording: false, pattern: 1, track: 1 }
  unit.send = async line => {
    for (const key of line.split(' ')) {
      const match = /^(PATTERN\+TRIG|TRIG|T)(\d+)$/.exec(key)
      if (key === 'REC') { if (lost) lost--; else unit.recording = !unit.recording }
      else if (match?.[1] === 'PATTERN+TRIG') unit.pattern = Number(match[2])
      else if (match?.[1] === 'T') unit.track = Number(match[2])
      else if (match?.[1] === 'TRIG' && unit.recording) {
        const row = masks[unit.pattern] ??= Array(8).fill('0000000000000000')
        row[unit.track - 1] = (BigInt('0x' + row[unit.track - 1]) ^ (1n << BigInt(Number(match[2]) - 1))).toString(16).padStart(16, '0')
      }
    }
    return ''
  }
  unit.masksOf = async pattern => masks[pattern] ?? Array(8).fill('0000000000000000')
  return unit
}

it('grid-records the medium pattern on the first empty pattern, past a lost REC, and finds it again next time', async () => {
  // Pattern 1 light (one trig), 2 the empty pick pattern, 3 busy: the first empty one left is 4 (owner, 7 December 2026).
  const unit = fakeBank({ 1: ['0000000000000001', ...Array(7).fill('0')], 3: Array(8).fill('000000000000ffff') }, 1)
  expect(await mediumPattern({ ...unit, skip: [2] })).toEqual({ pattern: 4, built: true })
  expect(trigCounts(unit.masks[4])).toEqual([4, 4, 4, 4, 4, 4, 0, 0])
  expect(unit.masks[4][0]).toBe('0000000000001111') // steps 1, 5, 9 and 13
  expect(unit.recording).toBe(false)
  expect(await mediumPattern({ ...unit, skip: [2] })).toEqual({ pattern: 4, built: false })
})

it('clears the medium pattern it recorded, past a lost REC, and leaves every other pattern alone', async () => {
  const other = Array(8).fill('000000000000ffff'), unit = fakeBank({ 3: [...other] })
  const { pattern } = await mediumPattern({ ...unit, skip: [2] })
  expect(pattern).toBe(1)
  const send = unit.send
  let lost = 1 // the REC that starts the clearing never arrives
  await clearMedium({ ...unit, pattern, send: line => send(lost && line.startsWith('REC') ? (lost--, line.replace('REC ', '')) : line) })
  expect(trigCounts(unit.masks[1])).toEqual(Array(8).fill(0))
  expect(unit.masks[3]).toEqual(other)
  expect(unit.recording).toBe(false)
})

it('never toggles trigs in a pattern that changed since it was recorded, and says so when grid recording does not take', async () => {
  const unit = fakeBank({}), { pattern } = await mediumPattern({ ...unit, skip: [2] })
  unit.masks[pattern][7] = '0000000000000001' // a module wrote a trig on T8
  const was = [...unit.masks[pattern]]
  await expect(clearMedium({ ...unit, pattern })).rejects.toThrow(/no longer holds just the medium pattern's trigs.*clear pattern 1 by hand/)
  expect(unit.masks[pattern]).toEqual(was)
  unit.masks[pattern][7] = '0'
  await expect(clearMedium({ ...unit, pattern, send: async () => '' })).rejects.toThrow(/grid recording did not take/)
})

it('stops before the curve without an empty pattern, or when grid recording never takes', async () => {
  const full = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, ['1', ...Array(7).fill('0')]]))
  await expect(mediumPattern({ ...fakeBank(full), skip: [2] })).rejects.toThrow(/no empty pattern in this bank/)
  await expect(mediumPattern({ ...fakeBank({}, 99), skip: [2] })).rejects.toThrow(/grid recording did not take on pattern 1/)
  expect(trigCounts(['0000000000001111\n', 'ffff', ''])).toEqual([4, 16, 0])
})

it('starts price readings only after the device announces a running test', () => {
  const stage = 'set: 1 changes, 8476 bytes, 68 frame costs\n'
  const start = 'test: 088c7660cdc11e95… running'
  expect(testStartedIn(stage)).toBe(false)
  expect(testStartedIn(stage + start.slice(0, -1))).toBe(false)
  expect(testStartedIn(stage + start + '\n  1s: ticks 4096, module active: yes')).toBe(true)
  expect(testStartedIn('  1s: ticks 4096, module active: yes')).toBe(false)
  expect(testStartedIn('error: test: 088c7660cdc11e95… running')).toBe(false)
})
