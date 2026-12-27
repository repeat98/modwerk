// SPDX-License-Identifier: GPL-3.0-or-later
// The sleeve cache: a module's sharing card (scripts/module-pages.ts) is rendered once and kept, so a check renders the
// sleeves a change touched and no others. A render costs about 0.7 CPU-seconds, and the site build and its test each
// rendered every sleeve of the library on every run.
//
//   const sleeves = openSleeves({ dir, mode, inputs })
//   const { image, entry, rendered } = await sleeves.thumbnail(name, svg, render)
//   sleeves.close()
//
// An entry is <key>-<sha256 of the JPEG>.jpg, in the subfolder of its key space: the hash of everything but the sleeve that
// decides the bytes (keySpace), so builds of other code or libraries keep their own entries. The key names everything
// (sleeveKey), so a changed sleeve, renderer, library or machine is a miss, and a miss renders: a cold cache is slow, never
// red. An entry is written only after the render was checked (unusable) and, where the build judges the price, found within
// it (keep), under a temporary name first. It is served only while its bytes still have the hash its name carries;
// otherwise it is deleted and rendered again. The hash proves the bytes intact, not which sleeve they were rendered from:
// a hit is trusted to be its key's render, so nothing but this file writes the folder.
//
// MODWERK_SLEEVES chooses the mode. Unset ("fresh"): render every sleeve, write the entries and remove the ones of this key
// space the build did not use; the deploy and a plain `npm run build` run so, which keeps what is published independent of
// the cache. "cache": read entries, render the misses and judge their price (sleevePrice). In both modes a build removes
// the other key spaces and the temporary files nobody used for UNUSED_MS, as far as it can: another build may be using or
// removing the same paths, so removing fails no build, and what one build leaves the next removes.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { policy } from './check-policy.mjs'
import { check } from './checks.mjs'
import { count } from './work-units.mjs'

/** How a sleeve becomes a card. The render and the key both read this object, so neither can change without the other. */
export const RECIPE = Object.freeze({ width: 1200, height: 630, viewBox: '-130 -14 560 200', quality: 90 })

/** What a card must be to be kept or published: the size the recipe names, a real picture and not a flat field. */
export const USABLE = Object.freeze({ minBytes: 10000, minDeviation: 10 })

/** How long a key space or a temporary file may go unused (by its mtime) before a build removes it. */
export const UNUSED_MS = 14 * 24 * 60 * 60 * 1000

const ENTRY = /^([0-9a-f]{64})-([0-9a-f]{64})\.jpg$/
const SPACE = /^[0-9a-f]{64}$/
const TEMPORARY = /\.tmp$/
/** A key space moved aside to be removed; one a build left behind is removed by the next. */
const TRASH = /^[0-9a-f]{64}\..*\.trash$/
const unique = () => process.pid + '.' + randomBytes(6).toString('hex')

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

/** One hash over the files that render: a change to any of them makes every entry a miss. */
export function codeHash(paths) {
  const hash = createHash('sha256')
  for (const path of paths) hash.update(sha256(readFileSync(path)))
  return hash.digest('hex')
}

/**
 * Everything but the sleeve that decides a card's bytes: the recipe, the rendering code, every library sharp carries
 * (librsvg, cairo, pixman, mozjpeg, libvips, each with its version), the platform and the architecture.
 */
export function keyInputs(codePaths) {
  return { recipe: RECIPE, code: codeHash(codePaths), versions: sharp.versions, platform: process.platform, arch: process.arch }
}

const sorted = object => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))

/** The key space of a build: one hash of keyInputs(), and the name of the subfolder its entries live in. */
export function keySpace({ recipe, code, versions, platform, arch }) {
  for (const [name, value] of Object.entries({ recipe, code, versions, platform, arch }))
    if (value === undefined || value === null) throw new Error('The sleeve cache key needs ' + name + '.')
  return sha256(JSON.stringify({ recipe: sorted(recipe), code, versions: sorted(versions), platform, arch }))
}

const keyIn = (space, svg) => sha256(JSON.stringify({ svg: sha256(svg), space }))

/** The key of one sleeve: `svg` is the bytes handed to the renderer, after the recipe's size and viewBox were set. */
export function sleeveKey({ svg, ...inputs }) { return keyIn(keySpace(inputs), svg) }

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

/**
 * How a build in this mode judges the CPU of a render, or null where it judges none. Only a build that reads the cache
 * (the check's bundle step) renders just what a change touched, so only there is a dear render news; the deploy and a
 * plain build render every sleeve and judge none. Above capCpuMs (scripts/checks.mjs, build:bundle) a render is reported,
 * and fails the build only when scripts/check-policy.json sets sleevePrice to "fail".
 */
export function sleevePrice(mode, env = process.env) {
  if (mode !== 'cache') return null
  const cap = check('build:bundle').perUnit.sleeveRenders.capCpuMs
  return { capCpuMs: env.CI ? cap.ci : cap.local, fail: policy().sleevePrice === 'fail' }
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

const mtimeMs = path => { try { return statSync(path).mtimeMs } catch { return Infinity } }

/**
 * A build's view of the cache. `inputs` is keyInputs(); `validate` is unusable() unless a test replaces it.
 * thumbnail() gives { image, entry, rendered }: the card, the entry's file name, and whether this call rendered it.
 * close() ends the build: it removes what is unused (see the head of this file) and reports the counts.
 */
export function openSleeves({ dir, mode = sleeveMode(), inputs, validate = unusable }) {
  if (mode !== 'fresh' && mode !== 'cache') throw new Error('A sleeve cache is opened fresh or as cache, not ' + JSON.stringify(mode) + '.')
  const space = keySpace(inputs), folder = join(dir, space)
  // The folder's mtime says when its key space was last used: other builds remove a space unused for UNUSED_MS.
  const use = () => { mkdirSync(folder, { recursive: true }); const now = new Date(); utimesSync(folder, now, now); return readdirSync(folder) }
  let listing
  // Once more when another build's prune moved the folder aside between these calls.
  try { listing = use() } catch (error) { if (error.code !== 'ENOENT') throw error; listing = use() }
  const entries = new Map()
  for (const name of listing) {
    const match = ENTRY.exec(name)
    if (match) entries.set(match[1], [...entries.get(match[1]) ?? [], name])
  }
  /** Cards rendered with { keep: false }, by entry name, until the build keeps them. */
  const pending = new Map()
  const used = new Set()
  let renders = 0, hits = 0

  /** The verified bytes of an entry for the key, or null. An entry whose bytes do not hash to its name is deleted. */
  function read(key) {
    for (const name of [...entries.get(key) ?? []]) {
      let bytes = null
      try { bytes = readFileSync(join(folder, name)) } catch (error) { if (error.code !== 'ENOENT') throw error }
      if (bytes && sha256(bytes) === ENTRY.exec(name)[2]) return { image: bytes, entry: name }
      // Truncated, altered, or removed by another build since the folder was listed.
      rmSync(join(folder, name), { force: true })
      entries.set(key, entries.get(key).filter(other => other !== name))
    }
    return null
  }

  /** Keeps a checked card under its entry name. Another build's prune that moves the folder aside meanwhile keeps nothing: a miss next time. */
  function write(entry, image) {
    const key = ENTRY.exec(entry)[1]
    const temporary = join(folder, '.' + entry + '.' + unique() + '.tmp')
    try {
      // Again, in case another build removed the folder since it was opened: that is a miss, never a red build.
      mkdirSync(folder, { recursive: true })
      writeFileSync(temporary, image)
      renameSync(temporary, join(folder, entry))
    } catch (error) {
      // ENOENT, or EINVAL on macOS: the folder was moved aside between these calls.
      if (error.code === 'ENOENT' || error.code === 'EINVAL') return
      throw error
    } finally { rmSync(temporary, { force: true }) }
    // One entry a key: another render of the same key (a renderer that is not deterministic) must not pile up.
    for (const other of entries.get(key) ?? []) if (other !== entry) rmSync(join(folder, other), { force: true })
    entries.set(key, [entry])
    used.add(entry)
  }

  return {
    dir, folder, mode,
    key: svg => keyIn(space, svg),
    /** Whether the folder lists an entry for this sleeve. The bytes are checked only when the entry is read. */
    listed(svg) { return (entries.get(keyIn(space, svg)) ?? []).length > 0 },
    /** With { keep: false } a render is not written until keep() names it: a build that judges renders keeps only what passed. */
    async thumbnail(name, svg, render, { keep = true } = {}) {
      const key = keyIn(space, svg)
      if (mode === 'cache') {
        const hit = read(key)
        if (hit) { hits++; used.add(hit.entry); return { ...hit, rendered: false } }
      }
      renders++
      const image = await render(svg)
      const problem = await validate(image, inputs.recipe)
      if (problem) throw new Error('The card rendered from the ' + name + ' sleeve is not usable: ' + problem + '.')
      const entry = key + '-' + sha256(image) + '.jpg'
      if (keep) write(entry, image)
      else pending.set(entry, image)
      return { image, entry, rendered: true }
    },
    /** Writes the named cards this build rendered with { keep: false }; any other name is ignored. */
    keep(names) {
      for (const name of names) {
        const image = pending.get(name)
        if (!image) continue
        pending.delete(name)
        write(name, image)
      }
    },
    close() {
      let pruned = 0
      const unused = Date.now() - UNUSED_MS
      const remove = path => { try { rmSync(path, { recursive: true, force: true }); return true } catch { return false } }
      const list = path => { try { return readdirSync(path) } catch { return [] } }
      // Only a build that rendered every sleeve knows which entries of its space are unused.
      for (const name of list(folder))
        if ((ENTRY.test(name) ? mode === 'fresh' && !used.has(name) : TEMPORARY.test(name) && mtimeMs(join(folder, name)) < unused) && remove(join(folder, name))) pruned++
      for (const name of list(dir)) {
        if (TRASH.test(name)) remove(join(dir, name))
        else if (SPACE.test(name) && name !== space && mtimeMs(join(dir, name)) < unused) {
          // Moved aside in one step first: a build that opens the space at this moment gets a new folder, never a half-removed one.
          const trash = join(dir, name + '.' + unique() + '.trash')
          try { renameSync(join(dir, name), trash) } catch { continue }
          pruned++
          remove(trash)
        }
      }
      // The table bounds the renders by the sleeves the change touched, which the entry point counts from the diff
      // (scripts/checks.mjs, build:bundle): the cache counts what it did, never its own bound.
      count('sleeveRenders', renders)
      return { renders, hits, pruned }
    },
  }
}
