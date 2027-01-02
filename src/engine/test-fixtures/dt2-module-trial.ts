// SPDX-License-Identifier: GPL-3.0-or-later
import type { Session } from '../../community/api'
import { UploadCommand, digestBytes } from '../elekloader/upload-wire'
import type { SetChange } from '../elekloader/octatrack-link'
import { DT2_BASE_VERSION, DT2_RUN } from '../elektron/dt2-base'
import { DT2_PACKAGES } from '../elektron/dt2-module-set'
import { Dt2Link } from '../elektron/dt2-unit-link'
import { sha } from '../elektron/bytes'
import { LINK_HEADER, get32, pack7, u32, unpack7 } from '../elektron/link-wire'
import { mcUploadBase } from '../elektron/mc-link'
import type { MidiIn, MidiOut } from '../elektron/os-upgrade-midi'
import { controller } from './upload-controller'

export const dt2TrialTester: Session = {
  available: true, admin: false,
  user: { id: 'tester', username: 'tester', displayName: 'Tester', verified: true, betaTester: true },
}
export const trialIds = ['track-names', 'chord-arp'] as const
export function trialPackage(id: string): SetChange {
  const pkg = DT2_PACKAGES.find(row => row.id === id)
  if (!pkg) throw new Error('Unknown fixture module ' + id)
  const data = new Uint8Array(64)
  data.set([0x4d, 0x57, 0x52, 0x4d])
  new DataView(data.buffer).setUint32(28, parseInt(pkg.module, 16))
  return { module: id, data }
}

export function simulatedDt2Trial(drop?: 'before' | 'after', savedGeneration = 1) {
  const unit = controller(0), name = 'Digitakt II'
  const access = Object.assign(new EventTarget(), { inputs: new Map<string, MidiIn>(), outputs: new Map<string, MidiOut>() })
  const uploads: number[] = [], kept = new Map<number, string>(), off = new Set<number>()
  const version = DT2_BASE_VERSION.split('.').reduce((n, digit) => n * 256 + Number(digit), 0)
  let module = 0, ticks = 100, generation = savedGeneration, missIdent = false
  let readDrop: { command: number; remaining: number } | undefined

  function attach(firstIdentMissing = false, firstSetStale = false) {
    missIdent = firstIdentMissing
    const input: MidiIn = { id: 'in', name, onmidimessage: null }
    const output: MidiOut = { id: 'out', name, async send(data) {
      const cmd = data[7]
      if (readDrop?.command === cmd && (cmd !== 0x35 || get32(Uint8Array.from(data), 8) === 0) && --readDrop.remaining === 0) {
        readDrop = undefined
        detach()
        return
      }
      const active = new Map([...kept].filter(([id]) => !off.has(id))), trial = ['pending', 'trial'].includes(unit.state.phase)
      if (trial && module) active.set(module, unit.state.digest)
      const stored = (generation << 16) | (kept.size << 8) | (kept.size ? 6 : 1)
      let body: number[] | undefined
      if (cmd === 1) {
        if (missIdent) { missIdent = false; return }
        body = [1, 1, 0, ++ticks, ...Array(8).fill(0), active.size, 0, 0, 0,
          DT2_RUN.crc, DT2_RUN.bytes, stored, version, 0xe0000000].flatMap(u32)
      }
      if (cmd === 0x33) {
        const bytes = new Uint8Array(20)
        new DataView(bytes.buffer).setUint32(12, active.size)
        bytes.set([0x4d, 0x57, 0x49, 0], 16)
        body = pack7(bytes)
      }
      if (cmd === 0x35) {
        const first = get32(Uint8Array.from(data), 8)
        const listed = trial ? active : kept
        const rows = [...listed].slice(first, first + 3)
        const bytes = new Uint8Array(8 + rows.length * 24), view = new DataView(bytes.buffer)
        view.setUint32(0, listed.size)
        view.setUint32(4, firstSetStale ? stored - 0x10000 : stored)
        firstSetStale = false
        rows.forEach(([id, digest], i) => {
          const offset = 8 + i * 24
          view.setUint32(offset, id)
          if (!off.has(id) || trial) bytes.set([1, 1], offset + 4)
          if (!trial) bytes.set(digestBytes(digest).subarray(0, 16), offset + 8)
        })
        body = pack7(bytes)
      }
      if (cmd === 0x30) {
        const frame = unpack7(Uint8Array.from(data.slice(8, -1))), action = frame[7]
        uploads.push(action)
        if (action === UploadCommand.chunk && new DataView(frame.buffer).getUint32(48) === 0)
          module = new DataView(frame.buffer).getUint32(52 + 28)
        if (action === UploadCommand.rollback && drop) {
          if (drop === 'after') await unit.transport.exchange(frame)
          detach()
          return
        }
        if (action === UploadCommand.accept) {
          kept.set(module, unit.state.digest)
          off.delete(module)
          generation++
          unit.state.phase = 'ready'
        }
        const reply = await unit.transport.exchange(frame)
        reply.set(digestBytes(mcUploadBase(DT2_RUN.crc)), 48)
        body = pack7(reply)
      }
      input.onmidimessage?.({ data: Uint8Array.from([...LINK_HEADER, data[6], cmd | 0x40, body ? 0 : 2, ...body ?? [], 0xf7]) })
    } }
    access.inputs.set('in', input)
    access.outputs.set('out', output)
    access.dispatchEvent(new Event('statechange'))
  }
  function detach() {
    access.inputs.clear()
    access.outputs.clear()
    access.dispatchEvent(new Event('statechange'))
  }
  function expire() { unit.state.phase = 'normal' }
  attach()
  const link = new Dt2Link(async () => access, async () => false, () => {})
  return { link, uploads, attach, detach, expire, saved: kept, dropOnRead(command: 1 | 0x35, occurrence = 1) {
    readDrop = { command, remaining: occurrence }
  }, seedSaved(id: string, digest: string, enabled = true) {
    const code = parseInt(id, 16)
    kept.set(code, digest)
    if (enabled) off.delete(code)
    else off.add(code)
  }, seed(change: SetChange) {
    kept.set(new DataView(change.data.buffer).getUint32(28), sha(change.data))
  } }
}
