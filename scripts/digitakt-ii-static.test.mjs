// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { dt2BaseSite } from './digitakt-ii-base-site.ts'
import { DT2_SYNC } from '../src/components/sync-machine.ts'
import { dt2Inventory } from '../src/engine/elektron/dt2-module-set.ts'

// A registered effect, with no development catalogue and no embedded engine.
vi.mock('../src/engine/elektron/dt2-preview.ts', () => ({ dt2Preview: null }))
vi.mock('../src/catalog/machine-modules.json', async original => {
  const catalog = (await original()).default
  const template = catalog.modules.find(mod => mod.machine === 'digitakt-ii')
  const effect = { ...template, id: 'fuzzbox', platform: { ...template.platform, build: 'effect.json' } }
  return { default: { ...catalog, modules: [...catalog.modules, effect] } }
})
vi.mock('../src/engine/assets/digitakt-ii-module-packages.json', async original => {
  const { packages } = (await original()).default
  return { default: { packages: [...packages, { id: 'fuzzbox', module: 'aabbccdd' }] } }
})

it('checks the receiver for registered effects before offering sync', () => {
  const target = { name: 'Drums', moduleIds: ['fuzzbox'] }
  const empty = dt2Inventory([])
  const old = DT2_SYNC.review(target, empty, { dt2Build: 'replace' })
  expect(old.needsSync).toBe(false)
  expect(old.problem.message).toMatch(/Setup/)
  expect(DT2_SYNC.review(target, empty, { dt2Build: 'compatible' }).changes.add).toEqual(['fuzzbox'])
})

it('publishes the settings and licence linked by the registered effect page without a preview', () => {
  const files = new Map()
  dt2BaseSite(process.cwd()).generateBundle.call({ emitFile({ fileName, source }) { files.set(fileName, source) } })
  const folder = 'sdk/digitakt-ii/modules/fuzzbox/'
  for (const [file, name] of [['effect.json', 'effect.json'], ['LICENSE.txt', 'LICENSE']])
    expect(files.get(folder + file)).toEqual(readFileSync('sdk/effects/fuzzbox/' + name))
  expect([...files.keys()].filter(file => file.startsWith(folder))).toHaveLength(2)
})
