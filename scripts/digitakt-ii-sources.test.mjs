// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { CommunityContext, emptySession } from '../src/community/context'
import { communityModule } from '../src/community/modules'
import { ModuleChangelog } from '../src/community/ModuleChangelog'
import { DigiModDetail } from '../src/devices/DigiModDetail'
import { DIGI_MODS } from '../src/devices/digi-mods'
import { DEVICES_BY_ID } from '../src/devices/registry'
import { runtimeEffects } from './digitakt-ii-fx-packages.mjs'

// Register the guide data in memory. Keep the actual selector and sound packages out of this check.
vi.mock('../src/catalog/machine-modules.json', async original => {
  const catalog = (await original()).default
  const { previewDocument } = await import('./digitakt-ii-fx-preview.mjs')
  const { runtimeEffects } = await import('./digitakt-ii-fx-packages.mjs')
  const effects = runtimeEffects().map(effect => previewDocument(effect, { bytes: 1024, version: '0.1.0' }))
  // A local preview replaces the same instrument and id, including a registered build.json module.
  const replaced = new Set(effects.map(effect => effect.id))
  const other = catalog.modules.filter(mod => mod.machine !== 'digitakt-ii' || !replaced.has(mod.id))
  return { default: { ...catalog, modules: [...other, ...effects] } }
})

const effects = runtimeEffects()
it('previews each effect exactly once on Digitakt II', () => {
  const preview = DIGI_MODS.filter(mod => mod.device === 'digitakt-ii' && mod.fxPackage)
  expect(preview.map(mod => mod.id).sort()).toEqual(effects.map(effect => effect.folder).sort())
})
const session = { session: emptySession, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
const device = { ...DEVICES_BY_ID['digitakt-ii'], id: 'digitakt-ii' }
it.each(DIGI_MODS.filter(mod => mod.device === 'digitakt-ii'))('links $id to the same folder for source and history', mod => {
  const id = 'digitakt-ii-' + mod.id
  const folder = communityModule(id).sourcePath
  if (mod.fxPackage) expect(resolve(folder)).toBe(effects.find(item => item.folder === mod.id).path)
  else expect(existsSync(resolve(folder, 'modwerk.module.json'))).toBe(true)
  const detail = createElement(DigiModDetail, { device, mod, selected: false, onToggle() {} })
  const html = renderToStaticMarkup(createElement(CommunityContext.Provider, { value: session }, detail))
  expect(html).toContain('/tree/main/' + folder + '"')
  expect(renderToStaticMarkup(createElement(ModuleChangelog, { id }))).toContain('/commits/main/' + folder + '"')
})
