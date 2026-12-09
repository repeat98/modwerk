// SPDX-License-Identifier: GPL-3.0-or-later
// Imports MIDISTOMP (Luca Matturro, MIT) into vendor/, without Zoom's bytes: one build per pedal (BUILDS), each from
// its own repository at a pinned revision, into its own folder.
//
//   node scripts/midistomp-import.ts MIDISTOMP_CHECKOUT --app 'ZOOM MS-70CDR v2.10 Updater.app'
//   node scripts/midistomp-import.ts MIDISTOMP_CHECKOUT --app 'ZOOM MS-50G v3.10 Updater.app' --build ms50g-3.10
//
// LICENSE, models/ and asm/ are copied unchanged. Every patch for the build goes into <out>/midistomp.json
// with that build's entries, stock-free: an `expect` (Zoom's own bytes) becomes `expect_sha256` and `expect_length`, as
// patches/boot-logo.yaml already does for BIN/133; a `replace` (a text search in Zoom's OS) becomes writes at the
// addresses it hits in the stock OS; and a run of 16 or more bytes a patch repeats from Zoom's files (the rule of
// sdk/machines/octatrack/elekloader/check_stock_free.py) becomes a copy from the user's own file. Nothing from Zoom's
// updater is written.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { parseAis } from '../src/engine/zoom/ais.ts'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
// upstream: where the build is maintained; model: its models/*.yaml; patches: the release's list in scripts/midistomp_builder.py;
// suffix: added to the builder's NAME for the release; tag: the identity tag's letter (the builder's identity_tag()).
// The MS-50G build runs MIDISTOMP's patches on the MS-50G's own 3.10 OS; Luca's repository builds only from the MS-70CDR's.
const BUILDS = {
  'ms70cdr-2.10': { upstream: 'https://github.com/matujuice/zoom-ms-midistomp', model: 'ms70cdr', patches: 'PATCHES', suffix: '', tag: 'M', out: 'vendor/midistomp', record: 'midistomp-' },
  'ms50g-3.10': { upstream: 'https://github.com/nilsjesper/zoom-ms-midistomp', model: 'ms50g', patches: 'PATCHES_MS50G', suffix: ' MS-50G', tag: 'G', out: 'vendor/midistomp-ms50g', record: 'midistomp-ms50g-' },
} as const
const MIN = 16, DISTINCT = 5 // check_stock_free.py: shorter runs, and sparser windows, match stock by chance
type Part = ['hex', string] | ['copy', string, number, number]
type Entry = { model: string; addr?: number; offset?: number; expect?: string | string[]; expect_sha256?: string | string[]; data: string; source?: string; stamp?: Record<string, number> }
type Patch = { name: string; description?: string; builds?: string[]; replace?: { find: string; with: string; count?: number }[]; write?: Entry[]; section?: Entry[]; bin133?: Entry[] }

const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const fromHex = (text: string) => Buffer.from(String(text).replace(/\s/g, ''), 'hex')
const fail = (message: string) => { console.error(message); process.exit(1) }

const [upstreamArg, flag, appArg, buildFlag, buildArg] = process.argv.slice(2)
const usage = 'Usage: node scripts/midistomp-import.ts MIDISTOMP_CHECKOUT --app ZOOM_UPDATER.app [--build ' + Object.keys(BUILDS).join('|') + ']'
if (!upstreamArg || flag !== '--app' || !appArg || (buildFlag !== undefined && (buildFlag !== '--build' || !buildArg))) fail(usage)
const BUILD = (buildArg ?? 'ms70cdr-2.10') as keyof typeof BUILDS
if (!(BUILD in BUILDS)) fail(usage)
const { upstream: UPSTREAM, out: OUT_DIR, record: RECORD } = BUILDS[BUILD], OUT = join(ROOT, OUT_DIR)
const upstream = resolve(upstreamArg), app = resolve(appArg)
const git = (...args: string[]) => execFileSync('git', ['-C', upstream, ...args], { encoding: 'utf8' }).trim()
if (git('status', '--porcelain')) fail(upstream + ' has local changes; import a clean checkout.')
const revision = git('rev-parse', 'HEAD')
// The diag page's build fields, filled like zoomms --stamp; fixed per revision so the build stays byte for byte.
const stamps: Record<string, string> = { commit: revision.slice(0, 7), date: git('log', '-1', '--format=%cs'), label: 'Modwerk' }
const stamped = (entry: Entry) => {
  const data = fromHex(entry.data)
  for (const [key, at] of Object.entries(entry.stamp ?? {})) {
    if (data.subarray(at, at + 16).toString('latin1') !== `<${key}>`.padEnd(16, '\0')) fail(`A section has no <${key}> placeholder at +${at}.`)
    if (stamps[key]) data.fill(0, at, at + 16).write(stamps[key].slice(0, 15), at, 'latin1')
  }
  return data
}

const model = parse(readFileSync(join(upstream, 'models', BUILDS[BUILD].model + '.yaml'), 'utf8'))
if (sha(readFileSync(join(app, 'Contents/MacOS/EFX Updater'))) !== model.stock_mac_updater_sha256) fail(app + ` is not Zoom's stock ${model.name} ${model.firmware_version} Mac updater.`)
const stock: Record<string, Buffer> = Object.fromEntries(['Main.bin', 'Preset.bin', 'boot.bin'].map(name => [name, readFileSync(join(app, 'Contents/Resources', name))]))
const img = parseAis(stock['Main.bin'])

// Every 16-byte window of Zoom's files, to find what a patch repeats from them.
const index = new Map<string, [string, number]>()
for (const [name, data] of Object.entries(stock))
  for (let o = 0; o + MIN <= data.length; o++) {
    const key = data.toString('latin1', o, o + MIN)
    if (!index.has(key) && new Set(key).size >= DISTINCT) index.set(key, [name, o])
  }
function stockFree(data: Buffer): string | Part[] {
  const parts: Part[] = []
  let at = 0
  for (let i = 0; i + MIN <= data.length;) {
    const hit = index.get(data.toString('latin1', i, i + MIN))
    if (!hit) { i++; continue }
    const [name, source] = hit
    let n = MIN
    while (i + n < data.length && source + n < stock[name].length && data[i + n] === stock[name][source + n]) n++
    if (i > at) parts.push(['hex', data.toString('hex', at, i)])
    parts.push(['copy', name, source, n])
    at = i += n
  }
  if (!parts.length) return data.toString('hex')
  return at < data.length ? [...parts, ['hex', data.toString('hex', at)]] : parts
}

// The releases MIDISTOMP's own builder makes (scripts/midistomp_builder.py: NAME, and the build's list, which may start with BASE +).
const builder = readFileSync(join(upstream, 'scripts/midistomp_builder.py'), 'utf8')
const list = (name: string) => new RegExp(String.raw`^${name} = (BASE \+ )?\[([^\]]*)\]`, 'm').exec(builder)
const builderName = /^NAME = "([^"]+)"/m.exec(builder)?.[1], own = list(BUILDS[BUILD].patches), base = own?.[1] ? list('BASE') : null
if (!builderName || !own || (own[1] && !base)) fail("Couldn't read the release in scripts/midistomp_builder.py.")
const release = builderName! + BUILDS[BUILD].suffix
stamps.version = builderName!.split(' ').pop()!
const names = [...(base ? base[2] : '').matchAll(/"([^"]+)"/g), ...own![2].matchAll(/"([^"]+)"/g)].map(match => match[1])
// The identity reply's version bytes, as the builder's identity_tag() writes them over identity-tag's placeholder: the
// letter and the first three version digits ("V2.0.4.2" -> "204").
const digits = stamps.version.replace(/\D/g, '')
if (digits.length < 3) fail(builderName + ': the identity tag needs a version of three digits or more.')
const tag = Buffer.from(BUILDS[BUILD].tag + digits.slice(0, 3), 'latin1')

const patches = [], skipped = []
files: for (const file of readdirSync(join(upstream, 'patches')).filter(name => name.endsWith('.yaml')).sort()) {
  const patch: Patch = parse(readFileSync(join(upstream, 'patches', file), 'utf8'))
  // Patches build on each other (midi-settings expects midi-cc's bytes), so none is tried alone here:
  // src/engine/zoom/zoom-base.test.ts checks the releases against zoomms' own output.
  if (patch.builds && !patch.builds.includes(BUILD)) { skipped.push(patch.name + ': only for ' + patch.builds.join(', ')); continue }
  const write = []
  for (const { find, with: next, count = 1 } of patch.replace ?? []) {
    const needle = Buffer.from(find, 'latin1')
    const hits = img.sections.flatMap(({ addr, data }) => {
      const found = [], hay = Buffer.from(data.buffer, data.byteOffset, data.length)
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) found.push(addr + i)
      return found
    })
    if (hits.length !== count) {
      // A test-only patch may search for text another patch writes (m0-probe renames version-1.2's): no release needs it.
      if (names.includes(patch.name)) fail(`${patch.name}: ${JSON.stringify(find)} is in the stock OS ${hits.length} times, not ${count}.`)
      skipped.push(`${patch.name}: ${JSON.stringify(find)} is not in the stock OS, and no release uses it`)
      continue files
    }
    write.push(...hits.map(addr => ({ model: BUILD, addr, expect_sha256: sha(needle), expect_length: needle.length, data: Buffer.from(next, 'latin1').toString('hex') })))
  }
  for (const { model, addr, expect, data } of patch.write ?? []) {
    if (model !== BUILD) continue
    // A list: any of these may be there (mixer-m2 runs after midi-clock or after looper); all are the same length.
    const expects = [expect!].flat().map(fromHex)
    if (expects.some(bytes => bytes.length !== expects[0].length)) fail(`${patch.name}: the expected bytes at ${addr} differ in length.`)
    const bytes = patch.name === 'identity-tag' ? tag : fromHex(data)
    if (patch.name === 'identity-tag' && expects[0].length !== tag.length) fail(`identity-tag: the tag is ${tag.length} bytes, the OS's version ${expects[0].length}.`)
    write.push({ model, addr, expect_sha256: expects.length > 1 ? expects.map(sha) : sha(expects[0]), expect_length: expects[0].length, data: stockFree(bytes) })
  }
  const own = (entries: Entry[] = []) => entries.filter(entry => entry.model === BUILD).map(({ stamp, ...entry }) => ({ ...entry, data: stockFree(stamped({ ...entry, stamp })) }))
  const entry = { name: patch.name, description: patch.description, builds: patch.builds, write, section: own(patch.section), bin133: own(patch.bin133) }
  if (!write.length && !entry.section.length && !entry.bin133.length) { skipped.push(patch.name + ': nothing for ' + BUILD); continue }
  patches.push(Object.fromEntries(Object.entries(entry).filter(([, value]) => Array.isArray(value) ? value.length : value !== undefined)))
}

const document = {
  upstream: UPSTREAM, revision, license: 'MIT', build: BUILD,
  stock: {
    macUpdaterSha256: model.stock_mac_updater_sha256, windowsUpdaterSha256: model.stock_updater_sha256,
    main: { bytes: stock['Main.bin'].length, sha256: sha(stock['Main.bin']) }, preset: { bytes: stock['Preset.bin'].length, sha256: sha(stock['Preset.bin']) },
  },
  releases: { [release!]: names },
  patches,
}

const copied = ['LICENSE', ...['models', 'asm'].flatMap(folder => readdirSync(join(upstream, folder), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name).slice(upstream.length + 1).split(sep).join('/'))).sort()]
rmSync(OUT, { recursive: true, force: true })
for (const name of copied) {
  mkdirSync(dirname(join(OUT, name)), { recursive: true })
  copyFileSync(join(upstream, name), join(OUT, name))
}
writeFileSync(join(OUT, 'midistomp.json'), JSON.stringify(document, null, 1) + '\n')
// Only this build's own record: another build's (midistomp-ms50g-…) stays.
const ownRecord = new RegExp('^' + RECORD + '[0-9a-f]{7}\\.json$')
for (const old of readdirSync(join(ROOT, 'sdk/imports')).filter(name => ownRecord.test(name))) rmSync(join(ROOT, 'sdk/imports', old))
const DECISIONS = {
  'ms70cdr-2.10': "MIDISTOMP (Luca Matturro, MIT) as the Zoom MultiStomp base: LICENSE, models/ and asm/ copied unchanged; its patches converted by scripts/midistomp-import.ts into vendor/midistomp/midistomp.json with every guard on Zoom's bytes kept as a sha256 and every run they repeat from Zoom's files as a copy from the user's own, so no Zoom bytes are in the repository.",
  'ms50g-3.10': "MIDISTOMP (Luca Matturro, MIT) on the MS-50G's own 3.10 OS as the MS-50G's base, from github.com/nilsjesper/zoom-ms-midistomp (branch ms50g-3.10), imported once and maintained in Modwerk from here: LICENSE, models/ and asm/ copied unchanged; its patches converted by scripts/midistomp-import.ts --build ms50g-3.10 into vendor/midistomp-ms50g/midistomp.json with every guard on Zoom's bytes kept as a sha256 and every run they repeat from Zoom's files as a copy from the user's own, so no Zoom bytes are in the repository.",
}
writeFileSync(join(ROOT, 'sdk/imports', RECORD + revision.slice(0, 7) + '.json'), JSON.stringify({
  schemaVersion: 1, recorded: new Date().toISOString().slice(0, 10),
  decision: DECISIONS[BUILD],
  repository: UPSTREAM, revision, license: 'MIT',
  files: copied.map(name => ({ from: name, to: OUT_DIR + '/' + name, sha256: sha(readFileSync(join(upstream, name))) })),
}, null, 2) + '\n')
console.log(`MIDISTOMP ${revision.slice(0, 10)}: ${patches.length} patches for ${BUILD}, ${copied.length} files copied. Skipped:\n  ${skipped.join('\n  ')}`)
