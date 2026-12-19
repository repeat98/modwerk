// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest'
import { DT2_RUN, DT2_BASE_VERSION, dt2Build } from './dt2-base'
import { awaitDt2Fx } from './dt2-unit-link'
import { parseDt2Ident } from './dt2-link'
import { u32 } from './link-wire'
import { dt2Preview } from './dt2-preview'
import { dt2Inventory, prepareDt2Set } from './dt2-module-set'
import { readDt2InsertPart } from '../elekloader/dt2-effects'
import { FX_TAGS, fxSlot } from './dt2-fx-slots'
import { lastInventory, rememberInventory } from '../../config/inventory'
import { DIGI_MODS, digiModuleDocument } from '../../devices/digi-mods'

const reply = (state: number) => Uint8Array.from([...new Array(20).fill(0), state].flatMap(u32))
describe('Digitakt II runtime engines', () => {
  it('recognises the full running identity, including release mode', () => {
    const read = { baseVersion: DT2_BASE_VERSION, release: true, set: DT2_RUN }
    expect(dt2Build(read)).toBe('current')
    expect(dt2Build({ ...read, release: false })).toBe('replace')
    expect(dt2Build({ ...read, set: null })).toBe('replace')
    expect(dt2Build({ ...read, set: { ...DT2_RUN, crc: 0 } })).toBe('replace')
    expect(dt2Build({ ...read, set: { ...DT2_RUN, bytes: 42 } })).toBe('replace')
    expect(dt2Build({ ...read, baseVersion: '1.0.0' })).toBe('newer')
  })
  it('does not confirm a queued, failed or missing sound-chip acknowledgement', async () => {
    expect(parseDt2Ident(reply(0xe4000001)).fx).toEqual({ pending: 1, failed: 4096 })
    const call = vi.fn().mockResolvedValueOnce(reply(0xe0001000)).mockResolvedValue(reply(0xe0000000))
    await awaitDt2Fx(call)
    expect(call).toHaveBeenCalledTimes(2)
    await expect(awaitDt2Fx(call.mockResolvedValue(reply(0xe0004000)))).rejects.toThrow('could not load')
    await expect(awaitDt2Fx(call.mockResolvedValue(reply(0)))).rejects.toThrow('stopped reporting')
  })
  it('waits for the entire stored set before a trial and returns the last identity', async () => {
    vi.useFakeTimers()
    try {
      const start = Date.now()
      const call = vi.fn(async () => Date.now() - start < 9500 ? reply(0xe0001000)
        : Uint8Array.from([...reply(0xe0000000), ...u32(0x0d00e840)]))
      const loaded = awaitDt2Fx(call, undefined, 'restore')
      await vi.advanceTimersByTimeAsync(9700)
      expect((await loaded)?.fx).toEqual({ pending: 0, failed: 0, lastPacket: { slot: 13, bytes: 59456 } })
    } finally { vi.useRealTimers() }
  })
  it('keeps the last packet separate from receipt and excludes the earlier receiver', () => {
    const read = { baseVersion: DT2_BASE_VERSION, release: false, set: { crc: 0x3927b2df, bytes: 114756 },
      fx: parseDt2Ident(Uint8Array.from([...reply(0xe4000000), ...u32(0x0d00e840)])).fx }
    expect(read.fx).toEqual({ pending: 0, failed: 4096, lastPacket: { slot: 13, bytes: 59456 } })
    expect(dt2Build(read)).toBe('replace')
    expect(dt2Build({ ...read, set: { crc: 0x2c11b19c, bytes: 118644 } })).toBe(dt2Preview ? 'preview' : 'replace')
  })
  it('requires an exact slot contract and no embedded engine in the base', () => {
    const read = (slots: readonly string[], extra = {}) => readDt2InsertPart('base', { build: { dt2_inserts: { version: 3, sends: true, slots, ...extra } } })
    expect(read(FX_TAGS)?.allocations).toEqual([])
    expect(() => read([...FX_TAGS].reverse())).toThrow()
    expect(() => read(FX_TAGS, { allocations: [] })).toThrow()
    expect(new Set(FX_TAGS.map((_, i) => fxSlot(i).address)).size).toBe(14)
    expect(fxSlot(12).tag).toBe('MVRB')
    expect(fxSlot(13)).toMatchObject({ tag: 'SCAT', address: fxSlot(12).address + fxSlot(12).bytes })
    expect(fxSlot(13).address + fxSlot(13).bytes).toBeLessThanOrEqual(fxSlot(3).state)
  })
  it('never restores an inventory from the other instrument', () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key), setItem: (key: string, value: string) => storage.set(key, value) })
    try {
      rememberInventory('octatrack@1', { moduleIds: ['ot'], removedStockFx: [] })
      rememberInventory('digitakt-ii@1', { moduleIds: ['dt'], removedStockFx: [], offIds: ['off'] })
      expect(lastInventory()?.moduleIds).toEqual(['ot'])
      expect(lastInventory(undefined, undefined, 'digitakt-ii')).toMatchObject({ moduleIds: ['dt', 'off'], offIds: ['off'] })
    } finally { vi.unstubAllGlobals() }
  })
  it('keeps the development library isolated and updates only the changed sound package', async () => {
    const fx = DIGI_MODS.filter(mod => mod.device === 'digitakt-ii' && mod.fxPackage)
    if (import.meta.env.MODE === 'dt2-preview') expect(dt2Preview).toBeTruthy()
    if (!dt2Preview) { expect(fx).toHaveLength(0); return }
    expect(fx).toHaveLength(14)
    const scat = digiModuleDocument(fx.find(mod => mod.id === 'scat-johnson')!)
    expect(scat.controls).toHaveLength(12)
    expect('steps' in scat.access && scat.access.steps).toEqual([expect.stringContaining('SCAT JOHNS')])
    for (const mod of fx) {
      expect(digiModuleDocument(mod).controls.length).toBeGreaterThan(0)
      expect(mod.hardware).toBeUndefined()
    }
    const target = { moduleIds: fx.map(mod => mod.id), name: 'FX' }
    const all = await prepareDt2Set(target, dt2Inventory([]))
    expect(all.changes).toHaveLength(14)
    expect(new TextDecoder().decode(all.changes.find(change => change.module === 'scat-johnson')!.data.subarray(80, 88))).toBe('DFX1SCAT')
    const inventory = dt2Inventory(dt2Preview.packages.map(row => ({ id: row.module, live: true, on: true,
      sha: row.id === 'phaser' ? 'ff'.repeat(16) : row.sha256.slice(0, 32) })))
    const { changes } = await prepareDt2Set(target, inventory)
    expect(changes.map(item => item.module)).toEqual(['phaser'])
    expect(new TextDecoder().decode(changes[0].data.subarray(80, 88))).toBe('DFX1PHAS')
  })
})
