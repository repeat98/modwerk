// SPDX-License-Identifier: GPL-3.0-or-later
// Owner only (docs/HOSTED_BASES.md): build the Octatrack or Digitakt II bases this checkout publishes from your own OS
// file, with the browser's own path (published-base.ts), and upload each with its manifest entry to the private
// modwerk-base-images bucket through your wrangler login, with the stock OS files every machine builds from (--os, each
// recognised by its SHA-256). Images go to a private temporary folder, removed afterwards; nothing enters the checkout.
// Run it from the base release's branch before it merges: `npm run hosted-bases:check` holds the release until then.
//
//   npm run base:publish -- --stock OCTATRACK_OS1.40C.bin [--os DIGITAKT_1.54.syx ...] [--dry-run]
//   npm run base:publish -- --digitakt-ii Digitakt_II_OS1.17.syx [--dry-run]
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { buildPublishedBase } from '../src/engine/elekloader/published-base.ts'
import { baseLayout, buildLayout } from '../src/engine/elekloader/base-variants.ts'
import { firmwareFilename } from '../src/config/firmware-filename.ts'
import { USB_AUDIO_PACKAGED } from '../src/config/usb-audio.ts'
import { sameFirmware } from './base-image-match.mjs'
import { stockEntry } from './hosted-bases-check.mjs'

const BUCKET = 'modwerk-base-images', MANIFEST = 'manifest.json'
const root = fileURLToPath(new URL('../', import.meta.url))
const { values: args } = parseArgs({ options: { stock: { type: 'string' }, 'digitakt-ii': { type: 'string' }, os: { type: 'string', multiple: true, default: [] }, 'dry-run': { type: 'boolean', default: false } } })
if (!args.stock && !args['digitakt-ii']) throw new Error('Use --stock OCTATRACK_OS1.40C.bin or --digitakt-ii DIGITAKT_II_OS1.17.syx, optionally with --os and --dry-run.')

const assets = join(root, 'src/engine/assets'), current = USB_AUDIO_PACKAGED ? assets : join(assets, 'linked-audio-0.7.11')
const files = { false: { package: join(current, 'octatrack-base.elemod'), variants: join(current, 'octatrack-base-variants.json'), fills: join(current, 'octatrack-base-fills.json') },
  true: { package: join(assets, 'octatrack-base-step.elemod'), variants: join(assets, 'octatrack-base-step-variants.json'), fills: join(assets, 'octatrack-base-step-fills.json') } }
const load = async (name, step) => readFileSync(files[step][name], 'utf8')
const wrangler = (...rest) => execFileSync('npx', ['wrangler', 'r2', 'object', ...rest, '--remote'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 16 * 1024 * 1024 })

/** Every image the site asks for: the base it builds, and the step base for a unit too old to take it. */
export async function publishedImages(stock) {
  const images = []
  // The guide asks for exactly the layout buildLayout gives (USB Audio off while USB Audio is a module), step or not.
  for (const step of [false, true]) {
    const layout = buildLayout(undefined, step)
    const built = await buildPublishedBase(stock, load, layout, step)
    if (!step && baseLayout(built.base) !== built.layout) throw new Error('The base built as ' + built.base + ', which this checkout does not publish. Use a checkout of the deployed revision.')
    // The name a base built from your own file downloads under (firmware-filename.ts), never the internal layout name.
    const name = firmwareFilename(step ? 'step base' : 'base', built.base)
    images.push({ entry: { machine: 'octatrack', identity: built.base, sha256: built.sha256, size: built.bin.length, file: name, layout: built.layout, ...(step ? { step: true } : {}) }, bin: built.bin })
  }
  return images
}

const read = path => new Uint8Array(readFileSync(path))
const stock = args.stock ? read(args.stock) : undefined
const images = stock ? await publishedImages(stock) : []
if (args['digitakt-ii']) {
  const { publishedDigitaktII } = await import('./digitakt-ii-hosted.mjs')
  images.push(await publishedDigitaktII(read(args['digitakt-ii'])))
}
for (const bin of [...(stock ? [stock] : []), ...args.os.map(read)]) {
  const entry = stockEntry(bin)
  if (!images.some(image => image.entry.identity === entry.identity)) images.push({ entry, bin })
}
for (const { entry } of images) console.log(`${entry.file}: identity ${entry.identity}, sha256 ${entry.sha256} (${entry.size} bytes)`)
if (args['dry-run']) process.exit(0)

// A failed read must never replace the other machines' entries with an empty list.
const readManifest = () => wrangler('get', BUCKET + '/' + MANIFEST, '--pipe').toString('utf8')
const original = readManifest()
const manifest = JSON.parse(original)
if (manifest?.schema !== 1 || !Array.isArray(manifest.images)) throw new Error('The bucket manifest is not schema 1. Look at it before publishing.')
const folder = mkdtempSync(join(tmpdir(), 'modwerk-base-publish-'))
try {
  for (const { entry, bin } of images) {
    const known = manifest.images.find(image => image.machine === entry.machine && image.identity === entry.identity)
    if (known?.sha256 === entry.sha256) { Object.assign(known, entry); console.log('already hosted: ' + entry.file); continue }
    if (known) {
      if (entry.machine !== 'octatrack' || entry.stock) throw new Error(entry.identity + ' is already hosted with different bytes.')
      // The same firmware with another container label (ELEKLOADER before the own core, MODWERK since) enciphers to other
      // bytes: keep the hosted image and its entry, which units already check against. Anything else means the builder
      // changed, so stop.
      const hosted = new Uint8Array(wrangler('get', BUCKET + '/' + entry.machine + '/' + entry.identity, '--pipe'))
      if (createHash('sha256').update(hosted).digest('hex') !== known.sha256) throw new Error(entry.identity + ': the hosted image is not the one its manifest entry names (' + known.sha256 + '). Look at the bucket before publishing.')
      const match = sameFirmware(hosted, bin)
      if (match.same) { console.log(`already hosted: ${known.file} (the same firmware; its container label reads "${match.labels[0]}", this build's "${match.labels[1]}")`); continue }
      throw new Error(entry.identity + ' is hosted with another SHA-256 (' + known.sha256 + ') and other firmware. Find out why before replacing it.')
    }
    const path = join(folder, entry.file)
    writeFileSync(path, bin, { mode: 0o600 })
    wrangler('put', BUCKET + '/' + entry.machine + '/' + entry.identity, '--file', path, '--content-type', 'application/octet-stream')
    if (entry.machine === 'digitakt-ii' && !entry.stock) {
      const uploaded = wrangler('get', BUCKET + '/' + entry.machine + '/' + entry.identity, '--pipe')
      if (uploaded.length !== entry.size || createHash('sha256').update(uploaded).digest('hex') !== entry.sha256)
        throw new Error('Digitakt II readback differs from the verified image. Manifest unchanged.')
    }
    manifest.images.push(entry)
    console.log('uploaded ' + entry.file)
  }
  const path = join(folder, MANIFEST)
  writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
  if (readManifest() !== original) throw new Error('The hosted manifest changed during publication. Run again to include the new entries.')
  wrangler('put', BUCKET + '/' + MANIFEST, '--file', path, '--content-type', 'application/json')
  console.log(`manifest: ${manifest.images.length} images`)
} finally { rmSync(folder, { recursive: true, force: true }) }
