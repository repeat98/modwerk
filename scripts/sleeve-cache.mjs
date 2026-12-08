// SPDX-License-Identifier: GPL-3.0-or-later
// The sleeve cache: a module's sharing card (scripts/module-pages.ts) is rendered once and kept, so a check renders the
// sleeves a change touched and no others. A render costs about 0.7 CPU-seconds, and the site build and its test each
// rendered every sleeve of the library on every run.
//
//   const sleeves = openSleeves({ dir, mode, inputs })
//   const { image, entry, rendered } = await sleeves.thumbnail(name, svg, render)
//   sleeves.close()
//
// An entry is <key>-<sha256 of the JPEG>.jpg. The key names everything the bytes depend on (sleeveKey), so a changed
// sleeve, renderer, library or machine is a miss, and a miss renders: a cold cache is slow, never red. An entry is
// written only after the render was checked (unusable), under a temporary name first, and it is served only while its
// bytes still have the hash its name carries; otherwise it is deleted and rendered again.
//
// MODWERK_SLEEVES chooses the mode. Unset ("fresh"): render every sleeve, write the entries and remove the ones this build
// did not use; the deploy and a plain `npm run build` run so, which keeps what is published independent of the cache.
// "cache": read entries, render the misses.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { check } from './checks.mjs'
import { count } from './work-units.mjs'

/** How a sleeve becomes a card. The render and the key both read this object, so neither can change without the other. */
export const RECIPE = Object.freeze({ width: 1200, height: 630, viewBox: '-130 -14 560 200', quality: 90 })

/** What a card must be to be kept or published: the size the recipe names, a real picture and not a flat field. */
export const USABLE = Object.freeze({ minBytes: 10000, minDeviation: 10 })

const ENTRY = /^([0-9a-f]{64})-([0-9a-f]{64})\.jpg$/
const TEMPORARY = /\.tmp$/
const STALE_TEMPORARY_MS = 60 * 60 * 1000

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

/** One hash over the files that render: a change to any of them makes every entry a miss. */
export function codeHash(paths) {
  const hash = createHash('sha256')
  for (const path of paths) hash.update(sha256(readFileSync(path)))
  return hash.digest('hex')
}

/**
 * Everything but the sleeve that decides a card's bytes: the recipe, the rendering code, every library sharp carries
 * (librsvg, cairo, pixman, mozjpeg, libvips, each with its version) and the machine. The CPU model is part of it because
 * these libraries choose their vector code by processor, and a render with pixman's plain C paths gives other bytes than
 * one with its SSE2 paths: an entry made on another processor must not stand for a render on this one.
 */
export function keyInputs(codePaths) {
  return { recipe: RECIPE, code: codeHash(codePaths), versions: sharp.versions, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model ?? '' }
}

const sorted = object => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))

/** The key of one sleeve: `svg` is the bytes handed to the renderer, after the recipe's size and viewBox were set. */
export function sleeveKey({ svg, recipe, code, versions, platform, arch, cpu }) {
  for (const [name, value] of Object.entries({ recipe, code, versions, platform, arch, cpu }))
    if (value === undefined || value === null) throw new Error('The sleeve cache key needs ' + name + '.')
  return sha256(JSON.stringify({ svg: sha256(svg), recipe: sorted(recipe), code, versions: sorted(versions), platform, arch, cpu }))
}

/** 'fresh' or 'cache', from MODWERK_SLEEVES. A value nobody defined is an error, not a silent full render or a silent read. */
export function sleeveMode(env = process.env) {
  const value = env.MODWERK_SLEEVES ?? ''
  if (value === '') return 'fresh'
  if (value === 'cache') return 'cache'
  throw new Error('MODWERK_SLEEVES is "cache" or unset, not ' + JSON.stringify(value) + '.')
}

/**
 * Where the entries live. In CI under node_modules/.tmp, the path main's frontend job already saves and every pull
 * request job restores. Elsewhere under the Git common directory, which `npm ci` leaves alone and all work trees of a
 * clone share; outside a Git checkout the CI path serves.
 */
export function cacheDir(root, env = process.env) {
  const inModules = join(root, 'node_modules', '.tmp', 'sleeves')
  if (env.CI) return inModules
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return common ? join(common, 'modwerk-cache', 'sleeves') : inModules
  } catch { return inModules }
}

/** The CPU price of one render above which the build fails, in milliseconds: the build:bundle row of scripts/checks.mjs. */
export function sleeveCapCpuMs(env = process.env) {
  const cap = check('build:bundle').perUnit.sleeveRenders.capCpuMs
  return env.CI ? cap.ci : cap.local
}

/** What keeps rendered bytes from being a card; null when they are one. */
export async function unusable(image, recipe = RECIPE) {
  if (!Buffer.isBuffer(image)) return 'the render gave no bytes'
  if (image.length <= USABLE.minBytes) return 'it has ' + image.length + ' bytes, and a card has more than ' + USABLE.minBytes
  let metadata, statistics
  try {
    metadata = await sharp(image).metadata()
    if (metadata.format !== 'jpeg') return 'it is ' + metadata.format + ', not a JPEG'
    if (metadata.width !== recipe.width || metadata.height !== recipe.height) return 'it is ' + metadata.width + ' x ' + metadata.height + ', not ' + recipe.width + ' x ' + recipe.height
    statistics = await sharp(image).stats()
  } catch (error) { return 'it cannot be read as a picture (' + error.message + ')' }
  if (!statistics.channels.some(channel => channel.stdev > USABLE.minDeviation)) return 'it is a flat field: no channel deviates by more than ' + USABLE.minDeviation
  return null
}

/**
 * A build's view of the cache. `inputs` is keyInputs(); `validate` is unusable() unless a test replaces it.
 * thumbnail() gives { image, entry, rendered }: the card, the entry's file name, and whether this call rendered it.
 * close() ends the build: in fresh mode it removes the entries the build did not use, and it reports the counts.
 */
export function openSleeves({ dir, mode = sleeveMode(), inputs, validate = unusable }) {
  if (mode !== 'fresh' && mode !== 'cache') throw new Error('A sleeve cache is opened fresh or as cache, not ' + JSON.stringify(mode) + '.')
  mkdirSync(dir, { recursive: true })
  const entries = new Map()
  for (const name of readdirSync(dir)) {
    const match = ENTRY.exec(name)
    if (match) entries.set(match[1], [...entries.get(match[1]) ?? [], name])
  }
  const used = new Set()
  let renders = 0, changed = 0, hits = 0

  /** The verified bytes of an entry for the key, or null. An entry whose bytes do not hash to its name is deleted. */
  function read(key) {
    for (const name of [...entries.get(key) ?? []]) {
      let bytes = null
      try { bytes = readFileSync(join(dir, name)) } catch (error) { if (error.code !== 'ENOENT') throw error }
      if (bytes && sha256(bytes) === ENTRY.exec(name)[2]) return { image: bytes, entry: name }
      // Truncated, altered, or removed by another build since the folder was listed.
      rmSync(join(dir, name), { force: true })
      entries.set(key, entries.get(key).filter(other => other !== name))
    }
    return null
  }

  return {
    dir, mode,
    key: svg => sleeveKey({ ...inputs, svg }),
    /** Whether the folder lists an entry for this sleeve. The bytes are checked only when the entry is read. */
    listed(svg) { return (entries.get(sleeveKey({ ...inputs, svg })) ?? []).length > 0 },
    async thumbnail(name, svg, render) {
      const key = sleeveKey({ ...inputs, svg })
      if (mode === 'cache') {
        const hit = read(key)
        if (hit) { hits++; used.add(hit.entry); return { ...hit, rendered: false } }
      }
      changed++
      renders++
      const image = await render(svg)
      const problem = await validate(image, inputs.recipe)
      if (problem) throw new Error('The card rendered from the ' + name + ' sleeve is not usable: ' + problem + '.')
      const entry = key + '-' + sha256(image) + '.jpg'
      const temporary = join(dir, '.' + entry + '.' + process.pid + '.' + randomBytes(6).toString('hex') + '.tmp')
      try {
        writeFileSync(temporary, image)
        renameSync(temporary, join(dir, entry))
      } finally { rmSync(temporary, { force: true }) }
      // One entry a key: another render of the same key (a renderer that is not deterministic) must not pile up.
      for (const other of entries.get(key) ?? []) if (other !== entry) rmSync(join(dir, other), { force: true })
      entries.set(key, [entry])
      used.add(entry)
      return { image, entry, rendered: true }
    },
    /** Drop entries this build wrote, so the next build renders them again (a render judged too dear must be judged again). */
    forget(names) {
      for (const name of names) {
        const key = ENTRY.exec(name)?.[1]
        if (!key || !used.has(name)) continue
        rmSync(join(dir, name), { force: true })
        entries.set(key, (entries.get(key) ?? []).filter(other => other !== name))
        used.delete(name)
      }
    },
    close() {
      let pruned = 0
      if (mode === 'fresh') {
        for (const name of readdirSync(dir)) {
          const path = join(dir, name)
          if (ENTRY.test(name) ? !used.has(name) : TEMPORARY.test(name) && stale(path)) { rmSync(path, { force: true }); pruned++ }
        }
      }
      // The table allows a render for each sleeve without a usable entry and no other (scripts/checks.mjs, build:bundle).
      count('sleeveRenders', renders)
      count('changedSleeves', changed)
      return { renders, changed, hits, pruned }
    },
  }
}

function stale(path) {
  try { return Date.now() - statSync(path).mtimeMs > STALE_TEMPORARY_MS } catch { return false }
}
