// SPDX-License-Identifier: GPL-3.0-or-later
// Whether the committed bases were built from the sources in this tree. The Octatrack base records the SHA-256 of every
// file it is built from (src/engine/assets/octatrack-base-sources.json, the shared sdk/runtime folders among them), and
// each elemod base's package records its C sources (build.sources). An edit there, a licence line included, means a new
// base: for the Octatrack a new version, its base-bound packages relinked; for an elemod machine a new identity. The
// Octatrack base test finds it too, but late in the run; this names it in npm run check's first stage, beside the base
// size and the base-bound packages (scripts/base-size.mjs, scripts/base-bound.mjs).
//
//   node scripts/base-sources.mjs   Base sources: the Octatrack base and 4 elemod bases match this tree
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const OCTATRACK = 'src/engine/assets/octatrack-base-sources.json'
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const listed = (paths, most = 4) => paths.slice(0, most).join(', ') + (paths.length > most ? ` and ${paths.length - most} more` : '')
const OT_FIX = 'that is a new Octatrack base: raise sdk/machines/octatrack/elekloader/base-version.json, run npm run octatrack:base -- ' +
  '--stock OS.bin --beta --write (it needs dsp_asm and dsp56kDisassemble: ELEKLOADER_DSP_ASM) and npm run base-size -- --write, then ' +
  'relink its base-bound packages. A base release is the owner\'s work on base/octatrack-next (docs/DEVELOPER_WORKFLOW.md#change-a-base); ' +
  'a change one machine needs can usually stay out of the shared files'

/** The Octatrack base's stale paths: a recorded file changed or gone, or a new file in a folder it scans (build_core.py's scan). */
export function octatrackStale(root) {
  const file = join(root, OCTATRACK)
  if (!existsSync(file)) return null
  const { folders, sources } = JSON.parse(readFileSync(file, 'utf8'))
  const scanned = folders.filter(folder => existsSync(join(root, folder))).flatMap(folder => readdirSync(join(root, folder), { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(c|h|s|asm|py|json)$/.test(entry.name)).map(entry => folder + '/' + entry.name))
  return [...Object.keys(sources).filter(path => !existsSync(join(root, path)) || sha(join(root, path)) !== sources[path]),
    ...scanned.filter(path => !(path in sources))]
}

/** Each elemod machine whose bound base package records a shared sdk/runtime C source this tree no longer has as built. */
export function elemodStale(root) {
  const machines = join(root, 'sdk/machines')
  if (!existsSync(machines)) return []
  const out = []
  for (const machine of readdirSync(machines)) {
    const config = join(machines, machine, 'elekloader/base.json'), bindingFile = join(machines, machine, 'base-binding.json')
    if (!existsSync(config) || !existsSync(bindingFile)) continue
    const base = JSON.parse(readFileSync(config, 'utf8')), identity = JSON.parse(readFileSync(bindingFile, 'utf8')).identity ?? ''
    const shared = ['common', 'add'].flatMap(part => Object.values(base[part]?.shared ?? {}).flat()).filter(path => path.endsWith('.c'))
    const pkg = join(root, 'sdk/imports/packages', 'modwerk-base-' + machine, `modwerk-base-${machine}-${identity.slice(0, 8)}.elemod`)
    if (!shared.length || !existsSync(pkg)) continue
    const built = JSON.parse(readFileSync(pkg, 'utf8')).build?.sources ?? {}
    const stale = shared.filter(path => basename(path) in built && (!existsSync(join(root, path)) || sha(join(root, path)) !== built[basename(path)]))
    if (stale.length) out.push({ machine, identity, stale })
  }
  return out
}

/** npm run check: the line, or an error naming each base that is no longer built from this tree and what that takes. */
export function checkBaseSources(root) {
  const ot = octatrackStale(root), elemod = elemodStale(root), problems = []
  if (ot?.length) problems.push(`The committed Octatrack base was built from other sources than ${listed(ot)}: ${OT_FIX}.`)
  for (const { machine, identity, stale } of elemod)
    problems.push(`The committed ${machine} base ${identity.slice(0, 8)} was built from another ${listed(stale)}: npm run machine:base -- ${machine} --stock OS.syx --write rebuilds it as a new identity, then swap and pin its packages (the machine's elekloader/README.md).`)
  if (problems.length) throw new Error(problems.join(' '))
  return ot === null && !elemod.length ? 'Base sources: no base record in this tree' : 'Base sources: the committed bases match this tree'
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { console.log(checkBaseSources(fileURLToPath(new URL('..', import.meta.url)))) } catch (error) { console.error(error.message); process.exitCode = 1 }
}
