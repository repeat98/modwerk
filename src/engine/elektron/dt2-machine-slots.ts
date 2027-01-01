// SPDX-License-Identifier: GPL-3.0-or-later
// Code begins at the start of a fixed slot. Each player owns its state
// through end (exclusive). Ready words use the registry gap before the dispatcher.
export const machineReady = 0x200c0fc0
export const machineSlots = [
  { type: 8, start: 0x200e0000, end: 0x200e8000 },
  { type: 9, start: 0x200e8000, end: 0x200f1000 },
] as const

// The original entries keep their indices so status bits and ready words agree.
export const sharedMachineSlots = [
  ...machineSlots,
  { type: 10, start: 0x200f1000, end: 0x200f3000 },
  { type: 7, start: 0x200f3000, end: 0x200f8000 },
] as const

export type Dt2MachineSlot = typeof sharedMachineSlots[number]

export const DT2_SHARED_MACHINE_FEATURE = 1 << 3
