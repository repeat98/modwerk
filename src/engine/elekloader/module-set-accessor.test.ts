import { describe, expect, it, vi } from 'vitest'
import { sha } from '../../../vendor/elekloader/kit/src/bytes.ts'

// Test-only indices: exercise the registry kind without allocating a production event.
vi.mock('../../../sdk/machines/octatrack/site-events.json', () => ({ default: { events: [
  { event: 'ev_test_accessor', index: 4, kind: 'accessor' },
  { event: 'ev_test_raise', index: 5, kind: 'raise' },
] } }))
import { createRuntimeCatalogue, runtimeId } from './module-set'

const capabilities = { abi: 8, features: 7 | 128, maxSites: 128, maxCopies: 128 }
const empty = { moduleIds: [], removedStockFx: [] }
async function prepare(index: number, order: number, offset = 8, initial = 0) {
  const hooks = index + 1, image = 16, data = new Uint8Array(76 + 4 * hooks + image), view = new DataView(data.buffer)
  view.setUint32(0, 0x4d57524d)
  view.setUint16(4, 8)
  view.setUint32(8, image)
  view.setUint32(20, hooks)
  view.setUint32(28, Number.parseInt(runtimeId('mute-modes'), 16))
  for (let i = 0; i < hooks; i++) view.setUint32(76 + 4 * i, i === index ? order << 24 | offset : 0xffffffff)
  view.setUint32(76 + 4 * hooks + 8, initial)
  const entry = { id: 'mute-modes', name: 'Mute Modes', abi: 8, features: 128, sites: 0, copies: 0, fills: 0,
    bytes: data.length, sha256: sha(data), path: 'test/accessor.mwrm' }
  return createRuntimeCatalogue({ packages: [entry] }).prepare(
    { name: 'Accessor test', moduleIds: ['mute-modes'] }, empty, async () => data, capabilities)
}

describe('base-owned event accessors', () => {
  it('accepts a zero pointer slot for the provider and refuses module subscriber substitution', async () => {
    await expect(prepare(4, 255)).resolves.toMatchObject({ changes: [{ module: 'Mute Modes' }] })
    for (const order of [0, 50, 254]) await expect(prepare(4, order)).rejects.toThrow('inconsistent')
  })
  it('checks the whole aligned provider slot and its initial contents', async () => {
    await expect(prepare(4, 255, 12)).resolves.toBeDefined()
    for (const offset of [9, 14, 16]) await expect(prepare(4, 255, offset)).rejects.toThrow('inconsistent')
    await expect(prepare(4, 255, 8, 0x12345678)).rejects.toThrow('inconsistent')
  })
  it('retains both subscribers and provider slots for ordinary raised events', async () => {
    await expect(prepare(5, 50)).resolves.toBeDefined()
    await expect(prepare(5, 255)).resolves.toBeDefined()
  })
})
