// SPDX-License-Identifier: GPL-3.0-or-later
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { dt2RuntimePin } from './digitakt-ii-runtime-pin.mjs'

it('matches a numbered USB machine to the exact export and requires its ABI and descriptor', () => {
  const root = mkdtempSync(join(tmpdir(), 'modwerk-machine-'))
  const sha = data => createHash('sha256').update(data).digest('hex')
  const id = 'pulse', version = '0.2.0-experimental.2', module = sha(id).slice(0, 8)
  const path = 'digitakt-ii-modules/pulse/' + version + '.mwrm'
  const pin = (v = version) => dt2RuntimePin(root, id, v, { machine: true })
  try {
    mkdirSync(join(root, 'src/engine/assets'), { recursive: true })
    mkdirSync(join(root, 'public/digitakt-ii-modules/pulse'), { recursive: true })
    const data = Buffer.alloc(160)
    data.write('MWRM')
    data.writeUInt16BE(9, 4)
    data.writeUInt32BE(64, 8)
    data.writeUInt32BE(4, 20)
    data.write(module, 28, 'hex')
    data.writeUInt16BE(0x4000, 76)
    data.write('DMC2', 136)
    const save = () => {
      const row = { id, version, path, module, bytes: data.length, sha256: sha(data) }
      writeFileSync(join(root, 'src/engine/assets/digitakt-ii-module-packages.json'), JSON.stringify({ packages: [row] }))
      writeFileSync(join(root, 'public', path), data)
    }
    save()
    expect(pin().sha256).toBe(sha(data))
    expect(() => pin('0.2.0-experimental.1')).toThrow(/inconsistent/)
    for (const bad of ['.02', '..', '.2/other', '.1.1', '.-1'])
      expect(() => pin('0.2.0-experimental' + bad)).toThrow(/Invalid/)
    for (const offset of [5, 11, 19, 23, 27, 76, 136]) {
      data[offset] ^= 1
      save()
      expect(() => pin()).toThrow(/USB machine/)
      data[offset] ^= 1
    }
  } finally { rmSync(root, { recursive: true, force: true }) }
})
