// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { usbAudioInput } from './octatrack-usb-input.mjs'
import { sequenceDrives } from './unit-queue.mjs'

it('reads 0x56 once and decodes the big-endian USB Audio 0.4.1 input counters including both trims', async () => {
  const reply = Buffer.from('FFFFFFFF00000102000000030000000400000005000000060000000700010002' +
    '000000090000000A0000000B0000000C0000000D0000000E0000000F80010017', 'hex')
  const controlIn = vi.fn(async () => Buffer.concat([Buffer.alloc(7), reply]).subarray(7))
  expect(await usbAudioInput({ controlIn })).toEqual({
    in_produced: 4294967295, in_consumed: 258, in_pkts: 3, in_lastn: 4, in_lastfill: 5, in_underruns: 6,
    in_overruns: 7, in_reprimes: 65538, in_bad: 9, in_frames: 10, in_seconds: 11,
    in_minfill: 12, in_maxfill: 13, in_err: 14, in_partial: 15, absorbed: 32769, repeated: 23,
  })
  expect(controlIn).toHaveBeenCalledExactlyOnceWith(0xc0, 0x56, 0, 0, 64)
})

it('reports a stall or unexpected response without inventing a counter value', async () => {
  await expect(usbAudioInput({ controlIn: async () => null })).rejects.toThrow('did not answer')
  for (const n of [0, 60, 63, 112])
    await expect(usbAudioInput({ controlIn: async () => new Uint8Array(n) })).rejects.toThrow(n + ' bytes')
})

it('allows a short read-only comparison and preserves the turn for a long wait or a key press', () => {
  expect(sequenceDrives('usb-input w500 usb-input')).toBe(false)
  expect(sequenceDrives('usb-input w2000 usb-input')).toBe(true)
  expect(sequenceDrives('usb-input PLAY')).toBe(true)
})
