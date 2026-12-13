// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { DEVICES_BY_ID } from '../devices/registry'
import { DigiConfiguration } from '../devices/MachinePages'
import type { useDigiFirmware } from '../hooks/useDigiFirmware'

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
  vi.unstubAllGlobals()
})
async function choose(moduleIds: string[]) {
  const device = { ...DEVICES_BY_ID['analog-rytm-mkii'], id: 'analog-rytm-mkii' as const }
  const configuration = newConfiguration('Test set', moduleIds, false, undefined, device.id)
  await act(() => root.render(createElement(DigiConfiguration, {
    device, configuration, configurations: [configuration],
    onSelect: noop, onDialog: noop, onToggle: noop, onImport: noop, onStorageLock: noop, onReport: noop,
  })))
  return container.querySelector('.compatibility-panel')!
}
const build = () => Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Build firmware')

it('refuses a Rytm set whose sound fields need more than 56 bits before any OS file is chosen, naming who takes what', async () => {
  const panel = await choose(['analog-bd', 'sample-layer', 'lfo-rnd'])
  expect(panel.classList.contains('compatibility-conflict')).toBe(true)
  expect(panel.textContent).toContain('Sound storage is full: this set needs 59 bits per sound (the base 3, LFO RND 16, Sample Layer 40) and the Analog Rytm MKII keeps 56.')
  expect(panel.textContent).toContain('Sound storage · 59 / 56 bits')
  expect(container.querySelector('#digi-build-status')?.textContent).toContain('Remove a module to build.')
  expect(build()?.disabled).toBe(true)
  expect(container.querySelector('.checkout-card')?.textContent).toContain('Sound storage is full')
})

it('shows the storage a fitting Rytm set takes and leaves Build to the normal flow', async () => {
  const panel = await choose(['sample-layer', 'lfo-rnd'])
  expect(panel.classList.contains('compatibility-conflict')).toBe(false)
  expect(panel.textContent).toContain('Sound storage · 56 / 56 bits · LFO RND 16, Sample Layer 40')
})
