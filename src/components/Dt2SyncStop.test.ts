// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { CommunityContext, emptySession } from '../community/context'
import { UploadDeviceError } from '../engine/elekloader/upload-session'
import type { UploadStatus } from '../engine/elekloader/upload-wire'
import { DT2_BASE_VERSION, DT2_RUN } from '../engine/elektron/dt2-base'
import { dt2Inventory } from '../engine/elektron/dt2-module-set'
import type { Dt2SetModule } from '../engine/elektron/dt2-link'
import { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { u32 } from '../engine/elektron/link-wire'
import { sha } from '../engine/elektron/bytes'
import { LoadDialog } from './LoadDialog'
import { DT2_SYNC } from './sync-machine'

const hardware = vi.hoisted(() => ({ send: vi.fn(), finish: vi.fn(), ping: vi.fn(), saved: [] as Dt2SetModule[] }))
vi.mock('../engine/elektron/mc-link', async original => ({
  ...await original<typeof import('../engine/elektron/mc-link')>(),
  mcTry: hardware.send, mcFinish: hardware.finish, mcUploadSession: hardware.ping,
}))
vi.mock('../engine/elektron/dt2-link', async original => ({
  ...await original<typeof import('../engine/elektron/dt2-link')>(),
  dt2Set: async () => [...hardware.saved],
  dt2Modules: async () => null,
  withDt2: async (_access: unknown, _timeout: number, run: (call: (command: number) => Promise<Uint8Array | null>) => Promise<unknown>) =>
    run(async command => command === 1 ? Uint8Array.from([1, ...Array(11).fill(0), hardware.saved.length, 0, 0, 0,
      DT2_RUN.crc, DT2_RUN.bytes, (hardware.saved.length << 8) | 6,
      DT2_BASE_VERSION.split('.').reduce((n, v) => 256 * n + Number(v), 0)].flatMap(u32)) : null),
}))

const set = { name: 'Live', moduleIds: ['euclidean-scale', 'track-names', 'chord-arp'] }
const changes = set.moduleIds.map((module, i) => ({ module, data: Uint8Array.from([...Array(31).fill(0), i + 1]) }))
const refusal = (phase: UploadStatus['phase']) => new UploadDeviceError({
  command: 'enter', phase, result: 'unsafe', session: 'same', currentTransaction: 8,
} as UploadStatus)

async function connect() {
  const name = 'Digitakt II', outputs = new Map([['o', { id: 'o', name, send() {} }]])
  const link = new Dt2Link(async () => ({ inputs: new Map([['i', { id: 'i', name, onmidimessage: null }]]), outputs }))
  let trial: Uint8Array
  hardware.send.mockImplementation(async (_call, data) => { trial = data; return { phase: 'trial' } })
  hardware.finish.mockImplementation(async (_call, keep) => {
    if (keep) hardware.saved.push({ id: String(trial[31]).padStart(8, '0'), sha: sha(trial).slice(0, 32), live: true, on: true })
    return { phase: 'normal' }
  })
  await link.connect()
  return { link, outputs }
}

afterEach(() => {
  hardware.saved = []
  vi.resetAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('asks for STOP before the transfer without opening a trial', async () => {
  const { link } = await connect()
  hardware.send.mockRejectedValueOnce(refusal('normal'))
  await link.update(set.name, changes)
  expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error', text: expect.stringMatching(/Stop playback/) } })
  expect(hardware.finish).not.toHaveBeenCalled()
})

it.each([1, 2, 3])('retries save %i in place and verifies every remaining package once', async position => {
  vi.useFakeTimers()
  const { link } = await connect()
  const save = hardware.finish.getMockImplementation()!
  for (let i = 1; i < position; i++) hardware.finish.mockImplementationOnce(save)
  const busy = refusal('trial')
  hardware.finish.mockRejectedValueOnce(busy).mockRejectedValueOnce(busy)
  await link.update(set.name, changes)
  if (position === 3) await link.keep()
  expect(link.getState()).toMatchObject({ status: 'trial', syncItem: { position, total: 3 }, notice: { tone: 'error' } })
  await vi.advanceTimersByTimeAsync(3100)
  expect(hardware.ping).toHaveBeenCalledOnce()
  await link.keep()
  expect(link.getState().status).toBe('trial')
  expect(hardware.finish.mock.lastCall?.[2]).toBe(busy.status)
  expect(hardware.saved).toHaveLength(position - 1)
  await link.keep()
  expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'success' } })
  expect(hardware.send).toHaveBeenCalledTimes(3)
  expect(hardware.saved.map(m => m.id)).toEqual(['00000001', '00000002', '00000003'])
  await vi.advanceTimersByTimeAsync(3100)
  expect(hardware.ping).toHaveBeenCalledOnce()
})

it('stops pinging a paused trial when its last view closes', async () => {
  vi.useFakeTimers()
  const { link } = await connect()
  const close = link.start()
  hardware.finish.mockRejectedValueOnce(refusal('trial'))
  await link.update(set.name, changes)
  expect(link.getState().status).toBe('trial')
  close()
  await vi.advanceTimersByTimeAsync(6100)
  expect(hardware.ping).not.toHaveBeenCalled()
  expect(link.getState().status).toBe('idle')
})

it('never sends the paused decision to a different MIDI pair', async () => {
  const { link, outputs } = await connect()
  hardware.finish.mockRejectedValueOnce(refusal('trial'))
  await link.update(set.name, changes)
  outputs.set('o', { id: 'o', name: 'Digitakt II', send() {} })
  await link.keep()
  expect(link.getState().notice?.tone).toBe('error')
  expect(hardware.finish).toHaveBeenCalledOnce()
  expect(hardware.send).toHaveBeenCalledOnce()
})

it('waits for the musician to retry a paused batch in the same dialog', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const { link } = await connect()
  hardware.finish.mockRejectedValueOnce(refusal('trial')).mockRejectedValueOnce(refusal('trial'))
  const container = document.createElement('div'), root = createRoot(container)
  const primary = () => container.querySelector<HTMLButtonElement>('.base-install-footer .button-primary')!
  try {
    await act(() => root.render(createElement(CommunityContext.Provider,
      { value: { session: emptySession, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } },
      createElement(LoadDialog, { link, machine: DT2_SYNC, set, inventory: dt2Inventory([]),
        prepareUpdate: async () => ({ name: set.name, changes }), onClose() {}, onInstallBase() {}, onEdit() {} }))))
    await act(async () => primary().click())
    expect(hardware.finish).toHaveBeenCalledOnce()
    expect(container.querySelector('[role=alert]')?.textContent).toContain('Stop playback')
    const bar = container.querySelector('[role=progressbar]')
    expect(bar).toBeTruthy()
    expect(primary().textContent).toBe('Try again')
    await act(async () => primary().click())
    expect(hardware.finish).toHaveBeenCalledTimes(2)
    expect(hardware.saved).toHaveLength(0)
    expect(container.querySelector('[role=progressbar]')).toBe(bar)
  } finally {
    await act(() => root.unmount())
    if (link.getState().status === 'trial') await link.undo()
  }
})
