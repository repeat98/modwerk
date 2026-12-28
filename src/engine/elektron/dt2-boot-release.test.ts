// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { BASE_HISTORY, BASE_RELEASES } from '../../components/base-releases'
import { DT2_SYNC } from '../../components/sync-machine'
import { DT2_BASE_VERSION, DT2_RUN, dt2Build, dt2CanSyncFx } from './dt2-base'
import { DT2_HOSTED, DT2_PIN } from './dt2-base-catalog'

it('offers the verified Digitakt II startup release in beta Setup', () => {
  const rows = BASE_HISTORY['digitakt-ii']
  const versions = rows.map(row => {
    if (!row.version) throw new Error('Digitakt II beta release is missing a version')
    return row.version
  })
  expect(versions[0]).toBe(DT2_BASE_VERSION)
  expect(new Set(versions).size).toBe(versions.length)
  expect(versions).toEqual([...versions].sort((a, b) => b.localeCompare(a, 'en', { numeric: true })))
  // The startup animation arrived immediately after USB effects, even as newer releases are added.
  const startup = rows.findIndex(row => row.note === '2026-12-16-digitakt-ii-boot-animation')
  expect(startup).toBeGreaterThanOrEqual(0)
  expect(versions.slice(startup, startup + 2)).toEqual(['0.3.1', '0.3.0'])
  expect(BASE_RELEASES['digitakt-ii']).toBeUndefined()
  expect(DT2_HOSTED.identity).toBe(DT2_PIN.sha256)
  expect(DT2_HOSTED.file).toBe('Modwerk_Digitakt_II_' + DT2_PIN.sha256.slice(0, 8) + '.syx')
  if (!('path' in DT2_PIN.source)) throw new Error('Missing Digitakt II source path')
  const core = readFileSync(new URL('../../../' + DT2_PIN.source.path, import.meta.url))
  expect(createHash('sha256').update(core).digest('hex')).toBe(DT2_PIN.sha256)
})

it('allows sync on the exact previous effects controller without confirming a new install', () => {
  const prior = { baseVersion: '0.3.0', set: { crc: 0xe7c906c9, bytes: 145548 }, release: true, fx: { pending: 0, failed: 0 } }
  const build = dt2Build(prior)
  expect(build).toBe('compatible')
  expect(dt2CanSyncFx(build)).toBe(true)
  expect(DT2_SYNC.needsBase({ model: 'Digitakt II', canSubmit: true, base: 'digitakt-ii@0.3.0', dt2Build: build })).toBe(false)
  for (const change of [{ set: DT2_RUN }, { set: { ...prior.set, bytes: 1 } }, { set: { ...prior.set, crc: 0 } },
    { baseVersion: DT2_BASE_VERSION }, { set: null }, { release: false }, { fx: undefined }]) {
    expect(dt2Build({ ...prior, ...change })).toBe('replace')
  }
  expect(dt2Build({ ...prior, baseVersion: DT2_BASE_VERSION, set: DT2_RUN })).toBe('current')
})
