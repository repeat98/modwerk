// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createFrontendTools } from './frontend-mcp.mjs'
import * as bridge from './frontend-mcp-bridge.ts'

const initial = { phase: 'normal', base: 'base', session: 'one', active: 'saved', generation: 4, currentTransaction: 1, lastTransaction: 1 }
const started = { ...initial, phase: 'trial', active: 'candidate', generation: 5, currentTransaction: 2, lastTransaction: 2 }
const review = () => tools.call('device_review', { moduleIds: ['remove:test'] })
const start = async () => tools.call('device_trial', { review: (await review()).review })
let tools, folder, controller

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'modwerk-trial-'))
  const call = Object.assign(async () => new Uint8Array(), { setOf: () => ({ crc: 123, bytes: 32 }) })
  controller = {
    status: initial, stage: vi.fn(), activate: vi.fn(), adopt: vi.fn(() => true),
    startTrial: async () => (controller.status = started),
    holdTrial: vi.fn(),
    accept: vi.fn(), rollback: vi.fn(),
    leaveUploadMode: vi.fn(async () => (controller.status = { ...controller.status, phase: 'normal' })),
  }
  vi.spyOn(bridge.UploadSession, 'connect').mockResolvedValue(controller)
  const frontend = {
    ...bridge,
    withElektron: async (_access, _timeout, work) => ({ machine: 'digitakt-ii', out: await work(call) }),
    mcModules: async () => [],
  }
  tools = await createFrontendTools({ dataDir: folder, elektronMidi: true, allowDeviceWrites: true }, frontend, { elektronAccess: async () => ({}) })
})

afterEach(async () => {
  await tools?.close()
  vi.restoreAllMocks()
  vi.useRealTimers()
  await rm(folder, { recursive: true, force: true })
})

it.each([{ session: 'two' }, { generation: 6 }, { currentTransaction: 2 }, { lastTransaction: 2 }, { phase: 'ready' }])(
  'checks the reviewed device before staging when the same set reports %j', async changed => {
    const plan = await review()
    controller.status = { ...initial, ...changed }
    await expect(tools.call('device_trial', { review: plan.review })).rejects.toThrow(/changed after review/)
    expect(controller.stage).not.toHaveBeenCalled()
  })

for (const action of ['device_keep', 'device_undo']) {
  it.each([{ currentTransaction: 3 }, { base: 'other' }, { session: 'two' }, { active: 'other' },
    { phase: 'normal', generation: 7 }, { phase: 'ready', currentTransaction: 3 }, { phase: 'pending', generation: 7 }])(
    action + ' leaves a different transaction alone when it reports %j', async changed => {
      const { trial } = await start()
      controller.status = { ...started, ...changed }
      await expect(tools.call(action, { trial })).rejects.toThrow(/trial changed/)
      expect(controller.adopt).not.toHaveBeenCalled()
      expect(controller.leaveUploadMode).not.toHaveBeenCalled()
      await expect(tools.call(action, { trial })).rejects.toThrow(/matching authorized/)
      controller.status = initial
      expect(await review()).toHaveProperty('review')
    })
}

it('stops pinging a replacement and never leaves its upload mode', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const { trial } = await start()
  controller.status = { ...started, currentTransaction: 3, phase: 'ready' }
  await vi.advanceTimersByTimeAsync(9300)
  await expect(tools.call('device_keep', { trial })).rejects.toThrow(/trial changed/)
  expect(bridge.UploadSession.connect).toHaveBeenCalledTimes(3)
  expect(controller.leaveUploadMode).not.toHaveBeenCalled()
})

it('recovers a lost reply when a Keep and its previous set have the same digest', async () => {
  controller.status = { ...initial, active: started.active }
  const { trial } = await start()
  controller.status = { ...started, phase: 'ready' }
  expect(await tools.call('device_keep', { trial })).toMatchObject({ kept: true, completed: true, phase: 'normal' })
  expect(controller.leaveUploadMode).toHaveBeenCalledOnce()
  expect(controller.adopt).not.toHaveBeenCalled()
})

it('resumes the same pending transaction after losing the hold reply', async () => {
  const { trial } = await start()
  controller.status = { ...started, phase: 'pending' }
  expect(await tools.call('device_keep', { trial })).toMatchObject({ kept: true, completed: true, phase: 'normal' })
  expect(controller.accept).toHaveBeenCalledOnce()
  expect(controller.holdTrial).not.toHaveBeenCalled()
})
