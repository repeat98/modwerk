// SPDX-License-Identifier: GPL-3.0-or-later
// Build one engine at a time. The base gets only the fixed dispatch contract.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fxSlot, FX_CAPTURE, FX_TAGS } from '../src/engine/elektron/dt2-fx-slots.ts'
import { assembleSharc } from '../src/engine/elektron/sharc-asm.ts'
import { buildEffects, readEffects, fxRecordsSource, fxContributions } from './dt2-effects.mjs'

const digest = data => createHash('sha256').update(data).digest('hex')
export function runtimeEffects(base) {
  const effects = readEffects(base, ['sdk/digitakt-ii'])
  if (effects.length !== FX_TAGS.length || effects.some(({ doc }, i) => doc.tag !== FX_TAGS[i] || !doc.sound ||
      !!doc.sendOnly !== fxSlot(i).sendOnly || !!doc.trackOnly !== (doc.tag === 'SCAT'))) throw new Error('The core_fx order or placement changed. Assign a new FX ABI before building.')
  return effects
}

export async function fxPackage(effect, index, base) {
  const slot = fxSlot(index)
  if (effect.doc.tag !== slot.tag) throw new Error('Effect in the wrong slot')
  const start = slot.address, end = start + slot.bytes
  const memory = { code: start + 16, data: start + (slot.tag === 'MVRB' ? 0x5000 : slot.tag === 'SCAT' ? 0x3800 : 0x2400), l2State: end, end: end + 0x10000 }
  const ring = slot.tag === 'SCAT' ? FX_CAPTURE : undefined
  if (ring && (ring.STATE !== slot.state || ring.STRIDE !== slot.capacity ||
      ring.DDR < 0x9d500000 || ring.DDR + 64 + ring.TRACKS * (192384 + 64) > 0x9f000000))
    throw new Error('Invalid capture layout')
  const part = await buildEffects(base, undefined, { effect, memory, ring })
  const { c, init } = part
  if (part.block > slot.capacity) throw new Error(slot.tag + ' needs more state than its slot provides')
  const image = Buffer.alloc(slot.bytes)
  const jumps = assembleSharc('.code ' + start + '\nJUMP ' + c + '\nJUMP ' + init + '\n').blocks[0].bytes
  image.set(jumps)
  let length = 0
  for (const { address, data } of part.allocations) {
    const bytes = Buffer.from(data, 'base64')
    if (address < memory.code || address + bytes.length > end) throw new Error(slot.tag + ' exceeds its slot')
    image.set(bytes, address - start)
    length = Math.max(length, address - start + bytes.length)
  }
  for (const pc of [c, init]) {
    const at = start + (pc - slot.c) * 2
    if (!part.allocations.some(block => block.code && at >= block.address && at + 6 <= block.address + Buffer.from(block.data, 'base64').length))
      throw new Error(slot.tag + ' entry outside code')
  }
  // ABI 9 requires feature 0x8000, so an older controller refuses this module.
  // The payload is data to the controller. It has no controller hooks or stock sites.
  const id = effect.folder, module = digest(id).slice(0, 8)
  const bytes = Math.ceil(length / 32) * 32
  const header = Buffer.alloc(96)
  header.write('MWRM')
  header.writeUInt16BE(9, 4)
  header.writeUInt32BE(bytes + 16, 8)
  header.write(module, 28, 'hex')
  header.write(effect.doc.name, 50)
  header.writeUInt16BE(1, 66)
  header.writeUInt16BE(0x8000, 76)
  header.write('DFX1' + slot.tag, 80)
  header.writeUInt32BE(index + 1, 88)
  header.writeUInt32BE(bytes, 92)
  return Buffer.concat([header, image.subarray(0, bytes)])
}

export async function buildPackages(out, base) {
  const rows = []
  for (const [index, effect] of runtimeEffects(base).entries()) {
    const data = await fxPackage(effect, index, base)
    const id = effect.folder, version = effect.doc.version ?? '0.1.0-experimental'
    if (!/^\d+\.\d+\.\d+(-experimental)?$/.test(version)) throw new Error('Invalid FX version')
    const path = 'digitakt-ii-modules/' + id + '/' + version + '.mwrm'
    mkdirSync(join(out, 'digitakt-ii-modules', id), { recursive: true })
    writeFileSync(join(out, path), data)
    rows.push({ id, version, name: effect.doc.name, module: data.subarray(28, 32).toString('hex'), bytes: data.length, sha256: digest(data), path })
  }
  return rows
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, out] = process.argv.slice(2)
  if (command === 'base' && out) {
    runtimeEffects()
    writeFileSync(out, JSON.stringify({ version: 3, sends: true, slots: FX_TAGS }))
  } else if (command === 'records' && out) {
    const effects = runtimeEffects()
    writeFileSync(out, fxRecordsSource(effects))
    console.log(JSON.stringify(fxContributions(effects)))
  } else if (command === 'packages' && out) {
    console.log(JSON.stringify(await buildPackages(out)))
  } else throw new Error('Expected base FILE or packages DIRECTORY')
}
