import { describe, expect, it } from 'vitest'
import { DT2_PACKAGES, dt2Inventory, dt2RemovalPackage, dt2Review, prepareDt2Set } from './dt2-module-set'

const row = (id: string) => DT2_PACKAGES.find(item => item.id === id)!
const kept = (id: string, on = true, sha = row(id).sha256.slice(0, 32)) => ({ id: row(id).module, on, live: on, sha })

describe('Digitakt II module sets', () => {
  it('names what the unit keeps by the site’s ids, off and outdated included', () => {
    const inventory = dt2Inventory([kept('track-names'), kept('mute-latch', false), kept('chord-arp', true, '00'.repeat(16)),
      { id: '12345678', on: true, live: true, sha: 'ab'.repeat(16) }])
    expect(inventory.moduleIds).toEqual(['track-names', 'chord-arp', '12345678'])
    expect(inventory.offIds).toEqual(['mute-latch'])
    expect(inventory.outdated).toEqual(['chord-arp'])
    expect(inventory.localNames).toEqual({ '12345678': 'Module 12345678' })
  })
  it('reviews a sync: adds, removes, updates, and leaves a switched-off module off', () => {
    const inventory = dt2Inventory([kept('track-names'), kept('mute-latch', false), kept('chord-arp', true, '00'.repeat(16))])
    const review = dt2Review({ name: 'Live', moduleIds: ['mute-latch', 'chord-arp', 'euclidean-scale'] }, inventory)
    expect(review.changes).toMatchObject({ add: ['euclidean-scale'], remove: ['track-names'] })
    expect(review.updates).toEqual(['chord-arp'])
    expect(review.needsSync).toBe(true)
    expect(dt2Review({ name: 'Same', moduleIds: ['track-names', 'mute-latch'] }, dt2Inventory([kept('track-names'), kept('mute-latch', false)])).needsSync).toBe(false)
    expect(dt2Review({ name: 'New', moduleIds: ['no-such-module'] }, dt2Inventory([])).problem?.message).toContain('no USB package')
  })
  it('sends removals first, by the runtime id, then the packages', async () => {
    const sync = await prepareDt2Set({ name: 'Live', moduleIds: ['euclidean-scale'] }, dt2Inventory([kept('track-names')]), async item => Uint8Array.of(item.bytes & 0xff))
    expect(sync.changes.map(change => change.module)).toEqual(['track-names', 'euclidean-scale'])
    expect([...sync.changes[0].data.subarray(28, 32)].map(b => b.toString(16).padStart(2, '0')).join('')).toBe('7d2f8b1f')
    expect(dt2RemovalPackage('12345678').subarray(28, 32)).toEqual(Uint8Array.of(0x12, 0x34, 0x56, 0x78))
  })
})
