import { describe, expect, it } from 'vitest'
import { editCurrentPatch, pack7, parseCurrentPatch, unpack7, zoomPatchParameterMax } from './zoom-protocol'

// Synthetic MS-50G edit-buffer replies (model byte 0x58): 122 unpacked bytes, six 18-byte slots of little-endian bit
// fields (on at bit 0, the effect id at 1-28, knobs from bit 29; the eighth knob's field is bits 100-127), the slot count
// at byte 109, the name at 111. Ids and values are invented.
type Slot = { index: number; id: number; values?: number[] }
const KNOB_AT = [29, 42, 55, 68, 76, 84, 92, 100, 128]
const KNOB_WIDTH = [12, 11, 11, 8, 8, 8, 8, 28, 8]

function setBits(raw: number[], at: number, width: number, value: number) {
  for (let i = 0; i < width; i++) if (Math.floor(value / 2 ** i) % 2) raw[(at + i) >> 3] |= 1 << ((at + i) & 7)
}
function getBits(raw: number[], at: number, width: number) {
  let value = 0
  for (let i = width - 1; i >= 0; i--) value = value * 2 + ((raw[(at + i) >> 3] >> ((at + i) & 7)) & 1)
  return value
}
function reply(slots: Slot[], raw = Array(122).fill(0), deviceId = 0x58) {
  raw[109] = 6 << 2
  Array.from('Cab test  ', (c, i) => { raw[111 + i] = c.charCodeAt(0) })
  for (const { index, id, values = [] } of slots) {
    setBits(raw, index * 144, 1, 1)
    setBits(raw, index * 144 + 1, 28, id)
    values.forEach((value, k) => setBits(raw, index * 144 + KNOB_AT[k], KNOB_WIDTH[k], value))
  }
  return [0xf0, 0x52, 0x00, deviceId, 0x28, ...pack7(raw), 0xf7]
}
const rawOf = (message: number[]) => unpack7(message.slice(5, -1))
const slotOf = (message: number[], index: number) => parseCurrentPatch(message)!.slots.find(slot => slot.index === index)!

const AMP = { gid: 4, fxid: 0x123 }, AMP_CABINET = 0x04000123, OTHER_CABINET = 0x040000f0
const DELAY = { gid: 6, fxid: 0x40 }

describe('the bit-100 field', () => {
  it('reads a guitar amp’s whole cabinet id and a plain knob as before', () => {
    const message = reply([{ index: 1, id: 0x04000123, values: [40, 0, 0, 0, 0, 0, 0, OTHER_CABINET, 2] }, { index: 2, id: 0x06000040, values: [0, 0, 0, 0, 0, 0, 0, 300] }])
    expect(slotOf(message, 1)).toEqual({ index: 1, ...AMP, enabled: true, values: [40, 0, 0, 0, 0, 0, 0, OTHER_CABINET, 2] })
    expect(slotOf(message, 2).values[7]).toBe(300)
    expect(zoomPatchParameterMax(1, 7)).toBe(511)
  })

  it('turns only the index bits on a knob edit and keeps the group bits', () => {
    const message = reply([{ index: 5, id: 0x04000123, values: [0, 0, 0, 0, 0, 0, 0, OTHER_CABINET] }])
    const edited = editCurrentPatch(message, [{ slot: 5, parameter: 7, value: 0x123 }])
    expect(slotOf(edited, 5).values[7]).toBe(AMP_CABINET)
    expect(getBits(rawOf(edited), 5 * 144 + 109, 19)).toBe(0x04000000 / 512)
    expect(() => editCurrentPatch(message, [{ slot: 5, parameter: 7, value: 512 }])).toThrow('does not fit')
  })

  it('gives a slot changed from a delay to an amp the amp’s cabinet id, group bits included', () => {
    const message = reply([{ index: 0, id: 0x06000040, values: [500, 1, 2, 3, 4, 5, 6, 300, 7] }, { index: 3, id: 0x06000040 }])
    const before = rawOf(message)
    const edited = editCurrentPatch(message, [{ slot: 0, ...AMP, values: [40, 50, 90, 50, 50, 50, 10, AMP_CABINET, 2] }])
    expect(slotOf(edited, 0)).toEqual({ index: 0, ...AMP, enabled: true, values: [40, 50, 90, 50, 50, 50, 10, AMP_CABINET, 2] })
    expect(getBits(rawOf(edited), 1, 28)).toBe(0x04000123)
    expect(rawOf(edited).slice(18)).toEqual(before.slice(18))
  })

  it('clears the group bits when an amp makes way for another effect or for nothing', () => {
    const message = reply([{ index: 2, id: 0x04000123, values: [1, 1, 1, 1, 1, 1, 1, AMP_CABINET, 1] }, { index: 4, id: 0x04000123, values: [0, 0, 0, 0, 0, 0, 0, AMP_CABINET] }])
    const edited = editCurrentPatch(message, [{ slot: 2, ...DELAY, values: [10, 20, 30, 0, 0, 0, 0, 40] }, { slot: 4, gid: 0, fxid: 0, values: [] }])
    expect(slotOf(edited, 2)).toEqual({ index: 2, ...DELAY, enabled: true, values: [10, 20, 30, 0, 0, 0, 0, 40, 0] })
    expect(getBits(rawOf(edited), 2 * 144 + 100, 28)).toBe(40)
    expect(slotOf(edited, 4)).toBeUndefined()
    // An emptied slot is written as the pedal writes one: only its on bit set.
    expect(getBits(rawOf(edited), 4 * 144, 1)).toBe(1)
    expect(getBits(rawOf(edited), 4 * 144 + 1, 135)).toBe(0)
  })

  it('clears the pedal’s DSP pass-through flags on an effect change, and drops emptied slots at the end as Delete does', () => {
    // Over budget, the pedal set slot 1's pass-through bit (byte 108, bit 0); slot 3 is then emptied over USB.
    const raw = Array(122).fill(0)
    const message = reply([{ index: 0, id: 0x08000150 }, { index: 1, id: 0x04000060 }, { index: 2, id: 0x04000060 }], raw)
    const flagged = rawOf(message); flagged[108] = 0x41; flagged[109] = 3 << 2
    const before = [...message.slice(0, 5), ...pack7(flagged), 0xf7]
    const after = rawOf(editCurrentPatch(before, [{ slot: 2, gid: 0, fxid: 0, values: [] }]))
    expect(after[108] & 0x3f).toBe(0)
    expect(after[108] & 0xc0).toBe(0x40)   // the rest of the byte is kept
    expect((after[109] >> 2) & 7).toBe(2)
    // An empty slot before a used one stays a unit: the count keeps covering the used slot after it.
    const middle = rawOf(editCurrentPatch(before, [{ slot: 1, gid: 0, fxid: 0, values: [] }]))
    expect((middle[109] >> 2) & 7).toBe(3)
    // A knob change leaves the pedal's flags alone.
    expect(rawOf(editCurrentPatch(before, [{ slot: 0, parameter: 0, value: 5 }]))[108]).toBe(0x41)
  })

  it('writes an effect id with bits above the tenth whole, and clears them for the next effect', () => {
    const bass = { gid: 5, fxid: 0x1000a0 }
    const withBass = editCurrentPatch(reply([{ index: 1, id: 0x06000040 }]), [{ slot: 1, ...bass, values: [0, 0, 0, 0, 0, 0, 0, 6] }])
    expect(getBits(rawOf(withBass), 144 + 1, 28)).toBe(0x051000a0)
    expect(slotOf(withBass, 1)).toMatchObject(bass)
    const back = editCurrentPatch(withBass, [{ slot: 1, ...DELAY, values: [] }])
    expect(getBits(rawOf(back), 144 + 1, 28)).toBe(0x06000040)
    expect(() => editCurrentPatch(withBass, [{ slot: 1, gid: 6, fxid: 2 ** 24, values: [] }])).toThrow('does not fit')
  })

  it('leaves the MS-70CDR’s patches as they were: 10 bits of id, a 9-bit eighth knob, Zoom’s own empty slot', () => {
    // The same bytes from an MS-70CDR (0x61) read and change as before the MS-50G's fields were mapped.
    const raw = Array(122).fill(0)
    const message = reply([{ index: 0, id: 0x08000150 }, { index: 1, id: 0x04000123, values: [0, 0, 0, 0, 0, 0, 0, OTHER_CABINET] }, { index: 2, id: 0x04000060 }], raw, 0x61)
    expect(slotOf(message, 1)).toMatchObject({ gid: 4, fxid: 0x123, values: [0, 0, 0, 0, 0, 0, 0, OTHER_CABINET & 0x1ff, 0] })
    const flagged = rawOf(message); flagged[108] = 0x41; flagged[109] = 3 << 2
    const before = [...message.slice(0, 5), ...pack7(flagged), 0xf7]
    const after = rawOf(editCurrentPatch(before, [{ slot: 2, gid: 0, fxid: 0, values: [] }]))
    expect([after[108], (after[109] >> 2) & 7, getBits(after, 2 * 144, 1)]).toEqual([0x41, 3, 0])
    // The fxid's bits 11-24 and the eighth knob's above the ninth stay as the pedal wrote them.
    const swapped = rawOf(editCurrentPatch(before, [{ slot: 1, ...DELAY, values: [] }]))
    expect([getBits(swapped, 144 + 1, 10), getBits(swapped, 144 + 11, 14), getBits(swapped, 144 + 109, 19)]).toEqual([0x40, getBits(flagged, 144 + 11, 14), getBits(flagged, 144 + 109, 19)])
    expect(() => editCurrentPatch(before, [{ slot: 1, gid: 5, fxid: 1024, values: [] }])).toThrow('does not fit')
  })
})
