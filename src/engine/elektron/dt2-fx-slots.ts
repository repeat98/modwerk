// SPDX-License-Identifier: GPL-3.0-or-later
// FX package ABI 1. Slot numbers are permanent, including when a module is absent.
// No address or entry point comes from a package. Two JUMPs at offsets 0 and 6
// in each slot enter process and init. See base/fx-packages.c and digitakt-ii-fx-packages.mjs.
export const FX_START = 0x20025000, FX_BYTES = 0x4000
export const FX_TAGS = ['FUZZ', 'MACK', 'PHAS', 'FLNG', 'TRNS', 'V160', 'FT76', 'RESO', 'TCMB', 'VIBR', 'LOF2', 'AIRC', 'MVRB', 'SCAT'] as const
// Layout 4 is development only. Its last 8 KiB are immediately after SCAT.
// Shift the shared L2 states in that layout alone. Engine addresses stay fixed.
export const FX_DEV_TAGS = [...FX_TAGS, 'VRBN'] as const
export const FX_LAST_BYTES = 8192
// Midiverb spans four ordinary slots. Scat follows it. The top of L1 is the dispatcher's stack.
export const FX_WIDE = 12, FX_WIDE_BYTES = 65536
export const FX_SCAT_OFFSET = FX_WIDE * FX_BYTES + FX_WIDE_BYTES
export const FX_L1 = 0x2d7800, FX_L2 = FX_START + FX_SCAT_OFFSET + FX_BYTES
// OS 1.17's sample pool ends at 0x9d42b9c8. Leave a line between captures.
export const FX_CAPTURE = { TRACKS: 16, STATE: FX_L1, STRIDE: 384, DDR: 0x9d500000 } as const
export const FX_VOICES = [FX_L1 + 19 * 384, FX_L1 + 19 * 384 + 35840] as const
export const FX_L1_END = FX_VOICES[1] + 35840
export const FX_SEND = FX_L2 + 19 * 14336, FX_END = 0x200c0000
// Separate the 19 reverb states from the sixteen capture rings, including
// their guard lines. Rounded stride keeps neighbours off the same cache line.
export const FX_TANK = { start: 0x9d800000, stride: 81920, channels: 19 } as const
// Development layout 5. The extra L2 window ends where USB machine players
// begin. Each track and send has a separate, page-aligned DDR history.
export const FX_LAYOUT5_TAGS = [...FX_DEV_TAGS, 'QVRB'] as const
export const FX_QVERB = {
  code: 0x200c8000, bytes: 0x18000, start: 0x9da00000, stride: 0x41000, channels: 19,
} as const
export function fxSlot(index: number, extended: boolean | 5 = false) {
  const tag = (extended === 5 ? FX_LAYOUT5_TAGS : extended ? FX_DEV_TAGS : FX_TAGS)[index]
  if (!tag) throw new Error('Unknown Digitakt II effect slot')
  if (tag === 'QVRB') {
    const { code: address, bytes, start: state, stride: capacity } = FX_QVERB
    const c = 0xb80000 + (address - 0x20000000) / 2
    return { tag, address, bytes, capacity, state, c, init: c + 3, sendOnly: false }
  }
  const address = tag === 'VRBN' ? FX_L2 : FX_START + (tag === 'SCAT' ? FX_SCAT_OFFSET : index * FX_BYTES)
  const sendOnly = tag === 'AIRC', large = ['FLNG', 'TCMB', 'VIBR'].includes(tag)
  const shift = extended ? FX_LAST_BYTES : 0
  const bytes = tag === 'VRBN' ? FX_LAST_BYTES : index === FX_WIDE ? FX_WIDE_BYTES : FX_BYTES
  const state = tag === 'VRBN' ? FX_TANK.start : index === FX_WIDE ? FX_VOICES[0]
    : sendOnly ? FX_SEND + shift : large ? FX_L2 + shift : FX_L1
  const capacity = tag === 'VRBN' ? FX_TANK.stride : index === FX_WIDE ? 35840
    : sendOnly ? FX_END - state : large ? 14336 : FX_CAPTURE.STRIDE
  const c = 0xb80000 + (address - 0x20000000) / 2
  return { tag, address, bytes, capacity, state, c, init: c + 3, sendOnly }
}
