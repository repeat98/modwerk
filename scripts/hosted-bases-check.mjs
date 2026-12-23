// SPDX-License-Identifier: GPL-3.0-or-later
// Every base release provides its hosted files (docs/HOSTED_BASES.md): this checkout's Octatrack base and step base as
// prebuilt images, and the stock OS file of the newest release each machine downloads from. It reads only the public manifest,
// so CI runs it without the bucket; a missing entry fails it until the owner runs `npm run base:publish`.
//
//   npm run hosted-bases:check [-- --api https://…/api]
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { BASE_FIRMWARE } from '../src/engine/base.ts'
import { LINK_DEVICES } from '../src/engine/elektron/elemod.ts'
import { digiDownloadsEnabled } from '../src/engine/elekloader/protocol.ts'
import { buildLayout, layoutIdentity, CURRENT_BASE_VERSION } from '../src/engine/elekloader/base-variants.ts'
import { approvedImage } from '../src/engine/elekloader/hosted-pins.ts'
import { STEP_IDENTITIES } from '../src/engine/elekloader/base-step.ts'

const API = 'https://octamod-community.octamod.workers.dev/api'

/** What this checkout's site offers without the musician's file, one line each. */
export function requiredHosted() {
  const base = buildLayout(undefined, false), step = buildLayout(undefined, true)
  return [
    { what: 'Octatrack base ' + (CURRENT_BASE_VERSION ?? '') + ' (' + base + ')', machine: 'octatrack', identity: layoutIdentity(base) },
    { what: 'Octatrack step base (' + step + ')', machine: 'octatrack', identity: STEP_IDENTITIES[step], step: true },
    { what: 'Octatrack OS ' + BASE_FIRMWARE.version, machine: 'octatrack', identity: BASE_FIRMWARE.sha256, stock: true },
    // The newest release of each machine, the one the site offers and Elektron still distributes; older ones are optional.
    ...LINK_DEVICES.filter(device => digiDownloadsEnabled(device.machine)).map(device => device.releases.at(-1)).map(release => {
      const device = LINK_DEVICES.find(item => item.releases.includes(release))
      return { what: device.name + ' OS ' + release.version, machine: device.machine, identity: release.syxSha256, stock: true }
    }),
  ]
}

/** A stock OS file's manifest entry: only an unmodified release this site builds from, recognised by its SHA-256. */
export function stockEntry(bin) {
  const sha256 = createHash('sha256').update(bin).digest('hex')
  const known = sha256 === BASE_FIRMWARE.sha256 ? { machine: 'octatrack', os: BASE_FIRMWARE.version, file: BASE_FIRMWARE.filename }
    : LINK_DEVICES.flatMap(device => device.releases.filter(release => release.syxSha256 === sha256).map(release => ({ machine: device.machine, os: release.version, file: device.machine.toUpperCase().replace(/-/g, '_') + '_OS' + release.version + '.syx' })))[0]
  if (!known) throw new Error('Not an unmodified OS file any machine builds from (SHA-256 ' + sha256 + ').')
  return { machine: known.machine, identity: sha256, sha256, size: bin.length, file: known.file, os: known.os, stock: true }
}

/** The required entries the manifest lacks. */
export function missingHosted(manifest, required = requiredHosted()) {
  const images = Array.isArray(manifest?.images) ? manifest.images : []
  return required.filter(item => !images.some(image => image.machine === item.machine && image.identity === item.identity && !!image.stock === !!item.stock && !!image.step === !!item.step &&
    (item.stock ? image.sha256 === item.identity : approvedImage(image))))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({ options: { api: { type: 'string', default: process.env.COMMUNITY_API_URL || API } } })
  const response = await fetch(values.api.replace(/\/$/, '') + '/bases')
  if (!response.ok) throw new Error('The manifest did not load: HTTP ' + response.status)
  const missing = missingHosted(await response.json())
  const required = requiredHosted()
  if (!missing.length) { console.log(`Hosted: all ${required.length} files this checkout offers without the musician's own OS file.`); process.exit(0) }
  console.error('Not hosted yet, so the site would ask musicians for their own OS file:')
  for (const item of missing) console.error('  - ' + item.what + ' (' + item.identity.slice(0, 8) + ')')
  console.error('\nThe owner publishes them from this checkout: npm run base:publish -- --stock OCTATRACK_OS1.40C.bin, with --os FILE for each OS file listed of another machine (docs/HOSTED_BASES.md).')
  process.exit(1)
}
