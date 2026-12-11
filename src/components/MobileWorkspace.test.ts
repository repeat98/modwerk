// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import 'fake-indexeddb/auto'
import { deviceStore, openDeviceDatabase } from '../storage/device'
import { newConfiguration } from '../config/workspace'
import { DigiConfiguration } from '../devices/MachinePages'
import { DEVICES_BY_ID } from '../devices/registry'
import type { DigiMod } from '../devices/digi-mods'
import { OctatrackHub } from './OctatrackHub'
import { LibraryDock } from './LibraryDock'
import { LibraryTools } from './LibraryTools'
import { MOBILE_WORKSPACE } from '../hooks/useMobileWorkspace'

const media = vi.hoisted(() => {
  const state = { width: 390, coarse: true, listeners: new Set<() => void>() }
  window.matchMedia = (query: string) => ({
    matches: (state.width <= 600 && query.includes('max-width: 600px'))
      || (state.width <= 1024 && query === '(max-width: 1024px)')
      || (state.coarse && query.includes('pointer: coarse')),
    media: query, onchange: null, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => true,
    addEventListener: (_: string, callback: () => void) => { state.listeners.add(callback) },
    removeEventListener: (_: string, callback: () => void) => { state.listeners.delete(callback) },
  }) as unknown as MediaQueryList
  return state
})
vi.mock('../hooks/firmware-client', async original => ({ ...await original<typeof import('../hooks/firmware-client')>(), createObservedDigiFirmwareClient: () => { throw new Error('Mobile must not initialize the firmware worker') } }))
vi.mock('../community/beta-access', async original => ({ ...await original<typeof import('../community/beta-access')>(), hasBetaUi: () => false, hasOctatrackBase: () => false }))
const noop = () => {}
let root: Root, container: HTMLDivElement
beforeEach(() => {
  media.width = 390
  media.coarse = true
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.spyOn(window, 'scrollTo').mockImplementation(noop)
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: noop })
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: noop })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(noop)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(noop)
  localStorage.clear(); sessionStorage.clear()
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); media.listeners.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
const button = (name: string) => [...container.querySelectorAll('button')].find(item => item.textContent === name)!
const noFirmware = () => {
  expect(container.querySelector('input[accept=".bin"],input[accept*=".syx"],.firmware-drop,.risk-acceptance,.build-panel,.hub-sync')).toBeNull()
  expect([...container.querySelectorAll('button,a')].filter(item => /^(Build firmware|Download firmware|Install (the|latest)|Sync to Octatrack|Choose file)/.test(item.textContent ?? ''))).toHaveLength(0)
}

describe('mobile configuration workspaces', () => {
  it.each(['digitakt', 'digitone'] as const)('retains %s selection, compatibility and JSON actions without starting a firmware worker', async id => {
    const device = DEVICES_BY_ID[id] as typeof DEVICES_BY_ID[string] & { id: DigiMod['device'] }
    const configuration = newConfiguration('Mobile set', [], true, undefined, id), onDialog = vi.fn()
    await act(() => root.render(createElement(DigiConfiguration, { device, configuration, configurations: [configuration], onSelect: noop, onDialog, onToggle: noop, onImport: noop, onStorageLock: noop, onReport: noop })))
    noFirmware()
    expect(container.querySelector('input[accept="application/json,.json"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Choose configuration"]')).not.toBeNull()
    expect(container.querySelector('.compatibility-panel')?.textContent).toContain('Choose your modules')
    expect(button('Export configuration JSON').disabled).toBe(false)
    await act(() => button('New').click())
    expect(onDialog).toHaveBeenCalledWith('create')
  })

  it.each(['set', 'setup', 'status', 'backups', 'samples'] as const)('opens the beta set editor from %s, with export and forum sharing but no unit panels', async view => {
    const set = newConfiguration('Live', ['miniverb']), onSetAction = vi.fn(), onInstall = vi.fn(), onSync = vi.fn(), onImport = vi.fn()
    await act(() => root.render(createElement(OctatrackHub, { view, link: null, sets: [set], selectedId: set.id, onSelect: noop, onNew: noop, onImport, onSetAction, onInstall, onSync, onFill: noop, onSaveUnit: noop, onReport: noop, header: null, grid: createElement('a', { href: '#library' }, 'Add modules'), card: createElement('input', { type: 'file', accept: '.bin' }) })))
    noFirmware()
    expect(container.querySelector('.hub-view-setup,.hub-view-status,.hub-view-backups,.hub-view-samples')).toBeNull()
    expect(container.textContent).toContain('Live')
    // The picker names the open set and holds its menu, so the page has no second set heading above the modules.
    expect(container.querySelector('.hub-mobile-picker [aria-label="Live actions"]')).not.toBeNull()
    expect(container.querySelector('.hub-editor-head')).toBeNull()
    await act(() => button('Export configuration JSON').click())
    expect(onSetAction).toHaveBeenCalledWith(set.id, 'export')
    await act(() => button('Import JSON').click())
    expect(onImport).toHaveBeenCalledOnce()
    await act(() => container.querySelector<HTMLButtonElement>('[aria-label="Live actions"]')!.click())
    await act(() => button('Share in forum').click())
    expect(onSetAction).toHaveBeenCalledWith(set.id, 'share')
    expect(onInstall).not.toHaveBeenCalled(); expect(onSync).not.toHaveBeenCalled()
  })

  it('updates library actions when the workspace changes between mobile and desktop', async () => {
    const props = { family: 'all', families: [], onFamilyChange: noop, sort: 'updated', onSortChange: noop, comparisonCount: 0, onCompare: noop, buildLabel: 'Build firmware for Digitakt', buildHref: '#digitakt/configuration' }
    await act(() => root.render(createElement('div', null, createElement(LibraryTools, props), createElement(LibraryDock, { compared: [], onClearComparison: noop, onCompare: noop, build: { count: 1, detail: 'Digitakt', href: '#digitakt/configuration' } }))))
    expect(container.querySelectorAll('a[href="#digitakt/configuration"]')).toHaveLength(2)
    for (const anchor of container.querySelectorAll('a')) { expect(anchor.textContent).toBe('Open configuration'); expect(anchor.getAttribute('aria-label')).toBeNull() }
    await act(() => { media.width = 1280; media.coarse = false; media.listeners.forEach(listener => listener()) })
    for (const anchor of container.querySelectorAll('a')) expect(anchor.textContent).toBe('Build firmware')
    expect(MOBILE_WORKSPACE).toContain('(hover: none) and (pointer: coarse)')
  })

  it('keeps the beta join words and its label with the open places on phones', async () => {
    const props = { family: 'all', families: [], onFamilyChange: noop, sort: 'updated', onSortChange: noop, comparisonCount: 0, onCompare: noop, buildHref: '#beta/join/public', buildText: 'Join beta 52/100', buildLabel: 'Join beta, 52 of 100 places taken, to load modules onto your Digitakt II', buildJoin: true }
    await act(() => root.render(createElement(LibraryTools, props)))
    const anchor = container.querySelector('a[href="#beta/join/public"]')!
    expect(anchor.textContent).toBe('Join beta 52/100')
    expect(anchor.getAttribute('aria-label')).toBe('Join beta, 52 of 100 places taken, to load modules onto your Digitakt II')
    await act(() => root.render(createElement(LibraryTools, { ...props, buildHref: null, buildText: 'Beta full', buildLabel: 'Beta full: no beta places are open right now.' })))
    const full = container.querySelector('.discovery-actions a')!
    expect(full.textContent).toBe('Beta full')
    expect(full.getAttribute('aria-disabled')).toBe('true')
    expect(full.getAttribute('title')).toBe('Beta full: no beta places are open right now.')
  })

  it('offers Join beta with the places taken in the phone dock, and Beta full disabled', async () => {
    const join = { text: 'Join beta 40/140', label: 'Join beta, 40 of 140 places taken, to load modules onto your Digitakt II' }
    const dock = (href: string | null, text = join.text) => act(() => root.render(createElement(LibraryDock, { compared: [], onClearComparison: noop, onCompare: noop, build: { count: 0, detail: 'Digitakt II beta', href, join: { ...join, text } } })))
    await dock('#beta/join/public')
    const anchor = container.querySelector('.library-dock a')!
    expect(anchor.textContent).toBe('Join beta 40/140')
    expect(anchor.getAttribute('href')).toBe('#beta/join/public')
    expect(anchor.getAttribute('aria-label')).toBe(join.label)
    await dock(null, 'Beta full')
    expect(container.querySelector('.library-dock a')?.hasAttribute('href')).toBe(false)
    expect(container.querySelector('.library-dock a')?.getAttribute('aria-disabled')).toBe('true')
  })

  it('shows library selection details only in desktop layouts', async () => {
    const database = await openDeviceDatabase()
    await deviceStore(database).saveConfiguration(newConfiguration('Live set', ['everb']), { makeActive: true })
    database.close()
    window.location.hash = 'library'
    await act(async () => root.render(createElement(App)))
    await vi.waitFor(() => expect(container.querySelector('.library-dock a')?.textContent).toBe('Open configuration'))

    const details = () => container.querySelector('.library-selection, .selection-widget')
    const resize = (width: number, coarse: boolean) => act(() => {
      media.width = width
      media.coarse = coarse
      media.listeners.forEach(listener => listener())
    })
    expect(details()).toBeNull()
    await resize(800, true)
    expect(container.querySelector('#navigation-drawer')).not.toBeNull()
    expect(details()).toBeNull()
    await resize(1280, true)
    expect(details()).toBeNull()
    await resize(1280, false)
    expect(details()?.matches('.selection-widget')).toBe(true)
    await resize(800, false)
    expect(details()?.querySelector('summary')?.textContent).toBe('Selection details')
  })
})

describe('the MS-70CDR pedal page without the beta', () => {
  it('names the pedal and links to its library on phones', async () => {
    window.location.hash = 'zoom-ms-70cdr/pedal/set'
    await act(async () => root.render(createElement(App)))
    await vi.waitFor(() => expect(container.querySelector('main h1')?.textContent).toBe('Your MS-70CDR'))
    expect(container.querySelector('main a')?.getAttribute('href')).toBe('#zoom-ms-70cdr')
    noFirmware()
  })

  it('offers to install the base', async () => {
    media.width = 1280
    media.coarse = false
    window.location.hash = 'zoom-ms-70cdr/pedal/setup'
    await act(async () => root.render(createElement(App)))
    await vi.waitFor(() => expect(button('Install the base')).toBeDefined(), { timeout: 4_000 })
  })
})
