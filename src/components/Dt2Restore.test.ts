// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { DT2_PACKAGES } from '../engine/elektron/dt2-module-set'
import { parseDt2Ident } from '../engine/elektron/dt2-link'
import { u32 } from '../engine/elektron/link-wire'
import { dt2RestoreMessage, dt2RestoreState, type Dt2Link } from '../engine/elektron/dt2-unit-link'
import type { LinkState } from '../engine/elekloader/octatrack-link'
import { Dt2Hub, Dt2SetGrid, Dt2SidebarItem } from './Dt2Hub'
import { DT2_SYNC } from './sync-machine'

const identity = { model: 'Digitakt II', canSubmit: true, base: 'digitakt-ii@' + DT2_BASE_VERSION }
const song = { ...newConfiguration('Mine'), moduleIds: ['track-names'], device: 'digitakt-ii' as const }
const trackNames = DT2_PACKAGES.find(row => row.id === 'track-names')!
const read = (result: number, fx = 0xe0000000) =>
  parseDt2Ident(Uint8Array.from([1, ...Array(17).fill(0), result, 0x201, fx].flatMap(u32)))

afterEach(() => vi.unstubAllGlobals())

it.each([
  [3, /couldn’t load every/], [4, /without holding SETTINGS/], [5, /module index/],
  [7, /Keep your Digitakt II on/], [8, /MODWERK folder/], [9, /64 MB/], [11, /I\/O error/],
] as const)('explains the reported +Drive result %i before offering changes', (result, hint) => {
  const reported = read(result)
  const dt2Restore = dt2RestoreState(reported)
  expect(dt2Restore).toBe('incomplete')
  const info = { ...identity, dt2Restore, dt2RestoreMessage: dt2RestoreMessage(reported) }
  const review = DT2_SYNC.review(song, { moduleIds: [], removedStockFx: [] }, info)
  expect(review.needsSync).toBe(false)
  expect(review.problem?.message).toMatch(hint)
})

it('distinguishes a sound chip failure from a saved package failure', () => {
  expect(dt2RestoreMessage(read(2, 0xe0004000))).toMatch(/sound chip/)
})

it.each([3, 4, 9])('waits for a verified set in Status, Setup, the sidebar and the same open grid after result %i', async result => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const reported = read(result), message = dt2RestoreMessage(reported)
  let state: LinkState = { status: 'ready', identity: { ...identity, dt2Build: 'replace', dt2Restore: 'incomplete', dt2RestoreMessage: message } }
  const listeners = new Set<() => void>()
  const link = {
    getState: () => state, start: () => () => {},
    subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn) },
    reading: () => ({ identity: reported }), loadHistory: () => [],
    kept: () => state.identity?.dt2Restore && result === 4 ? [] : [
      { id: trackNames.module, on: true, live: true, sha: state.identity?.dt2Restore && result === 9 ? '' : 'ab'.repeat(16) },
    ],
  } as unknown as Dt2Link
  const el = document.createElement('div'), root = createRoot(el)
  const sidebar = () => el.querySelector('.instrument-item')?.textContent
  const list = () => el.querySelector('.hub-cell-history')?.textContent
  const setup = () => el.querySelector('.hub-view-setup .hub-base button')
  try {
    await act(() => root.render(h('div', null,
      h(Dt2SidebarItem, { link, set: song, current: true, onInstall() {} }),
      h(Dt2Hub, { view: 'status', link, sets: [song], selectedId: song.id, header: null,
        grid: h(Dt2SetGrid, { set: song, link, onToggle() {} }), onInstall() {}, onSelect() {}, onSync() {}, onNew() {}, onSetAction() {} }))))
    expect(el.querySelector('.hub-hint')?.textContent).toBe(message)
    expect(sidebar()).not.toMatch(/No modules on it|On your Digitakt II/)
    expect(list()).not.toMatch(/No modules|update available|on trial|kept|installed/i)
    expect(setup()).toBeNull()
    expect(el.querySelector('.module-tile.is-update')).toBeNull()
    expect(el.querySelector('.instrument-action.is-update')).toBeNull()
    state = { status: 'ready', identity }
    await act(() => { for (const fn of listeners) fn() })
    expect(sidebar()).toContain('On your Digitakt II')
    expect(list()).toContain('update available')
    expect(setup()).toBeTruthy()
    expect(el.querySelector('.module-tile.is-update')).toBeTruthy()
  } finally { await act(() => root.unmount()) }
})
