// SPDX-License-Identifier: GPL-3.0-or-later
// FX package ABI 1. Slot numbers are permanent, including when a module is absent.
// No address or entry point comes from a package. Two JUMPs at offsets 0 and 6
// in each slot enter process and init. See base/fx-packages.c and digitakt-ii-fx-packages.mjs.
export const FX_START = 0x20025000, FX_BYTES = 0x4000
export const FX_TAGS = ['FUZZ', 'MACK', 'PHAS', 'FLNG', 'TRNS', 'V160', 'FT76', 'RESO', 'TCMB', 'VIBR', 'LOF2', 'AIRC', 'MVRB'] as const
// The final slot spans four ordinary slots. The top of L1 is the dispatcher's stack.
export const FX_WIDE = 12, FX_WIDE_BYTES = 65536
export const FX_L1 = 0x2d7800, FX_L2 = FX_START + FX_WIDE * FX_BYTES + FX_WIDE_BYTES
export const FX_VOICES = [FX_L1 + 19 * 384, FX_L1 + 19 * 384 + 35840] as const
export const FX_L1_END = FX_VOICES[1] + 35840
export const FX_SEND = FX_L2 + 19 * 14336, FX_END = 0x200c0000
export function fxSlot(index: number) {
  const tag = FX_TAGS[index]
  if (!tag) throw new Error('Unknown Digitakt II effect slot')
  const address = FX_START + index * FX_BYTES
  const sendOnly = tag === 'AIRC', large = ['FLNG', 'TCMB', 'VIBR'].includes(tag)
  const bytes = index === FX_WIDE ? FX_WIDE_BYTES : FX_BYTES
  const state = index === FX_WIDE ? FX_VOICES[0] : sendOnly ? FX_SEND : large ? FX_L2 : FX_L1
  const capacity = index === FX_WIDE ? 35840 : sendOnly ? FX_END - FX_SEND : large ? 14336 : 384
  const c = 0xb80000 + (address - 0x20000000) / 2
  return { tag, address, bytes, capacity, state, c, init: c + 3, sendOnly }
}
