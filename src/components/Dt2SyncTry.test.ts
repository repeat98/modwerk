// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { UploadCommand } from '../engine/elekloader/upload-wire'
import { dt2Inventory, dt2ModuleId, prepareDt2Set } from '../engine/elektron/dt2-module-set'
import { simulatedDt2Trial, trialIds, trialPackage } from '../engine/test-fixtures/dt2-module-trial'
import { DT2_SYNC } from './sync-machine'
import { LoadDialog } from './LoadDialog'

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open') }
})

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('uses only the selected module and verifies Undo before another trial', async () => {
  const { link, uploads, saved } = simulatedDt2Trial()
  await link.connect()
  await link.tryModule(trialPackage('chord-arp'))
  expect(link.getState().dt2Trial).toBe('chord-arp')
  expect(saved.size).toBe(0)
  expect(uploads).not.toContain(UploadCommand.accept)
  await link.tryModule(trialPackage('track-names'))
  expect(uploads.filter(command => command === UploadCommand.begin)).toHaveLength(1)
  await link.undoModuleTrial()
  expect(link.getState().notice?.text).toBe('Previous set restored.')
  expect(link.kept()?.map(dt2ModuleId)).toEqual([])
  await link.tryModule(trialPackage('track-names'))
  expect(link.getState().dt2Trial).toBe('track-names')
  await link.undoModuleTrial()
})

it.each(['before', 'after'] as const)('reads the simulated unit after losing the Undo acknowledgment (%s restore)', async when => {
  vi.useFakeTimers()
  const { link, uploads, seed, attach, expire } = simulatedDt2Trial(when)
  seed(trialPackage('track-names'))
  await link.connect()
  await link.tryModule(trialPackage('chord-arp'))
  const undo = link.undoModuleTrial()
  await vi.advanceTimersByTimeAsync(2100)
  await undo
  expect(link.getState().dt2Recovery).toBe('unconfirmed')
  expect(link.lastConfirmedSet()?.map(dt2ModuleId)).toEqual(['track-names'])
  const sent = [...uploads]
  attach(true)
  const first = link.retry()
  await vi.advanceTimersByTimeAsync(2100)
  await first
  expect(link.getState().dt2Recovery).toBe('unconfirmed')
  expect(link.lastConfirmedSet()?.map(dt2ModuleId)).toEqual(['track-names'])
  await link.retry()
  expect(link.getState().dt2Recovery).toBe(when === 'before' ? 'unsaved' : 'restored')
  expect(link.kept()?.map(dt2ModuleId)).toEqual(when === 'before' ? ['track-names', 'chord-arp'] : ['track-names'])
  expire()
  await link.retry()
  expect(link.kept()?.map(dt2ModuleId)).toEqual(['track-names'])
  expect(uploads).toEqual(sent)
})

it('stops the trial heartbeat when the port changes and never adopts the new line', async () => {
  vi.useFakeTimers()
  const { link, uploads, detach, attach } = simulatedDt2Trial()
  const stop = link.start()
  try {
    await link.connect()
    await link.tryModule(trialPackage('chord-arp'))
    const hellos = uploads.filter(x => x === UploadCommand.hello).length
    await vi.advanceTimersByTimeAsync(3100)
    expect(uploads.filter(x => x === UploadCommand.hello)).toHaveLength(hellos + 1)
    detach()
    await vi.advanceTimersByTimeAsync(1)
    expect(link.getState().dt2Recovery).toBe('unconfirmed')
    const sent = [...uploads]
    attach()
    await vi.advanceTimersByTimeAsync(10000)
    expect(uploads).toEqual(sent)
    expect(link.getState().dt2Trial).toBeUndefined()
  } finally { stop() }
})

it('uses one row for Try and sends the full reviewed set on plain Sync', async () => {
  const { link, saved, uploads } = simulatedDt2Trial()
  await link.connect()
  const target = { name: 'Fixture set', moduleIds: [...trialIds] }
  const container = document.createElement('div'), root = createRoot(container)
  document.body.append(container)
  const choose = (label: string) => [...container.querySelectorAll('button')]
    .find(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label)!
  try {
    vi.spyOn(link, 'start').mockReturnValue(() => {})
    await act(async () => root.render(h(LoadDialog, {
      link, trialLink: link, machine: DT2_SYNC, set: target, inventory: dt2Inventory([]),
      prepareTrial: async id => trialPackage(id),
      prepareUpdate: (next, signal) => prepareDt2Set(next, dt2Inventory([]), async row => trialPackage(row.id).data, signal),
      onEdit() {}, onClose() {}, onInstallBase() {},
    })))
    expect(choose('Try Chord Arp')).toBeDefined()
    expect(choose('Try Track Names')).toBeDefined()
    await act(async () => choose('Try Track Names').click())
    expect(container.textContent).toContain('On trial')
    expect(choose('Try Chord Arp')).toBeUndefined()
    expect(choose('Sync to Digitakt II')).toBeUndefined()
    expect(choose('Keep').disabled).toBe(true)
    await act(async () => choose('Keep').click())
    expect(uploads).not.toContain(UploadCommand.accept)
    expect(saved.size).toBe(0)
    await act(async () => choose('Undo').click())
    expect(container.textContent).toContain('Previous set restored.')
    await act(async () => choose('Back to sync').click())
    await act(async () => choose('Sync to Digitakt II').click())
    expect(link.kept()?.map(dt2ModuleId)).toEqual(trialIds)
    expect(uploads.filter(command => command === UploadCommand.accept)).toHaveLength(2)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await link.abandonModuleTrial()
  }
})

it.each(['before', 'after'] as const)('shows the confirmed readback in Sync after USB drops %s Undo restores', async when => {
  vi.useFakeTimers()
  const { link, uploads, seed, attach } = simulatedDt2Trial(when)
  seed(trialPackage('track-names'))
  await link.connect()
  const container = document.createElement('div'), root = createRoot(container)
  document.body.append(container)
  const click = (label: string) => [...container.querySelectorAll('button')]
    .find(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label)!.click()
  try {
    vi.spyOn(link, 'start').mockReturnValue(() => {})
    await act(async () => root.render(h(LoadDialog, {
      link, trialLink: link, machine: DT2_SYNC, set: { name: 'Fixture set', moduleIds: [...trialIds] },
      inventory: dt2Inventory(link.kept()!), prepareTrial: async id => trialPackage(id),
      onEdit() {}, onClose() {}, onInstallBase() {},
    })))
    await act(async () => click('Try Chord Arp'))
    expect(container.textContent).toContain('On trial')
    await act(async () => {
      click('Undo')
      await vi.advanceTimersByTimeAsync(2100)
    })
    expect(container.textContent).toContain('Undo result unknown')
    expect(container.textContent).toContain('Last confirmed set: Track Names')

    const sent = [...uploads]
    attach(true)
    await act(async () => {
      click('Reconnect')
      await vi.advanceTimersByTimeAsync(2100)
    })
    expect(container.textContent).toContain('Reconnect reply unconfirmed')
    expect(container.textContent).toContain('Last confirmed set: Track Names')

    attach(false, true)
    await act(async () => click('Reconnect'))
    expect(container.textContent).toContain('Undo result unknown')
    expect(container.textContent).toContain('Reconnect reply unconfirmed')
    expect(container.textContent).toContain('Last confirmed set: Track Names')
    expect(uploads).toEqual(sent)

    await act(async () => click('Reconnect'))
    expect(container.textContent).toContain(when === 'before'
      ? 'Running now: Track Names and Chord Arp'
      : 'Previous set restored.')
    expect(uploads).toEqual(sent)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    await link.abandonModuleTrial()
  }
})

it('keeps the last confirmed set on screen when USB drops during an active Try', async () => {
  vi.useFakeTimers()
  const { link, uploads, seed, detach } = simulatedDt2Trial()
  seed(trialPackage('track-names'))
  await link.connect()
  const container = document.createElement('div'), root = createRoot(container)
  document.body.append(container)
  try {
    await act(async () => root.render(h(LoadDialog, {
      link, trialLink: link, machine: DT2_SYNC, set: { name: 'Fixture set', moduleIds: [...trialIds] },
      inventory: dt2Inventory(link.kept()!), prepareTrial: async id => trialPackage(id),
      onEdit() {}, onClose() {}, onInstallBase() {},
    })))
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Try Chord Arp"]')!.click())
    expect(container.textContent).toContain('On trial')
    const sent = [...uploads]
    await act(async () => { detach(); await vi.advanceTimersByTimeAsync(1) })
    expect(container.textContent).toContain('Try result unknown')
    expect(container.textContent).toContain('Last confirmed set: Track Names')
    expect(container.textContent).toContain('Reconnect')
    expect(uploads).toEqual(sent)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
