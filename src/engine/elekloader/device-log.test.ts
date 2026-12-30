import { describe, expect, it } from 'vitest'
import { DEVICE_LOG_BYTES, DEVICE_LOG_PAGE, DEVICE_LOG_PAGES, DEVICE_LOG_SHEDS_PAGE, describeBrake, describeDetail, describeUsbGone, freezeSamples, freezeStack, parseDeviceLog, parseShedsPage, parseStall, restartSeen, stallEntryTimes, usbGone } from './device-log'
import { DSP_REPORT_NAMES, describeStallFrames, describeStallPacket, describeStallPackets, stallLateness } from '../../community/octatrack-diagnostics-contract'
import { validateDiagnostic } from '../../../server/octatrack-diagnostics'
import metadata from '../assets/stock-dsp-metadata.json' with { type: 'json' }

/** A log as diag.h lays it out, big-endian: header, freeze slot, 96 loads, 32 incidents. */
function log(edit: (view: DataView) => void) {
  const data = new Uint8Array(DEVICE_LOG_PAGES * DEVICE_LOG_PAGE), view = new DataView(data.buffer)
  view.setUint32(0, 0x4d574447); view.setUint32(4, 1); view.setUint32(8, 0x1234); view.setUint32(12, 3); view.setUint32(16, 9)
  edit(view)
  return data
}
const LOADS = 40 + 92, INCIDENTS = LOADS + 28 * 96

describe('the unit’s diagnostics log', () => {
  it('reads diag.h’s layout and keeps written records, oldest first', () => {
    const parsed = parseDeviceLog(log(view => {
      const at = LOADS + 28 * 5 // ring slot 5 holds seq 7, slot 0 seq 2
      view.setUint32(at, 7); view.setUint32(at + 4, 3); view.setUint32(at + 8, 25)
      ;[400, 600, 300, 350, 200, 250, 600, 300].forEach((v, i) => view.setUint16(at + 12 + 2 * i, v))
      view.setUint32(LOADS, 2); view.setUint32(LOADS + 4, 2)
      const i = INCIDENTS + 92 * 3
      view.setUint32(i, 8); view.setUint32(i + 4, 3); view.setUint32(i + 8, 61); view.setUint32(i + 12, 16536)
      view.setUint16(i + 16, 3); view.setUint16(i + 18, 950); view.setUint16(i + 20, 500); view.setUint16(i + 22, 400)
      view.setUint8(i + 24, 1); view.setUint8(i + 48, 33); view.setUint8(i + 79, 19)
      view.setUint32(i + 80, 0x400cbf2c); view.setUint32(i + 84, 2880); view.setUint32(i + 88, 1)
      view.setUint32(INCIDENTS + 92 * 4 + 16, 0x00020000) // kind set, seq 0: being written, left out
    }))!
    expect(parsed).toMatchObject({ nonce: 0x1234, boot: 3, seq: 9 })
    expect(parsed.loads.map(load => load.seq)).toEqual([2, 7])
    expect(parsed.loads[1]).toEqual({ seq: 7, boot: 3, minute: 25, cpu: [400, 600], dsp5to8: [300, 350], dsp1to4: [200, 250], samples: 600, playing: 300 })
    expect(parsed.incidents).toHaveLength(1)
    expect(parsed.incidents[0]).toMatchObject({ seq: 8, boot: 3, second: 61, a: 16536, kind: 'freeze', cpu: 950, dsp5to8: 500, dsp1to4: 400, screen: 0x400cbf2c, tempo24: 2880, playing: true })
    expect(parsed.incidents[0].machines[0]).toBe(1); expect(parsed.incidents[0].fx[0]).toBe(33); expect(parsed.incidents[0].keys[15]).toBe(19)
  })
  it('reads where the processor was in a freeze (FREEZE_PC): the unit’s own record of a 9 s FREEZE TEST', () => {
    const parsed = parseDeviceLog(log(view => {
      const i = INCIDENTS, ui = [0x46, 0xc7, 0xbe, 0xd8]
      view.setUint32(i, 5); view.setUint32(i + 4, 1098); view.setUint32(i + 8, 36); view.setUint32(i + 12, 0x40a9fea6)
      view.setUint16(i + 16, 14); view.setUint16(i + 18, 0x2000); view.setUint16(i + 20, 0x2000); view.setUint16(i + 22, 0x2000)
      for (let k = 0; k < 4; k++) ui.forEach((b, j) => view.setUint8(i + 24 + 4 * k + j, b))
      ;[0x40, 0xa9, 0xfe, 0xb4, 0x20, 0x00].forEach((b, j) => view.setUint8(i + 40 + j, b))
      for (let j = 0; j < 16; j++) view.setUint8(i + 64 + j, 0xff)
      view.setUint32(i + 80, 0x40a9feb4); view.setUint32(i + 84, 0x40a9feb4)
      const late = INCIDENTS + 92 // a freeze the tick left after its first sample, in an interrupt handler at level 5
      view.setUint32(late, 6); view.setUint32(late + 4, 1099); view.setUint32(late + 12, 0x40015526); view.setUint16(late + 16, 14)
      view.setUint16(late + 18, 0x2500); [0x46, 0x0d, 0xdd, 0xe4].forEach((b, j) => view.setUint8(late + 24 + j, b))
    }))!
    expect(parsed.incidents.map(r => r.kind)).toEqual(['freeze_pc', 'freeze_pc'])
    expect(freezeSamples(parsed.incidents[0])).toEqual([0x40a9fea6, 0x40a9feb4, 0x40a9feb4, 0x40a9feb4].map(pc =>
      ({ pc, sr: 0x2000, level: 0, tcb: 0x46c7bed8, task: 'UI task 0x40061a94, priority 1' })))
    expect(freezeSamples(parsed.incidents[1])).toEqual([{ pc: 0x40015526, sr: 0x2500, level: 5, tcb: 0x460ddde4, task: 'engine task 0x4008445c (card jobs), priority 1' }])
    expect(freezeStack(parsed.incidents[0])).toEqual([]) // a base before 0.8.6: fx 0, keys 0xff
    expect(freezeStack(parsed.incidents[1])).toEqual([])
  })
  it('reads the frozen code\'s stack from base 0.8.6 (FREEZE_PC fx and keys): a loop\'s caller', () => {
    const parsed = parseDeviceLog(log(view => {
      const i = INCIDENTS, stack = [0x00000000, 0x00000002, 0x00000001, 0x46c7f8a0, 0x4005514e, 0x00000002, 0x00000001, 0x00000040]
      view.setUint32(i, 5); view.setUint32(i + 4, 32); view.setUint32(i + 12, 0x4003246a); view.setUint16(i + 16, 14)
      stack.forEach((long, k) => view.setUint32(i + 48 + 4 * k, long))
    }))!
    expect(freezeStack(parsed.incidents[0])).toEqual([0, 2, 1, 0x46c7f8a0, 0x4005514e, 2, 1, 0x40])
  })
  it('reads which check refused, what for, and what the held late entries were (DETAIL)', () => {
    const parsed = parseDeviceLog(log(view => {
      const i = INCIDENTS
      view.setUint32(i, 9); view.setUint32(i + 4, 12); view.setUint32(i + 8, 600); view.setUint32(i + 12, 2 << 16 | 5) // 5 frame line, 2 Part budget
      view.setUint16(i + 16, 16); view.setUint16(i + 18, 3); view.setUint16(i + 20, 40); view.setUint16(i + 22, 61) // after long, barely late, the start's
      view.setUint8(i + 24, 0); view.setUint8(i + 25, 151)
      view.setUint32(i + 80, 0x54415045); view.setUint32(i + 84, 13 << 8 | 1) // "TAPE", T6 FX2, the Part is busy
    }))!
    expect(parsed.incidents.map(r => r.kind)).toEqual(['detail'])
    expect(describeDetail(parsed.incidents[0])).toBe('CPU refusals since the start: 5 by the frame line, 2 by the Part budget; the last for TAPE (effect on T6 FX2: the Part is busy). ' +
      'Late entries held since the first tick: 3 after a frame of 450 µs or more, 40 less than 110 µs late; the start itself held 61 and had 151 later than the wait can hold')
    expect(validateDiagnostic({ id: crypto.randomUUID(), event: 'device_log', phase: 'ready', log: { loads: [], incidents: parsed.incidents } })).toBeTruthy()
  })
  it('reads what the last refusal judged and why a pattern was hushed (DETAIL and BRAKE, bases from 0.8.5)', () => {
    const parsed = parseDeviceLog(log(view => {
      const i = INCIDENTS
      view.setUint32(i, 9); view.setUint32(i + 4, 12); view.setUint32(i + 8, 600); view.setUint32(i + 12, 1) // one by the frame line
      view.setUint16(i + 16, 16)
      // measured 98.0 %, reserve 113.5 % (the ladder), the pick's 32.8 %, line 110 %; playing, under 4 s since a switch; at 590 s
      ;[0, 0, 0x03, 0xd4, 0x04, 0x6f, 0x01, 0x48, 0x04, 0x4c, 0b10010, 0, 0x02, 0x4e].forEach((b, j) => view.setUint8(i + 24 + j, b))
      view.setUint32(i + 80, 0x464d2053); view.setUint32(i + 84, 1 << 16 | 5 << 8 | 1) // "FM S" on T6, the Part is busy
      const h = INCIDENTS + 92 // a hush of T2 and T6, judged by the ladder, the 3rd since boot
      view.setUint32(h, 10); view.setUint32(h + 4, 12); view.setUint32(h + 8, 610); view.setUint32(h + 12, (0x22 << 24 | 1 << 23 | 1 << 16 | 3) >>> 0)
      view.setUint16(h + 16, 10)
    }))!
    expect(describeDetail(parsed.incidents[0])).toContain('It judged at 590 s playing, under 4 s since a pattern switch: measured 98.0 %, reserve 113.5 %, ' +
      "both with the pick's 32.8 %, against 110.0 %; the reserve (the ladder) decided. ")
    expect(describeBrake(parsed.incidents[1])).toBe('module machines silenced on a pattern predicted past the frame ceiling (3 since boot); the last T2,T6 (judged by the ladder)')
    expect(describeBrake({ ...parsed.incidents[1], a: 1 << 23 | 40 })).toBe('module machines silenced on a pattern predicted past the frame ceiling (40 since boot)') // 0.8.4
    // the Part budget's refusal: 36 % booked, the pick's 12 %, over the 45 % allowance, stopped, at 61 s
    const budget = parseDeviceLog(log(view => {
      const i = INCIDENTS
      view.setUint32(i, 9); view.setUint32(i + 4, 12); view.setUint32(i + 8, 70); view.setUint32(i + 12, 1 << 16); view.setUint16(i + 16, 16)
      ;[0, 0, 0x01, 0x68, 0, 0, 0, 0x78, 0x01, 0xc2, 0b100001, 0, 0, 61].forEach((b, j) => view.setUint8(i + 24 + j, b))
      view.setUint32(i + 80, 0x414d4947); view.setUint32(i + 84, 1 << 16 | 3 << 8 | 4)
    }))!
    expect(describeDetail(budget.incidents[0])).toContain('It judged the Part budget at 61 s, stopped: 36.0 % booked + 12.0 % for the pick over 45.0 %. ')
  })
  it('reads which side gave up when the host’s USB frames stopped (USB_GONE, #2290)', () => {
    const parsed = parseDeviceLog(log(view => {
      const i = INCIDENTS
      view.setUint32(i, 4); view.setUint32(i + 4, 1145); view.setUint32(i + 8, 300); view.setUint32(i + 12, 0x00000f20) // OTGSC: VBUS on
      view.setUint16(i + 16, 15); view.setUint16(i + 18, 1100)
      // DEVICEADDR, FRINDEX, uf_state, off_ticks, uf_flags, tries, flags, stopped, ticks, ep0, uf, reconnects, 0, 0, then the 4 s sample
      ;[8, 0, 0, 0, 0, 0, 0x12, 0x34, 2, 0, 1, 0, 0x12, 2, 179, 179, 0, 9, 0, 0, 0, 0, 0x0f, 0x20, 0x18, 0, 0x08, 0x85, 0, 2, 0x12, 0]
        .forEach((b, j) => view.setUint8(i + 24 + j, b))
      view.setUint32(i + 80, 0x18000885); view.setUint32(i + 84, 0x00080000) // PORTSC1, USBCMD: the pull-up off
    }))!
    const [r] = parsed.incidents
    expect(r.kind).toBe('usb_gone')
    const gone = usbGone(r)
    expect(gone).toMatchObject({ stopped: 2, ticks: 179, ep0: 179, uf: 0, reconnects: 9 })
    expect(gone.samples).toHaveLength(2)
    expect(gone.samples[0]).toMatchObject({ otgsc: 0xf20, portsc: 0x18000885, usbcmd: 0x80000, deviceaddr: 0x08000000, frindex: 0x1234, ufState: 2, ufTimer: 1100, flags: 0x12 })
    expect(gone.samples[1]).toEqual({ otgsc: 0xf20, portsc: 0x18000885, usbcmd: 0, ufState: 2, flags: 0x12, wdTries: 0 })
    expect(describeUsbGone(r)).toContain('VBUS, pull-up off, suspended, off the bus, configured, reconnecting')
    expect(describeUsbGone(r)).toContain('the reconnect tick 0 times')
  })
  it('refuses another magic or version and a short read', () => {
    expect(parseDeviceLog(log(view => view.setUint32(4, 3)))).toBeUndefined()
    expect(parseDeviceLog(log(view => view.setUint32(0, 0)))).toBeUndefined()
    expect(parseDeviceLog(new Uint8Array(DEVICE_LOG_BYTES - 1))).toBeUndefined()
    expect(DEVICE_LOG_PAGE % 64).not.toBe(0)
  })
})

describe('the unit’s diagnostics log, version 2', () => {
  const V2_LOADS = 40 + 92, V2_INCIDENTS = V2_LOADS + 32 * 96, V2_END = V2_INCIDENTS + 92 * 32
  function log2(edit: (view: DataView) => void) {
    const data = new Uint8Array(DEVICE_LOG_PAGES * DEVICE_LOG_PAGE), view = new DataView(data.buffer)
    view.setUint32(0, 0x4d574447); view.setUint32(4, 2); view.setUint32(8, 0x1234); view.setUint32(12, 3); view.setUint32(16, 9)
    edit(view)
    return data
  }
  it('reads the gaps, the base and set records and the crash and stall records after the log', () => {
    const parsed = parseDeviceLog(log2(view => {
      const at = V2_LOADS + 32 * 2
      view.setUint32(at, 5); view.setUint32(at + 4, 3); view.setUint32(at + 8, 15)
      ;[400, 600, 300, 350, 200, 250, 600, 300, 2000, 10].forEach((v, i) => view.setUint16(at + 12 + 2 * i, v))
      const b = V2_INCIDENTS
      view.setUint32(b, 2); view.setUint32(b + 4, 3); view.setUint32(b + 8, 0); view.setUint32(b + 12, 0x320fc454); view.setUint16(b + 16, 7)
      const s = V2_INCIDENTS + 92
      view.setUint32(s, 3); view.setUint32(s + 4, 3); view.setUint32(s + 8, 4); view.setUint32(s + 12, 2); view.setUint16(s + 16, 6)
      ;[0x95, 0xcf, 0xf6, 0x96, 0xbc, 0xf0, 0xd6, 0x74].forEach((v, i) => view.setUint8(s + 24 + i, v))
      view.setUint32(V2_END, 0x4d574352); view.setUint32(V2_END + 4, 12); view.setUint32(V2_END + 8, 4 << 18 | 0x2000); view.setUint32(V2_END + 12, 0x40c52322)
      view.setUint32(V2_END + 116, 0x4fefffd4); view.setUint32(V2_END + 148, 0)
      view.setUint32(V2_END + 180, 0x4d575354); view.setUint32(V2_END + 184, 2); view.setUint32(V2_END + 188, 1); view.setUint32(V2_END + 192, 17328); view.setUint32(V2_END + 196, 2); view.setUint32(V2_END + 200, 806180)
      ;[0x4c44, 7, 4, 1, 33, 1234, 0x1111, 1300].forEach((v, i) => view.setUint16(V2_END + 180 + 404 + 16 + 2 * i, v)) // core 1's last packet; core 0 sent none
      view.setUint32(32, 1) // stall_seen: the unit started after the first stall, so the second is this start's
    }))!
    expect(parsed.version).toBe(2)
    expect(parsed.loads[0]).toMatchObject({ seq: 5, frameGap: 2000, tickGap: 10 })
    expect(parsed.incidents.map(r => r.kind)).toEqual(['base', 'set'])
    expect(parsed.incidents[0].a).toBe(0x320fc454)
    expect(parsed.incidents[1]).toMatchObject({ a: 2 }); expect(parsed.incidents[1].machines.slice(0, 8)).toEqual([0x95, 0xcf, 0xf6, 0x96, 0xbc, 0xf0, 0xd6, 0x74])
    expect(parsed.crash).toMatchObject({ count: 12, vector: 4, sr: 0x2000, pc: 0x40c52322 }); expect(parsed.crash!.code[0]).toBe(0x4fefffd4); expect(parsed.crash!.memory[0]).toBe(0)
    expect(parsed.stall).toMatchObject({ count: 2, reason: 1, ticks: 17328 }); expect(parsed.stallSeen).toBe(1); expect(parsed.stall!.report).toEqual([806180, 0])
    expect(parsed.stall!.packets).toEqual([[0, 0, 0, 0, 0, 0, 0, 0], [0x4c44, 7, 4, 1, 33, 1234, 0x1111, 1300]])
    // The site uploads these records as they are read here; the Worker refused version 2 loads and the records until 8 November 2026.
    const upload = (log: object) => () => validateDiagnostic({ id: crypto.randomUUID(), event: 'device_log', phase: 'ready', log })
    expect(upload({ loads: parsed.loads, incidents: [] })).not.toThrow()
    expect(upload({ loads: [], incidents: parsed.incidents })).not.toThrow()
    expect(upload({ loads: [], incidents: [], crash: parsed.crash, stall: parsed.stall })).not.toThrow()
    expect(parsed.stall!.frames).toBeUndefined() // a base before the trace: zeros after the stall record
  })
  it('reads how late a stall’s last frames began, and names the late entry', () => {
    const trace = (...frames: [number, number][]) => [[363, 100], [363, 100], ...frames].flat()
    // A 520 µs frame interrupt puts the next frame 150 µs late; two more come back to back, then none.
    const hit = trace([363, 100], [513, 520], [213, 100], [363, 100])
    expect(stallLateness(hit)).toEqual([0, 0, 0, 150, 0, 0])
    expect(describeStallFrames(hit)).toMatch(/the last began 0 0 0 150 0 0 us late: one 150 us late, 2 before the last, after a frame interrupt of 520 us: fits the late entry \(80 to 200 us\)$/)
    // A trace outside the window cannot rule out a late entry before the guard waited.
    expect(stallLateness(trace([563, 570], [363, 100]))).toEqual([0, 0, 200, 200])
    expect(describeStallFrames(trace([443, 450], [283, 100]))).toMatch(/the last began 0 0 80 0 us late: one 80 us late, 1 before/)
    expect(describeStallFrames(trace([442, 450], [284, 100]))).toMatch(/the last began 0 0 79 0 us late: none 80 us late or more in the post-wait trace$/)
    // The base lets a held entry go at 190 us and the trace stamps it a little later; past 200 no wait held it.
    expect(describeStallFrames(trace([558, 460], [531, 230], [363, 100]))).toMatch(/one 195 us late, 2 before the last, after a frame interrupt of 460 us: fits the late entry \(80 to 200 us\)$/)
    expect(describeStallFrames(trace([605, 640], [121, 100]))).toMatch(/one 242 us late, 1 before the last, after a frame interrupt of 640 us: too late to hold$/)
    // A later frame past the window does not hide the one before it that fits.
    expect(describeStallFrames(trace([513, 520], [443, 450], [133, 100], [363, 100]))).toMatch(/the last began 0 0 150 230 0 0 us late: one 150 us late, 3 before the last, after a frame interrupt of 520 us: fits the late entry \(80 to 200 us\)$/)
    // A skipped frame leaves the count a frame behind, which is on time again; so is the first frame after a long silence.
    expect(stallLateness(trace([710, 700], [363, 100]))).toEqual([0, 0, 0, 0])
    expect(stallLateness(trace([513, 520], [5000, 100], [363, 100]))).toEqual([0, 0, 150, 0, 0])
    // Only the last six frames contribute to the window summary.
    expect(describeStallFrames(trace([513, 520], [213, 100], ...Array.from({ length: 8 }, (): [number, number] => [363, 100])))).toMatch(/none 80 us late or more in the post-wait trace$/)
  })
  it('keeps the early measurement separate when a whole-frame hold looks on time (MKII stall 68)', () => {
    const data = new Uint8Array(32).subarray(4, 28), view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    view.setUint32(0, 0x4d574c52)
    view.setUint32(4, 68)
    view.setUint16(8 + 2 * 4, 13449)
    expect(stallEntryTimes(data, 68)).toEqual([0, 0, 0, 0, 13449 / 132, 0, 0, 0])
    expect(stallEntryTimes(data, 69)).toBeUndefined()
    expect(stallEntryTimes(data.subarray(0, 23), 68)).toBeUndefined()
    view.setUint32(0, 0)
    expect(stallEntryTimes(data, 68)).toBeUndefined()
    const trace = [363, 232, 362, 230, 362, 231, 365, 232, 727, 463, 361, 240, 362, 251, 363, 239]
    expect(describeStallFrames(trace)).toMatch(/longest 727 us, 3 frames before the last.*none 80 us late or more in the post-wait trace$/)
  })
  it('reads the frame guard’s live skip count after the trace, where the base pages it', () => {
    const paged = (magic: number, lateOver = 0) => {
      const data = new Uint8Array(DEVICE_LOG_PAGES * DEVICE_LOG_PAGE)
      data.set(log2(() => {}))
      const view = new DataView(data.buffer), at = V2_END + 180 + 456 + 520 // after the crash and stall records and the trace
      view.setUint32(at, magic); view.setUint32(at + 4, 33); view.setUint32(at + 8, 0x1ff); view.setUint32(at + 12, lateOver)
      return parseDeviceLog(data)!
    }
    // Then the entries later than the late-entry wait can hold; a base before them answers zero there.
    expect(paged(0x4d57534b, 2).sheds).toEqual({ count: 33, tracks: 0xff, lateOver: 2 })
    expect(paged(0x4d57534b).sheds).toEqual({ count: 33, tracks: 0xff, lateOver: 0 })
    expect(paged(0).sheds).toBeUndefined() // an older base: zeros there
    expect(DEVICE_LOG_PAGES * DEVICE_LOG_PAGE).toBe(V2_END + 180 + 456 + 520 + 16) // the last page, filled
    // The last page alone gives the same counts, in one transfer.
    const page = (magic: number) => { const data = new Uint8Array(DEVICE_LOG_PAGES * DEVICE_LOG_PAGE), view = new DataView(data.buffer), at = V2_END + 180 + 456 + 520
      view.setUint32(at, magic); view.setUint32(at + 4, 33); view.setUint32(at + 8, 0x1ff); view.setUint32(at + 12, 2); return data.slice(DEVICE_LOG_SHEDS_PAGE * DEVICE_LOG_PAGE) }
    expect(parseShedsPage(page(0x4d57534b))).toEqual({ count: 33, tracks: 0xff, lateOver: 2 })
    expect(parseShedsPage(page(0))).toBeUndefined()
  })

  it('reads the frames kept with the stall record, in µs, and no other stall’s', () => {
    const traced = (count: number) => {
      const data = new Uint8Array(DEVICE_LOG_PAGES * DEVICE_LOG_PAGE)
      data.set(log2(view => { view.setUint32(V2_END + 180, 0x4d575354); view.setUint32(V2_END + 184, 2) }))
      const view = new DataView(data.buffer), at = V2_END + 180 + 456
      view.setUint32(at, 0x4d574654); view.setUint32(at + 4, count)
      view.setUint16(V2_END + 180 + 452, 0x0002); view.setUint16(V2_END + 180 + 454, 0x0018) // the host port: core 0 TXDE, core 1 HF2 | HF3
      ;[749, 206, 2063, 1650].forEach((v, i) => view.setUint16(at + 8 + 2 * (252 + i), v)) // the last two frames: on time, then 1 ms late after an 800 µs run
      return parseDeviceLog(data)!.stall!
    }
    expect(traced(2).frames).toEqual([363, 100, 1000, 800])
    expect(traced(2).host).toEqual([0x0002, 0x0018])
    expect(describeStallFrames(traced(2).frames)).toBe('2 frames before it: last gaps 363 1000 us (363 is on time); longest 1000 us, 0 frames before the last, after a frame interrupt of 800 us (the longest ran 800 us); the last began 0 274 us late: one 274 us late, 0 before the last, after a frame interrupt of 800 us: too late to hold')
    expect(traced(1).frames).toBeUndefined()
    expect(describeStallFrames(undefined)).toBe('')
    expect(() => validateDiagnostic({ id: crypto.randomUUID(), event: 'device_log', phase: 'ready', log: { loads: [], incidents: [], stall: traced(2) } })).not.toThrow()
    expect(() => validateDiagnostic({ id: crypto.randomUUID(), event: 'device_log', phase: 'ready', log: { loads: [], incidents: [], stall: { ...traced(2), frames: [1] } } })).toThrow()
  })
  it('names each core’s last packet, whether it was still in flight, and a publication under way', () => {
    // Core 1's header is cleared as soon as its packet is sent (dsp_core1.s), so an answer is only known for core 0.
    const IN_FLIGHT = ', in flight when the frames stopped', QUEUED = ', waiting to be sent or in flight when the frames stopped', DONE = ', answered or timed out', SENT = ', sent, answer unknown'
    expect(describeStallPacket([0x4c44, 7, 4, 1, 33, 1234, 0x1111, 1300])).toBe('BIND id 33, init 1234 proc 1300' + QUEUED)
    expect(describeStallPacket([0, 12, 3, 0, 24, 530, 0, 999])).toBe('WRITE 24 words at table offset 530' + DONE)
    expect(describeStallPacket([0, 3, 5, 1, 33, 0, 0, 0])).toBe('UNBIND id 33' + SENT)
    expect(describeStallPacket([0, 4, 6, 1, 40, 0, 0, 0])).toBe('BYPASS id 40' + SENT)
    expect(describeStallPacket([0x4c44, 9, 8, 0, 1, 0x1a2b, 0, 0x100])).toBe('PEEK P:$1a2b' + IN_FLIGHT)
    expect(describeStallPacket([0, 2, 9, 0, 256, 64, 0, 0])).toBe('SUM 256 words at table offset 64' + DONE)
    expect(describeStallPacket([0, 5, 7, 0, 3, 0, 0, 0])).toBe('BASE entry 3' + DONE)
    expect(describeStallPacket([0, 1, 1, 1, 24, 0, 0, 0])).toBe('PROBE' + SENT)
    expect(describeStallPacket([0, 6, 10, 0, 2, 700, 0, 90])).toBe('PLACE feature 2 at table offset 700' + DONE)
    expect(describeStallPacket([0, 8, 11, 0, 24, 600, 0, 2])).toBe('RESET feature 2, 24 words at table offset 600' + DONE)
    expect(describeStallPacket([0, 8, 13, 0, 0, 0, 0, 0])).toBe('opcode 13 (unknown)' + DONE)
    expect(describeStallPacket(Array(8).fill(0))).toBe('none')
    expect(describeStallPacket([])).toBe('none')
    // The manager word's low byte is its phase: a publication under way when the stall was found, or idle.
    const idle = -2 >>> 0, report = (phase: number, version = 12) => Object.assign(Array(85).fill(0), { 0: version, [DSP_REPORT_NAMES.indexOf('manager')]: phase,
      [DSP_REPORT_NAMES.indexOf('job0')]: idle, [DSP_REPORT_NAMES.indexOf('job1')]: idle, [DSP_REPORT_NAMES.indexOf('frameState')]: 7 }) // no job waiting, the transfer chain at its end
    const REST = "; frames that ended with the DSP's next request already waiting (frames minus pin7): 0"
    const packets = [[0, 40, 8, 0, 0, 0x300, 0, 1], [0x4c44, 7, 4, 1, 33, 1234, 0x1111, 1300]]
    expect(describeStallPackets({ packets, report: report(6) })).toBe('core 0 last packet: PEEK P:$300' + DONE + '; core 1 last packet: BIND id 33, init 1234 proc 1300' + QUEUED +
      '; a pick, Part change or install under way when it was found (manager phase 6, unbinding the old)' + REST)
    expect(describeStallPackets({ report: report(0x00030000) })).toBe('no pick, Part change or install under way when it was found' + REST)
    expect(describeStallPackets({ report: report(6, 10) })).toBe('') // an older report's layout: no manager word
    expect(describeStallPackets(undefined)).toBe('')
    // Beside the late-entry verdict, and alone for a record without frames.
    const frames = [363, 100, 363, 100, 513, 520, 213, 100]
    expect(describeStallFrames(frames, { packets, report: report(0) })).toMatch(/fits the late entry \(80 to 200 us\); core 0 last packet: PEEK P:\$300, answered or timed out; core 1 last packet: BIND id 33, init 1234 proc 1300, waiting to be sent or in flight when the frames stopped; no pick, Part change or install under way when it was found, but core 1's last packet was no meter read \(BIND\); frames/)
    expect(describeStallFrames(undefined, { packets, report: [] })).toBe('core 0 last packet: PEEK P:$300' + DONE + '; core 1 last packet: BIND id 33, init 1234 proc 1300' + QUEUED)
    // A waiting job (status 0) on a core whose header was answered never went out: it found the stall, it did not cause it.
    const waiting = (job0: number, job1: number) => Object.assign(report(8), { [DSP_REPORT_NAMES.indexOf('job0')]: job0, [DSP_REPORT_NAMES.indexOf('job1')]: job1 })
    const answered = [packets[0], [0, 7, 8, 1, 1, 0xa50, 0, 256]]
    expect(describeStallPackets({ packets: answered, report: waiting(0, idle) })).toMatch(/\(manager phase 8, writing tables\).*; the waiting job on core 0 was never sent: the frames had stopped before it$/)
    expect(describeStallPackets({ packets: answered, report: waiting(idle, 0) })).not.toMatch(/never sent/) // unknowable for core 1
    expect(describeStallPackets({ packets: [[0x4c44, 40, 8, 0, 0, 0x300, 0, 1], packets[1]], report: waiting(0, idle) })).not.toMatch(/never sent/) // still in flight
    expect(describeStallPackets({ report: waiting(0, 0) })).not.toMatch(/never sent/) // no headers: nothing to judge by
    // The host port as the record found it: core 0 (the select byte) holding a word for the ColdFire, or not.
    expect(describeStallPackets({ report: report(0), host: [0x0003, 2] })).toMatch(/; core 0 host port: a word waiting for the ColdFire \(RXDF\), so the core waits at P:\$97 for it$/)
    expect(describeStallPackets({ report: report(0), host: [0x0000, 2] })).toMatch(/; core 0 host port: no word waiting for the ColdFire, so the core was not waiting on the host, and it had not taken the ColdFire's last word \(TXDE clear\)$/)
    // The Worker takes the two headers and nothing else in their place.
    const stall = { count: 1, reason: 1, ticks: 2, report: report(0) }, upload = (s: object) => () => validateDiagnostic({ id: crypto.randomUUID(), event: 'device_log', phase: 'ready', log: { loads: [], incidents: [], stall: s } })
    expect(upload({ ...stall, packets })).not.toThrow()
    expect(upload({ ...stall, frames, packets })).not.toThrow()
    expect(upload({ ...stall, packets, host: [2, 0x18] })).not.toThrow()
    for (const bad of [[2], [2, 0x10000], 'RXDF']) expect(upload({ ...stall, host: bad }), JSON.stringify(bad)).toThrow()
    for (const bad of [[packets[0]], [...packets, packets[0]], [packets[0], [...packets[1], 0]], [packets[0], [0x10000, 0, 0, 0, 0, 0, 0, 0]], [packets[0], 'BIND']])
      expect(upload({ ...stall, packets: bad }), JSON.stringify(bad)).toThrow()
    expect(upload({ count: 1, reason: 1, ticks: 2, packets })).toThrow()
  })
  // One record of each kind, with the values the analysis of 24 December 2026 sorted the field records by.
  const stopped = (more: Record<string, number> = {}, tail: number[] = []) => [...Object.assign(Array(85).fill(0), { 0: 12 },
    Object.fromEntries(Object.entries({ frames: 9000, pin7: 9000, frameState: 7, job0: -2 >>> 0, job1: -2 >>> 0, ...more }).map(([name, value]) => [DSP_REPORT_NAMES.indexOf(name), value]))), ...tail]
  const METER = [0, 40, 8, 0, 0, 0x300, 0, 1]
  it('names every stock effect a BIND loaded, only when its size fits too', () => {
    const stock = metadata.payloads.flatMap(payload => payload.packages)
    expect(stock).toHaveLength(2 * 13)
    for (const { fxId: id, init, proc, key: name } of stock) {
      const words = proc - init
      expect(describeStallPacket([0x4c44, 7, 4, 0, id, 1234, 0, 1234 + words])).toContain(`BIND id ${id} (${name}), init 1234 proc ${1234 + words},`)
      expect(describeStallPacket([0x4c44, 7, 4, 0, id, 1234, 0, 1235 + words])).toContain(`BIND id ${id}, init`) // a module's
    }
  })
  it('names loader work just done where no publication was open, and leaves a meter read alone', () => {
    expect(describeStallPackets({ packets: [[0, 7, 4, 0, 28, 1000, 0, 1029], METER], report: stopped() })).toContain("no pick, Part change or install under way when it was found, but core 0's last packet was no meter read (BIND);")
    expect(describeStallPackets({ packets: [METER, METER], report: stopped() })).not.toContain('no meter read')
  })
  it('tells a stopped transfer chain and a request that came too early', () => {
    expect(describeStallPackets({ report: stopped({ frameState: 6 }) })).toContain("; the ColdFire's transfer chain stopped in state 6 (7 ends a frame);")
    expect(describeStallPackets({ report: stopped() })).not.toContain('transfer chain')
    expect(describeStallPackets({ report: stopped({ pin7: 8998 }) })).toMatch(/\(frames minus pin7\): 2$/)
  })
  it('says core 1 took no more words, never that it crashed, and reads both cores’ status from words 85 to 88 and the late transfers from 89', () => {
    const TXDE = "it had not taken the ColdFire's last word (TXDE clear)"
    expect(describeStallPackets({ report: stopped(), host: [6, 0x18] })).toMatch(/; core 1 host port, as last read: it had not taken the ColdFire's last word \(TXDE clear\)$/)
    expect(describeStallPackets({ report: stopped(), host: [6, 6] })).not.toContain('core 1')
    const ports = (reason?: number) => describeStallPackets({ reason, report: stopped({}, [7, 0, 6, 8]), host: [7, 6] }), told = ports(1)
    expect(told).toMatch(/; core 0 host port before the drain: 0x7, 50 us later 0x6; core 1 host port before the drain: 0x0, 50 us later 0x8, it had not/)
    expect(told.endsWith(TXDE)).toBe(true)
    // The base waits between the two readings only when the frames had stopped (1).
    for (const reason of [2, 0, undefined]) expect(ports(reason), String(reason)).toMatch(/; core 0 host port before the drain: 0x7, read again at once 0x6; core 1 host port before the drain: 0x0, read again at once 0x8, it had not/)
    expect(describeStallPackets({ report: stopped({}, [3, 0, 3]) })).not.toContain('before the drain') // words past the record's own count are absent
    expect(describeStallPackets({ report: stopped({}, [6, 6, 6, 6, 12]) })).toMatch(/; transfers to core 0 that ran late and went on by interrupt since the start: 12$/)
    for (const last of [[], [0]]) expect(describeStallPackets({ report: stopped({}, [6, 6, 6, 6, ...last]) })).not.toContain('ran late')
  })
  it('reads what each track ran, and the words past the record’s own count stay out', () => {
    const data = (count: number) => log2(view => {
      const at = V2_END + 180
      view.setUint32(at, 0x4d575354); view.setUint32(at + 4, 1); view.setUint32(at + 8, 1); view.setUint32(at + 16, count)
      stopped({}, [7, 0, 7, 0]).forEach((word, i) => view.setUint32(at + 20 + 4 * i, word))
      ;[0, 0, 0, 30, 0, 0, 0, 0, 22, 8, 10, 8].forEach((id, i) => view.setUint8(at + 436 + i, id))
      view.setUint16(at + 452, 6); view.setUint16(at + 454, 6)
    }), read = (count: number) => parseDeviceLog(data(count))!.stall!
    expect(read(89).live).toEqual([0, 0, 0, 30, 0, 0, 0, 0, 22, 8, 10, 8, 0, 0, 0, 0])
    expect(describeStallPackets(read(89))).toContain('effect ids running (FX1/FX2; 0 is held back, or none picked): T1 0/22 T2 0/8 T3 0/10 T4 30/8 T5 0/0 T6 0/0 T7 0/0 T8 0/0;')
    expect(describeStallPackets(read(89))).toContain('core 1 host port before the drain: 0x0, 50 us later 0x0')
    expect(parseStall(new DataView(data(89).buffer, V2_END + 180, 456), 0)).toEqual(read(89)) // the record alone, as `npm run device -- do stall` reads it
    expect(describeStallPackets(read(85))).not.toContain('before the drain')
  })
  it('leaves the records out when their magic is missing', () => {
    const parsed = parseDeviceLog(log2(() => {}))!
    expect(parsed.crash).toBeUndefined(); expect(parsed.stall).toBeUndefined(); expect(parsed.loads).toEqual([])
  })

  it('tells a restart from a USB drop of the same unit by the boot number, and falls back without a log', () => {
    const at = (boot: number, nonce = 0x1234) => ({ ...parseDeviceLog(log(() => undefined))!, boot, nonce })
    expect(restartSeen(at(3), at(4))).toBe('restarted')
    expect(restartSeen(at(3), at(3))).toBe('same') // the link went away, the unit ran on
    expect(restartSeen(at(7), at(1))).toBe('restarted') // another base's own count, same nonce
    expect(restartSeen(at(9), at(1, 0x9999))).toBe('restarted') // a new base started a new log
    expect(restartSeen(null, at(1))).toBe('restarted')
    expect(restartSeen(undefined, at(4))).toBe('unknown')
    expect(restartSeen(at(3), undefined)).toBe('unknown')
  })
})

