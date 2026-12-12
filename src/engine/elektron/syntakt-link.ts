// SPDX-License-Identifier: GPL-3.0-or-later
import { DEVICE_LOG_IMAGE_BYTES, parseDeviceLog } from '../elekloader/device-log.ts'
import { askLink, get32, LinkError, u32, unpack7, type LinkLine } from './link-wire.ts'
import { findUnit, midiLine, type MidiAccessLike } from './os-upgrade-midi.ts'

const IDENT = 0x01, DIAG = 0x22, LOAD = 0x23, LOG = 0x24
const BAD_REQUEST = 2, LOG_CHUNK = 128

async function withSyntaktLine<T>(access: MidiAccessLike, read: (line: LinkLine) => Promise<T>): Promise<T> {
  const unit = findUnit(access, 'Syntakt')
  if (!unit) throw new Error('Connect exactly one Syntakt USB MIDI input and output.')
  const line = midiLine(unit.input, unit.output)
  try { return await read(line) }
  finally { line.close() }
}

/** Read the identity of the experimental Modwerk base over the shared SysEx link. */
export async function readSyntaktIdentity(access: MidiAccessLike, timeoutMs = 2000) {
  return withSyntaktLine(access, async line => {
    const reply = await askLink(line, IDENT, [], { timeoutMs, label: 'Syntakt identity' })
    const build = new TextDecoder().decode(reply.subarray(3))
    if (reply.length !== 7 || reply[0] !== 0x16 || reply[1] > 99 || reply[2] > 99 || !/^[A-Z0-9]{4}$/.test(build))
      throw new Error('The Syntakt link returned an invalid identity.')
    return { machine: 'syntakt', base: 'Modwerk', build, stock: `${reply[1]}.${String(reply[2]).padStart(2, '0')}` }
  })
}

export async function readSyntaktLoad(access: MidiAccessLike, timeoutMs = 2000) {
  return withSyntaktLine(access, async line => {
    try {
      const payload = await askLink(line, LOAD, [], { timeoutMs, label: 'Syntakt load' })
      if (payload.length !== 25) throw new Error('The Syntakt link returned invalid audio load.')
      return { average: get32(payload, 0), windowPeak: get32(payload, 5), peak: get32(payload, 10),
        windows: get32(payload, 15), blocks: get32(payload, 20) }
    } catch (error) {
      if (error instanceof LinkError && error.status === BAD_REQUEST) return 'unsupported' as const
      throw error
    }
  })
}

async function readLogBounds(line: LinkLine, timeoutMs: number) {
  const place = await askLink(line, DIAG, [], { timeoutMs, label: 'Syntakt diag' })
  const size = get32(place, 5)
  if (place.length !== 10 || place[4] > 15 || place[9] > 15 || size < 20 || size > DEVICE_LOG_IMAGE_BYTES)
    throw new Error('The Syntakt link returned an invalid log location.')
  return { address: get32(place, 0), size }
}

export async function readSyntaktDiag(access: MidiAccessLike, timeoutMs = 2000) {
  return withSyntaktLine(access, line => readLogBounds(line, timeoutMs))
}

export async function readSyntaktLog(access: MidiAccessLike, timeoutMs = 2000) {
  return withSyntaktLine(access, async line => {
    const { size } = await readLogBounds(line, timeoutMs)
    // The device exposes the MWDG v2 RAM log. The parser also accepts the
    // Octatrack's optional crash/stall records, which are absent here.
    const image = new Uint8Array(DEVICE_LOG_IMAGE_BYTES)
    for (let offset = 0; offset < size; offset += LOG_CHUNK) {
      const count = Math.min(LOG_CHUNK, size - offset)
      const reply = await askLink(line, LOG, [...u32(offset), ...u32(count)], { timeoutMs, label: 'Syntakt log' })
      if (reply.length !== 10 + Math.ceil(count * 8 / 7) || get32(reply, 0) !== offset || get32(reply, 5) !== count)
        throw new Error('The Syntakt link returned an invalid log block.')
      image.set(unpack7(reply.subarray(10)), offset)
    }
    const log = parseDeviceLog(image)
    if (!log) throw new Error('The Syntakt link returned an invalid diagnostics log.')
    return log
  })
}
