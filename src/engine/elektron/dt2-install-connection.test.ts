// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { Dt2Link } from './dt2-unit-link'
import { pack7, u32 } from './link-wire'
import type { MidiIn, MidiOut } from './os-upgrade-midi'

// A permission request can give the installer new Web MIDI objects for the
// same ports. A different kit or busy tracks have no bearing on the update.
function instrument(port = '1') {
  const name = 'Elektron Digitakt II'
  const input: MidiIn = { id: 'i' + port, name, onmidimessage: null }
  const commands: number[] = []
  const state: { crc: number; hash: number; on: number; ticks: number; afterRequest?: (cmd: number) => void } = { crc: 123, hash: 8, on: 0, ticks: 100 }
  const output: MidiOut = { id: 'o' + port, name, send(data) {
    const cmd = data[7]
    commands.push(cmd)
    const inventory = new Uint8Array(32)
    inventory.set([0, 0, 0, 1, 0, 1, 1, 6, 0, 0, 0, 15, state.on, state.on, 0, 0, state.hash])
    const body = cmd === 1 ? [1, 0, 0, state.ticks, ...Array(8).fill(0), state.on, 0, 0, 0, state.crc, 456, 0x10106, 0x201].flatMap(u32)
      : cmd === 0x35 ? pack7(inventory) : null
    queueMicrotask(() => {
      state.afterRequest?.(cmd)
      input.onmidimessage?.({ data: Uint8Array.from([
        0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], cmd | 0x40, body ? 0 : 2, ...body ?? [], 0xf7,
      ]) })
    })
  } }
  const access = Object.assign(new EventTarget(), {
    inputs: new Map([['i', input]]), outputs: new Map([['o', output]]),
  })
  return { access, commands, state }
}

async function opened() {
  const unit = instrument()
  const link = new Dt2Link(async () => unit.access)
  await link.connect()
  await link.hold()
  unit.commands.length = 0
  return { link, ...unit }
}

it('asks for one connected unit when the initial connection has no matching pair', async () => {
  const { access } = instrument()
  access.outputs.clear()
  const link = new Dt2Link(async () => access)
  await expect(link.checkInstall(access, false)).rejects.toThrow('Connect one Digitakt II')
})

it('reads the actual modules before sending, including a switched-off module', async () => {
  const { link } = await opened()
  const last = instrument()
  await link.checkInstall(last.access, true)
  expect(last.commands).toEqual([1, 0x35])
})

it('rejects a second unit even when its build and saved packages match', async () => {
  const { link } = await opened()
  const other = instrument('2')
  await expect(link.checkInstall(other.access, true)).rejects.toThrow(/connection changed/i)
  expect(other.commands).toEqual([])
})

it.each([1, 0x35])('rejects a new port pair while waiting for command %i', async cmd => {
  const { link, access, state } = await opened()
  state.afterRequest = sent => {
    if (sent === cmd) Object.assign(access, instrument().access)
  }
  await expect(link.checkInstall(access, true)).rejects.toThrow(/connection changed/i)
})

it.each([{ crc: 456 }, { hash: 3 }, { on: 1 }, { hash: 0 }])('refuses a stale update after a change to %j', async change => {
  const { link, access, state } = await opened()
  Object.assign(state, change)
  await expect(link.checkInstall(access, true)).rejects.toThrow(/changed/i)
})

it('does not send a first install to a unit that appeared during the identity check', async () => {
  const { access, state } = instrument()
  const link = new Dt2Link(async () => access)
  state.afterRequest = () => Object.assign(access, instrument('2').access)
  await expect(link.checkInstall(access, false)).rejects.toThrow(/connection changed/i)
})

it('uses the last preflight reading as the counter baseline for a reinstall', async () => {
  const { link, state, access } = await opened()
  expect(link.reading()?.identity.counts.ticks).toBe(100)
  state.ticks = 920
  await link.checkInstall(access, true)
  expect(link.reading()?.identity.counts.ticks).toBe(920)
})

it('announces a restart even when the version, inventory and switches are identical', async () => {
  const { access, state } = instrument()
  const link = new Dt2Link(async () => access)
  state.ticks = 950
  await link.connect()
  const previous = link.getState()
  const updates: number[] = []
  const stop = link.subscribe(() => updates.push(link.reading()!.identity.counts.ticks))
  try {
    state.ticks = 960
    await link.retry()
    expect(link.getState()).toBe(previous)
    state.ticks = 30
    await link.retry()
    expect(updates).toEqual([30])
    expect(link.getState()).not.toBe(previous)
    expect(link.getState()).toEqual(previous)
  } finally { stop() }
})

it('does not silently reinstall an already running base from the first-install guide', async () => {
  const { access } = instrument()
  const link = new Dt2Link(async () => access)
  await expect(link.checkInstall(access, false)).rejects.toThrow(/already runs Modwerk/i)
})

it('remembers the port where the original OS was detected before opening the installer', async () => {
  const original = instrument()
  const other = instrument('2')
  const link = new Dt2Link(async () => original.access)
  original.access.outputs.get('o')!.send = () => {}
  vi.useFakeTimers()
  try {
    const connecting = link.connect()
    await vi.advanceTimersByTimeAsync(2100)
    await connecting
    expect(link.getState().status).toBe('stock')
    await link.hold()
    await expect(link.checkInstall(other.access, false)).rejects.toThrow(/connection changed/i)
    expect(other.commands).toEqual([])
  } finally { vi.useRealTimers() }
})

it('lets the last stock poll finish before taking the line for a first install', async () => {
  const { access, commands } = instrument()
  access.outputs.get('o')!.send = data => { commands.push(data[7]) }
  const link = new Dt2Link(async () => access)
  vi.useFakeTimers()
  try {
    const connecting = link.connect()
    await vi.advanceTimersByTimeAsync(2100)
    await connecting
    const poll = link.retry()
    await vi.advanceTimersByTimeAsync(50)
    const holding = link.hold()
    const preflight = link.checkInstall(access, false)
    await vi.advanceTimersByTimeAsync(50)
    expect(commands).toEqual([1, 1])
    await vi.advanceTimersByTimeAsync(4000)
    await Promise.all([poll, holding, preflight])
    expect(commands).toEqual([1, 1, 1])
  } finally { vi.useRealTimers() }
})
