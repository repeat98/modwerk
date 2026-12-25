// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { validate } from './capture.mjs'
import { changes, describe, lookup, pair, passed, plan } from './impact.mjs'
import { evidence, levels, scenarios } from './scenarios.mjs'
import { active, exercise, reconfigure, status, wrapper } from './usb-replies.mjs'

const pc = 0x40001000
const symbols = { 'core:usbmidi_rx_setcfg_shim': pc, 'core:modwerk_ep0_bus_reset': pc + 8 }
const trace = { pcs: [pc, pc + 2], hits: 2, frames: [], samples: [] }
const result = { slots: 12, mixedRounds: 40, repliesPerSlot: 24 }

it('pairs every scenario with a named test in an existing host suite', () => {
  for (const scenario of Object.values(scenarios)) {
    expect(scenario.contracts.length).toBeGreaterThan(0)
    expect(scenario.paths.length).toBeGreaterThan(0)
    for (const id of scenario.contracts) {
      const [path, method] = pair(id)
      const [group, test] = method.split('.')
      const text = readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8')
      const body = text.split('class ' + group + '(')[1].split('\nclass ')[0]
      expect(body).toContain('def ' + test + '(self)')
    }
  }
  expect(() => pair('sdk/../extern/test_a.py::C.test_a')).toThrow()
  expect(() => pair('sdk/tests/emulator_test.py::C.test_a')).toThrow()
})

it('rejects skipped, missing and failing contracts even when Python exits successfully', () => {
  const clean = { status: 0, stderr: 'Ran 1 test in 0.1s\n\nOK\n' }
  expect(passed(clean)).toBe(true)
  expect(passed({ ...clean, status: 1 })).toBe(false)
  expect(passed({ ...clean, stderr: clean.stderr + ' (skipped=1)' })).toBe(false)
  expect(passed({ ...clean, stderr: 'Ran 0 tests in 0s\nOK' })).toBe(false)
})

it('only trusts complete PC and frame records', () => {
  expect(validate(trace)).toBe(trace)
  for (const pcs of [[], [pc], [pc, pc], [pc, pc - 2], [pc, pc + 1], [pc, 0x42000000]])
    expect(() => validate({ ...trace, pcs })).toThrow()
  expect(() => validate(trace, true)).toThrow()
  expect(() => validate({ ...trace, frames: [[1, 2]] })).toThrow()
  expect(() => validate({ ...trace, samples: [[8, pc, 1]] })).toThrow()
})

it('takes the worst complete mask 5+6 frame and keeps exact entries separate from nearby samples', () => {
  const frames = [[5, 80, 20, 0, 0, 0, 0, 12, 4, 99], [6, 96, 0, 0, 0, 0, 0, 10, 11, 0]]
  const data = validate({ ...trace, frames, samples: [[5, pc + 2, 4], [0, pc, 100]] }, true)
  const summary = describe({ trace: data, name: 'start' }, { symbols, lo: pc, hi: pc + 128 })
  expect(summary.entries).toEqual(['usbmidi_rx_setcfg_shim'])
  expect(summary.peak).toMatchObject({ isr: 21, frame: 6, hot: [{ mask: 5, pc: pc + 2, count: 4 }] })
})

it('invalidates truncated, mislabeled, incomplete or stale results independently of the checksum', () => {
  const data = { name: 'repeat', key: 'id', clean: true, status: 'passed', summary: [{ entries: ['usbmidi_rx_setcfg_shim'] }],
    phases: [{ name: 'repeat', result, trace }] }
  const seal = data => ({ data, checksum: createHash('sha256').update(JSON.stringify(data)).digest('hex') })
  const check = record => lookup(record, 'id', 'repeat', symbols)
  expect(check(seal(data))).toEqual(data)
  expect(check({ data, checksum: 'edited' })).toBeUndefined()
  for (const change of [{ clean: false }, { status: 'failed' }, { key: 'old' }, { phases: [] }, { summary: null },
    { phases: [{ name: 'repeat', trace, result: { ...result, slots: 11 } }] },
    { phases: [{ name: 'repeat', trace: { ...trace, pcs: [pc] }, result }] }])
    expect(check(seal({ ...data, ...change }))).toBeUndefined()
  expect(lookup(seal(data), 'id', 'repeat', { ...symbols, 'core:usbmidi_rx_setcfg_shim': pc + 20 })).toBeUndefined()
})

it('prioritizes observed hits, retains timing and unknown changes and defaults to shadow runs', () => {
  const names = ['frames', 'repeat', 'reset']
  const prior = { summary: [{ entries: ['mw_frame_enter'] }] }
  const records = { frames: prior, repeat: { summary: [{ entries: ['setcfg'] }] } }
  expect(plan(names, records).every(item => item.run)).toBe(true)
  const impact = plan(names, records, { reuse: true, symbol: ['setcfg'] })
  expect(impact[0].name).toBe('repeat')
  expect(impact.every(item => item.run)).toBe(true)
  for (const changed of [['unknown.s'], ['elekloader/ep0.c']])
    expect(plan(names, records, { reuse: true, changed }).every(item => item.run)).toBe(true)
  expect(plan(names, records, { reuse: true }).filter(item => !item.run).map(item => item.name)).toEqual(['repeat'])
})

it('uses changed build inputs and past hits for ordering only across different images', () => {
  const path = 'sdk/machines/octatrack/elekloader/ep0.c'
  const old = { [path]: 'a', removed: 'b' }, sources = { [path]: 'c', added: 'd' }
  expect(changes(old, sources)).toEqual(['elekloader/ep0.c', 'removed', 'added'])
  const names = ['frames', 'repeat']
  const history = { repeat: { sources: old, entries: ['setcfg'] }, frames: { sources: old, entries: ['frame'] } }
  const options = { sources, history, reuse: true }
  const cases = plan(names, {}, options)
  expect(cases[0]).toMatchObject({ name: 'repeat', reason: 'declared dependency' })
  expect(cases.every(c => c.run)).toBe(true)
  expect(plan(names, {}, { ...options, symbol: ['frame'] })[0]).toMatchObject({ name: 'frames', run: true })
})

it('distinguishes selecting 1 again from dropping the configuration first', async () => {
  const calls = []
  const bench = { setup: (...args) => calls.push(args), command: async () => ['in', '0'] }
  await reconfigure(bench, 'repeat')
  expect(calls).toEqual([[0, 9, 1, 0, 0]])
  await reconfigure(bench, 'reselect')
  expect(calls.map(c => c[2])).toEqual([1, 0, 1])
  await expect(reconfigure({ ...bench, command: async () => ['in', '0', 'stall'] }, 'repeat')).rejects.toThrow()
})

it('sees unread slots at either end of the ring and catches the previous reply tag', async () => {
  const memory = Buffer.alloc(512)
  for (const slot of [0, 3, 4, 15]) memory[32 * slot + 7] = 128
  expect(await active(async () => memory.toString('hex'))).toEqual([4, 15])
  await expect(active(async () => '00')).rejects.toThrow()
  const cmd = Buffer.from(wrapper(0x100c, [0x12, 36]), 'hex')
  expect(cmd.length).toBe(31)
  expect(cmd.readUInt32LE(4)).toBe(0x100c)
  expect(cmd.readUInt32LE(8)).toBe(36)
  const reply = '555342530b1000000000000001'
  status(reply, 0x100b)
  expect(() => status(reply, 0x100c)).toThrow(/tag/)
  expect(() => status(reply.slice(0, -2), 0x100b)).toThrow()
})

it('accepts what each USB case returns and reaches, and refuses it without its entry', async () => {
  const entries = { 1: pc + 2, 9: pc } // CLEAR_FEATURE and SET_CONFIGURATION
  const known = { ...symbols, 'core:modwerk_ep1_clear_halt': entries[1] }
  // `reset` is left out: each of its enumerations waits 300 ms.
  for (const name of ['repeat', 'reselect', 'recover', 'unread']) {
    // A good base: replies leave in order through slots 4-15, and both requests drop the unread ones.
    const replies = [], pcs = []
    let slot = 3
    const reply = data => replies.push({ slot: slot = slot === 15 ? 4 : slot + 1, data })
    const bench = {
      async setup(_type, request) { if (entries[request]) { pcs.push(entries[request]); replies.length = 0 } },
      async command(line) {
        const [way, ep, hex] = line.split(' ')
        if (ep === '0') return ['in', '0']
        if (way === 'in') return ['in', '1', replies.shift().data]
        const length = Buffer.from(hex, 'hex').readUInt32LE(8)
        if (length) reply('00'.repeat(length))
        reply('55534253' + hex.slice(8, 16) + '0000000000')
        return ['out', '1', '31']
      },
    }
    const peek = async () => {
      const pool = Buffer.alloc(512)
      for (const { slot } of replies) pool[32 * slot + 7] = 128
      return pool.toString('hex')
    }
    const phase = { name, result: await exercise({ bench, peek }, name, () => {}), trace: { ...trace, pcs } }
    evidence(name, [phase], known)
    expect(() => evidence(name, [{ ...phase, trace: { ...trace, pcs: [] } }], known), name).toThrow()
  }
})

it('separates MAIN from CUE and refuses truncated audio', () => {
  const pcm = Buffer.alloc(32)
  pcm.writeInt16LE(-100, 4)
  pcm.writeInt16LE(150, 16 + 4)
  pcm.writeInt16LE(333, 16 + 10)
  expect(levels('audio 2 ' + pcm.toString('hex'))).toEqual({
    count: 2, main: { peak: 150, jump: 250, at: 1 }, cue: { peak: 333, jump: 333, at: 1 },
  })
  expect(() => levels('audio 2 01')).toThrow()
})
