// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { DT2_BASE_VERSION, DT2_RUN } from './dt2-base'
import { parseDt2Ident } from './dt2-link'
import { awaitDt2Saved } from './dt2-unit-link'
import { u32 } from './link-wire'

const version = DT2_BASE_VERSION.split('.').reduce((n, byte) => n * 256 + Number(byte), 0)
const ident = (...status: number[]) => Uint8Array.from([
  ...Array(16).fill(0), DT2_RUN.crc, DT2_RUN.bytes, 6, version, ...status,
].flatMap(u32))

it('requires a final machine acknowledgement when the sound loader was present before the save', async () => {
  const audio = parseDt2Ident(ident(0xe0000000))
  for (const missing of [ident(), ident(0x80000000)]) {
    const call = vi.fn().mockResolvedValueOnce(missing)
    await expect(awaitDt2Saved(call, [], audio, true)).rejects.toThrow('confirm the machine')
    expect(call).toHaveBeenCalledTimes(1)
  }
})

it('remembers a pending machine reported during a controller save', async () => {
  const call = vi.fn().mockResolvedValueOnce(ident(0xd0000001)).mockResolvedValueOnce(ident())
  await expect(awaitDt2Saved(call, [], parseDt2Ident(ident()), true)).rejects.toThrow('confirm the machine')
  expect(call).toHaveBeenCalledTimes(2)
})
