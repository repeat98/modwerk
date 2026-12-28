// SPDX-License-Identifier: GPL-3.0-or-later
// Match the exact USB download on this instrument, even when the name and
// version also exist on another machine. Read data only, never module code.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { MIDIVERB_USB } from '../src/engine/elektron/dt2-midiverb.ts'

const sha = data => createHash('sha256').update(data).digest('hex')
export function dt2RuntimePin(root, id, version, { machine = false } = {}) {
  if (!/^[a-z][a-z0-9-]*$/.test(id) || !/^\d+\.\d+\.\d+(?:-experimental(?:\.(?:0|[1-9]\d*))?)?$/.test(version))
    throw new Error('Invalid Digitakt II module identity')
  const rows = JSON.parse(readFileSync(join(root, 'src/engine/assets/digitakt-ii-module-packages.json'), 'utf8'))
    .packages.filter(row => row.id === id)
  const [pin] = rows
  const hosted = id === MIDIVERB_USB.id
  const path = 'digitakt-ii-modules/' + id + '/' + version + (hosted ? '.mwre' : '.mwrm')
  if (rows.length !== 1 || pin.version !== version || pin.path !== path || pin.module !== sha(id).slice(0, 8))
    throw new Error('Missing or inconsistent Digitakt II release pin for ' + id + ' ' + version)
  const bytes = readFileSync(join(root, 'public', path))
  if (pin.bytes !== bytes.length || pin.sha256 !== sha(bytes) || bytes.length < 32 ||
      bytes.toString('hex', 28, 32) !== pin.module || bytes.toString('ascii', 0, 4) !== (hosted ? 'MWRE' : 'MWRM'))
    throw new Error('Package identity, size or digest differs from ' + path)
  if (machine) {
    // ABI 9 stores a machine descriptor at the end of the image, after the four hooks.
    const length = bytes.readUInt32BE(8)
    const relocations = bytes.readUInt32BE(16)
    if (hosted || bytes.length < 120 || bytes.readUInt16BE(4) !== 9 || bytes.readUInt16BE(76) !== 0x4000 ||
      bytes.readUInt32BE(20) !== 4 || bytes.readUInt32BE(24) !== 0 || length < 24 ||
      bytes.length !== 96 + length + 4 * relocations || bytes.toString('latin1', 96 + length - 24, 96 + length - 20) !== 'DMC2')
      throw new Error('Expected a Digitakt II USB machine in ' + path)
  }
  if (hosted && (MIDIVERB_USB.module !== pin.module || MIDIVERB_USB.version !== version ||
      bytes.toString('ascii', 80, 88) !== 'DFX1MVRB' || bytes.readUInt32BE(92) + 96 !== MIDIVERB_USB.bytes))
    throw new Error('Midiverb engine differs from the member release')
  return { path: 'public/' + path, sha256: hosted ? MIDIVERB_USB.sha256 : pin.sha256, exportSha: pin.sha256 }
}
