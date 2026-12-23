// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest'
import { DT2_RUN } from './dt2-base'
import { parseDt2Ident } from './dt2-link'
import { DT2_PACKAGES, dt2InstalledTarget, dt2Inventory, prepareDt2Set } from './dt2-module-set'
import { dt2Matches, dt2RestoreState, awaitDt2Saved } from './dt2-unit-link'
import { pack7, u32 } from './link-wire'

const ident = (result = 6, fx = 0xe0000000) => Uint8Array.from([
  ...Array(16).fill(0), DT2_RUN.crc, DT2_RUN.bytes, 0x580100 + result, 0x201, fx,
].flatMap(u32))
const base = parseDt2Ident(ident())
const installed = { id: '01020304', live: true, on: true, sha: 'aa'.repeat(16) }
const saved = Uint8Array.from(pack7(Uint8Array.from([0, 0, 0, 1, 0, 88, 1, 6, 1, 2, 3, 4, 1, 1, 0, 0, ...Array(16).fill(0xaa)])))

describe('updating the installed Digitakt II set', () => {
  it('updates only stale live packages without removing local modules or enabling switched-off ones', async () => {
    const [active, off, current] = DT2_PACKAGES
    const inventory = dt2Inventory([installed, { ...installed, id: active.module },
      { ...installed, id: off.module, on: false, live: false }, { ...installed, id: current.module, sha: current.sha256.slice(0, 32) }])
    const target = dt2InstalledTarget(inventory)
    expect(target.moduleIds).toEqual([installed.id, active.id, current.id, off.id])
    const { changes } = await prepareDt2Set(target, inventory, async () => Uint8Array.of(42))
    expect(changes).toEqual([{ module: active.id, data: Uint8Array.of(42) }])
  })
  it('distinguishes a startup restore from missing or failed engines', () => {
    expect(dt2RestoreState(parseDt2Ident(ident(0)))).toBe('waiting')
    expect(dt2RestoreState(parseDt2Ident(ident(2, 0xe0002000)))).toBe('waiting')
    expect(dt2RestoreState(parseDt2Ident(ident(2, 0xe8000000)))).toBe('incomplete')
    for (const result of [3, 4, 5, 11]) expect(dt2RestoreState(parseDt2Ident(ident(result)))).toBe('incomplete')
    expect(dt2RestoreState(base)).toBeUndefined()
  })
  it('waits for the deferred save before reading back the package hash', async () => {
    const call = vi.fn().mockResolvedValueOnce(ident(7)).mockResolvedValueOnce(ident()).mockResolvedValueOnce(saved)
    await awaitDt2Saved(call, [installed], base, true)
    expect(call.mock.calls.map(args => args[0])).toEqual([1, 1, 0x35])
  })
  it('rejects a failed write, stale hash, missing package or changed switch', async () => {
    await expect(awaitDt2Saved(async () => ident(11), [installed], base, true)).rejects.toThrow('I/O error')
    const call = async (cmd: number) => cmd === 1 ? ident() : saved
    await expect(awaitDt2Saved(call, [{ ...installed, sha: 'bb'.repeat(16) }], base, true)).rejects.toThrow('don’t match')
    await expect(awaitDt2Saved(call, [], base, false)).rejects.toThrow('don’t match')
    expect(dt2Matches([{ ...installed, on: false }], [installed])).toBe(false)
    expect(dt2Matches([{ ...installed, live: false }], [installed])).toBe(false)
  })
  it('stops if storage never confirms the write', async () => {
    vi.useFakeTimers()
    try {
      const result = expect(awaitDt2Saved(async () => ident(7), [installed], base, true)).rejects.toThrow('confirm')
      await vi.advanceTimersByTimeAsync(5100)
      await result
    } finally { vi.useRealTimers() }
  })
})
