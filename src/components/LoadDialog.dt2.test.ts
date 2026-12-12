// @vitest-environment jsdom
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LinkState } from '../engine/elekloader/octatrack-link'
import type { UnitLink } from '../engine/unit-link'
import { DT2_PACKAGES, dt2Inventory } from '../engine/elektron/dt2-module-set'
import { CommunityContext, emptySession } from '../community/context'
import { LoadDialog } from './LoadDialog'
import { DT2_SYNC } from './sync-machine'

// The sync dialog for the Digitakt II: the Octatrack's dialog with the Digitakt's names, menu and review.
let root: Root, container: HTMLDivElement
const row = (id: string) => DT2_PACKAGES.find(item => item.id === id)!
const kept = (id: string, on = true) => ({ id: row(id).module, on, live: on, sha: row(id).sha256.slice(0, 32) })
const ready = (base = 'digitakt-ii@' + DT2_BASE_VERSION): LinkState => ({ status: 'ready', identity: { canSubmit: true, base, model: 'Digitakt II' } })
const link = (state: LinkState) => ({ getState: () => state, subscribe: () => () => {}, start: () => () => {}, update: vi.fn(async () => {}), keep: vi.fn(async () => {}) }) as unknown as UnitLink
const text = () => container.textContent ?? ''
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const open = (state: LinkState, moduleIds: string[], unit = dt2Inventory([kept('track-names'), kept('mute-latch', false)])) => act(() => root.render(createElement(CommunityContext.Provider,
  { value: { session: emptySession, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } },
  createElement(LoadDialog, { link: link(state), machine: DT2_SYNC, set: { name: 'Live', moduleIds }, inventory: unit, prepareUpdate: async () => ({ name: 'Live', changes: [] }),
    onInstallBase() {}, onClose() {}, onEdit() {}, onReport() {} }))))

describe('the sync dialog on a Digitakt II', () => {
  it('keeps assigned modules in place for an update', async () => {
    await open(ready(), ['track-names'], dt2Inventory([{ ...kept('track-names'), sha: 'fe'.repeat(16) }]))
    expect(text()).toContain('Adds 0 · Removes 0 · Updates 1')
    expect(text()).toContain('Leave your effects assigned')
    expect(text()).not.toContain('pick another one')
  })
  it('waits for restored assignments before offering a sync', async () => {
    const state = ready()
    await open({ ...state, identity: { ...state.identity!, dt2Restore: 'waiting' } }, ['track-names'])
    expect(text()).toContain('Waiting for the Digitakt II')
    expect(container.querySelector<HTMLButtonElement>('.button-primary')?.disabled).toBe(true)
  })
  it('reviews adds and removes in the Digitakt’s words, a switched-off module left off', async () => {
    await open(ready(), ['mute-latch', 'chord-arp'])
    expect(text()).toContain('Sync to Digitakt II')
    expect(text()).toContain('Adds 1 · Removes 1')
    expect(text()).toContain('Chord Arp')
    expect(text()).toContain('Track Names')
    expect(text()).toContain('Switched off on your Digitakt II · 1')
    expect(text()).toContain('SETTINGS › MODWERK › MODULES')
    expect(text()).toContain('Stop playback on the Digitakt II before you sync.')
    expect(text()).not.toContain('Octatrack')
  })
  it('asks an older base to update first', async () => {
    await open(ready('digitakt-ii@0.1'), ['chord-arp'])
    expect(text()).toContain('Install latest base')
  })
  it('says when the unit already has the set', async () => {
    await open(ready(), ['track-names', 'mute-latch'])
    expect(text()).toContain('Your Digitakt II already has exactly these modules.')
  })
})
