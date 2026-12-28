// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, expect, it, vi } from 'vitest'
import { DT2_BASE_VERSION, DT2_RUN } from './dt2-base'
import { Dt2Link } from './dt2-unit-link'
import { u32 } from './link-wire'
import { mcUploadBase } from './mc-link'

const unit = vi.hoisted(() => ({ missing: false, display: vi.fn(), hello: vi.fn(), stage: vi.fn() }))
vi.mock('./dt2-base', async original => ({
  ...await original<typeof import('./dt2-base')>(), dt2CanSyncFx: () => true,
}))
vi.mock('./mc-link', async original => ({
  ...await original<typeof import('./mc-link')>(), mcPublish: unit.stage, mcUploadSession: unit.hello,
}))
vi.mock('./dt2-link', async original => ({
  ...await original<typeof import('./dt2-link')>(),
  dt2SyncDisplay: unit.display, dt2Modules: async () => null,
  dt2Set: async () => unit.missing ? [] : [{ id: '00000001', on: true, live: true, sha: 'aa'.repeat(16) }],
  withDt2: async (_access: unknown, _ms: number, run: (call: (command: number) => Promise<Uint8Array | null>) => Promise<unknown>) => {
    const version = DT2_BASE_VERSION.split('.').reduce((n, v) => n * 256 + Number(v), 0)
    return run(async command => command === 1 ? Uint8Array.from([1, ...Array(11).fill(0), unit.missing ? 0 : 1,
      0, 0, 0, DT2_RUN.crc, DT2_RUN.bytes, 0x10106, version, 0xe0000000, 0, 1].flatMap(u32)) : null)
  },
}))

afterEach(() => { vi.resetAllMocks(); unit.missing = false })

it.each(['removal', 'trial', 'pending', 'receiving', 'ready'])('leaves the display alone after a late %s', async phase => {
  const name = 'Digitakt II'
  const link = new Dt2Link(async () => ({
    inputs: new Map([['i', { id: 'i', name, onmidimessage: null }]]),
    outputs: new Map([['o', { id: 'o', name, send() {} }]]),
  }))
  await link.connect()
  expect(link.getState().status).toBe('ready')
  unit.missing = phase === 'removal'
  unit.hello.mockResolvedValue({ status: { base: mcUploadBase(DT2_RUN.crc), phase } })
  await link.installModules('Set', [{ module: 'test', data: new Uint8Array(32) }])
  expect(unit.hello).toHaveBeenCalledTimes(unit.missing ? 0 : 1)
  expect(unit.display).not.toHaveBeenCalled()
  expect(unit.stage).not.toHaveBeenCalled()
  expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error' } })
})
