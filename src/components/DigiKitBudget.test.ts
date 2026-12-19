// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { DEVICES_BY_ID } from '../devices/registry'
import { DigiCompatibilityPanel } from './DigiCompatibilityPanel'
import { kitBudget, kitLimit } from '../engine/elekloader/kit-budget'
import { DigiConfiguration } from '../devices/MachinePages'
import { BUILDER_CATALOG } from '../engine/elekloader/machine-build'
import type { Catalog } from '../engine/elektron/builder-catalog'
import type { useDigiFirmware } from '../hooks/useDigiFirmware'

const fixture = vi.hoisted(() => ({ catalog: undefined as Catalog | undefined }))
vi.mock('../engine/elekloader/machine-build', async original => {
  const actual = await original<typeof import('../engine/elekloader/machine-build')>()
  return { ...actual, planBuild: (...args: Parameters<typeof actual.planBuild>) => actual.planBuild(args[0], args[1], args[2], fixture.catalog) }
})
vi.mock('../hooks/useDigiFirmware', () => ({
  useDigiFirmware: (): ReturnType<typeof useDigiFirmware> => ({
    state: 'empty',
    hostedReleases: [],
    hostedLoading: false,
    hostedError: undefined,
    inspect: vi.fn(),
    remove: vi.fn(),
    chooseHosted: vi.fn(),
  }),
}))

const euclidean = BUILDER_CATALOG.mods.find(mod => mod.device === 'digitakt-mk2' && mod.id === 'euclidean-scale')!
const extra = (id: string, title: string, kitDataBytes: number | null, requires: string[] = ['core']) =>
  ({ ...euclidean, id, title, kitDataBytes, requires, file: id + '.elemod' })
const noop = () => {}
let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  fixture.catalog = undefined
  vi.unstubAllGlobals()
})
async function choose(moduleIds: string[]) {
  const device = { ...DEVICES_BY_ID['digitakt-ii'], id: 'digitakt-ii' as const }
  const configuration = newConfiguration('Test set', moduleIds, false, undefined, device.id)
  await act(() => root.render(createElement(DigiConfiguration, {
    device, configuration, configurations: [configuration],
    onSelect: noop, onDialog: noop, onToggle: noop, onImport: noop, onStorageLock: noop, onReport: noop,
  })))
  return container.querySelector('.compatibility-panel')!
}
const build = () => Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Build firmware')!

it('shows 64 / 143 bytes for the pinned Euclidean Scale with no base file selected', async () => {
  const panel = await choose(['euclidean-scale'])
  expect(panel.textContent).toContain('64 / 143 bytes')
  expect(panel.querySelector('li')?.textContent).toContain('Euclidean Scale 0.2.0-experimental · 64 bytes')
  expect(build().disabled).toBe(false)
})

it('disables Build before sign-in with 144 bytes even when another size is unknown', async () => {
  fixture.catalog = { ...BUILDER_CATALOG, mods: [euclidean, extra('track-names', 'Large package', 80), extra('mute-latch', 'Unknown package', null)] }
  const panel = await choose(['euclidean-scale', 'track-names', 'mute-latch'])
  expect(panel.textContent).toContain('144 / 143 bytes')
  expect(panel.textContent).not.toContain('Kit size unknown')
  expect(panel.classList.contains('compatibility-conflict')).toBe(true)
  expect(container.querySelector('#digi-build-status')?.textContent).toContain('144 / 143 bytes')
  expect(build().disabled).toBe(true)
})

it('warns about an unknown size and still allows the normal Build flow', async () => {
  fixture.catalog = { ...BUILDER_CATALOG, mods: [euclidean, extra('mute-latch', 'Unknown package', null)] }
  const panel = await choose(['euclidean-scale', 'mute-latch'])
  expect(panel.textContent).toContain('64 / 143 bytes confirmed')
  expect(panel.textContent).toContain('Kit size unknown')
  expect(panel.textContent).toContain('Unknown package 0.2.0-experimental · Unknown size')
  expect(build().disabled).toBe(false)
})

it('lists the shared required package once, with both reasons and its confirmed size', async () => {
  fixture.catalog = { ...BUILDER_CATALOG, mods: [
    { ...euclidean, requires: ['core', 'shared'] },
    extra('track-names', 'Second package', 0, ['core', 'shared']),
    extra('shared', 'Shared package', 16),
  ] }
  const panel = await choose(['euclidean-scale', 'track-names'])
  const rows = [...panel.querySelectorAll('li')].map(row => row.textContent)
  expect(panel.textContent).toContain('80 / 143 bytes')
  expect(rows).toHaveLength(3)
  expect(rows).toContain('Shared package 0.2.0-experimental · 16 bytes · Required by Euclidean Scale, Second package')
  expect(rows).toContain('Second package 0.2.0-experimental · 0 bytes')
  expect(build().disabled).toBe(false)
})

it('shows only one copy of each Digitone II Kit block and flags the first byte over capacity', async () => {
  const block = (id: string, size: number | null) => ({ ...extra(id, id, size), device: 'digitone-mk2', os: '1.12' })
  const shared = block('shared', 14)
  const show = async (size: number) => {
    const kit = kitBudget([block('voices', size), shared, shared, block('unknown', null)], kitLimit('digitone-ii')!)
    await act(() => root.render(createElement(DigiCompatibilityPanel, { kit, incompatible: false, hasSelection: true, mobile: false })))
  }
  await show(320)
  expect(container.textContent).toContain('334 / 334 bytes confirmed')
  expect(container.textContent).toContain('Kit size unknown')
  expect(container.querySelectorAll('.build-problems li')).toHaveLength(3)
  await show(321)
  expect(container.textContent).toContain('Kit data exceeds the limit (335 / 334 bytes)')
})
