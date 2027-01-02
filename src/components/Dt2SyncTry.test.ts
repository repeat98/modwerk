// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { CommunityContext, emptySession } from '../community/context'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { UploadCommand } from '../engine/elekloader/upload-wire'
import { dt2Inventory, dt2ModuleId, prepareDt2Set } from '../engine/elektron/dt2-module-set'
import { dt2TrialTester, simulatedDt2Trial, trialIds, trialPackage } from '../engine/test-fixtures/dt2-module-trial'
import { DT2_SYNC } from './sync-machine'
import { LoadDialog } from './LoadDialog'

const betaUi = vi.hoisted(() => ({ dev: false }))
vi.mock('../community/beta-access', async importOriginal => {
  const original = await importOriginal<typeof import('../community/beta-access')>()
  return { ...original, hasBetaUi: (session: Parameters<typeof original.hasBetaUi>[0]) => original.hasBetaUi(session, betaUi.dev) }
})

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
    await act(async () => root.render(asMember(h(LoadDialog, {
      link, trialLink: link, machine: DT2_SYNC, set: target, inventory: dt2Inventory([]),
      prepareTrial: async id => trialPackage(id),
      prepareUpdate: (next, signal) => prepareDt2Set(next, dt2Inventory([]), async row => trialPackage(row.id).data, signal),
      onEdit() {}, onClose() {}, onInstallBase() {},
    }))))
    expect(choose('Try Chord Arp')).toBeDefined()
    expect(choose('Try Track Names')).toBeDefined()
    await act(async () => choose('Try Track Names').click())
    expect(container.textContent).toContain('On trial')
    expect(choose('Try Chord Arp')).toBeUndefined()
    expect(choose('Sync to Digitakt II')).toBeUndefined()
    expect(choose('Keep')).toBeUndefined()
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
    await act(async () => root.render(asMember(h(LoadDialog, {
      link, trialLink: link, machine: DT2_SYNC, set: { name: 'Fixture set', moduleIds: [...trialIds] },
      inventory: dt2Inventory(link.kept()!), prepareTrial: async id => trialPackage(id),
      onEdit() {}, onClose() {}, onInstallBase() {},
    }))))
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
    await act(async () => root.render(asMember(h(LoadDialog, {
      link, trialLink: link, machine: DT2_SYNC, set: { name: 'Fixture set', moduleIds: [...trialIds] },
      inventory: dt2Inventory(link.kept()!), prepareTrial: async id => trialPackage(id),
      onEdit() {}, onClose() {}, onInstallBase() {},
    }))))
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

function trialDialog() {
  const unit = simulatedDt2Trial()
  const container = document.createElement('div'), root = createRoot(container)
  document.body.append(container)
  const button = (label: string) => [...container.querySelectorAll('button')]
    .find(el => (el.getAttribute('aria-label') ?? el.textContent?.trim()) === label)
  async function render(session = dt2TrialTester, prepareTrial = async (id: string) => trialPackage(id)) {
    await act(async () => root.render(asMember(h(LoadDialog, {
      link: unit.link, trialLink: unit.link, machine: DT2_SYNC, set: { name: 'Fixture trial', moduleIds: [...trialIds] },
      inventory: dt2Inventory(unit.link.kept() ?? []), prepareTrial,
      prepareUpdate: (next, signal) => prepareDt2Set(next, dt2Inventory(unit.link.kept() ?? []),
        async row => trialPackage(row.id).data, signal),
      onEdit() {}, onClose() {}, onInstallBase() {},
    }), session)))
  }
  async function close() {
    await act(async () => root.unmount())
    container.remove()
    await unit.link.abandonModuleTrial()
  }
  return { ...unit, render, close, button, container }
}
const member = { ...dt2TrialTester, user: { ...dt2TrialTester.user!, betaTester: false } }

it.each([
  { phase: 'before rollback is sent', command: 1, occurrence: 1, rolledBack: false },
  { phase: 'while verifying rollback', command: 0x35, occurrence: 1, rolledBack: true },
  { phase: 'while reading after verified rollback', command: 0x35, occurrence: 2, rolledBack: true },
] as const)('keeps Undo visible through disconnect and auto-reconnect $phase', async ({ command, occurrence, rolledBack }) => {
  vi.useFakeTimers()
  const ui = trialDialog()
  ui.seed(trialPackage('track-names'))
  ui.seedSaved('0123abcd', '5'.repeat(64))
  try {
    await ui.link.connect()
    await ui.render()
    const original = [...ui.saved], confirmed = ui.link.kept()
    await act(async () => ui.button('Try Chord Arp')!.click())
    expect(ui.container.textContent).toContain('On trial')
    ui.dropOnRead(command, occurrence)
    await act(async () => {
      ui.button('Undo')!.click()
      await vi.advanceTimersByTimeAsync(14_000)
    })
    const sent = [...ui.uploads]
    expect(sent.filter(command => command === UploadCommand.rollback)).toHaveLength(rolledBack ? 1 : 0)
    expect(ui.container.textContent).toContain('Undo result unknown.')
    expect(ui.container.textContent).toContain('Last confirmed set: Track Names and 0123abcd')
    expect(ui.container.textContent).not.toContain('modules were saved')
    expect(ui.button('Reconnect')).toBeDefined()
    expect(ui.button('Back to sync')).toBeUndefined()

    const missFirstReply = occurrence === 2
    await act(async () => { ui.attach(missFirstReply); await vi.advanceTimersByTimeAsync(10) })
    if (missFirstReply) {
      expect(ui.container.textContent).toContain('Undo result unknown.')
      expect(ui.container.textContent).not.toContain('Previous set restored.')
      await act(async () => vi.advanceTimersByTimeAsync(4500))
    }
    if (!rolledBack) {
      expect(ui.container.textContent).toContain('Undo result unknown.')
      expect(ui.container.textContent).toContain('The trial set is still running.')
      expect(ui.container.textContent).toMatch(/Running now: .*Chord Arp/)
      expect(ui.container.textContent).toContain('Last confirmed set: Track Names and 0123abcd')
      expect(ui.container.textContent).not.toContain('Previous set restored.')
      ui.expire()
      await act(async () => vi.advanceTimersByTimeAsync(4500))
    }
    expect(ui.container.textContent).toContain('Previous set restored.')
    expect(ui.container.textContent).not.toContain('result unknown')
    expect(ui.link.kept()).toEqual(confirmed)
    expect([...ui.saved]).toEqual(original)
    expect(ui.uploads).toEqual(sent)
    expect(sent).not.toContain(UploadCommand.accept)
  } finally { await ui.close() }
})

it('does not report Undo restored when the fresh inventory differs after reconnect', async () => {
  vi.useFakeTimers()
  const ui = trialDialog()
  ui.seed(trialPackage('track-names'))
  try {
    await ui.link.connect()
    await ui.render()
    await act(async () => ui.button('Try Chord Arp')!.click())
    ui.dropOnRead(0x35, 2)
    await act(async () => {
      ui.button('Undo')!.click()
      await vi.advanceTimersByTimeAsync(2500)
    })
    expect(ui.container.textContent).toContain('Undo result unknown.')
    const sent = [...ui.uploads]
    ui.seedSaved('0123abcd', '5'.repeat(64))
    await act(async () => { ui.attach(); await vi.advanceTimersByTimeAsync(10) })
    expect(ui.container.textContent).toContain('Current modules read. Check the set on your Digitakt II.')
    expect(ui.container.textContent).not.toContain('Previous set restored.')
    expect(ui.link.kept()?.map(row => row.id)).toContain('0123abcd')
    expect(ui.uploads).toEqual(sent)
  } finally { await ui.close() }
})

it('gates starting a trial by the verified beta session while leaving ordinary Sync available', async () => {
  const ui = trialDialog()
  try {
    await ui.link.connect()
    for (const visitor of [emptySession, member, { ...dt2TrialTester, user: { ...dt2TrialTester.user!, verified: false } }]) {
      await ui.render(visitor)
      expect(ui.button('Try Chord Arp')).toBeUndefined()
      expect(ui.button('Sync to Digitakt II')?.disabled).toBe(false)
    }
    await ui.render(member)
    await act(async () => ui.button('Sync to Digitakt II')!.click())
    expect(ui.uploads.filter(command => command === UploadCommand.accept)).toHaveLength(2)
    expect(ui.link.kept()?.map(dt2ModuleId)).toEqual(trialIds)
  } finally { await ui.close() }
})

it('runs Try and Undo for a signed-out developer without saving the trial', async () => {
  betaUi.dev = true
  const ui = trialDialog()
  try {
    await ui.link.connect()
    await ui.render(emptySession)
    expect(ui.button('Try Chord Arp')).toBeDefined()
    await act(async () => ui.button('Try Chord Arp')!.click())
    expect(ui.container.textContent).toContain('On trial')
    expect(ui.button('Keep')).toBeUndefined()
    await act(async () => ui.button('Undo')!.click())
    expect(ui.container.textContent).toContain('Previous set restored.')
    expect(ui.uploads).not.toContain(UploadCommand.accept)
    expect(ui.saved.size).toBe(0)
  } finally { await ui.close() }
})

it('does not start an upload if beta access changes while fetching the package', async () => {
  const ui = trialDialog()
  let resolvePackage!: (change: ReturnType<typeof trialPackage>) => void
  const pending = new Promise<ReturnType<typeof trialPackage>>(resolve => { resolvePackage = resolve })
  const prepare = vi.fn(() => pending)
  try {
    await ui.link.connect()
    await ui.render(dt2TrialTester, prepare)
    await act(async () => ui.button('Try Chord Arp')!.click())
    expect(prepare).toHaveBeenCalledTimes(1)
    await ui.render(member, prepare)
    await act(async () => resolvePackage(trialPackage('chord-arp')))
    expect(ui.uploads).toEqual([])
    expect(ui.container.textContent).toContain('Trying a module requires beta access')
  } finally { await ui.close() }
})

it.each(['running', 'expired', 'late but still running'] as const)('returns after one minute in a background tab with the trial %s', async mode => {
  vi.useFakeTimers()
  let visibility: DocumentVisibilityState = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  const changeVisibility = (next: DocumentVisibilityState) => {
    visibility = next
    document.dispatchEvent(new Event('visibilitychange'))
  }
  const ui = trialDialog()
  ui.seed(trialPackage('track-names'))
  try {
    await ui.link.connect()
    await ui.render()
    await act(async () => ui.button('Try Chord Arp')!.click())
    const original = [...ui.saved]
    const before = [...ui.uploads]
    await act(async () => {
      changeVisibility('hidden')
      if (mode === 'running') await vi.advanceTimersByTimeAsync(60_000)
      else {
        // Simulate a timer throttled beyond the device lease while the tab is hidden.
        vi.setSystemTime(Date.now() + 57_000)
        if (mode === 'expired') ui.expire()
        await vi.advanceTimersByTimeAsync(3000)
      }
    })
    const hiddenCommands = ui.uploads.slice(before.length)
    if (mode === 'running') {
      expect(hiddenCommands.length).toBeGreaterThan(0)
      expect(hiddenCommands.every(command => command === UploadCommand.hello)).toBe(true)
    } else expect(hiddenCommands).toEqual([])

    const beforeReturn = [...ui.uploads]
    act(() => changeVisibility('visible'))
    expect(ui.button('Undo')?.disabled).toBe(true)
    await act(async () => ui.link.undoModuleTrial())
    expect(ui.uploads.filter(command => command === UploadCommand.rollback)).toHaveLength(0)

    if (mode === 'running') {
      expect(ui.button('Undo')?.disabled).toBe(false)
      expect(ui.container.textContent).toContain('On trial')
      expect(ui.uploads.slice(beforeReturn.length)).toEqual([UploadCommand.hello])
      await ui.render(member)
      await act(async () => {
        ui.button('Undo')!.click()
        await ui.link.undoModuleTrial()
      })
      expect(ui.uploads.filter(command => command === UploadCommand.rollback)).toHaveLength(1)
      expect(ui.container.textContent).toContain('Previous set restored.')
    } else {
      expect(ui.button('Undo')).toBeUndefined()
      expect(ui.uploads).toEqual(beforeReturn)
      if (mode === 'late but still running') {
        expect(ui.container.textContent).toContain('Running now: Track Names and Chord Arp')
        expect(ui.container.textContent).toContain('Last confirmed set: Track Names')
        expect(ui.container.textContent).not.toContain('Previous set restored.')
        ui.expire()
        await act(async () => ui.link.retry())
      }
      expect(ui.container.textContent).toContain('The trial ended. Previous set restored.')
      expect(ui.link.kept()?.map(dt2ModuleId)).toEqual(['track-names'])
      expect(ui.uploads).toEqual(beforeReturn)
    }
    expect([...ui.saved]).toEqual(original)
    expect(ui.uploads).not.toContain(UploadCommand.accept)
  } finally { await ui.close() }
})
