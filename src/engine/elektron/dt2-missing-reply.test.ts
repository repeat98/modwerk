// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, expect, it, vi } from 'vitest'
import { UploadCommand } from '../elekloader/upload-wire'
import { controller } from '../test-fixtures/upload-controller'
import { DT2_BASE_VERSION, DT2_RUN, dt2BaseHasFx } from './dt2-base'
import { Dt2Link } from './dt2-unit-link'
import { pack7, u32, unpack7 } from './link-wire'
import { mcUploadBase } from './mc-link'
import type { MidiIn, MidiOut } from './os-upgrade-midi'

afterEach(() => { vi.useRealTimers() })

// The controller can process the frame but drop its reply when the USB ring
// is busy. The port stays connected and a fresh inventory read still works.
it.each(['chunk', 'verify', 'leave', 'accept', 'rollback'] as const)('explains a lost %s reply without repeating the write', async lost => {
  vi.useFakeTimers()
  const name = 'Digitakt II', unit = controller(0)
  const version = DT2_BASE_VERSION.split('.').reduce((n, digit) => n * 256 + Number(digit), 0)
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  let dropped = false, refreshed = false
  const uploads: number[] = []
  const output: MidiOut = { id: 'o', name, async send(data) {
    const cmd = data[7]
    let body: number[] | null = null
    if (cmd === 1) body = [1, ...Array(15).fill(0), DT2_RUN.crc, DT2_RUN.bytes, 1, version, dt2BaseHasFx() ? 0xe0000000 : 0].flatMap(u32)
    if (cmd === 0x35) {
      refreshed ||= dropped
      body = pack7(new Uint8Array(8))
    }
    if (cmd === 0x30) {
      const frame = unpack7(Uint8Array.from(data.slice(8, -1)))
      uploads.push(frame[7])
      const reply = await unit.transport.exchange(frame)
      if (frame[7] === UploadCommand[lost]) { dropped = true; return }
      reply.set(Buffer.from(mcUploadBase(DT2_RUN.crc), 'hex'), 48)
      body = pack7(reply)
    }
    input.onmidimessage?.({ data: Uint8Array.from([
      0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], cmd | 0x40, body ? 0 : 2, ...body ?? [], 0xf7,
    ]) })
  } }
  const link = new Dt2Link(async () => ({ inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) }))
  await link.connect()
  const sync = link.update('Set', [{ module: 'test', data: new Uint8Array(64) }]).then(async () => {
    if (link.getState().status === 'trial') await link[lost === 'rollback' ? 'undo' : 'keep']()
  })
  await vi.advanceTimersByTimeAsync(2100)
  await sync
  expect(dropped && refreshed).toBe(true)
  expect(uploads.slice(uploads.indexOf(UploadCommand[lost]))).toEqual([UploadCommand[lost]])
  const notice = link.getState().notice
  expect(notice?.tone).toBe('error')
  expect(notice?.text).toContain(lost === 'accept' ? 'save' : lost === 'rollback' ? 'Undo' : 'transfer')
  expect(notice?.text).toMatch(/stop.*10 seconds.*installed modules/i)
  expect(notice?.text).not.toContain('no further commands')
})
