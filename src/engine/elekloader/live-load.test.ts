import { describe, expect, it } from 'vitest'
import { LOAD_BYTES, parseLoadReading, SPACE_BYTES, parseSpaceReading } from './upload-wire'
import { UsbVendorTransport, type ControlDevice } from './upload-usb'

function wire() {
  const view = new DataView(new ArrayBuffer(LOAD_BYTES))
  view.setUint32(0, 0x4d574c44); view.setUint8(4, 1); view.setUint8(5, 7); view.setUint16(6, LOAD_BYTES)
  for (const [offset, value] of [[8, 1000], [12, 1200], [16, 998], [20, 950], [24, 999], [28, 123], [32, 234], [36, 345], [40, 456], [44, 567]]) view.setUint32(offset, value)
  return view
}
describe('read-only hardware load wire', () => {
  it('maps the actual core order to tracks, keeps device peaks separate and handles tick wrap', () => {
    const view = wire()
    expect(parseLoadReading(view)).toEqual({ ticks: 1000, frames: 1200, cpu: 123, tracks5to8: 234, peak5to8: 345, tracks1to4: 456, peak1to4: 567 })
    view.setUint32(8, 10); for (const offset of [16, 20, 24]) view.setUint32(offset, 0xfffffff0)
    expect(parseLoadReading(view).cpu).toBe(123)
  })
  it('uses gaps for uninitialized and stale windows, preserving an actual measured zero', () => {
    const view = wire(); view.setUint8(5, 1); view.setUint32(28, 0)
    expect(parseLoadReading(view)).toMatchObject({ cpu: 0, tracks5to8: null, tracks1to4: null })
    view.setUint32(16, 399); expect(parseLoadReading(view).cpu).toBeNull()
    view.setUint32(16, 1001); expect(parseLoadReading(view).cpu).toBeNull()
  })
  it('refuses truncation, wrong framing, unknown flags and impossible readings', () => {
    for (let n = 0; n < LOAD_BYTES; n++) expect(() => parseLoadReading(new DataView(wire().buffer, 0, n))).toThrow()
    for (const [offset, value] of [[0, 0], [4, 2], [5, 8], [7, 49]]) {
      const view = wire(); view.setUint8(offset, value); expect(() => parseLoadReading(view)).toThrow()
    }
    const view = wire(); view.setUint32(40, 1001); expect(() => parseLoadReading(view)).toThrow('range')
  })
  it('sends only one readonly request and distinguishes an old base from broken transport', async () => {
    let reply: Awaited<ReturnType<ControlDevice['controlTransferIn']>> = { status: 'stall' }
    const transport = new UsbVendorTransport({ async controlTransferOut() { throw new Error('Load must never write') }, async controlTransferIn(setup, length) {
      expect(setup).toEqual({ requestType: 'vendor', recipient: 'interface', request: 30, value: 0, index: 1 }); expect(length).toBe(48); return reply
    } }, 1)
    expect(await transport.load()).toBeUndefined()
    reply = { status: 'ok', data: wire() }; expect((await transport.load())?.cpu).toBe(123)
    reply = { status: 'ok' }; await expect(transport.load()).rejects.toThrow('answer')
  })
})

/** MWDS as status.c publishes it (load_wire.h): core 0 (T5-T8) at 12, core 1 (T1-T4) at 20, slots at 28, modules at 48. */
function space() {
  const view = new DataView(new ArrayBuffer(SPACE_BYTES))
  view.setUint32(0, 0x4d574453); view.setUint8(4, 1); view.setUint8(5, 1); view.setUint16(6, SPACE_BYTES); view.setUint32(8, 500)
  ;[[12, 2736], [14, 3120], [16, 1500], [18, 3645], [20, 3462], [22, 3565], [24, 441], [26, 4546]].forEach(([at, value]) => view.setUint16(at, value))
  view.setUint8(30, 27); view.setUint8(41, 29); view.setUint8(44, 2)
  ;[[48, 27], [49, 0], [50, 0], [51, 1], [54, 29], [55, 1], [56, 1], [57, 0]].forEach(([at, value]) => view.setUint8(at, value))
  view.setUint16(52, 720); view.setUint16(58, 240)
  return view
}
describe('read-only DSP space wire', () => {
  it('maps each core to its tracks, with the LOAD page\'s booked, code and used shares', () => {
    const reading = parseSpaceReading(space())
    expect(reading).toMatchObject({ ticks: 500, published: true, truncated: false, fx1: [0, 0, 27, 0, 0, 0, 0, 0], fx2: [0, 0, 0, 0, 0, 29, 0, 0] })
    expect(reading.tracks5to8).toEqual({ charge: 2736, allowance: 3120, words: 1500, arena: 3645, booked: 876, code: 411, used: 876 })
    expect(reading.tracks1to4).toMatchObject({ booked: 971, code: 97, used: 971 })
    expect(reading.modules).toEqual([{ handle: 27, measured: false, slots5to8: 0, slots1to4: 1, cycles: 720 }, { handle: 29, measured: true, slots5to8: 1, slots1to4: 0, cycles: 240 }])
    const full = space(); full.setUint16(12, 0xffff); expect(parseSpaceReading(full).tracks5to8).toMatchObject({ booked: 1000, used: 1000 })
  })
  it('refuses truncation, wrong framing, unknown flags and a module list past 32', () => {
    for (let n = 0; n < SPACE_BYTES; n += 7) expect(() => parseSpaceReading(new DataView(space().buffer, 0, n))).toThrow()
    for (const [offset, value] of [[0, 0], [4, 2], [5, 4], [7, 241], [44, 33]]) {
      const view = space(); view.setUint8(offset, value); expect(() => parseSpaceReading(view)).toThrow()
    }
  })
  it('sends only one readonly request and treats a stall as an older base', async () => {
    let reply: Awaited<ReturnType<ControlDevice['controlTransferIn']>> = { status: 'stall' }
    const transport = new UsbVendorTransport({ async controlTransferOut() { throw new Error('Space must never write') }, async controlTransferIn(setup, length) {
      expect(setup).toEqual({ requestType: 'vendor', recipient: 'interface', request: 38, value: 0, index: 1 }); expect(length).toBe(240); return reply
    } }, 1)
    expect(await transport.space()).toBeUndefined()
    reply = { status: 'ok', data: space() }; expect((await transport.space())?.fx1[2]).toBe(27)
    reply = { status: 'ok' }; await expect(transport.space()).rejects.toThrow('answer')
  })
})
