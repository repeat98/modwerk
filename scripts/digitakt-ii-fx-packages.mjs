// SPDX-License-Identifier: GPL-3.0-or-later
// Build one engine at a time. The base gets only the fixed dispatch contract.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fxSlot, FX_QVERB, FX_LAYOUT5_TAGS, FX_CAPTURE, FX_DEV_TAGS, FX_TAGS, FX_TANK } from '../src/engine/elektron/dt2-fx-slots.ts'
import { assembleSharc } from '../src/engine/elektron/sharc-asm.ts'
import { buildEffects, readEffect, readEffects, fxRecordsSource, fxContributions } from './dt2-effects.mjs'

const digest = data => createHash('sha256').update(data).digest('hex')
// The receiver checks the hash of the folder name as well as the four-character tag.
// Keep this identity stable when building with only one effect folder present.
const ids = ['fuzzbox', 'mackity', 'phaser', 'flanger', 'transient', 'vca160', 'fet76', 'resonator',
  'tuned-comb', 'vibrato', 'lofi2', 'airwindows-chorus', 'midiverb', 'scat-johnson', 'verberation', 'qverb']

function requireSlot({ folder, doc }, index) {
  const slot = fxSlot(index, index === FX_DEV_TAGS.length ? 5 : index === FX_TAGS.length)
  if (folder !== ids[index] || doc.tag !== slot.tag || !doc.sound ||
      doc.sendOnly !== slot.sendOnly || !!doc.trackOnly !== (slot.tag === 'SCAT'))
    throw new Error(folder + ': the core_fx identity or placement changed. Assign a new FX ABI before building.')
  return slot
}

export function runtimeEffect(id, base = fileURLToPath(new URL('../', import.meta.url))) {
  const index = ids.indexOf(id)
  if (index < 0) throw new Error('Unknown Digitakt II effect: ' + id)
  const paths = ['sdk/effects', 'sdk/digitakt-ii'].map(dir => join(base, dir, id))
    .filter(path => existsSync(join(path, 'effect.json')))
  if (paths.length !== 1) throw new Error('Expected exactly one Digitakt II source folder for ' + id)
  const effect = readEffect(paths[0])
  requireSlot(effect, index)
  return effect
}

export function runtimeEffects(base, extended = false) {
  if (extended === 5) {
    // Use the ordinary identities, including the reserved slot when its
    // optional source is absent. Never discover a private bank for a release.
    const extra = process.env.MODWERK_DT2_QVERB
    if (!extra) throw new Error('Specify the QVerb source directory for layout 5')
    const vrbn = existsSync(join(base ?? fileURLToPath(new URL('../', import.meta.url)), 'sdk/digitakt-ii/verberation/effect.json'))
    const effects = runtimeEffects(base, vrbn)
    if (!vrbn) effects.push({ reserved: true, symbol: 'reserved15', doc: { order: 24 } })
    const qverb = readEffect(resolve(extra))
    const slot = requireSlot(qverb, effects.length)
    if (qverb.doc.order !== 25 || qverb.doc.sound.stateBytes > slot.capacity ||
        FX_TANK.start + FX_TANK.channels * FX_TANK.stride > FX_QVERB.start ||
        FX_QVERB.start + FX_QVERB.stride * FX_QVERB.channels > 0x9f000000)
      throw new Error('Invalid QVerb development layout')
    return [...effects, qverb]
  }
  const all = readEffects(base, ['sdk/digitakt-ii'])
  const effects = extended ? all : all.filter(fx => fx.folder !== 'verberation')
  if (effects.length !== (extended ? FX_DEV_TAGS : FX_TAGS).length) throw new Error('The core_fx order or placement changed. Assign a new FX ABI before building.')
  effects.forEach((effect, index) => {
    requireSlot(effect, index)
    if (effect.doc.sound.stateBytes > fxSlot(index, extended).capacity)
      throw new Error(effect.folder + ' exceeds its state reservation')
  })
  return effects
}

export async function fxPackage(effect, index, base, engineOnly = false) {
  if (engineOnly && effect.folder !== 'midiverb') throw new Error('Only Midiverb has a separate bank')
  const slot = requireSlot(effect, index)
  const start = slot.address, end = start + slot.bytes
  const memory = { code: start + 16, data: start + (slot.tag === 'QVRB' ? 0xa000 : slot.tag === 'MVRB' ? 0x5000 : slot.tag === 'SCAT' ? 0x3800 : slot.tag === 'VRBN' ? 0x1f00 : 0x2400), l2State: end, end: end + 0x10000 }
  const ring = slot.tag === 'SCAT' ? FX_CAPTURE : undefined
  if (ring && (ring.STATE !== slot.state || ring.STRIDE !== slot.capacity ||
      ring.DDR < 0x9d500000 || ring.DDR + 64 + ring.TRACKS * (192384 + 64) > FX_TANK.start ||
      FX_TANK.start + FX_TANK.channels * FX_TANK.stride > 0x9f000000))
    throw new Error('Invalid capture layout')
  const part = await buildEffects(base, undefined, { effect, memory, ring, engineOnly })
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
  const data = Buffer.concat([header, image.subarray(0, bytes)])
  if (!engineOnly) return data
  // Only export the engine around the seven linked bank arrays. Never let
  // the linker layout file produce something the USB receiver can run.
  if (data.length !== 59552) throw new Error('Review the Midiverb bank layout and release pin')
  return Buffer.concat([Buffer.from('MWRE'), data.subarray(4, 20576), data.subarray(57988)])
}

// The source export compiles the control record for each effect. Its digest
// binds that record to the sound source, which the USB builder compiles separately.
export function effectControls(effect) {
  const sources = ['effect.json', ...readdirSync(join(effect.path, 'src'), { recursive: true })
    .filter(file => /\.(?:[chsS]|asm|inc)$/.test(file)).map(file => 'src/' + file.replaceAll('\\', '/'))]
    .sort().map(file => [file, digest(readFileSync(join(effect.path, file)))])
  return '/* SHARC source SHA-256 ' + digest(JSON.stringify(sources)) + ' */\n' + fxRecordsSource([effect])
}

export async function buildPackages(out, base, only) {
  const rows = []
  const effects = only === undefined ? runtimeEffects(base) : [runtimeEffect(only, base)]
  for (const effect of effects) {
    const data = await fxPackage(effect, ids.indexOf(effect.folder), base)
    const id = effect.folder, version = effect.doc.version ?? '0.1.0-experimental'
    const path = 'digitakt-ii-modules/' + id + '/' + version + '.mwrm'
    mkdirSync(join(out, 'digitakt-ii-modules', id), { recursive: true })
    writeFileSync(join(out, path), data)
    rows.push({ id, version, name: effect.doc.name, module: data.subarray(28, 32).toString('hex'), bytes: data.length, sha256: digest(data), path })
  }
  return rows
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2)
  const extended = (command === 'records' || command === 'base') &&
    (args.at(-1) === '--slot16' ? 5 : args.at(-1) === '--slot15')
  if (extended) args.pop()
  const out = args.length === 1 ? args[0] : undefined
  if (command === 'base' && out) {
    runtimeEffects(undefined, extended)
    writeFileSync(out, JSON.stringify({ version: extended === 5 ? 5 : extended ? 4 : 3, sends: true, slots: extended === 5 ? FX_LAYOUT5_TAGS : extended ? FX_DEV_TAGS : FX_TAGS }))
  } else if (command === 'records' && out) {
    const effects = runtimeEffects(undefined, extended)
    writeFileSync(out, fxRecordsSource(effects))
    console.log(JSON.stringify(fxContributions(effects)))
  } else if (command === 'packages' && out) {
    console.log(JSON.stringify(await buildPackages(out)))
  } else if (command === 'controls' && args.length === 1) {
    process.stdout.write(effectControls(runtimeEffect(args[0])))
  } else if (command === 'engine' && args.length === 2 && args[0] === 'midiverb') {
    writeFileSync(args[1], await fxPackage(runtimeEffect(args[0]), ids.indexOf(args[0]), undefined, true))
  } else if (command === 'package' && args.length === 2 && args.every(Boolean)) {
    const [id, dir] = args
    console.log(JSON.stringify(await buildPackages(dir, undefined, id)))
  } else throw new Error('Expected base FILE, records FILE, controls ID, packages DIRECTORY or package ID DIRECTORY')
}
