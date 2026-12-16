// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, expect, it, vi } from 'vitest'
import { UploadSession } from '../elekloader/upload-session'
import type { UploadStatus } from '../elekloader/upload-wire'
import { Dt2Link } from './dt2-unit-link'
import { u32 } from './link-wire'
import type { McCall } from './mc-link'

const unit = vi.hoisted(() => ({ start: vi.fn(), display: vi.fn() }))
vi.mock('./mc-link', async original => ({ ...await original<typeof import('./mc-link')>(), mcTry: unit.start }))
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
async function trial(replacement: Partial<UploadStatus>, count = 1) {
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
  await link.update('Set', Array.from({ length: count }, (_, i) => ({ module: 'test-' + i, data: new Uint8Array(32) })))
  return { link, hello, adopt }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.useRealTimers()
})

for (const action of ['keep', 'undo'] as const) {
  it.each([{ currentTransaction: 9 }, { session: 'new' }, { generation: 5 }, { active: 'other' },
    { base: 'other' }, { phase: 'normal' as const }])('refuses ' + action + ' when the same MIDI pair reports %j', async changed => {
    const { link, adopt } = await trial(changed)
    expect(link.getState().status).toBe('trial')
    await link[action]()
    expect(adopt).not.toHaveBeenCalled()
    expect(unit.display.mock.calls).toEqual([[[1, 1]]])
    expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error', text: expect.stringMatching(/trial changed/) } })
  })
}

it('leaves a replacement trial alone during an automatic save and cleanup', async () => {
  const { link, hello, adopt } = await trial({ currentTransaction: 9 }, 2)
  expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error' } })
  expect(unit.start).toHaveBeenCalledOnce()
  expect(hello).toHaveBeenCalledOnce()
  expect(adopt).not.toHaveBeenCalled()
  expect(unit.display.mock.calls).toEqual([[[1, 2]]])
})

it('stops pinging a replacement and discards a late decision', async () => {
  const { link, hello, adopt } = await trial({ currentTransaction: 9 })
  await vi.advanceTimersByTimeAsync(9300)
  expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error' } })
  await link.keep()
  expect(hello).toHaveBeenCalledOnce()
  expect(adopt).not.toHaveBeenCalled()
  expect(unit.display.mock.calls).toEqual([[[1, 1]]])
})

it('keeps refreshing the original trial while the player decides', async () => {
  const { link, hello } = await trial({})
  await vi.advanceTimersByTimeAsync(9300)
  expect(link.getState().status).toBe('trial')
  expect(hello).toHaveBeenCalledTimes(3)
})
