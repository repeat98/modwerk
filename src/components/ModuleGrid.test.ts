// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ModuleGrid } from './ModuleGrid'
import { MODULES } from '../catalog/modules'
import { MODULE_CAUTIONS } from '../catalog/module-cautions'

describe('the module tiles on the Octatrack page', () => {
  it('summarises CPU load outside the tiles and only for the Octatrack', () => {
    const ids = Object.keys(MODULE_CAUTIONS)
    const grid = (machine: string) => new DOMParser().parseFromString(renderToStaticMarkup(createElement(ModuleGrid, {
      ids, machine, inventory: { moduleIds: [], offIds: [ids[0]], removedStockFx: [] },
      describe: () => '', onRemove() {}, onKeep() {},
    })), 'text/html')
    const ot = grid('octatrack')
    expect(ot.querySelector('.set-cpu li')?.textContent).toContain('Off')
    expect([...ot.querySelectorAll('.set-cpu .module-cpu')].map(label => label.textContent)).toEqual(ids.map(id => MODULE_CAUTIONS[id].tier === 'heavy' ? 'Heavy CPU' : 'High CPU'))
    expect(ot.querySelector('.module-tile .module-cpu')).toBeNull()
    expect(grid('digitakt-ii').querySelector('.set-cpu')).toBeNull()
  })
  it('says how many effects fit on a Part once an Octatrack set has more than three', () => {
    const none = () => {}, effects = MODULES.filter(module => module.category === 'effects').map(module => module.id), other = MODULES.find(module => module.category !== 'effects')!.id
    const grid = (ids: string[], machine?: string) => renderToStaticMarkup(createElement(ModuleGrid, { ids, machine, describe: () => '', onRemove: none, onKeep: none }))
    expect(grid(effects.slice(0, 4))).toContain('the Octatrack shows MEMORY FULL.')
    expect(grid([...effects.slice(0, 3), other])).not.toContain('the Octatrack shows MEMORY FULL.')
    expect(grid(effects.slice(0, 4), 'digitakt-ii')).not.toContain('the Octatrack shows MEMORY FULL.')
  })
  // A tester's unit carried a module the library does not have: its tile threw while rendering (DETAILS[id].label).
  it('shows a module on the unit that is not in the library, without its artwork', () => {
    const known = MODULES[0].id, none = () => {}
    const html = renderToStaticMarkup(createElement(ModuleGrid, { ids: [known], inventory: { moduleIds: [known, 'private-build'], removedStockFx: [] },
      describe: () => '', onOpen: none, onRemove: none, onKeep: none, onSaveUnit: none }))
    expect(html).toContain('private-build')
    expect(html).toContain('Not in the library')
  })
  it('marks a module the next sync updates', () => {
    const [a, b] = MODULES.map(module => module.id), none = () => {}
    const html = renderToStaticMarkup(createElement(ModuleGrid, { ids: [a, b], inventory: { moduleIds: [a, b], removedStockFx: [], outdated: [b] }, describe: () => '', onOpen: none, onRemove: none, onKeep: none }))
    expect(html.match(/module-tile is-update/g)).toHaveLength(1)
    expect(html).toContain('Updates')
    expect(html).toContain('Stays')
  })
  it('offers a new set from the unit when the page passes it, and never for an empty set', () => {
    const [a, b] = MODULES.map(module => module.id), none = () => {}
    const grid = (ids: string[], onSaveUnit?: () => void) => renderToStaticMarkup(createElement(ModuleGrid, { ids, inventory: { moduleIds: [a], removedStockFx: [] }, describe: () => '', onOpen: none, onRemove: none, onKeep: none, onSaveUnit }))
    expect(grid([a, b], none)).toContain('New set from your Octatrack')
    expect(grid([a, b])).not.toContain('New set from your Octatrack') // a set already matches the unit
    expect(grid([], none)).not.toContain('New set from your Octatrack') // an empty set is filled from the unit instead
  })
})
