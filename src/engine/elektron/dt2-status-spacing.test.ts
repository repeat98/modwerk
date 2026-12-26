// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Dt2Link } from './dt2-unit-link'
import { pack7, u32 } from './link-wire'
import type { MidiIn, MidiOut } from './os-upgrade-midi'

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
beforeEach(() => {
  page.visibilityState = 'visible'
  vi.stubGlobal('document', page)
  vi.useFakeTimers()
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

async function monitor() {
  const name = 'Elektron Digitakt II'
  const sent: { cmd: number; at: number }[] = []
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  let generation = 1, delay = 0
  const output: MidiOut = { id: 'o', name, send(data) {
    const cmd = data[7]
    sent.push({ cmd, at: Date.now() })
    const body = cmd === 1 ? [1, ...Array(15).fill(0), 123, 456, generation << 16 | 2, 0x301].flatMap(u32)
      : cmd === 0x23 ? [300,600,700,7,5250,300000,400000,450000,750,0].flatMap(u32)
      : cmd === 0x35 ? pack7(Uint8Array.from([0,0,0,0,0,generation,0,2])) : null
    const reply = () => input.onmidimessage?.({ data: Uint8Array.from([
      0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], cmd | 0x40, body ? 0 : 2, ...body ?? [], 0xf7,
    ]) })
    if (delay) setTimeout(reply, delay)
    else queueMicrotask(reply)
  } }
  const access = Object.assign(new EventTarget(), { inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) })
  const link = new Dt2Link(async () => access, async () => false)
  const stop = link.start()
  await link.connect()
  expect(link.getState().status).toBe('ready')
  sent.length = 0
  return { link, stop, sent, access, change: () => { generation++; delay = 35 } }
}

it('leaves a quiet interval after each automatic status reply, including a changed inventory', async () => {
  const { stop, sent, change, link } = await monitor()
  try {
    change()
    await vi.advanceTimersByTimeAsync(3900)
    expect(sent.map(s => s.cmd)).toEqual([1, 0x23, 0x35, 0x33])
    for (let i = 1; i < sent.length; i++) expect(sent[i].at - sent[i-1].at - 35).toBeGreaterThanOrEqual(530)
    expect(link.reading()?.identity.stored?.generation).toBe(2)
    sent.length = 0
    await vi.advanceTimersByTimeAsync(2000)
    expect(sent.map(s => s.cmd)).toEqual([1, 0x23])
    expect(sent[1].at - sent[0].at - 35).toBeGreaterThanOrEqual(530)
  } finally { stop() }
})

it.each(['hidden','hold','leave','unplug'])('cancels the queued load read on %s', async reason => {
  const { link, stop, sent, access } = await monitor()
  try {
    await vi.advanceTimersByTimeAsync(1700)
    expect(sent.map(s => s.cmd)).toEqual([1])
    if (reason === 'hidden') {
      page.visibilityState = 'hidden'
      page.dispatchEvent(new Event('visibilitychange'))
    } else if (reason === 'leave') stop()
    else if (reason === 'unplug') {
      access.inputs.clear()
      access.dispatchEvent(new Event('statechange'))
    } else await link.hold()
    await vi.advanceTimersByTimeAsync(1000)
    expect(sent.map(s => s.cmd)).toEqual([1])
    expect(link.getState().status).toBe(reason === 'unplug' ? 'idle' : 'ready')
  } finally { if (reason !== 'leave') stop() }
})

it.each([1, 0x23])('stops scheduled reads when a known device misses command %i', async lost => {
  const { link, stop, sent, access } = await monitor()
  const out = access.outputs.get('o')!
  const original = out.send
  let dropped = false
  out.send = data => {
    if (!dropped && data[7] === lost) {
      dropped = true
      sent.push({ cmd: lost, at: Date.now() })
    } else original(data)
  }
  try {
    await vi.advanceTimersByTimeAsync(15000)
    expect(dropped).toBe(true)
    expect(sent.map(s => s.cmd)).toEqual(lost === 1 ? [1] : [1, 0x23])
    expect(link.getState()).toMatchObject({ status: 'busy', notice: { tone: 'error' } })
    sent.length = 0
    await link.retry()
    expect(link.getState().status).toBe('ready')
    expect(sent.map(s => s.cmd)).toEqual([1, 0x23, 0x35, 0x33])
    sent.length = 0
    await vi.advanceTimersByTimeAsync(2100)
    expect(sent.map(s => s.cmd)).toEqual([1, 0x23])
  } finally { stop() }
})
