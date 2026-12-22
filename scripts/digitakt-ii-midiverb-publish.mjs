// SPDX-License-Identifier: GPL-3.0-or-later
// Owner release tool. Use a private, authorised bank. Upload only the complete package.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MIDIVERB_USB as pin, midiverbEngine } from '../src/engine/elektron/dt2-midiverb.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'modwerk-mv-'))
const key = 'modwerk-base-images/digitakt-ii/modules/midiverb/' + pin.sha256
const wrangler = (op, ...args) => execFileSync('npx', ['wrangler', 'r2', 'object', op, key, ...args, '--remote'], { cwd: root })
try {
  const pkg = join(tmp, 'midiverb.mwrm')
  const folder = 'sdk/digitakt-ii/modules/midiverb'
  execFileSync(process.execPath, ['scripts/python.mjs', '-B', 'sdk/machines/digitakt-ii/tools/build_package.py',
    folder, '-o', pkg], { cwd: root, stdio: 'inherit' })
  const data = readFileSync(pkg)
  const engine = readFileSync(join(root, 'public/digitakt-ii-modules/midiverb', pin.version + '.mwre'))
  if (!engine.equals(midiverbEngine(data))) throw new Error('Rebuild the engine export before publishing.')
  if (process.argv.length === 3 && process.argv[2] === '--publish') {
    wrangler('put', '--file', pkg, '--content-type', 'application/octet-stream')
    if (!wrangler('get', '--pipe').equals(data)) throw new Error('Hosted copy differs from the release.')
    console.log('Verified member package in R2')
  }
  console.log(pin.id, pin.version, data.length, pin.sha256)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
