// SPDX-License-Identifier: GPL-3.0-or-later
// Local source/browser link matrix. Never writes firmware, only a hash/layout report.
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { log } from 'node:console'
import { argv } from 'node:process'
import { parseElemod, linkMods, LINK_DEVICES } from '../../../../src/engine/elektron/elemod.ts'
import { DIGITAKT_MK1 } from '../../../../src/engine/elektron/devices.ts'
import { packageRecipe } from '../../../../scripts/package-elemod-recipe.mjs'
import { materializeElemodRecipe } from '../../../../src/catalog/elemod-recipe.ts'
import { Mod2, link } from '../../../../src/engine/elektron/package-linker.ts'

const args = argv.slice(2), get = key => args[args.indexOf(key) + 1]
for (const key of ['--main', '--package', '--report']) if (!args.includes(key) || !get(key)) throw new Error('Expected ' + key)
const json = async path => JSON.parse(await readFile(path, 'utf8'))
const sha = data => createHash('sha256').update(data).digest('hex')
const stock = new Uint8Array(await readFile(get('--main')))
if (sha(stock) !== '5c58bf9e3949ef09977c5fc007a61e8d026931f67f1621238379dfb8ee4d31a2') throw new Error('Unknown MAIN image')
const packageBytes = await readFile(get('--package')), plan = JSON.parse(packageBytes)
if (plan.id !== 'midi-velocity-lfo' || plan.release !== '1.54') throw new Error('Wrong module package')
const own = packageRecipe(plan), materialized = await materializeElemodRecipe(plan, stock)
if (JSON.stringify(own) !== JSON.stringify(materialized)) throw new Error('Source-only export mismatch')
const directory = resolve('vendor/elekloader/catalog'), catalog = await json(resolve(directory, 'catalog.json'))
// Compare like with like: the compatibility linker's minimal default profile
// predates 4.0's larger DDR area. Use the actual machine profile for both links.
const devices = LINK_DEVICES.map(d => d.key === DIGITAKT_MK1.key ? { ...d, coreDdr: DIGITAKT_MK1.coreDdr } : d)
const features = ['midi-expression', 'midi-retrig', 'cc-names'], cases = []
async function pinned(entry) {
  if (!entry) throw new Error('Missing pinned catalogue entry')
  const bytes = await readFile(resolve(directory, entry.file))
  if (sha(bytes) !== entry.sha256) throw new Error('Catalogue pin mismatch: ' + entry.id)
  return JSON.parse(bytes)
}
for (const version of ['4.4', '5.0']) {
  const core = catalog.cores.find(x => x.device === 'digitakt-mk1' && x.os === '1.54' && x.version === version)
  for (let mask = 0; mask < 8; mask++) {
    const docs = new Map([['midi-velocity-lfo', own], ['core', await pinned(core)]])
    const enabled = features.filter((_, i) => mask & (1 << i))
    async function add(id) {
      if (docs.has(id)) return
      const entry = catalog.mods.find(x => x.device === 'digitakt-mk1' && x.os === '1.54' && x.id === id)
      const doc = await pinned(entry)
      docs.set(id, doc)
      for (const dep of doc.requires ?? []) await add(dep)
    }
    for (const name of enabled) await add(name)
    const selection = [...docs.values()]
    const parse = doc => parseElemod(doc, String(doc.id), devices)
    const a = await linkMods(selection.map(parse), stock)
    const b = link(selection.map(doc => new Mod2(doc)), stock)
    const reversed = await linkMods(selection.slice().reverse().map(parse), stock)
    if (sha(a.image) !== sha(b.image) || sha(a.image) !== sha(reversed.image)) throw new Error('Link mismatch: ' + version + ' / ' + enabled.join(', '))
    cases.push({ core: version, companions: enabled, linkedSha256: sha(a.image), memory: a.layout,
      linkersMatch: true, orderIndependent: true })
  }
}
await writeFile(get('--report'), JSON.stringify({ mainSha256: sha(stock), packageSha256: sha(packageBytes),
  moduleVersion: plan.version, provenance: plan.provenance, cases,
  limitations: ['Static linking only. No boot, rendered UI, audible output, timing, project persistence or hardware qualification.'] }, null, 2) + '\n', { mode: 0o600 })
log(cases.length + ' link cases passed across cores 4.4/5.0 and every MIDI Expression/Retrig/CC Names combination. Both linkers and reversed order match.')
