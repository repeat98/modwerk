// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { lastInventory, rememberInventory } from '../config/inventory'
import { newConfiguration } from '../config/workspace'
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { DT2_PACKAGES } from '../engine/elektron/dt2-module-set'
import { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { LINK_HEADER, pack7, u32 } from '../engine/elektron/link-wire'
import type { MidiIn, MidiOut } from '../engine/elektron/os-upgrade-midi'
import { Dt2Hub, Dt2SetGrid, Dt2SidebarItem, Dt2Sync } from './Dt2Hub'

const row = DT2_PACKAGES.find(item => item.id === 'chord-arp')!
const bytes = Uint8Array.from(readFileSync('public/' + row.path))
const different = { id: row.module, on: true, live: true, sha: 'ab'.repeat(16) }
const script = Object.assign(document.createElement('script'), { type: 'module', src: './assets/index-old.js' })
const el = document.createElement('div')
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.head.append(script)
  root = createRoot(el)
})
afterEach(async () => {
  await act(() => root.unmount())
  script.remove()
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('leaves the newer site’s saved inventory alone and offers no updates from the older catalogue', async () => {
  const base = 'digitakt-ii@9.0.0'
  rememberInventory(base, { moduleIds: ['new-effect'], removedStockFx: [], outdated: ['new-effect'] })
  const saved = lastInventory(base)
  const input: MidiIn = { id: 'i', name: 'Digitakt II', onmidimessage: null }
  const header = [1, ...Array(11).fill(0), 1, 0, 0, 0, 1, 100, 0x10102, 0x90000, 0xe0000000]
  const set = Uint8Array.from([0, 0, 0, 1, 0, 1, 1, 2, ...Buffer.from(row.module, 'hex'), 1, 1, 0, 0, ...Array(16).fill(0xab)])
  const output: MidiOut = { id: 'o', name: input.name, send(data) {
    const body = data[7] === 1 ? header.flatMap(u32) : data[7] === 0x35 ? pack7(set) : undefined
    queueMicrotask(() => input.onmidimessage?.({ data: Uint8Array.from([...LINK_HEADER, data[6], data[7] | 0x40, body ? 0 : 2, ...body ?? [], 0xf7]) }))
  } }
  const link = new Dt2Link(async () => ({ inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) }))
  await link.connect()
  expect(link.getState().identity?.dt2Build).toBe('newer')
  expect(link.kept()).toEqual([different])
  const song = newConfiguration('Mine', [row.id], false, undefined, 'digitakt-ii')
  await act(() => root.render(h('div', null,
    h(Dt2SidebarItem, { link, set: song, current: true, onInstall() {} }),
    h(Dt2Hub, { view: 'status', link, sets: [song], selectedId: song.id, header: null,
      grid: h(Dt2SetGrid, { set: song, link, onToggle() {} }), onInstall() {}, onSelect() {}, onSync() {}, onNew() {}, onSetAction() {} }))))
  expect(el.textContent).toContain('Newer base on unit')
  expect(el.querySelector('.hub-cell-history')?.textContent).toContain('installed')
  expect(el.querySelector('.module-tile.is-update, .instrument-action.is-update')).toBeNull()
  expect(lastInventory(base)).toEqual(saved)
})

it.each(['changed', 'same', 'offline', 'cancel'])('checks the site before replacing a module on the same base (%s)', async mode => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const state = { status: 'ready', identity: { base: 'digitakt-ii@' + DT2_BASE_VERSION, model: 'Digitakt II', canSubmit: true } }
  const update = vi.fn(async () => {})
  const link = { start: () => () => {}, subscribe: () => () => {}, getState: () => state, installModules: update, kept: () => [different] } as unknown as Dt2Link
  let check: RequestInit | undefined
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url !== location.pathname) return new Response(bytes)
    check = init
    if (mode === 'cancel') return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('cancelled'))))
    if (mode === 'offline') throw new TypeError('offline')
    return new Response(mode === 'same' ? script.outerHTML : '<script type="module" src="./assets/index-new.js"></script>')
  })
  await act(() => root.render(h(Dt2Sync, { link, onClose() {}, onEdit() {}, onInstallBase() {} })))
  const click = (label: string) => act(async () => [...el.querySelectorAll('button')].find(item => item.textContent === label)!.click())
  await click('Update modules')
  if (mode === 'cancel') {
    await click('Cancel')
    expect(check?.signal?.aborted).toBe(true)
    expect(update).not.toHaveBeenCalled()
  } else if (mode === 'changed') {
    expect(update).not.toHaveBeenCalled()
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Reload')
  } else {
    expect(update).toHaveBeenCalledWith('Update installed modules', [{ module: row.id, data: bytes }])
  }
  expect(check?.cache).toBe('no-store')
})
