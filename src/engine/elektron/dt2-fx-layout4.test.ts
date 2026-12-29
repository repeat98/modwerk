// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { readDt2InsertPart } from '../elekloader/dt2-effects'
import { FX_CAPTURE, FX_DEV_TAGS, FX_END, FX_TAGS, FX_TANK, fxSlot } from './dt2-fx-slots'
import { parseDt2Ident } from './dt2-link'
import { awaitDt2Fx } from './dt2-unit-link'
import { u32 } from './link-wire'

function part(version: number, slots: readonly string[]) {
  return readDt2InsertPart('base', { build: { dt2_inserts: { version, slots, sends: true } } })
}
const reply = (state: number) => Uint8Array.from([...new Array(20).fill(0), state, 0x0f001cc0].flatMap(u32))

describe('Digitakt II development FX layout', () => {
  it('requires an exact layout and preserves release entry points', () => {
    expect(part(3, FX_TAGS)?.version).toBe(3)
    expect(part(4, FX_DEV_TAGS)?.version).toBe(4)
    expect(() => part(4, FX_TAGS)).toThrow('layout')
    expect(() => part(3, FX_DEV_TAGS)).toThrow('layout')
    expect(() => part(4, [...FX_DEV_TAGS].reverse())).toThrow('layout')
    expect(() => fxSlot(14)).toThrow('Unknown')
    expect(() => fxSlot(15, true)).toThrow('Unknown')
    FX_TAGS.forEach((tag, i) => {
      const { address, bytes, c, init } = fxSlot(i)
      expect(fxSlot(i, true)).toMatchObject({ tag, address, bytes, c, init })
    })
  })

  it('keeps new code and delay lines outside all existing pools', () => {
    const capture = fxSlot(13, true), tank = fxSlot(14, true)
    expect(tank).toMatchObject({ tag: 'VRBN', address: capture.address + capture.bytes,
      bytes: 8192, state: FX_TANK.start, capacity: FX_TANK.stride })
    expect(tank.address + tank.bytes).toBe(fxSlot(3, true).state)
    expect(fxSlot(3, true).state + 19 * fxSlot(3, true).capacity).toBe(fxSlot(11, true).state)
    expect(fxSlot(11, true).state + fxSlot(11, true).capacity).toBe(FX_END)
    expect(FX_CAPTURE.DDR + 64 + FX_CAPTURE.TRACKS * (192384 + 64)).toBeLessThanOrEqual(tank.state)
    expect(tank.state + FX_TANK.channels * tank.capacity).toBeLessThanOrEqual(0x9f000000)
    expect(tank.capacity).toBeGreaterThanOrEqual(75956)
  })

  it('waits for slot 15 even after its last packet and reports failures independently', async () => {
    expect(parseDt2Ident(reply(0xe0004000)).fx).toMatchObject({ failed: 1, pending: 0 })
    expect(parseDt2Ident(reply(0x80004000)).fx).toMatchObject({ failed: 0, pending: 16384 })
    expect(parseDt2Ident(reply(0xa0000001)).fx).toMatchObject({ failed: 16384, pending: 1 })
    const call = vi.fn().mockResolvedValueOnce(reply(0x80004000)).mockResolvedValue(reply(0x80000000))
    expect((await awaitDt2Fx(call))?.fx?.lastPacket).toEqual({ slot: 15, bytes: 7360 })
    expect(call).toHaveBeenCalledTimes(2)
    await expect(awaitDt2Fx(call.mockResolvedValue(reply(0xa0000000)))).rejects.toThrow('could not load')
  })
})
