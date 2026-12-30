// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DT2_BASE_VERSION, DT2_RUN, dt2BaseHasFx, dt2Build } from '../engine/elektron/dt2-base'
import { dt2Inventory } from '../engine/elektron/dt2-module-set'
import { BASE_HISTORY, BASE_RELEASES } from './base-releases'
import { DT2_SYNC } from './sync-machine'

vi.mock('../engine/elektron/dt2-preview', () => ({
  dt2Preview: { modules: [], images: {}, packages: [{ id: 'preview-effect', module: '12345678' }] },
}))

const target = { name: 'Two modules', moduleIds: ['track-names', 'preview-effect'] }
const empty = dt2Inventory([])
const fx = { pending: 0, failed: 0 }
const unit = { model: 'Digitakt II', canSubmit: true, base: 'digitakt-ii@0.2.1' }
const builds = [{ crc: 0x7bd0720d, bytes: 150608 }, { crc: 0x1d59a69d, bytes: 150756 }]

describe('Digitakt II effect sync', () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each(builds)('recognises the preview controller $crc independently of the installer target', set => {
    const read = { baseVersion: '0.2.1', release: false, set, fx }
    vi.stubEnv('MODE', 'production')
    expect(dt2Build(read)).toBe('replace')
    vi.stubEnv('MODE', 'dt2-preview')
    const identity = { ...unit, dt2Build: dt2Build(read) }
    expect(identity.dt2Build).toBe('compatible')
    expect(DT2_SYNC.needsBase(identity)).toBe(false)
    expect(DT2_SYNC.review(target, empty, identity)).toMatchObject({ needsSync: true, changes: { add: target.moduleIds } })
    for (const dt2Restore of ['waiting', 'incomplete'] as const) {
      expect(DT2_SYNC.review(target, empty, { ...identity, dt2Restore }).problem).toBeTruthy()
    }
    for (const other of [{ release: true }, { fx: undefined }, { set: { ...set, crc: 0 } },
      { set: { ...set, bytes: set.bytes + 1 } }, { baseVersion: '0.2.0' }]) {
      const dt2BuildId = dt2Build({ ...read, ...other })
      expect(dt2BuildId).toBe('replace')
      expect(DT2_SYNC.review(target, empty, { ...unit, dt2Build: dt2BuildId }).problem).toBeTruthy()
    }
  })

  it('only offers preview effects on a release with the effects loader', () => {
    const dt2BuildId = dt2Build({ baseVersion: DT2_BASE_VERSION, release: true, set: DT2_RUN, fx })
    expect(dt2BuildId).toBe('current')
    const review = DT2_SYNC.review(target, empty, { ...unit, base: 'digitakt-ii@' + DT2_BASE_VERSION, dt2Build: dt2BuildId })
    expect(review.needsSync).toBe(dt2BaseHasFx())
    expect(BASE_HISTORY['digitakt-ii'][0].version).toBe(DT2_BASE_VERSION)
    expect(BASE_RELEASES['digitakt-ii']).toBeUndefined()
  })
})
