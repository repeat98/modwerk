// SPDX-License-Identifier: GPL-3.0-or-later
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { procedureRecordProblem } from './module-qualification.mjs'

it('requires the Digitakt II download even if the Octatrack has the same ID and version', () => {
  const root = mkdtempSync(join(tmpdir(), 'modwerk-identity-'))
  const sha = data => createHash('sha256').update(data).digest('hex')
  const folder = 'sdk/digitakt-ii/modules/echo/'
  const version = '0.1.0-experimental'
  const path = 'digitakt-ii-modules/echo/' + version + '.mwrm'
  const snapshot = { addedOrModified: () => [folder + 'modwerk.module.json'], load() {}, text: () => null }
  const problem = () => procedureRecordProblem({ root, snapshot })
  const record = hash => writeFileSync(join(root, folder, 'TESTING.md'), 'npm run test:procedure -- digitakt-ii:echo ' + hash)
  try {
    for (const dir of [folder, 'src/engine/assets', 'public/digitakt-ii-modules/echo', 'public/octatrack-modules/echo'])
      mkdirSync(join(root, dir), { recursive: true })
    const data = Buffer.alloc(96), module = sha('echo').slice(0, 8)
    data.write('MWRM')
    data.write(module, 28, 'hex')
    const pin = { id: 'echo', version, path, sha256: sha(data), bytes: data.length, module }
    writeFileSync(join(root, folder, 'modwerk.module.json'), JSON.stringify({ version }))
    writeFileSync(join(root, 'public/octatrack-modules/echo', version + '.mwrm'), 'other')
    writeFileSync(join(root, 'public', path), data)
    writeFileSync(join(root, 'src/engine/assets/digitakt-ii-module-packages.json'), JSON.stringify({ packages: [pin] }))
    record(sha('other'))
    expect(problem()).toContain('Digitakt II download')
    record(sha(data))
    expect(problem()).toBeNull()
    data[50] ^= 1
    writeFileSync(join(root, 'public', path), data)
    expect(problem()).toContain('digest differs')
  } finally { rmSync(root, { force: true, recursive: true }) }
})
