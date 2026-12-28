// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, expect, it, vi } from 'vitest'
import { UploadSession } from '../elekloader/upload-session'
import type { UploadStatus } from '../elekloader/upload-wire'
import { Dt2Link } from './dt2-unit-link'
import { u32 } from './link-wire'
import type { McCall } from './mc-link'

const unit = vi.hoisted(() => ({ start: vi.fn(), display: vi.fn() }))
vi.mock('./mc-link', async original => ({ ...await original<typeof import('./mc-link')>(), mcPublish: unit.start }))
vi.mock('./dt2-link', async original => ({
  ...await original<typeof import('./dt2-link')>(),
  dt2Set: async () => [],
  dt2Modules: async () => null,
  withDt2: async (_access: unknown, _timeout: number, run: (call: McCall) => Promise<unknown>) => {
    const set = { crc: 0x5dca65cf, bytes: 62172 }
    const call: McCall = async (command, body) => {
      if (command === 0x36) { unit.display(body); return new Uint8Array() }
      return command === 1 ? Uint8Array.from([1, ...Array(15).fill(0), set.crc, set.bytes, 6, 0x200, 0, 0, 1].flatMap(u32)) : null
    }
    call.setOf = () => set
    return run(call)
  },
}))

const started = { phase: 'trial', currentTransaction: 8, session: 'session', generation: 3, active: 'set', base: 'base' } as UploadStatus
async function transfer(replacement: Partial<UploadStatus>, count = 1) {
  vi.useFakeTimers()
  const name = 'Digitakt II'
  const link = new Dt2Link(async () => ({
    inputs: new Map([['i', { id: 'i', name, onmidimessage: null }]]),
    outputs: new Map([['o', { id: 'o', name, send() {} }]]),
  }))
  const adopt = vi.fn(() => true)
  const hello = vi.spyOn(UploadSession, 'connect').mockResolvedValue({
    status: { ...started, ...replacement }, adopt,
  } as unknown as UploadSession)
  unit.start.mockResolvedValue(started)
  await link.connect()
  await link.installModules('Set', Array.from({ length: count }, (_, i) => ({ module: 'test-' + i, data: new Uint8Array(32) })))
  return { link, hello, adopt }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.useRealTimers()
})

{
  it.each([{ currentTransaction: 9 }, { session: 'new' }, { generation: 5 }, { active: 'other' },
    { base: 'other' }, { phase: 'normal' as const }])('refuses to save when the same MIDI pair reports %j', async changed => {
    const { link, adopt } = await transfer(changed)
    expect(adopt).not.toHaveBeenCalled()
    expect(unit.display.mock.calls).toEqual([[[1, 1]]])
    expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error', text: expect.stringMatching(/transfer changed/) } })
  })
}

it('leaves a replacement trial alone during an automatic save and cleanup', async () => {
  const { link, hello, adopt } = await transfer({ currentTransaction: 9 }, 2)
  expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error' } })
  expect(unit.start).toHaveBeenCalledOnce()
  expect(hello).toHaveBeenCalledOnce()
  expect(adopt).not.toHaveBeenCalled()
  expect(unit.display.mock.calls).toEqual([[[1, 2]]])
})

it('never pings or adopts another transfer', async () => {
  const { link, hello, adopt } = await transfer({ currentTransaction: 9 })
  await vi.advanceTimersByTimeAsync(9300)
  expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error' } })
  expect(hello).toHaveBeenCalledOnce()
  expect(adopt).not.toHaveBeenCalled()
  expect(unit.display.mock.calls).toEqual([[[1, 1]]])
})

it('does not hold a decision open or send heartbeats after the operation', async () => {
  const { link, hello } = await transfer({ phase: 'normal' })
  await vi.advanceTimersByTimeAsync(9300)
  expect(link.getState().status).toBe('ready')
  expect(hello).toHaveBeenCalledOnce()
  expect(link).not.toHaveProperty('update')
  expect(link).not.toHaveProperty('keep')
  expect(link).not.toHaveProperty('undo')
})
