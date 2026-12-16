// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, expect, it, vi } from 'vitest'
import { Dt2Link } from './dt2-unit-link'
import { u32 } from './link-wire'
import { sha } from './bytes'
import type { LinkState } from '../elekloader/octatrack-link'
import type { Dt2SetModule } from './dt2-link'

const unit = vi.hoisted(() => ({ saved: [] as Dt2SetModule[], trial: new Uint8Array(), display: false, messages: [] as number[][] }))
vi.mock('./dt2-link', async original => ({
  ...await original<typeof import('./dt2-link')>(),
  withDt2: async (_access: unknown, _timeout: number, run: (call: (command: number, body?: number[]) => Uint8Array | null) => Promise<unknown>) =>
    run((command, body) => {
      if (command === 0x36 && body) {
        unit.messages.push(body)
        return new Uint8Array()
      }
      return command === 1 ? Uint8Array.from([1, ...Array(10).fill(0), 1, unit.saved.length, 0, 0, 0,
        0x1d59a69d, 150756, (unit.saved.length << 8) | 6, 0x201, 0xe0000000, 0, Number(unit.display)].flatMap(u32)) : null
    }),
  dt2Set: async () => [...unit.saved],
  dt2Modules: async () => null,
}))
vi.mock('./mc-link', async original => ({
  ...await original<typeof import('./mc-link')>(),
  mcTry: async (_call: unknown, data: Uint8Array, progress: (received: number, total: number) => void) => {
    unit.trial = new Uint8Array(data)
    progress(16, 32)
    progress(32, 32)
    return { phase: 'trial' }
  },
  mcFinish: async (_call: unknown, keep: boolean) => {
    if (keep) unit.saved.push({ id: String(unit.trial[31]).padStart(8, '0'), sha: sha(unit.trial).slice(0, 32), live: true, on: true })
    return { phase: 'normal' }
  },
}))

afterEach(() => { vi.unstubAllEnvs(); unit.saved = []; unit.display = false; unit.messages = [] })

it.each([false, true])('keeps progress across saves and waits for the last read (disconnect %s)', async disconnect => {
  vi.stubEnv('MODE', 'dt2-preview')
  const name = 'Digitakt II'
  const outputs = new Map([['o', { id: 'o', name, send() {} }]])
  const link = new Dt2Link(async () => ({ inputs: new Map([['i', { id: 'i', name, onmidimessage: null }]]), outputs }))
  await link.connect()
  const states: LinkState[] = []
  link.subscribe(() => states.push(link.getState()))
  await link.update('My set', [1, 2, 3].map(n => ({ module: 'test-' + n, data: Uint8Array.from([...Array(31).fill(0), n]) })))
  expect(link.getState().status).toBe('trial')
  if (disconnect) outputs.clear()
  await link.keep()
  const progress = states.slice(0, -1).map(state => state.progress!)
  expect(progress).toEqual([...progress].sort((a, b) => a - b))
  expect(progress.every(n => n >= 0 && n < 1)).toBe(true)
  expect(states.filter(state => state.status === 'finishing').map(state => state.syncItem?.position)).toEqual([1, 2, 3])
  expect(states.slice(0, -1).some(state => state.status === 'ready')).toBe(false)
  expect(link.getState().notice?.tone).toBe(disconnect ? 'error' : 'success')
  if (!disconnect) expect(link.kept()).toHaveLength(3)
  expect(unit.messages).toEqual([])
})

it.each([false, true])('announces one batch, then one verified finish or abort (cancel %s)', async cancel => {
  vi.stubEnv('MODE', 'dt2-preview')
  unit.display = true
  const name = 'Digitakt II'
  const link = new Dt2Link(async () => ({
    inputs: new Map([['i', { id: 'i', name, onmidimessage: null }]]), outputs: new Map([['o', { id: 'o', name, send() {} }]]),
  }))
  await link.connect()
  const ids = Array.from({ length: 8 }, (_, i) => i + 1)
  if (cancel) link.subscribe(() => {
    const state = link.getState()
    if (state.syncItem?.position === 3 && state.status === 'sending' && state.progress! > 0.25) link.cancel()
  })
  await link.update('Eight modules', ids.map(n => ({ module: 'test-' + n, data: Uint8Array.from([...Array(31).fill(0), n]) })))
  if (!cancel) {
    expect(unit.messages).toEqual(ids.map(n => [n, 8]))
    await link.keep()
    expect(link.kept()).toHaveLength(8)
    expect(link.getState().notice?.tone).toBe('success')
    expect(unit.messages).toEqual([...ids.map(n => [n, 8]), [0, 8]])
  } else {
    expect(link.getState().notice?.tone).toBe('error')
    expect(link.kept()).toHaveLength(2)
    expect(unit.messages).toEqual([[1, 8], [2, 8], [3, 8], [0, 0]])
  }
})
