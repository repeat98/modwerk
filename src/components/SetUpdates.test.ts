// @vitest-environment jsdom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { lastInventory, rememberedPackages, rememberInventory, rememberPackages, type Inventory } from '../config/inventory'
import { newConfiguration } from '../config/workspace'
import { DEVICES_BY_ID } from '../devices/registry'
import { moduleSetKit, moduleSetReview, runtimeId, setDigest } from '../engine/elekloader/module-set'
import type { OctatrackLink } from '../engine/elekloader/octatrack-link'
import { publishedBinding, publishedManifest } from '../engine/elekloader/published-octatrack.fixture'
import { InstrumentItem } from './InstrumentItem'
import { ModuleGrid } from './ModuleGrid'
import { OctatrackHub } from './OctatrackHub'
import { OctatrackSidebarStatus } from './OctatrackStatus'

const base = publishedBinding.identity
const capabilities = { abi: 10, features: 0xffff, maxSites: 128, maxCopies: 128 }
const running = ['everb', 'miniverb', 'repitch']
const published = new Map(running.map(id => [runtimeId(id), publishedManifest.packages.find(row => row.id === id)!.sha256]))
const previous = new Map(published).set(runtimeId('everb'), 'ab'.repeat(32)).set(runtimeId('repitch'), 'cd'.repeat(32))
const set = newConfiguration('Live', ['everb', 'miniverb', 'tapeecho', 'tapehead'])
const entry = (id: string) => ({ module: runtimeId(id), handle: 255, layout: 0, name: id })
const noop = () => {}
function unit(sums?: Map<string, string>, ids = running) {
  const state = sums ? { status: 'ready', identity: { base, capabilities, model: 'Octatrack', canSubmit: true } } : { status: 'busy' }
  return {
    getState: () => state, subscribe: () => noop, start: () => noop, health: async () => undefined,
    inventory: async () => ids.map(entry), off: async () => [entry('tapehead')], liveSet: async () => sums && setDigest(sums),
  } as unknown as OctatrackLink
}
const el = document.createElement('div')
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(el)
})
afterEach(async () => {
  await act(() => root.unmount())
  vi.unstubAllGlobals()
  localStorage.clear()
})
async function page(link: OctatrackLink, inventory?: Inventory) {
  const grid = h(ModuleGrid, { ids: set.moduleIds, inventory, describe: () => 'FX', onRemove: noop, onKeep: noop })
  await act(() => root.render(h('div', null,
    h(InstrumentItem, { device: DEVICES_BY_ID.octatrack, link, inventory, set, current: true, href: '#octatrack/set' }),
    h(OctatrackSidebarStatus, { link, onInstall: noop }),
    h(OctatrackHub, { view: 'set', link, inventory, sets: [set], header: null, grid, card: null,
      onSelect: noop, onSync: noop, onInstall: noop, onNew: noop, onImport: noop, onSetAction: noop, onFill: noop, onSaveUnit: noop, onReport: noop }))))
}

it('counts and labels only confirmed updates that the open set keeps on the connected Octatrack', async () => {
  rememberPackages(base, previous)
  const link = unit(previous), inventory = await moduleSetKit(link).readInventory()
  expect(inventory.outdated).toEqual(['everb', 'repitch'])
  await page(link, inventory)
  expect(el.querySelector('.instrument-editing em')?.textContent).toBe('Editing · 1 update')
  expect(el.querySelector('.instrument-action')).toBeNull()
  expect(el.querySelector('.hub-sync')?.textContent).toBe('Adds 1 · Removes 1 · Updates 1')
  const chips = [...el.querySelectorAll('.module-tile-state')].map(node => [node.closest('li')?.querySelector('strong')?.textContent, node.textContent])
  expect(Object.fromEntries(chips)).toEqual({ 'E-Verb': 'Updates', 'Mini Verb': 'Stays', 'Tape Echo': 'Adds', TapeHead: 'Off on it', Repitch: 'Leaves' })

  rememberInventory(base, inventory)
  expect(lastInventory()).not.toHaveProperty('outdated')
  await page(unit())
  expect(el.querySelector('.instrument-action')?.textContent).toBe('Try connecting again')
  expect(el.querySelector('.hub-sync')?.textContent).toBe('Connect to check for updates and sync.')
  expect(el.querySelector('.instrument-updates, .module-tile-state')).toBeNull()
  const current = unit(published)
  await page(current, await moduleSetKit(current).readInventory())
  expect(el.querySelector('.instrument-updates, .module-tile.is-update')).toBeNull()
})

it('names the older modules after a base update from what another base’s record proves', async () => {
  // CC Map is built for one base: the update brought the running base's own package, whatever the old record says.
  const ids = [...running, 'cc-map'], map = runtimeId('cc-map')
  const now = new Map(previous).set(map, publishedManifest.packages.find(row => row.id === 'cc-map')!.sha256)
  rememberPackages('older', new Map(published).set(runtimeId('miniverb'), 'ef'.repeat(32))) // not what the unit runs
  const unknown = await moduleSetKit(unit(now, ids)).readInventory()
  expect([unknown.outdated, unknown.refresh]).toEqual([undefined, ids])
  expect(rememberedPackages(base)).toEqual({})
  rememberPackages('before', new Map(previous).set(map, '12'.repeat(32)))
  const inventory = await moduleSetKit(unit(now, ids)).readInventory()
  expect([inventory.outdated, inventory.refresh]).toEqual([['everb', 'repitch'], undefined])
  expect(rememberedPackages(base)).toEqual(Object.fromEntries(now)) // from now on its own
})

it('keeps the one-time refresh when the unit differs but individual versions are unknown', async () => {
  const link = unit(previous), inventory = await moduleSetKit(link).readInventory()
  expect(inventory.outdated).toBeUndefined()
  expect(inventory.refresh).toEqual(running)
  expect(moduleSetReview(set, inventory, capabilities, base)).toMatchObject({
    needsSync: true, updates: [], refreshes: ['everb', 'miniverb'], changes: { add: ['tapeecho'], remove: ['repitch'] },
  })
  await page(link, inventory)
  expect(el.querySelector('.instrument-updates, .module-tile.is-update')).toBeNull()
  expect(el.querySelector('.hub-sync')?.textContent).toBe('Adds 1 · Removes 1 · Refreshes 2')
  expect(el.querySelectorAll('.module-tile.is-refresh')).toHaveLength(2)
})
