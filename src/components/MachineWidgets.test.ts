// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { DEVICES_BY_ID } from '../devices/registry'
import { DIGI_DEVICES, DIGI_MODS } from '../devices/digi-mods'
import { ZOOM_EFFECTS } from '../devices/zoom-effects'
import { machineSetHref } from '../devices/set-href'
import { deviceStore, openDeviceDatabase } from '../storage/device'
import { LibrarySelection } from './LibrarySelection'
import { LoadWidget } from './LoadWidget'
import { Dt2LoadWidget } from './Dt2Hub'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { DT2_DSP_BLOCK_CYCLES } from '../engine/elektron/mc-link'
import { ZoomLoadWidget } from './ZoomLoad'
import type { ZoomLink } from '../engine/zoom/zoom-link'
import { ElektronLoadWidget } from './ModelCyclesUnit'
import { u32 } from '../engine/elektron/link-wire'
import type { MidiIn, MidiOut } from '../engine/elektron/os-upgrade-midi'

let container: HTMLDivElement, root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const values = () => [...container.querySelectorAll('.load-widget strong')].map(node => node.textContent)
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

it('opens each set separately and counts pedal effects without assuming the available storage', async () => {
  const pedal = ZOOM_EFFECTS[0]
  const sets = [
    newConfiguration('Live', ['everb']),
    ...DIGI_DEVICES.map(id => newConfiguration('Live', [DIGI_MODS.find(mod => mod.device === id)!.id], false, undefined, id)),
    newConfiguration('Pedal', [pedal.id], false, undefined, pedal.machine),
  ]
  for (const set of sets) {
    await act(() => root.render(createElement(LibrarySelection, { sets: [set], betaAccess: false })))
    const link = container.querySelector<HTMLAnchorElement>('.set-widget a')
    expect(link?.hash).toBe(machineSetHref(set.device ?? 'octatrack'))
    expect(link?.textContent).toContain(set === sets[0] ? '1/48 modules' : set.device === pedal.machine ? '1 effect' : '% memory')
  }
  expect(container.querySelector('a')?.hash).toBe('#zoom-ms-70cdr/pedal/set')
})

it('keeps Status available while folded and reveals warnings even if folded', async () => {
  const render = (near = false) => act(() => root.render(createElement(LoadWidget, {
    name: 'Octatrack', href: '#octatrack', items: [{ title: 'CPU', value: near ? 850 : 500, warning: near ? 'near' : undefined }],
  })))
  await render()
  expect(container.querySelectorAll('.is-lit')).toHaveLength(10)
  await act(() => container.querySelector('button')!.click())
  expect(values()).toEqual([])
  expect(container.querySelector('a')?.hash).toBe('#octatrack')
  await render(true)
  expect(values()).toEqual(['85%'])
  expect(container.textContent).toContain('CPU limit reached')
})

it('uses the Digitakt II history, suppressing partial averages and expiring frozen readings', async () => {
  vi.useFakeTimers()
  const ready = { status: 'ready', identity: {} }
  const point = { at: Date.now(), load: { windowPercent: 31, dsp: { measured: 700, windowCycles: 250000, windowPeakCycles: DT2_DSP_BLOCK_CYCLES * .6 } } }
  const link = { getState: () => ready, subscribe: () => () => {}, start: () => () => {}, reading: () => point, loadHistory: () => [point] } as unknown as Dt2Link
  await act(() => root.render(createElement(Dt2LoadWidget, { link })))
  expect(values()).toEqual(['31%', '—', '60%'])
  expect(container.querySelector('a')?.hash).toBe('#digitakt-ii/unit')
  await tick(8000)
  expect(values()).toEqual(['—', '—', '—'])
})

it('uses fresh Zoom readings and keeps patch DSP on its 300-point scale', async () => {
  vi.useFakeTimers()
  let window = 3
  const link = { getState: () => ({ identity: { midistomp: {} } }), load: async () => ({ window: window++, cpu: 410, audio: 240, dsp: 1500 }) } as unknown as ZoomLink
  await act(() => root.render(createElement(ZoomLoadWidget, { link, device: DEVICES_BY_ID['zoom-ms-70cdr'] })))
  expect(values()).toEqual(['—', '—', '—'])
  await tick(2000)
  expect(values()).toEqual(['41%', '24%', '150/300'])
  expect(container.querySelector('a')?.hash).toBe('#zoom-ms-70cdr/pedal')
})

it.each([['model-cycles', 'Model:Cycles'], ['analog-rytm-mkii', 'Analog Rytm MKII']])('only reads load on the connected %s while browsing', async (id, name) => {
  vi.useFakeTimers()
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  const commands: number[] = []
  const output: MidiOut = { id: 'o', name, send(data) {
    commands.push(data[7])
    const body = [510, 620, 790, 12, 9000].flatMap(u32)
    queueMicrotask(() => input.onmidimessage?.({ data: Uint8Array.from([0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], data[7] | 0x40, 0, ...body, 0xf7]) }))
  } }
  const access = { inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) }
  await act(() => root.render(createElement(ElektronLoadWidget, { device: DEVICES_BY_ID[id], access })))
  expect(values()).toEqual(['51%', '62%', '79%'])
  expect(container.querySelector('a')?.hash).toBe('#' + id + '/unit')
  await tick(2000)
  expect(values()).toEqual(['—', '—', '—'])
  access.inputs.clear()
  await tick(2000)
  expect(container.querySelector('a')).toBeNull()
  expect(commands).toEqual([0x23, 0x23])
})

it('follows the visible section in All machines and Bookmarked while keeping the connected unit in the sidebar', async () => {
  const noop = () => {}
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener: noop, removeEventListener: noop }))
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.spyOn(window, 'scrollTo').mockImplementation(noop)
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: noop })
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: noop })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(noop)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(noop)
  let visible: Record<string, [number, number]> = { octatrack: [120, 1100] }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const [top, bottom] = this.id === 'main-content' ? [60, 660] : visible[this.dataset.machine ?? ''] ?? [0, 0]
    return new DOMRect(0, top, 900, bottom - top)
  })
  const bookmarks = await import('../community/bookmarks')
  vi.spyOn(bookmarks, 'useBookmarks').mockReturnValue(['everb', 'analog-four-mkii-euclid-notes'])
  window.history.replaceState(null, '', '/?preview=widgets#all')
  const { default: App } = await import('../App')
  await act(async () => root.render(createElement(StrictMode, null, createElement(App))))
  for (let i = 0; i < 80 && (!values().length || !container.querySelector('.selection-widget')); i++) {
    await act(() => new Promise(resolve => setTimeout(resolve, 50)))
  }
  const selection = () => container.querySelector<HTMLAnchorElement>('.sidebar .selection-widget')
  const scroll = (view: typeof visible) => act(() => {
    visible = view
    container.querySelector('main')!.dispatchEvent(new Event('scroll'))
  })
  const navigate = (route: string) => act(async () => {
    window.history.replaceState(null, '', '/?preview=widgets#' + route)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  expect(container.querySelectorAll('.selection-widget')).toHaveLength(1)
  expect(selection()?.hash).toBe(machineSetHref('octatrack'))
  expect(container.querySelector('.set-widget .is-near')?.getAttribute('title')).toBeUndefined()
  expect(container.querySelector('.set-widget strong')?.textContent).toBe('20/48')
  expect(values()).toHaveLength(3)
  expect(container.querySelector('.octatrack-float .machine-widget')).toBeNull()
  expect(container.querySelector('.status-bar .load-widget')).toBeNull()
  await scroll({ octatrack: [-80, 260], 'digitakt-ii': [294, 1200] })
  expect(selection()?.hash).toBe('#digitakt-ii/set')
  expect(container.querySelectorAll('.selection-widget')).toHaveLength(1)
  expect(container.querySelector('.sidebar .load-widget')?.getAttribute('href')).toBe('#octatrack')
  const main = container.querySelector('main')!
  main.scrollTop = 5000
  for (const [view, host] of [['Toolbar', '.toolbar-actions'], ['Strip', '.workspace > .widgets-strip'], ['Workspace', '.sidebar-workspace'], ['Sidebar', '.sidebar']]) {
    const button = [...container.querySelectorAll<HTMLButtonElement>('.widget-layouts button')].find(item => item.textContent === view)!
    await act(async () => button.click())
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(new URL(location.href).searchParams.get('layout')).toBe(view.toLowerCase())
    expect(main.scrollTop).toBe(5000)
    expect(container.querySelectorAll('.selection-widget')).toHaveLength(1)
    expect(container.querySelector<HTMLAnchorElement>(host + ' .selection-widget')?.hash).toBe('#digitakt-ii/set')
    expect(container.querySelector(host + ' .load-widget')?.getAttribute('href')).toBe('#octatrack')
    expect(values()).toHaveLength(3)
    if (view === 'Toolbar') {
      const target = container.querySelector('.toolbar-load-toggle')!.getAttribute('popovertarget')
      expect(document.getElementById(target!)?.querySelector('.load-meters')).toBeTruthy()
    }
  }
  await scroll({ 'digitakt-ii': [-80, 260], digitone: [294, 900] })
  expect(selection()).toBeNull()
  await scroll({ 'digitakt-ii': [100, 710] })
  await navigate('bookmarks')
  expect(selection()).toBeNull()
  await scroll({ octatrack: [60, 450], 'analog-four-mkii': [484, 1000] })
  expect(selection()?.hash).toBe(machineSetHref('octatrack'))
  await scroll({ octatrack: [-210, 180], 'analog-four-mkii': [214, 730] })
  expect(selection()?.hash).toBe(machineSetHref('analog-four-mkii'))
  await navigate('digitakt-ii')
  expect(selection()?.hash).toBe('#digitakt-ii/set')
  await scroll({})
  expect(selection()?.hash).toBe('#digitakt-ii/set')
  await navigate('all')
  expect(selection()).toBeNull()
  const db = await openDeviceDatabase()
  expect(await deviceStore(db).listConfigurations()).toHaveLength(0)
  db.close()
}, 15000)
