// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Dt2Link } from './dt2-unit-link'
import { pack7, u32 } from './link-wire'
import type { MidiIn, MidiOut } from './os-upgrade-midi'

// Two units can have identical controller versions, counts and +Drive generations.
function ports(id: number, commands: number[], missing?: number) {
  const name = 'Elektron Digitakt II'
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  const bytes = new Uint8Array(32)
  bytes.set([0, 0, 0, 1, 0, 1, 1, 6, 0, 0, 0, id, 1, 1, 0, 0, id])
  const output: MidiOut = { id: 'o', name, send(data) {
    commands.push(data[7])
    if (data[7] === missing) return
    const body = data[7] === 1 ? [1, ...Array(11).fill(0), 1, 0, 0, 0, 123, 456, 0x10106, 0x201].flatMap(u32)
      : data[7] === 0x35 ? pack7(bytes) : null
    queueMicrotask(() => input.onmidimessage?.({ data: Uint8Array.from([
      0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], data[7] | 0x40, body ? 0 : 2, ...body ?? [], 0xf7,
    ]) }))
  } }
  return { inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) }
}
const changed = (access: EventTarget) => access.dispatchEvent(new Event('statechange'))

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('ignores state changes on other MIDI devices and open ports', async () => {
  const sent: number[] = [], access = Object.assign(new EventTarget(), ports(1, sent))
  const link = new Dt2Link(async () => access, async () => false)
  const stop = link.start()
  await link.connect()
  sent.length = 0
  access.inputs.set('k', { id: 'k', name: 'Keyboard', onmidimessage: null })
  changed(access)
  changed(access)
  await vi.advanceTimersByTimeAsync(500)
  expect(sent).toEqual([])
  await vi.advanceTimersByTimeAsync(1600)
  expect(sent).toEqual([1, 0x23])
  stop()
})

it('reads one fresh inventory after reconnecting, even when both units report the same generation', async () => {
  const sent: number[] = [], access = Object.assign(new EventTarget(), ports(1, sent))
  const link = new Dt2Link(async () => access, async () => false)
  const stop = link.start()
  await link.connect()
  await link.connect()
  expect(link.kept()?.[0].id).toBe('00000001')
  expect(link.getState().dt2Diagnostic?.activeSet.modules?.[0].id).toBe('00000001')
  sent.length = 0
  Object.assign(access, ports(2, sent))
  changed(access)
  expect(link.getState().dt2Diagnostic).toBeNull()
  changed(access)
  await vi.advanceTimersByTimeAsync(500)
  expect(link.kept()?.[0].id).toBe('00000002')
  expect(link.getState().dt2Diagnostic?.activeSet.modules?.[0].id).toBe('00000002')
  expect(sent).toEqual([1, 0x23, 0x35, 0x33])
  stop()
})

it.each([1, 0x35])('does not reuse the old diagnostic when command %# gets no reply', async missing => {
  const sent: number[] = [], access = Object.assign(new EventTarget(), ports(1, sent))
  const link = new Dt2Link(async () => access, async () => false)
  const stop = link.start()
  try {
    await link.connect()
    expect(link.getState().dt2Diagnostic?.build.layoutDigest).toBeNull()
    sent.length = 0
    Object.assign(access, ports(2, sent, missing))
    changed(access)
    expect(link.getState().dt2Diagnostic).toBeNull()
    await vi.advanceTimersByTimeAsync(2100)
    expect(link.getState()).toMatchObject({ status: 'busy' })
    expect(link.getState().dt2Diagnostic).toBeUndefined()
    expect(sent).toEqual(missing === 1 ? [1] : [1, 0x23, 0x35])
  } finally { stop() }
})

it('drops the previous MIDI subscription and refreshes after the last view returns', async () => {
  const sent: number[] = [], first = Object.assign(new EventTarget(), ports(1, sent))
  const second = Object.assign(new EventTarget(), ports(2, sent))
  const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValue(second)
  const link = new Dt2Link(request, async () => false)
  const stop = link.start()
  await link.connect()
  await link.connect()
  sent.length = 0
  first.outputs.clear()
  changed(first)
  await vi.advanceTimersByTimeAsync(500)
  expect(sent).toEqual([])
  stop()
  Object.assign(second, ports(3, sent))
  changed(second)
  await vi.advanceTimersByTimeAsync(3000)
  expect(sent).toEqual([])
  const detach = link.start()
  await vi.advanceTimersByTimeAsync(2200)
  expect(link.kept()?.[0].id).toBe('00000003')
  expect(sent.filter(command => command === 0x35)).toHaveLength(1)
  detach()
})

it('leaves MIDI alone if permission arrives after the last view closed', async () => {
  const sent: number[] = [], access = Object.assign(new EventTarget(), ports(1, sent))
  const link = new Dt2Link(async () => access, async () => false)
  const stop = link.start()
  const pending = link.connect()
  stop()
  await pending
  changed(access)
  await vi.advanceTimersByTimeAsync(3000)
  expect(sent).toEqual([])
  expect(link.getState().status).toBe('idle')
})

const uploads = vi.hoisted(() => ({ finish: vi.fn(), hello: vi.fn() }))
vi.mock('./mc-link', async original => ({
  ...await original<typeof import('./mc-link')>(),
  mcPublish: async () => ({ phase: 'trial' }),
  mcFinish: uploads.finish,
  mcUploadSession: uploads.hello,
}))

it('never sends a save or recovery to a replacement unit', async () => {
  uploads.finish.mockReset().mockResolvedValue({ phase: 'normal' })
  uploads.hello.mockReset()
  const sent: number[] = [], access = Object.assign(new EventTarget(), ports(1, sent))
  const link = new Dt2Link(async () => access, async () => false)
  const stop = link.start()
  await link.connect()
  link.subscribe(() => {
    if (link.getState().status === 'finishing') {
      Object.assign(access, ports(2, sent))
      changed(access)
    }
  })
  await link.installModules('Set', [{ module: 'test', data: new Uint8Array(32) }])
  expect(uploads.finish).not.toHaveBeenCalled()
  expect(uploads.hello).not.toHaveBeenCalled()
  expect(link.getState().notice?.tone).toBe('error')
  await vi.advanceTimersByTimeAsync(2200)
  expect(link.kept()?.[0].id).toBe('00000002')
  stop()
})
