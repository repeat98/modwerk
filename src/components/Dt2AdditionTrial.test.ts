// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { CommunityContext, emptySession } from '../community/context'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { DT2_PACKAGES } from '../engine/elektron/dt2-module-set'
import { UploadCommand } from '../engine/elekloader/upload-wire'
import { dt2TrialTester, simulatedDt2Trial } from '../engine/test-fixtures/dt2-module-trial'
import { Dt2Hub, Dt2Sync } from './Dt2Hub'
import { dt2AdditionTrialTarget } from './sync-machine'

const betaUi = vi.hoisted(() => ({ dev: false }))
vi.mock('../community/beta-access', async importOriginal => {
  const original = await importOriginal<typeof import('../community/beta-access')>()
  return { ...original, hasBetaUi: (session: Parameters<typeof original.hasBetaUi>[0]) => original.hasBetaUi(session, betaUi.dev) }
})

const local = '0123abcd', sha = 'bd'.repeat(32)
const track = DT2_PACKAGES.find(row => row.id === 'track-names')!
const set = () => newConfiguration('My set', ['track-names', 'mute-latch'], true, undefined, 'digitakt-ii')
function fixture(drop?: 'before' | 'after') {
  const unit = simulatedDt2Trial(drop, 7)
  unit.seedSaved(track.module, track.sha256)
  unit.seedSaved(local, sha, false)
  return unit
}

function asMember(child: ReactNode, session = dt2TrialTester) {
  return h(CommunityContext.Provider, { value: {
    session, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {},
  } }, child)
}

beforeEach(() => {
  betaUi.dev = false
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it.each(['production', 'development'] as const)('offers a separate trial on the set page in %s while keeping ordinary Sync blocked', async mode => {
  betaUi.dev = mode === 'development'
  const { link, uploads } = fixture()
  await link.connect()
  vi.spyOn(link, 'start').mockReturnValue(() => {})
  const configuration = set(), onSync = vi.fn()
  const container = document.createElement('div'), root = createRoot(container)
  document.body.append(container)
  try {
    const hub = h(Dt2Hub, {
      view: 'set', link, sets: [configuration], selectedId: configuration.id, header: null, grid: null, onSync,
      onSelect() {}, onInstall() {}, onNew() {}, onSetAction() {},
    })
    await act(async () => root.render(asMember(hub, emptySession)))
    if (mode === 'production') {
      expect(container.textContent).not.toContain('Try a module')
      await act(async () => root.render(asMember(hub)))
    }
    const buttons = Array.from(container.querySelectorAll('button'))
    expect(buttons.find(button => button.textContent?.trim() === 'Sync to Digitakt II')?.disabled).toBe(true)
    buttons.find(button => button.textContent?.trim() === 'Try a module')!.click()
    expect(onSync).toHaveBeenCalledExactlyOnceWith(configuration.id, true)
    expect(uploads).toEqual([])
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('only preserves confirmed, switched-off computer-installed packages for one new module', async () => {
  const { link } = fixture()
  await link.connect()
  const identity = link.getState().identity!, modules = link.kept()!
  const configuration = set()
  expect(dt2AdditionTrialTarget(configuration, modules, identity)?.moduleIds).toContain(local)
  expect(dt2AdditionTrialTarget(configuration, modules, { ...identity, dt2Restore: 'incomplete' })).toBeUndefined()
  expect(dt2AdditionTrialTarget(configuration, modules, { ...identity, dt2Build: 'replace' })).toBeUndefined()
  expect(dt2AdditionTrialTarget(configuration, modules.map(row => ({ ...row, sha: '' })), identity)).toBeUndefined()
  expect(dt2AdditionTrialTarget(configuration, modules.map(row => ({ ...row, live: false })), identity)).toBeUndefined()
  expect(dt2AdditionTrialTarget(configuration, modules.map(row => ({ ...row, on: true, live: true })), identity)).toBeUndefined()
  expect(dt2AdditionTrialTarget(configuration, [...modules, { id: '65acba22', on: true, live: true, sha }], identity)).toBeUndefined()
  const another = DT2_PACKAGES.find(row => row.id === 'chord-arp')!
  expect(dt2AdditionTrialTarget(configuration, [...modules, { id: another.module, on: false, live: false, sha }], identity)).toBeUndefined()
  expect(dt2AdditionTrialTarget({ ...configuration, moduleIds: ['mute-latch'] }, modules, identity)).toBeUndefined()
  expect(dt2AdditionTrialTarget({ ...configuration, moduleIds: [...configuration.moduleIds, 'chord-arp'] }, modules, identity)).toBeUndefined()
  expect(dt2AdditionTrialTarget(configuration, modules.map(row => row.id === track.module ? { ...row, sha } : row), identity)).toBeUndefined()
})

it.each(['clean', 'before', 'after', 'changed'] as const)('preserves the off row through Try and Undo (%s rollback reply)', async mode => {
  betaUi.dev = mode === 'clean'
  vi.useFakeTimers()
  const { link, uploads, saved, attach, expire, seedSaved } = fixture(mode === 'clean' ? undefined : mode === 'changed' ? 'after' : mode)
  await link.connect()
  const before = link.kept(), keptBytes = [...saved], generation = link.reading()?.identity.stored?.generation
  vi.spyOn(link, 'start').mockReturnValue(() => {})
  const mute = DT2_PACKAGES.find(row => row.id === 'mute-latch')!
  const bytes = Uint8Array.from(readFileSync('public/' + mute.path))
  const fetch = vi.fn(async () => new Response(bytes.buffer.slice(0)))
  vi.stubGlobal('fetch', fetch)
  const container = document.createElement('div'), root = createRoot(container)
  document.body.append(container)
  const button = (label: string) => Array.from(container.querySelectorAll('button'))
    .find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === label)
  try {
    await act(async () => root.render(asMember(h(Dt2Sync, {
      link, set: set(), trialOnly: true, onClose() {}, onEdit() {}, onInstallBase() {},
    }), mode === 'clean' ? emptySession : dt2TrialTester)))
    expect(button('Sync to Digitakt II')).toBeUndefined()
    await act(async () => button('Try Mute Latch')!.click())
    expect(container.textContent).toContain('On trial')
    expect(button('Keep')).toBeUndefined()
    expect(fetch).toHaveBeenCalledTimes(1)
    await act(async () => {
      button('Undo')!.click()
      if (mode !== 'clean') await vi.advanceTimersByTimeAsync(2100)
    })
    if (mode !== 'clean') {
      expect(container.textContent).toContain('Undo result unknown')
      expect(container.textContent).toContain('Switched off in that set: Module ' + local)
      const sent = [...uploads]
      attach(true)
      await act(async () => { button('Reconnect')!.click(); await vi.advanceTimersByTimeAsync(2100) })
      expect(container.textContent).toContain('Reconnect reply unconfirmed')
      attach(false, true)
      await act(async () => button('Reconnect')!.click())
      expect(container.textContent).toContain('Reconnect reply unconfirmed')
      if (mode === 'changed') seedSaved(local, 'cd'.repeat(32), false)
      await act(async () => button('Reconnect')!.click())
      if (mode === 'changed') {
        expect(container.textContent).not.toContain('Previous set restored.')
        expect(container.textContent).toContain('Current modules read.')
        expect(link.kept()?.find(row => row.id === local)?.sha).toBe('cd'.repeat(16))
        expect(uploads).toEqual(sent)
        return
      }
      if (mode === 'before') {
        expect(container.textContent).toContain('Running now: Track Names and Mute Latch')
        expect(link.lastConfirmedSet()).toEqual(before)
        expire()
        await act(async () => link.retry())
      }
      expect(uploads).toEqual(sent)
    }
    expect(container.textContent).toContain('Previous set restored.')
    expect(uploads).not.toContain(UploadCommand.accept)
    expect([...saved]).toEqual(keptBytes)
    expect(link.kept()).toEqual(before)
    expect(link.reading()?.identity.stored?.generation).toBe(generation)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await link.abandonModuleTrial()
  }
})
