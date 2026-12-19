// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DT2_BASE_VERSION, DT2_RUN } from './dt2-base'
import { parseDt2Ident, type Dt2SetModule } from './dt2-link'
import { Dt2Link } from './dt2-unit-link'
import { u32 } from './link-wire'
import { mcUploadBase } from './mc-link'

const unit = vi.hoisted(() => ({
  live: [] as Dt2SetModule[], count: 0, fx: false, staged: vi.fn(), hello: vi.fn(), sent: vi.fn(),
}))
function ident() {
  const version = DT2_BASE_VERSION.split('.').reduce((n, v) => n * 256 + Number(v), 0)
  return Uint8Array.from([1, ...Array(11).fill(0), unit.live.length, 0, 0, 0,
    DT2_RUN.crc, DT2_RUN.bytes, unit.count * 256 + 6, version, unit.fx ? 0xe0000000 : 0].flatMap(u32))
}
vi.mock('./dt2-base', async original => ({
  ...await original<typeof import('./dt2-base')>(), dt2BaseHasFx: () => true,
}))
vi.mock('./dt2-link', async original => ({
  ...await original<typeof import('./dt2-link')>(),
  dt2Set: async () => [...unit.live], dt2Modules: async () => null,
  readDt2Identity: async () => { unit.sent(); return parseDt2Ident(ident()) },
  withDt2: async (_access: unknown, _ms: number, run: (call: (command: number) => Promise<Uint8Array | null>) => Promise<unknown>) =>
    run(async command => { unit.sent(); return command === 1 ? ident() : null }),
}))
vi.mock('./mc-link', async original => ({
  ...await original<typeof import('./mc-link')>(),
  mcPublish: unit.staged, mcFinish: async () => ({ phase: 'normal' }), mcUploadSession: unit.hello,
}))

const name = 'Digitakt II'
const access = {
  inputs: new Map([['i', { id: 'i', name, onmidimessage: null }]]),
  outputs: new Map([['o', { id: 'o', name, send() {} }]]),
}
const link = () => new Dt2Link(async () => access)
const change = [{ module: 'test', data: new Uint8Array(32) }]
const row = { id: '00000001', on: true, live: true, sha: 'aa'.repeat(16) }

beforeEach(() => {
  unit.live = []
  unit.count = 0
  unit.fx = false
  unit.staged.mockResolvedValue({ phase: 'trial' })
  // Deterministic browser lock with contention reported immediately.
  let held = false
  const locks = { async request(_name: string, _options: object, job: () => Promise<void>) {
    if (held) throw new Error('Already locked.')
    held = true
    try { await job() } finally { held = false }
  } }
  vi.stubGlobal('window', { navigator: { locks } })
})
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

it.each(['save', 'close', 'install'] as const)('leaves other tabs silent until %s releases the line', async end => {
  const owner = link(), other = link()
  await owner.connect()
  await other.connect()
  const close = owner.start()
  await owner.retry()
  const free = end === 'install' ? await owner.hold() : undefined
  let resume!: () => void
  let saving
  if (free) await owner.checkInstall(access, true)
  else {
    const gate = new Promise<void>(resolve => { resume = resolve })
    unit.staged.mockImplementationOnce(async () => { await gate; return { phase: 'trial' } })
    saving = owner.installModules('Set', change)
    await vi.waitFor(() => expect(unit.staged).toHaveBeenCalledOnce())
  }
  unit.sent.mockClear()
  await other.installModules('Set', change)
  expect(other.getState().notice?.text).toMatch(/another.*tab/i)
  await expect(other.checkInstall(access, true)).rejects.toThrow(/another.*tab/i)
  await other.retry()
  expect(other.getState().status).toBe('busy')
  expect(unit.sent).not.toHaveBeenCalled()
  expect(unit.staged).toHaveBeenCalledTimes(free ? 0 : 1)
  if (end === 'close') close()
  resume?.()
  await saving
  free?.()
  if (end !== 'close') close()
  await other.retry()
  expect(other.getState().status).toBe('ready')
})

it('releases the line after a failed transfer or a failed installer preflight', async () => {
  const owner = link(), other = link()
  await owner.connect()
  unit.staged.mockRejectedValueOnce(new Error('Lost contact.'))
  await owner.installModules('Mix', change)
  const free = await owner.hold()
  unit.live = [row]
  unit.count = 1
  await expect(owner.checkInstall(access, true)).rejects.toThrow(/changed/)
  await other.connect()
  expect(other.getState().status).toBe('ready')
  free()
})

it.each([{ live: [] }, { live: [{ ...row, sha: '' }] }])('checks again after an unconfirmed live list %#', async ({ live }) => {
  const other = link()
  unit.count = 1
  unit.live = live
  await other.connect()
  expect(other.getState().identity?.dt2RestoreMessage).toMatch(/sync/)
  await other.installModules('Mix', change)
  expect(unit.staged).not.toHaveBeenCalled()
  await expect(other.checkInstall(access, true)).rejects.toThrow(/sync|changed/)
  unit.live = [row]
  await other.retry()
  expect(other.getState().identity?.dt2Restore).toBeUndefined()
  expect(other.kept()).toEqual([row])
})

it('probes for a trial of a previously saved version only on explicit FX base install', async () => {
  const other = link()
  unit.fx = true
  unit.live = [row]
  unit.count = 1
  await other.connect()
  await other.retry()
  expect(unit.hello).not.toHaveBeenCalled()
  const base = mcUploadBase(DT2_RUN.crc)
  unit.hello.mockResolvedValueOnce({ status: { phase: 'trial', base } })
  await expect(other.checkInstall(access, true)).rejects.toThrow(/transfer/)
  unit.hello.mockResolvedValueOnce({ status: { phase: 'normal', base } })
  await other.checkInstall(access, true)
})
