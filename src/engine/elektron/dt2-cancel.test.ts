// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { UploadCommand, type UploadCommandName } from '../elekloader/upload-wire'
import { controller, old } from '../test-fixtures/upload-controller'
import { DT2_BASE_VERSION, DT2_RUN, dt2BaseHasFx } from './dt2-base'
import { Dt2Link } from './dt2-unit-link'
import { pack7, u32, unpack7 } from './link-wire'
import { mcUploadBase } from './mc-link'
import type { MidiIn, MidiOut } from './os-upgrade-midi'

// Cancel with one request still outstanding. Even a slow acknowledgement must
// arrive before the browser cleans up the candidate or returns to the set.
async function interrupt(at: UploadCommandName, refuseAbort = false) {
  const name = 'Digitakt II', unit = controller(0), commands: number[] = []
  const version = DT2_BASE_VERSION.split('.').reduce((n, digit) => n * 256 + Number(digit), 0)
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  let pending = false, overlap = false
  const output: MidiOut = { id: 'o', name, async send(data) {
    if (pending) overlap = true
    pending = true
    const cmd = data[7]
    let body: number[] | null = null
    if (cmd === 1) body = [1, ...Array(15).fill(0), DT2_RUN.crc, DT2_RUN.bytes, 1, version, dt2BaseHasFx() ? 0xe0000000 : 0].flatMap(u32)
    if (cmd === 0x35) body = pack7(new Uint8Array(8))
    if (cmd === 0x30) {
      const frame = unpack7(Uint8Array.from(data.slice(8, -1))), action = frame[7]
      commands.push(action)
      if (action === UploadCommand[at]) link.cancel()
      if (action !== UploadCommand.abort || !refuseAbort) {
        const reply = await unit.transport.exchange(frame)
        reply.set(Buffer.from(mcUploadBase(DT2_RUN.crc), 'hex'), 48)
        body = pack7(reply)
      }
    }
    queueMicrotask(() => {
      pending = false
      input.onmidimessage?.({ data: Uint8Array.from([
        0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], cmd | 0x40, body ? 0 : 2, ...body ?? [], 0xf7,
      ]) })
    })
  } }
  const link = new Dt2Link(async () => ({ inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) }))
  await link.connect()
  await link.installModules('Example', [{ module: 'test', data: new Uint8Array(6000) }])
  expect(overlap).toBe(false)
  expect(commands).toContain(UploadCommand[at])
  expect(commands).not.toContain(UploadCommand.commit)
  expect(unit.state.active).toBe(old)
  expect(link.getState().notice?.tone).toBe('error')
  return { commands, unit, message: link.getState().notice?.text }
}

it.each(['enter', 'begin', 'chunk', 'verify'] as const)('stops a Digitakt II transfer at the %s acknowledgement', async at => {
  const { commands, unit, message } = await interrupt(at)
  const after = commands.slice(commands.indexOf(UploadCommand[at]) + 1)
  expect(after).toEqual(at === 'enter' ? [UploadCommand.leave] : [UploadCommand.abort, UploadCommand.leave])
  expect(unit.state).toMatchObject({ phase: 'normal', generation: 0, received: 0 })
  expect(message).toContain('Cancelled')
})

it('does not claim a cancellation when cleanup was refused', async () => {
  const { commands, message } = await interrupt('chunk', true)
  expect(commands.at(-1)).toBe(UploadCommand.abort)
  expect(message).not.toContain('Cancelled')
})
