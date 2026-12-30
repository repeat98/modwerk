// SPDX-License-Identifier: GPL-3.0-or-later
// Private ABI 1. Code begins at the start of a fixed slot. Each player owns
// its state through end (exclusive). The two words below are in the base's
// registry gap after the four 6-byte frame slots, before the dispatcher.
export const machineReady = 0x200c0fc0
export const machineSlots = [
  { type: 8, start: 0x200e0000, end: 0x200e8000 },
  { type: 9, start: 0x200e8000, end: 0x200f1000 },
] as const
