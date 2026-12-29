// @vitest-environment jsdom
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LinkState, OctatrackLink } from '../engine/elekloader/octatrack-link'
import type { Dt2Link, Dt2Reading } from '../engine/elektron/dt2-unit-link'
import { DT2_PACKAGES } from '../engine/elektron/dt2-module-set'
import { newConfiguration } from '../config/workspace'
import { DEVICES_BY_ID } from '../devices/registry'
import { Dt2Hub, Dt2SidebarItem, type Dt2HubView } from './Dt2Hub'
import { InstrumentItem } from './InstrumentItem'
import { OctatrackSidebarStatus } from './OctatrackStatus'

const logs = vi.hoisted(() => ({ wanted: false, sent: [] as unknown[][] }))
vi.mock('../community/octatrack-diagnostics', () => ({ deviceLogWanted: () => logs.wanted, reportDeviceLog: async (...args: unknown[]) => { logs.sent.push(args) } }))

let root: Root, container: HTMLDivElement
const row = (id: string) => DT2_PACKAGES.find(item => item.id === id)!
const kept = (id: string, on = true, sha = row(id).sha256.slice(0, 32)) => ({ id: row(id).module, on, live: on, sha })
const text = () => container.textContent ?? ''
const fake = (state: LinkState, set = [kept('track-names'), kept('chord-arp', true, '00'.repeat(16))]) => ({
  getState: () => state, subscribe: () => () => {}, start: () => () => {}, connect: vi.fn(async () => {}), retry: vi.fn(async () => {}),
  kept: () => set, loadHistory: () => [{ at: Date.now(), load: { windowPercent: 41.5, windowPeakPercent: 50, peakPercent: 52.2, windows: 12 } }],
  reading: () => ({ set, modules: { free: 651584, largest: 651584, refusal: 'none', active: 2, modules: [] }, load: { windowPercent: 41.5, windowPeakPercent: 50, peakPercent: 52.2, windows: 12 } }) as unknown as Dt2Reading,
}) as unknown as Dt2Link
const ready = (base = 'digitakt-ii@' + DT2_BASE_VERSION, canSubmit = true): LinkState => ({ status: 'ready', identity: { canSubmit, base, model: 'Digitakt II' } })
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const live = { ...newConfiguration('Live'), moduleIds: ['track-names', 'chord-arp'], device: 'digitakt-ii' }
const render = (link: Dt2Link, view: Dt2HubView = 'status', handlers = { onSync: vi.fn(), onInstall: vi.fn() }) => act(() => root.render(createElement(Dt2Hub,
  { view, link, sets: [live], selectedId: live.id, header: null, grid: null, onSelect() {}, onNew() {}, onSetAction() {}, ...handlers })))

describe('your Digitakt II', () => {
  it('opens updates from Status without selecting a website set', async () => {
    const onSync = vi.fn()
    await act(() => root.render(createElement(Dt2Hub, { view: 'status', link: fake(ready()), sets: [],
      header: null, grid: null, onSelect() {}, onNew() {}, onSetAction() {}, onInstall() {}, onSync })))
    const button = [...container.querySelectorAll('button')].find(item => item.textContent === '1 module update')
    await act(() => button!.click())
    expect(onSync.mock.calls).toEqual([[]])
  })
  it('sends the base’s own log for a member who shares diagnostics, and reads nothing for it otherwise', async () => {
    const log = { loads: [], incidents: [] }, set = { crc: 0x1234, bytes: 75186 }
    const link = Object.assign(fake(ready()), { readLog: vi.fn(async () => ({ bytes: new Uint8Array(4), log })), reading: () => ({ identity: { set } }) as unknown as Dt2Reading })
    logs.wanted = false; logs.sent = []
    await render(link)
    expect(link.readLog).not.toHaveBeenCalled()
    await act(() => root.unmount()); root = createRoot(container)
    logs.wanted = true
    await render(link)
    await vi.waitFor(() => expect(logs.sent).toEqual([['digitakt-ii', log, set]]))
    logs.wanted = false
  })
  it('asks to connect while nothing is connected', async () => {
    await render(fake({ status: 'idle' }))
    expect(text()).toContain('Not connected')
    expect([...container.querySelectorAll('button')].some(b => b.textContent === 'Connect')).toBe(true)
  })
  it('shows the base, the load and what it keeps, with an update', async () => {
    await render(fake(ready()))
    expect(text()).toContain('Connected · 2 modules on it · same as Live')
    expect(text()).toContain('Modwerk base ' + DT2_BASE_VERSION)
    expect(text()).toContain('41.5%')
    expect(text()).toContain('Track Names')
    expect(text()).toContain('update available')
    expect(text()).toContain('1 module update')
    expect(text()).toContain('On your Digitakt II')
  })
  it('leaves layout unknown and hides previously read modules while awaiting a fresh Status reading', async () => {
    await render(fake({ ...ready(), dt2Diagnostic: {
      machine: 'digitakt-ii', linkVersion: 1,
      build: { version: DT2_BASE_VERSION, layoutDigest: null, bootSet: null }, loaderBaseDigest: null, session: null,
      activeSet: { modules: [{ id: kept('track-names').id, keptPackageShaPrefix: null }], digest: null },
      writeCapability: { uploadController: null, remoteArmed: null },
    } }))
    expect(text()).toContain('Layout unknown · 1 active')
    expect(text()).toContain('Track Names')
    await render(fake({ ...ready(), dt2Diagnostic: null }))
    expect(text()).toContain('Modwerk base unknown')
    expect(text()).toContain('Waiting for a fresh module reading.')
    expect(container.querySelector('[aria-labelledby="dt2-modules-cell"]')?.textContent).not.toContain('Track Names')
  })
  it('asks an older base to update before a sync', async () => {
    const handlers = { onSync: vi.fn(), onInstall: vi.fn() }
    await render(fake(ready('digitakt-ii@0.1', false)), 'set', handlers)
    expect(text()).toContain('Update the base to sync this set.')
    await act(() => { [...container.querySelectorAll('button')].find(b => b.textContent === 'Update the base' && b.closest('.hub-view-set'))!.click() })
    expect(handlers.onInstall).toHaveBeenCalled()
  })
  it('syncs the open set', async () => {
    const handlers = { onSync: vi.fn(), onInstall: vi.fn() }
    await render(fake(ready()), 'set', handlers)
    expect(text()).toContain('Updates 1')
    await act(() => { [...container.querySelectorAll('button')].find(b => b.textContent === 'Sync to Digitakt II')!.click() })
    expect(handlers.onSync).toHaveBeenCalledWith(live.id)
  })
  it('stands in the sidebar as the Octatrack does, leading to its set page', async () => {
    await act(() => root.render(createElement(Dt2SidebarItem, { link: fake(ready()), set: live, current: false, onInstall() {} })))
    const card = container.querySelector<HTMLAnchorElement>('a.instrument-item')!
    expect(card.getAttribute('href')).toBe('#digitakt-ii/set')
    expect(card.textContent).toContain('2 modules on it')
    expect(card.textContent).toContain('On your Digitakt II')
    expect(card.querySelector('.instrument-editing em')?.textContent).toBe('Editing · 1 update')
    expect(card.getAttribute('aria-label')).toContain('1 update')
    expect(container.querySelector('.instrument-action')).toBeNull()
    await act(() => root.render(createElement(Dt2SidebarItem, { link: fake(ready()), set: { ...live, moduleIds: ['track-names'] }, current: false, onInstall() {} })))
    expect(container.querySelector('.instrument-updates')).toBeNull()
  })
})

describe('the Digitakt II sidebar card beside the Octatrack’s', () => {
  // What a card looks like, text and picture aside: each part's tag and classes, in order; the step counts by its classes.
  const shape = () => [...container.querySelectorAll('.instrument-item, .instrument-item *, .instrument-action')]
    .filter(element => !element.closest('.instrument-picture') || element.matches('.instrument-picture, .instrument-dot'))
    .map(element => (element.matches('.instrument-action') ? 'step' : element.tagName.toLowerCase()) + '.' + [...element.classList].join('.'))
  const words = () => [...container.querySelectorAll('.instrument-head small, .instrument-action')].map(element => element.textContent)
  const octatrack = { ...newConfiguration('My first configuration'), device: 'octatrack' }
  async function both(dt2: Dt2Link | null, set?: typeof live) {
    const otLink = fake({ status: 'idle' }) as unknown as OctatrackLink
    await act(() => root.render(createElement('div', null, createElement(InstrumentItem, { device: DEVICES_BY_ID.octatrack, set: octatrack, href: '#octatrack/set', link: otLink, current: false }),
      createElement(OctatrackSidebarStatus, { link: otLink, onInstall() {} }))))
    const ot = { shape: shape(), words: words() }
    await act(() => root.render(createElement(Dt2SidebarItem, { link: dt2, set, current: false, onInstall() {} })))
    return { ot, dt2: { shape: shape(), words: words() } }
  }
  it('has the Octatrack card’s parts and wording, also with no set yet', async () => {
    const withSet = await both(fake({ status: 'idle' }), { ...live, moduleIds: [] })
    expect(withSet.ot.shape).toEqual(expect.arrayContaining(['a.sidebar-device.instrument-item.is-unit', 'span.instrument-head', 'span.instrument-dot.is-off', 'span.instrument-editing', 'step.instrument-action']))
    expect(withSet.dt2.shape).toEqual(withSet.ot.shape)
    expect(withSet.ot.words).toEqual(['Not connected', 'Connect Octatrack'])
    expect(withSet.dt2.words).toEqual(['Not connected', 'Connect Digitakt II'])
    const empty = await both(fake({ status: 'idle' }))
    expect(empty.dt2.shape).toEqual(empty.ot.shape)
    expect(container.querySelector('.instrument-editing')?.textContent).toBe('EditingNo module set yet0 modules')
  })
  it('without beta access reads Not connected, leads to the gated page and asks for no MIDI', async () => {
    const requestMIDIAccess = vi.fn()
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: requestMIDIAccess })
    try {
      const { ot, dt2 } = await both(null, live)
      // The step is a link to the page rather than a button that connects; its classes are the Octatrack's.
      expect(dt2.shape).toEqual(ot.shape)
      expect(dt2.words).toEqual(['Not connected', 'Connect Digitakt II'])
      expect(container.querySelector('a.instrument-item')?.getAttribute('href')).toBe('#digitakt-ii/set')
      const step = container.querySelector<HTMLAnchorElement>('a.instrument-action')!
      expect(step.getAttribute('href')).toBe('#digitakt-ii/unit')
      expect(step.className).toBe('instrument-action')
      expect(container.querySelector('.instrument-dot')?.className).toBe('instrument-dot is-off')
      expect(container.querySelector('button')).toBeNull()
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
      expect(requestMIDIAccess).not.toHaveBeenCalled()
    } finally { delete (navigator as { requestMIDIAccess?: unknown }).requestMIDIAccess }
  })
  it('offers a Digitakt II on its original OS the first install as the Octatrack’s step, not as an update', async () => {
    const onInstall = vi.fn()
    await act(() => root.render(createElement(Dt2SidebarItem, { link: fake({ status: 'stock' }), set: live, current: false, onInstall })))
    const step = container.querySelector<HTMLButtonElement>('button.instrument-action')!
    expect(step.className).toBe('instrument-action')
    expect(step.textContent).toBe('Install the base')
    await act(() => step.click())
    expect(onInstall).toHaveBeenCalledOnce()
  })
})
