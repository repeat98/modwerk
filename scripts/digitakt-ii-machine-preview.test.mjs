// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { dt2BaseSite } from './digitakt-ii-base-site.ts'

const module = { id: 'preview-machine', platform: { kind: 'elemod', build: 'build.json' } }
const machineBase = { crc: 123, bytes: 456, version: '0.4.0' }
const effect = { id: 'fuzzbox', platform: { kind: 'elemod', build: 'effect.json' } }
const preview = { machineBase, modules: [module, effect], packages: [{ id: module.id }, { id: effect.id }], images: {} }

it('keeps USB machines out of the list of effect settings to publish', () => {
  const files = new Set()
  dt2BaseSite(process.cwd(), JSON.stringify(preview)).generateBundle.call({ emitFile({ fileName }) { files.add(fileName) } })
  expect([...files].some(path => path.endsWith('/effect.json'))).toBe(true)
  expect([...files].some(path => path.includes(module.id))).toBe(false)
})

it('only enables machine sync for the matched release controller in local preview mode', async () => {
  vi.stubGlobal('__DT2_PREVIEW__', preview)
  try {
    for (const mode of ['production', 'dt2-preview']) {
      vi.resetModules()
      vi.stubEnv('MODE', mode)
      const { dt2Build, dt2CanSyncMachines } = await import('../src/engine/elektron/dt2-base.ts')
      const target = { baseVersion: '0.4.0', set: { crc: 123, bytes: 456 }, release: true, fx: { pending: 0, failed: 0 } }
      expect(dt2CanSyncMachines(dt2Build(target))).toBe(mode === 'dt2-preview')
      for (const other of [{ set: { crc: 124, bytes: 456 } }, { set: { crc: 123, bytes: 455 } },
        { baseVersion: '0.3.1' }, { fx: undefined }, { release: false }]) {
        expect(dt2CanSyncMachines(dt2Build({ ...target, ...other }))).toBe(false)
      }
    }
  } finally {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
  }
})
