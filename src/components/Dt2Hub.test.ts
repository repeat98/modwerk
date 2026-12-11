// @vitest-environment jsdom
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LinkState } from '../engine/elekloader/octatrack-link'
import type { Dt2Link, Dt2Reading } from '../engine/elektron/dt2-unit-link'
import { DT2_PACKAGES } from '../engine/elektron/dt2-module-set'
import { newConfiguration } from '../config/workspace'
import { Dt2Hub, Dt2SidebarItem, type Dt2HubView } from './Dt2Hub'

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
  it('stands in the sidebar as the Octatrack does, leading to its page', async () => {
    await act(() => root.render(createElement(Dt2SidebarItem, { link: fake(ready()), set: live, current: false, onInstall() {} })))
    const card = container.querySelector<HTMLAnchorElement>('a.instrument-item')!
    expect(card.getAttribute('href')).toBe('#digitakt-ii/unit')
    expect(card.textContent).toContain('2 modules on it')
    expect(card.textContent).toContain('On your Digitakt II')
    expect(container.querySelector('a.instrument-action')?.getAttribute('href')).toBe('#digitakt-ii/set')
    expect(container.querySelector('a.instrument-action')?.textContent).toBe('Chord Arp update')
  })
})
