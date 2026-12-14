// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { Dt2Link } from './dt2-unit-link'
import type { MidiIn, MidiOut } from './os-upgrade-midi'
import { pack7, u32 } from './link-wire'

it('pauses background MIDI reads and refreshes the set when the Digitakt II tab returns', async () => {
  const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' })
  vi.stubGlobal('document', page)
  vi.useFakeTimers()
  const sent: number[] = []
  const name = 'Elektron Digitakt II'
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  const output: MidiOut = { id: 'o', name, send(data) {
    sent.push(data[7])
    const body = data[7] === 1 ? [1, ...Array(18).fill(0), 0x201].flatMap(u32)
      : data[7] === 0x35 ? pack7(new Uint8Array(8)) : null
    queueMicrotask(() => input.onmidimessage?.({ data: Uint8Array.from([
      0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], data[7] | 0x40, body ? 0 : 2, ...body ?? [], 0xf7,
    ]) }))
  } }
  const access = Object.assign(new EventTarget(), { inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) })
  const connect = vi.fn(async () => access)
  const link = new Dt2Link(connect, async () => true)
  const show = async (value: string) => {
    page.visibilityState = value
    page.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(1)
  }
  try {
    const stop = link.start(), detach = link.start()
    await vi.advanceTimersByTimeAsync(5000)
    expect(connect).not.toHaveBeenCalled()
    await show('visible')
    expect(sent).toContain(0x35)
    detach()
    sent.length = 0
    await vi.advanceTimersByTimeAsync(2100)
    expect(sent).toEqual([1, 0x23])
    await show('hidden')
    sent.length = 0
    access.dispatchEvent(new Event('statechange'))
    expect(await link.readLog()).toBeNull()
    await vi.advanceTimersByTimeAsync(8000)
    expect(sent).toEqual([])
    await show('visible')
    expect(sent).toContain(0x35)
    const release = await link.hold()
    sent.length = 0
    await show('hidden')
    await show('visible')
    await vi.advanceTimersByTimeAsync(5000)
    expect(sent).toEqual([])
    release()
    await vi.advanceTimersByTimeAsync(2100)
    expect(sent).toContain(1)
    stop()
    sent.length = 0
    await show('hidden')
    await show('visible')
    await vi.advanceTimersByTimeAsync(6000)
    expect(sent).toEqual([])
  } finally { vi.useRealTimers(); vi.unstubAllGlobals() }
})
