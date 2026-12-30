// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CommunityContext, emptySession } from '../src/community/context'
import { communityModule } from '../src/community/modules'
import { ModuleChangelog } from '../src/community/ModuleChangelog'
import { DigiModDetail } from '../src/devices/DigiModDetail'
import { DIGI_MODS } from '../src/devices/digi-mods'
import { DEVICES_BY_ID } from '../src/devices/registry'
import { runtimeEffects } from './digitakt-ii-fx-packages.mjs'

// Render the registered catalogue as shipped, with no preview substitutions.
const session = { session: emptySession, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
const device = { ...DEVICES_BY_ID['digitakt-ii'], id: 'digitakt-ii' }
it.each(DIGI_MODS.filter(mod => mod.device === 'digitakt-ii'))('links $id to the same folder for source and history', mod => {
  const id = 'digitakt-ii-' + mod.id
  const folder = communityModule(id).sourcePath
  expect(folder).toBe('sdk/digitakt-ii/modules/' + mod.id)
  expect(existsSync(resolve(folder, 'modwerk.module.json'))).toBe(true)
  const detail = createElement(DigiModDetail, { device, mod, selected: false, onToggle() {} })
  const html = renderToStaticMarkup(createElement(CommunityContext.Provider, { value: session }, detail))
  expect(html).toContain('/tree/main/' + folder + '"')
  expect(renderToStaticMarkup(createElement(ModuleChangelog, { id }))).toContain('/commits/main/' + folder + '"')
})

it('registers every sound engine exactly once alongside the other modules', () => {
  const registered = DIGI_MODS.filter(mod => mod.device === 'digitakt-ii' && mod.soundEffect)
  expect(registered.map(mod => mod.id).sort()).toEqual(runtimeEffects().map(effect => effect.folder).sort())
})
