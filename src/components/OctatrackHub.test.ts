// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { recordSync } from '../config/octatrack-progress'
import { moduleSetReview, moduleUpdates } from '../engine/elekloader/module-set'
import type { LinkState, OctatrackLink } from '../engine/elekloader/octatrack-link'
import type { DiagnosticReading } from '../community/octatrack-diagnostics-contract'
import { OctatrackHub, type HubView } from './OctatrackHub'
import { OctatrackActivity, OctatrackLoadWidget, OctatrackSidebarStatus } from './OctatrackStatus'
import { recordLoad } from '../hooks/useOctatrackLoad'
import { publishedBinding as baseBinding } from '../engine/elekloader/published-octatrack.fixture'
import { MODULE_SKIP_HINT } from '../firmware-notices'
import { MODULES } from '../catalog/modules'
import { sha } from '../engine/elektron/bytes.ts'

vi.mock('./OctatrackDiagnostics', () => ({ OctatrackDiagnosticsSettings: () => null }))
vi.mock('../engine/elekloader/module-set', async original => ({ ...await original<typeof import('../engine/elekloader/module-set')>(), moduleSetReview: vi.fn(), moduleUpdates: vi.fn(() => []) }))
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); sessionStorage.clear(); localStorage.clear() })

const ready: LinkState = { status: 'ready', identity: { canSubmit: true, base: baseBinding.identity, model: 'OCTATRACK MKII' } }
const reading: DiagnosticReading = { state: 3, failed: 4, modules: 2, dsp: 1, intact: 2, ran: 1, cpu: 412, tracks1to4: 238, tracks5to8: 655, frameGap: 47900, saved: 7, savedCount: 2, live: 2, culprit: 0, refusal: 0 }
function unit(state: LinkState = ready) {
  return { getState: () => state, subscribe: () => () => {}, start: () => () => {}, installModules: vi.fn(), health: vi.fn(async () => reading), liveLoad: vi.fn(async () => undefined), savedBackup: vi.fn(async () => undefined), test: vi.fn(async () => 'the Octatrack couldn’t start it; stop playback and try again') } as unknown as OctatrackLink & { health: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> }
}
const callbacks = () => ({ onSelect: vi.fn(), onSync: vi.fn(), onInstall: vi.fn(), onNew: vi.fn(), onImport: vi.fn(), onSetAction: vi.fn(), onFill: vi.fn(), onSaveUnit: vi.fn(), onReport: vi.fn() })
let container: HTMLDivElement, root: ReturnType<typeof createRoot>
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove() })
const open = () => container.querySelector<HTMLElement>('.hub-view:not([hidden])')!
const button = (text: string) => [...open().querySelectorAll('button')].find(element => element.textContent === text)!

describe('the Octatrack page', () => {
  it('lists the unit’s pages and the sets, and only the guided sync sends anything', async () => {
    const first = newConfiguration('Live', ['miniverb']), second = newConfiguration('Studio', ['synth'])
    const link = unit(), props = callbacks(), inventory = { moduleIds: ['miniverb'], removedStockFx: [] }
    vi.mocked(moduleSetReview).mockReturnValue({ changes: { add: ['synth'], remove: ['miniverb'], stockOff: [], stockOn: [] }, updates: [], needsSync: true, problem: undefined })
    const render = (view: HubView, selectedId = first.id) => act(() => root.render(createElement(OctatrackHub, { ...props, view, link, inventory, sets: [first, second], selectedId, header: null, grid: createElement('p', null, 'Module grid'), card: null })))
    await render('status')
    expect([...container.querySelectorAll('.hub-nav-item')].map(item => item.textContent)).toEqual(['Status', 'Backups', 'Setup', 'Screen', 'Diagnostics'])
    expect(container.querySelector('.hub-nav-item[aria-current="page"]')?.textContent).toBe('Status')
    expect(container.querySelectorAll('.hub-view:not([hidden])')).toHaveLength(1)
    expect(container.querySelector('.hub-set.is-selected em')?.textContent).toBe('On your Octatrack')
    // The compact picker opens a set; the list's rows do the same.
    const picker = container.querySelector<HTMLSelectElement>('.hub-set-picker')!
    await act(() => { picker.value = 'set:' + second.id; picker.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(props.onSelect).toHaveBeenCalledWith(second.id)
    await render('set', second.id)
    expect(container.querySelector('.hub-hero h2')?.textContent).toBe('Octatrack MKII')
    expect(container.querySelector('.hub-nav-item[aria-current="page"]')).toBeNull()
    expect(container.querySelector('.hub-set-open[aria-current="page"] strong')?.textContent).toBe('Studio')
    expect(open().querySelector('h2')?.textContent).toBe('Studio')
    expect(open().querySelector('.hub-sync')?.textContent).toContain('Adds 1 · Removes 1')
    expect(vi.mocked(moduleSetReview)).toHaveBeenLastCalledWith(second, inventory, undefined, ready.identity?.base)
    expect(props.onSync).not.toHaveBeenCalled(); expect(link.installModules).not.toHaveBeenCalled()
    await act(() => button('Sync to Octatrack').click())
    expect(props.onSync).toHaveBeenCalledExactlyOnceWith(second.id); expect(link.installModules).not.toHaveBeenCalled()
  })

  it('asks a unit on an older base to install the current one before anything syncs', async () => {
    const set = newConfiguration('Live', ['miniverb']), props = callbacks(), inventory = { moduleIds: [], removedStockFx: [] }
    const link = unit({ status: 'ready', identity: { canSubmit: true, base: 'a'.repeat(64), model: 'OCTATRACK MKII' } })
    vi.mocked(moduleSetReview).mockReturnValue({ changes: { add: ['miniverb'], remove: [], stockOff: [], stockOn: [] }, updates: [], needsSync: true, problem: undefined })
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'set', link, inventory, sets: [set], selectedId: set.id, header: null, grid: null, card: null })))
    expect(open().querySelector('.hub-sync')?.textContent).toContain('Update to the latest Modwerk base')
    await act(() => button('Install latest base').click())
    expect(props.onInstall).toHaveBeenCalledOnce(); expect(link.installModules).not.toHaveBeenCalled()
  })
  it('acts on one set from its row menu and starts an empty set from what is on the unit', async () => {
    const live = newConfiguration('Live', ['miniverb']), empty = newConfiguration('Empty', [])
    const props = callbacks(), inventory = { moduleIds: ['miniverb', 'synth'], removedStockFx: [] }
    vi.mocked(moduleSetReview).mockReturnValue({ changes: { add: [], remove: ['miniverb', 'synth'], stockOff: [], stockOn: [] }, updates: [], needsSync: true, problem: undefined })
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'set', link: unit(), inventory, sets: [live, empty], selectedId: empty.id, header: null, grid: null, card: null })))
    const row = [...container.querySelectorAll('.hub-set')].find(item => item.textContent?.includes('Live'))!
    await act(() => row.querySelector<HTMLButtonElement>('.hub-set-menu .icon-button')!.click())
    expect(row.querySelector('[role="group"]')?.textContent).toBe('RenameDuplicateExport JSONShare in forumDelete')
    await act(() => [...row.querySelectorAll('button')].find(item => item.textContent === 'Export JSON')!.click())
    expect(props.onSetAction).toHaveBeenCalledExactlyOnceWith(live.id, 'export')
    expect(open().querySelector('.hub-fill')?.textContent).toContain('remove the 2 modules on your Octatrack')
    await act(() => button('Start from what’s on it').click())
    expect(props.onFill).toHaveBeenCalledWith(['miniverb', 'synth'])
    await act(() => [...container.querySelectorAll<HTMLButtonElement>('.hub-nav-foot button')].find(item => item.textContent === 'New module set')!.click())
    expect(props.onNew).toHaveBeenCalledOnce()
  })

  it('opens Screen without polling and requires a base that advertises LCD capture', async () => {
    const read = vi.fn()
    const show = (features: number) => {
      const link = Object.assign(unit({ ...ready, identity: { ...ready.identity!, capabilities: { abi: 10, features, maxSites: 24, maxCopies: 8 } } }), { screen: read })
      return act(() => root.render(createElement(OctatrackHub, { ...callbacks(), view: 'screen', link, sets: [], header: null, grid: null, card: null })))
    }
    await show(0)
    expect(open().querySelector('h2')?.textContent).toBe('Screen')
    expect(button('Start preview')).toBeUndefined()
    expect(open().textContent).toContain('needs a Modwerk base with screen capture')
    expect(open().querySelector('.hub-screen-empty a')?.getAttribute('href')).toBe('#octatrack/setup')
    await show(8192)
    expect(button('Start preview').disabled).toBe(false)
    expect(open().querySelector('canvas')).toBeNull() // The LCD canvas is made on Start preview.
    expect(read).not.toHaveBeenCalled()
  })

  it('offers the USB connection in Screen and explains what to do in a browser without it', async () => {
    const props = callbacks(), connect = vi.fn()
    const render = (link: OctatrackLink | null) => act(() => root.render(createElement(OctatrackHub, {
      ...props, view: 'screen', link, sets: [], header: null, grid: null, card: null,
    })))
    await render(Object.assign(unit({ status: 'idle' }), { connect }))
    expect(open().querySelector('h3')?.textContent).toBe('Connect your Octatrack')
    expect(open().querySelector('select')).toBeNull()
    expect(container.querySelector('.hub-hero button')).toBeNull()
    await act(() => button('Connect').click())
    expect(connect).toHaveBeenCalledOnce()

    await render(null)
    expect(open().querySelector('h3')?.textContent).toBe('Screen preview needs USB')
    expect(open().textContent).toContain('Chrome, Edge or another Chromium browser on a computer')
    expect(open().querySelector('button')).toBeNull()
  })

  it('refreshes a pending card write before showing Saved and checked', async () => {
    const link = unit()
    link.health.mockResolvedValueOnce({ ...reading, card: 'pending' }).mockResolvedValueOnce({ ...reading, card: 'saved' })
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      await act(() => root.render(createElement(OctatrackHub, { ...callbacks(), view: 'status', link, sets: [], selectedId: '', header: null, grid: null, card: null })))
      expect(open().textContent).toContain('Waiting to save')
      expect(open().textContent).not.toContain('Saved and checked')
      await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
      expect(open().textContent).toContain('Saved and checked')
      await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
      expect(link.health).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })

  it('shows the unit’s status from its own records and this browser’s syncs', async () => {
    const set = newConfiguration('Live', ['miniverb', 'synth']), link = unit(), props = callbacks()
    // The app records the load on every page; Status shows what it recorded.
    const stop = recordLoad(link as unknown as OctatrackLink); await act(async () => {})
    recordSync({ name: 'Live', modules: 2, outcome: 'failed', message: 'The stress test failed.' }, '2026-10-13T10:00:00.000Z')
    recordSync({ name: 'Live', modules: 2, outcome: 'kept' }, '2026-10-13T11:00:00.000Z')
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'status', link, inventory: { moduleIds: ['miniverb', 'synth'], removedStockFx: [] }, sets: [set], selectedId: set.id, header: null, grid: null, card: null })))
    expect(link.health).toHaveBeenCalledOnce()
    // The hero stays above every page; Status is one panel of cells.
    expect(container.querySelector('.hub-hero [role="status"]')?.textContent).toBe('Connected · 2 modules on it · same as Live')
    const status = open().textContent!
    expect(status).toContain('Saved and checked · 2 modules')
    expect(status).toContain('Failed: the Octatrack’s DSP stopped')
    expect([...open().querySelectorAll('.hub-peaks dd')].map(item => item.textContent)).toEqual(['41%', '24%', '66%'])
    expect(status).toContain('Live load needs a newer Modwerk base')
    stop()
    // A self-test can be started from here; when the base won’t start it, Status says why.
    await act(async () => button('Run self-test').click())
    expect(link.test).toHaveBeenCalledOnce(); expect(open().textContent).toContain('The Octatrack couldn’t start it; stop playback and try again.')
    expect([...open().querySelectorAll('.hub-console > *')].map(cell => cell.className.split(' ').pop())).toEqual(['hub-cell-cpu', 'hub-cell-dsp1', 'hub-cell-dsp2', 'hub-cell-chart', 'hub-cell-health', 'hub-cell-unit', 'hub-cell-history'])
    expect([...open().querySelectorAll('.hub-history li strong')].map(item => item.textContent)).toEqual(['Live', 'Live'])
    await act(() => button('Report a problem').click())
    expect(props.onReport).toHaveBeenCalledWith(set.id)
    expect(link.installModules).not.toHaveBeenCalled()
  })

  it('says when not every saved module came back at startup', async () => {
    const set = newConfiguration('Live', ['miniverb', 'synth']), link = unit(), props = callbacks()
    link.health.mockResolvedValue({ ...reading, saved: 6, savedCount: 1 })
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'status', link, inventory: { moduleIds: ['miniverb'], removedStockFx: [] }, sets: [set], selectedId: set.id, header: null, grid: null, card: null })))
    expect(open().textContent).toContain('Not all loaded at startup · 1 module running. Sync your modules to put the rest back.')
  })
  it('names each module the start left out and why, from a base that reports it, and keeps the plain line without it', async () => {
    const set = newConfiguration('Live', ['miniverb', 'synth']), props = callbacks(), known = MODULES[0]
    const render = (link: OctatrackLink) => act(() => root.render(createElement(OctatrackHub, { ...props, view: 'status', link, inventory: { moduleIds: [], removedStockFx: [] }, sets: [set], selectedId: set.id, header: null, grid: null, card: null })))
    const link = Object.assign(unit(), { restoreOutcomes: vi.fn(async () => ({ result: 10, count: 3, modules: [
      { module: sha(new TextEncoder().encode(known.id)).slice(0, 8), name: 'IGNORED', loaded: false, refusal: 0x100, check: 0, bytes: 9000, largestFree: 0 },
      { module: '0000abcd', name: 'Tape Echo', loaded: false, refusal: 2, check: 1, bytes: 40960, largestFree: 8192 },
      { module: '00001234', name: 'Euclid', loaded: true, refusal: 0, check: 0, bytes: 1000, largestFree: 0 }] })) })
    link.health.mockResolvedValue({ ...reading, saved: 10, savedCount: 3, live: 1 })
    await render(link)
    expect(link.restoreOutcomes).toHaveBeenCalledOnce()
    expect(open().textContent).toContain('Not all loaded at startup · 1 of 3 modules running. Sync your modules to put the rest back.')
    expect([...open().querySelectorAll('.hub-left-out li')].map(item => item.textContent)).toEqual([
      known.name + ' The last start crashed or froze while loading it, so it was left out. A sync tries it again.',
      'Tape Echo It needs 40 KB of module memory; the largest free block was 8 KB. Remove a module, then sync.'])
    // A base from before the request stalls it: the plain line, as before.
    const older = Object.assign(unit(), { restoreOutcomes: vi.fn(async () => undefined) })
    older.health.mockResolvedValue({ ...reading, saved: 6, savedCount: 1, live: 1 })
    await render(older)
    expect(open().textContent).toContain('Not all loaded at startup · 1 module running. Sync your modules to put the rest back.')
    expect(open().querySelector('.hub-left-out')).toBeNull()
  })

  it('keeps local samples while other pages open, and pauses their preview', async () => {
    const createURL = vi.fn(() => 'blob:hub-sample'), revokeURL = vi.fn(), pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.stubGlobal('URL', class extends URL { static createObjectURL = createURL; static revokeObjectURL = revokeURL })
    vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Local sample selection must not use the API') }))
    const config = newConfiguration('Live', ['miniverb']), link = unit(), props = callbacks()
    vi.mocked(moduleSetReview).mockReturnValue({ changes: { add: ['miniverb'], remove: [], stockOff: [], stockOn: [] }, updates: [], needsSync: true, problem: undefined })
    const render = (view: HubView) => act(() => root.render(createElement(OctatrackHub, { ...props, view, link, inventory: { moduleIds: [], removedStockFx: [] }, sets: [config], selectedId: config.id, header: null, grid: null, card: null })))
    await render('samples')
    const input = container.querySelector<HTMLInputElement>('input[aria-label="Choose sample files"]')!
    Object.defineProperty(input, 'files', { value: [new File(['local'], 'kick.wav', { type: 'audio/wav' })], configurable: true })
    await act(() => input.dispatchEvent(new Event('change', { bubbles: true })))
    await act(() => container.querySelector<HTMLButtonElement>('.samples-tree button')!.click())
    expect(createURL).toHaveBeenCalledTimes(1); expect(container.querySelector('audio')?.autoplay).toBe(false)
    pause.mockClear()
    await render('set')
    expect(container.querySelector<HTMLElement>('.hub-view-samples')!.hidden).toBe(true); expect(pause).toHaveBeenCalledTimes(1)
    await render('samples')
    expect(open().textContent).toContain('kick.wav'); expect(createURL).toHaveBeenCalledTimes(1); expect(revokeURL).not.toHaveBeenCalled()
    expect(props.onSync).not.toHaveBeenCalled(); expect(link.installModules).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled()
  })

  it('opens Samples and Setup without USB support or a module set', async () => {
    const props = callbacks()
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'samples', link: null, sets: [], header: null, grid: null, card: createElement('p', null, 'Card route') })))
    expect(open().textContent).toContain('No USB connection is needed')
    expect(open().querySelector<HTMLButtonElement>('.samples-actions button')?.disabled).toBe(false)
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'setup', link: null, sets: [], header: null, grid: null, card: createElement('p', null, 'Card route') })))
    expect(open().textContent).toContain('This browser can’t use USB'); expect(open().textContent).toContain('Card route')
    expect(open().textContent).not.toContain('Can’t connect?')
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'set', link: null, sets: [], header: null, grid: null, card: null })))
    await act(() => button('New module set').click())
    expect(props.onNew).toHaveBeenCalledOnce(); expect(props.onSync).not.toHaveBeenCalled(); expect(props.onInstall).not.toHaveBeenCalled()
  })
})
describe('link results outside the sync dialog', () => {
  it('shows why the unit could not be opened in the hero, with a way to try again', async () => {
    const link = unit({ status: 'idle', notice: { tone: 'error', text: 'Chrome couldn’t open the Octatrack. Unplug it, plug it back in and try again.' } })
    await act(() => root.render(createElement(OctatrackHub, { ...callbacks(), view: 'status', link, sets: [], header: null, grid: null, card: null })))
    expect(container.querySelector('.hub-hero [role=status]')?.textContent).toContain('Chrome couldn’t open the Octatrack')
    expect([...container.querySelectorAll('.hub-hero button')].map(item => item.textContent)).toEqual(['Connect'])
  })
  it('gives Linux and Windows their own connection steps in Setup', async () => {
    await act(() => root.render(createElement(OctatrackHub, { ...callbacks(), view: 'setup', link: unit({ status: 'idle' }), sets: [], header: null, grid: null, card: null })))
    expect(open().textContent).toContain('Can’t connect?')
    expect(open().querySelector('.hub-code')?.textContent).toContain('ATTR{idVendor}=="1935", TAG+="uaccess"')
    expect(open().textContent).toContain('only once it runs the Modwerk base')
  })
  it('does not repeat a result the sync dialog already showed, and still shows one that arrives on this page', async () => {
    let state: LinkState = { ...ready, notice: { tone: 'success', text: 'Synced. Live stays on your Octatrack, also after a restart.' } }
    const listeners = new Set<() => void>(), link = { ...unit(), getState: () => state, subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } } }
    await act(() => root.render(createElement(OctatrackActivity, { link: link as unknown as OctatrackLink })))
    expect(container.querySelector('.octatrack-activity')).toBeNull()
    await act(() => { state = { ...ready, status: 'finishing', module: 'Studio' }; listeners.forEach(listener => listener()) })
    await act(() => { state = { ...ready, notice: { tone: 'success', text: 'Synced. Studio stays on your Octatrack, also after a restart.' } }; listeners.forEach(listener => listener()) })
    expect(container.querySelector('.octatrack-activity')?.textContent).toContain('Synced. Studio stays')
  })
})

describe('the way to the base install guide', () => {
  it('stays in Setup: the first install from the card, later updates over USB, and the guide again before a unit connects', async () => {
    const props = callbacks()
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'setup', link: unit({ status: 'stock' }), sets: [], header: null, grid: null, card: null })))
    expect(open().textContent).toContain('Install the base once from the card to sync module sets over USB. Later base updates go over USB.')
    if (MODULE_SKIP_HINT) expect(open().textContent).toContain(MODULE_SKIP_HINT)
    // FUNC held from power-on opens Elektron's Startup Menu: Setup names FUNC only in the skip hint, for the MKI, and
    // only once the startup animation has begun.
    expect(open().textContent!.replace(MODULE_SKIP_HINT || '\u0000', '')).not.toContain('FUNC')
    if (MODULE_SKIP_HINT.includes('FUNC')) expect(MODULE_SKIP_HINT).toContain('on an MKI: press and hold FUNC as soon as the startup animation begins')
    await act(() => button('Install the base').click())
    expect(props.onInstall).toHaveBeenCalledOnce()
    await act(() => root.render(createElement(OctatrackHub, { ...props, view: 'setup', link: unit({ status: 'idle' }), sets: [], header: null, grid: null, card: null })))
    expect(open().textContent).toContain('Installing the base for the first time? The guide takes you through it.')
    await act(() => button('Open the install guide').click())
    expect(props.onInstall).toHaveBeenCalledTimes(2)
  })
  it('points only a browser without USB at the card file to load a set', async () => {
    const set = newConfiguration('Live', ['miniverb'])
    await act(() => root.render(createElement(OctatrackHub, { ...callbacks(), view: 'set', link: unit({ status: 'idle' }), sets: [set], selectedId: set.id, header: null, grid: null, card: null })))
    expect(open().querySelector('.hub-sync')?.textContent).toBe('Connect to sync.')
    expect(open().querySelector<HTMLButtonElement>('.hub-editor-actions .button')?.disabled).toBe(true)
    await act(() => root.render(createElement(OctatrackHub, { ...callbacks(), view: 'set', link: null, sets: [set], selectedId: set.id, header: null, grid: null, card: null })))
    expect(open().querySelector('.hub-sync')).toBeNull()
    expect(container.querySelector('.hub-hero button')?.textContent).toBe('Load from the card')
  })
})

describe('the sidebar Octatrack step', () => {
  it('asks a unit on an older base to update, and says nothing on the current one', async () => {
    const onInstall = vi.fn(), render = (state: LinkState) => act(() => root.render(createElement(OctatrackSidebarStatus, { link: unit(state), onInstall })))
    await render({ ...ready, identity: { ...ready.identity!, base: 'a'.repeat(64) } })
    const step = container.querySelector<HTMLButtonElement>('.instrument-action.is-update')!
    expect(step.textContent).toBe('Update the base')
    await act(() => step.click())
    expect(onInstall).toHaveBeenCalledOnce()
    await render(ready)
    expect(container.querySelector('.instrument-action')).toBeNull()
  })
  it('names the module updates beside any step, from what the unit last showed', async () => {
    vi.mocked(moduleUpdates).mockReturnValue(['synth', 'vector'])
    await act(() => root.render(createElement(OctatrackSidebarStatus, { link: unit({ status: 'busy' }), onInstall: vi.fn() })))
    expect([...container.querySelectorAll('.instrument-action')].map(item => item.textContent)).toEqual(['Try connecting again', '2 module updates'])
    expect(container.querySelector('a.instrument-action')?.getAttribute('href')).toBe('#octatrack/set')
    vi.mocked(moduleUpdates).mockReturnValue(['synth'])
    await act(() => root.render(createElement(OctatrackSidebarStatus, { link: unit(ready), onInstall: vi.fn(), inventory: { moduleIds: ['synth'], removedStockFx: [] } })))
    expect(vi.mocked(moduleUpdates)).toHaveBeenLastCalledWith({ moduleIds: ['synth'], removedStockFx: [] })
    expect(container.querySelector('a.instrument-action')?.textContent).toBe('FM Synth update')
  })
})

describe('the load widget', () => {
  const widget = () => container.querySelector<HTMLAnchorElement>('.load-widget')
  it('shows the recorded load in the status bar, marks CPU near its limit and opens Status', async () => {
    const reading = { ticks: 1, frames: 1, cpu: 873, tracks1to4: 331, tracks5to8: null, peak1to4: 400, peak5to8: null }
    const link = { ...unit(), liveLoad: vi.fn(async () => reading) } as unknown as OctatrackLink
    const stop = recordLoad(link); await act(async () => {})
    await act(() => root.render(createElement(OctatrackLoadWidget, { link })))
    expect(widget()?.getAttribute('href')).toBe('#octatrack')
    expect([...widget()!.querySelectorAll('strong')].map(item => item.textContent)).toEqual(['87%', '33%', '—'])
    expect(widget()?.getAttribute('aria-label')).toBe('Octatrack load: CPU 87.3%, DSP tracks 1–4 33.1%, DSP tracks 5–8 —. Open Status.')
    expect(widget()?.classList.contains('is-near')).toBe(true)
    stop()
  })
  it('stays away without live load and while a sync has the unit', async () => {
    const old = unit(), stop = recordLoad(old); await act(async () => {})
    await act(() => root.render(createElement(OctatrackLoadWidget, { link: old })))
    expect(widget()).toBeNull()
    stop()
    await act(() => root.render(createElement(OctatrackLoadWidget, { link: unit({ ...ready, status: 'sending', progress: .4 }) })))
    expect(widget()).toBeNull()
  })
})
