// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { parseDt2Ident } from './dt2-link'
import { awaitDt2Fx, dt2RestoreState } from './dt2-unit-link'
import { u32 } from './link-wire'

const reply = (state: number, features?: number) => Uint8Array.from([...Array(18).fill(0), 2, 0x400, state, 0x10009000, ...(features === undefined ? [] : [features])].flatMap(u32))

describe('Digitakt II USB machine transfers', () => {
  it('waits for both players and the remaining effects even with a full send cursor', async () => {
    const call = vi.fn().mockResolvedValueOnce(reply(0xd0000003)).mockResolvedValueOnce(reply(0xd0000002))
      .mockResolvedValueOnce(reply(0xe0000004)).mockResolvedValueOnce(reply(0xe0000000))
    expect(dt2RestoreState(parseDt2Ident(reply(0xd0000001)))).toBe('waiting')
    expect((await awaitDt2Fx(call))?.fx?.pending).toBe(0)
    expect(call).toHaveBeenCalledTimes(4)
  })

  it('waits for new slots only when the base identifies the four-slot layout', async () => {
    const call = vi.fn().mockResolvedValueOnce(reply(0xd0000009, 8)).mockResolvedValueOnce(reply(0xd0000008, 8))
      .mockResolvedValueOnce(reply(0xd0000004, 8)).mockResolvedValueOnce(reply(0x80000000, 8))
    expect(dt2RestoreState(parseDt2Ident(reply(0xd0000008, 8)))).toBe('waiting')
    expect(dt2RestoreState(parseDt2Ident(reply(0xd0000008)))).toBe('incomplete')
    expect((await awaitDt2Fx(call))?.fx?.pending).toBe(0)
    expect(call).toHaveBeenCalledTimes(4)
    for (const state of [0xd0080000, 0xd0040008, 0xd0000010]) {
      await expect(awaitDt2Fx(vi.fn().mockResolvedValue(reply(state, 8)))).rejects.toThrow('machine')
    }
  })

  it('refuses faults, reserved bits and a missing acknowledgement', async () => {
    for (const word of [0xd0000000, 0xd0000004, 0xd0010002, 0xd0020000, 0xd0040001]) {
      expect(dt2RestoreState(parseDt2Ident(reply(word)))).toBe('incomplete')
      await expect(awaitDt2Fx(vi.fn().mockResolvedValue(reply(word)))).rejects.toThrow('machine')
    }
    for (const word of [0, 0x80000000]) {
      const call = vi.fn().mockResolvedValueOnce(reply(0xd0000001)).mockResolvedValueOnce(reply(word))
      await expect(awaitDt2Fx(call)).rejects.toThrow('confirm')
      await expect(awaitDt2Fx(vi.fn().mockResolvedValue(reply(word)), undefined, 'restore', true)).rejects.toThrow('confirm')
    }
    await expect(awaitDt2Fx(vi.fn().mockResolvedValue(reply(0xe0004000)), undefined, 'restore', true))
      .rejects.toThrow('effect')
  })
})
