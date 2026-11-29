// SPDX-License-Identifier: GPL-3.0-or-later
// Reproduce every current source-only release export; never read firmware.
import { execFileSync } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reproducesExport } from './package-modwerk-recipe.mjs'
import { machineIds } from './machine-folders.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = process.argv[2]
if (!output || process.argv.length !== 3) throw new Error('Usage: verify-modwerk-release-exports.mjs COMPILED_DIRECTORY')
const inventory = JSON.parse(await readFile(resolve(output, 'modwerk-build.json'), 'utf8'))
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
// legacy-elemod: the only tracked .elemod files are the three committed base packages the pinned loader names.
const KEEP = new Set(['src/engine/assets/octatrack-base.elemod', 'src/engine/assets/octatrack-base-step.elemod', 'src/engine/assets/linked-audio-0.7.11/octatrack-base.elemod']) // legacy-elemod
const strays = tracked.filter(file => /\.elemod$/i.test(file) && !KEEP.has(file)) // legacy-elemod
if (strays.length) throw new Error('Old-named packages are tracked (rename the package to .modwerk and set platform.kind to modwerk — npm run rename:modwerk does this): ' + strays.join(', '))
let checked = 0
for (const entry of inventory.artifacts) {
  if (!machineIds('modwerk').includes(entry.machine) || !/^[a-z][a-z0-9-]*$/.test(entry.id) || !/^[\w.-]+$/.test(entry.version) || !/^\d+\.\d+$/.test(entry.release) || entry.path !== `${entry.machine}/${entry.id}/${entry.release}.json`) throw new Error('Invalid artifact identity')
  const path = resolve(root, 'sdk/imports/packages', entry.id, `${entry.id}-${entry.version}-os${entry.release}.modwerk`)
  try { await access(path) } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const oldName = relative(root, path).split(sep).join('/').replace(/\.modwerk$/, '.elemod').toLowerCase() // legacy-elemod: a release still committed under its old name must fail, not be skipped
    if (tracked.some(file => file.toLowerCase() === oldName)) throw new Error('Committed release still has its old name (npm run rename:modwerk renames it): ' + oldName, { cause: error })
    continue
  }
  const plan = JSON.parse(await readFile(resolve(output, entry.path), 'utf8'))
  if (plan.id !== entry.id || plan.machine !== entry.machine || plan.version !== entry.version || plan.release !== entry.release) throw new Error('Artifact identity differs from inventory')
  if (!reproducesExport(await readFile(path, 'utf8'), plan)) throw new Error('Committed release does not reproduce: ' + path)
  checked++
}
if (!checked) throw new Error('No committed source-only release exports checked')
console.log(`Reproduced ${checked} current source-only release exports.`)
