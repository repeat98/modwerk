// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync } from 'node:child_process'
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { policy } from './check-policy.mjs'
import { check } from './checks.mjs'
import { RECIPE, UNUSED_MS, USABLE, cacheDir, codeHash, keyInputs, keySpace, openSleeves, sha256, sleeveKey, sleeveMode, sleevePrice, unusable } from './sleeve-cache.mjs'
import { readWorkUnits, verifyWorkUnits } from './work-units.mjs'

const scratch = mkdtempSync(join(tmpdir(), 'modwerk-sleeves-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

const INPUTS = { recipe: RECIPE, code: 'c'.repeat(64), versions: { sharp: '1.0.0', vips: '8.0.0', rsvg: '2.0.0' }, platform: 'linux', arch: 'x64' }
const SVG = Buffer.from('<svg width="1200" height="630" viewBox="-130 -14 560 200"><rect/></svg>')

// Real cards without a renderer: noise is a picture by every rule of unusable(), and no two are the same bytes.
const noise = (width = RECIPE.width, height = RECIPE.height) => sharp({ create: { width, height, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } })
let cards = []
beforeAll(async () => { cards = await Promise.all([0, 1, 2, 3].map(() => noise().jpeg({ quality: 60 }).toBuffer())) })

let dir, calls
beforeEach(() => { dir = mkdtempSync(join(scratch, 'cache-')); calls = 0 })
/** A render that gives the next card and counts itself. */
const render = async () => cards[calls++ % cards.length]
const open = (mode, inputs = INPUTS) => openSleeves({ dir, mode, inputs })
/** The folder of a key space, and what it holds. */
const space = (inputs = INPUTS) => join(dir, keySpace(inputs))
const files = (inputs = INPUTS) => readdirSync(space(inputs)).sort()
/** Runs `body` while fs[name] is `fake(real, ...args)`: how another build's prune lands between two calls of this one. */
async function replaced(name, fake, body) {
  const real = fs[name]
  fs[name] = (...args) => fake(real, ...args)
  syncBuiltinESMExports()
  try { return await body() } finally { fs[name] = real; syncBuiltinESMExports() }
}

describe('the key', () => {
  it('is one hash that changes with every input', () => {
    const key = sleeveKey({ ...INPUTS, svg: SVG })
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(sleeveKey({ ...INPUTS, svg: Buffer.from(SVG) })).toBe(key)
    const changes = {
      'an SVG byte': { svg: Buffer.from(String(SVG).replace('<rect/>', '<rect />')) },
      'a recipe field': { recipe: { ...RECIPE, quality: RECIPE.quality - 1 } },
      'the recipe viewBox': { recipe: { ...RECIPE, viewBox: '-130 -14 560 201' } },
      'a version string': { versions: { ...INPUTS.versions, rsvg: '2.0.1' } },
      'a library more': { versions: { ...INPUTS.versions, pixman: '0.46.4' } },
      'the code hash': { code: 'd'.repeat(64) },
      'the platform': { platform: 'darwin' },
      'the architecture': { arch: 'arm64' },
    }
    const keys = Object.entries(changes).map(([name, change]) => [name, sleeveKey({ ...INPUTS, svg: SVG, ...change })])
    for (const [name, other] of keys) expect(other, name).not.toBe(key)
    expect(new Set(keys.map(([, other]) => other)).size).toBe(keys.length)
  })

  it('does not depend on the order the libraries or recipe fields are listed in', () => {
    const reversed = object => Object.fromEntries(Object.entries(object).reverse())
    expect(sleeveKey({ ...INPUTS, svg: SVG, versions: reversed(INPUTS.versions), recipe: reversed(RECIPE) })).toBe(sleeveKey({ ...INPUTS, svg: SVG }))
  })

  it('refuses to be made without one of its inputs', () => {
    for (const name of ['recipe', 'code', 'versions', 'platform', 'arch']) {
      expect(() => sleeveKey({ ...INPUTS, svg: SVG, [name]: undefined }), name).toThrow(name)
      expect(() => keySpace({ ...INPUTS, [name]: null }), name).toThrow(name)
    }
  })

  it('has a key space for everything but the sleeve, which names the folder of its entries', () => {
    const name = keySpace(INPUTS)
    expect(name).toMatch(/^[0-9a-f]{64}$/)
    expect(keySpace({ ...INPUTS, versions: { ...INPUTS.versions, rsvg: '2.0.1' } })).not.toBe(name)
    expect(keySpace({ ...INPUTS, code: 'd'.repeat(64) })).not.toBe(name)
    expect(open('cache').folder).toBe(join(dir, name))
  })

  it('takes its inputs from the rendering code, every library sharp carries, the platform and the architecture', () => {
    const a = join(dir, 'a.ts'), b = join(dir, 'b.mjs')
    writeFileSync(a, 'one'); writeFileSync(b, 'two')
    const inputs = keyInputs([a, b])
    expect(inputs).toEqual({ recipe: RECIPE, code: codeHash([a, b]), versions: sharp.versions, platform: process.platform, arch: process.arch })
    expect(Object.keys(inputs.versions)).toEqual(expect.arrayContaining(['sharp', 'vips', 'rsvg', 'cairo', 'pixman', 'mozjpeg']))
    writeFileSync(b, 'two.')
    expect(codeHash([a, b])).not.toBe(inputs.code)
    writeFileSync(b, 'two'); writeFileSync(a, 'one.')
    expect(codeHash([a, b])).not.toBe(inputs.code)
    expect(() => codeHash([join(dir, 'missing.ts')])).toThrow(/ENOENT/)
  })

  it('names the recipe the render uses: 1200 x 630, the sleeve\'s drawing, quality 90', () => {
    expect(RECIPE).toEqual({ width: 1200, height: 630, viewBox: '-130 -14 560 200', quality: 90 })
    expect(Object.isFrozen(RECIPE)).toBe(true)
  })
})

describe('reading and rendering', () => {
  it('renders a miss, keeps it under <key>-<hash of the JPEG>.jpg, and serves the same bytes on a hit without rendering', async () => {
    const first = open('cache')
    expect(first.listed(SVG)).toBe(false)
    const miss = await first.thumbnail('alpha', SVG, render)
    expect(miss).toEqual({ image: cards[0], entry: sleeveKey({ ...INPUTS, svg: SVG }) + '-' + sha256(cards[0]) + '.jpg', rendered: true })
    expect(files()).toEqual([miss.entry])
    expect(readFileSync(join(space(), miss.entry)).equals(cards[0])).toBe(true)
    expect(first.close()).toEqual({ renders: 1, hits: 0, pruned: 0 })

    const second = open('cache')
    expect(second.listed(SVG)).toBe(true)
    const hit = await second.thumbnail('alpha', SVG, render)
    expect(hit.rendered).toBe(false)
    expect(hit.entry).toBe(miss.entry)
    expect(hit.image.equals(cards[0])).toBe(true)
    expect(calls).toBe(1)
    expect(second.close()).toEqual({ renders: 0, hits: 1, pruned: 0 })
  })

  it('serves an entry within the build that wrote it', async () => {
    const sleeves = open('cache')
    await sleeves.thumbnail('alpha', SVG, render)
    expect((await sleeves.thumbnail('alpha', SVG, render)).rendered).toBe(false)
    expect(calls).toBe(1)
  })

  it.each([
    ['a truncated entry', path => truncateSync(path, 5000)],
    ['an empty entry', path => truncateSync(path, 0)],
    ['an entry with one byte changed', path => { const bytes = readFileSync(path); bytes[bytes.length >> 1] ^= 1; writeFileSync(path, bytes) }],
    ['an entry that holds another card', path => writeFileSync(path, cards[3])],
  ])('never serves %s: it is deleted and rendered again', async (_name, damage) => {
    const { entry } = await open('cache').thumbnail('alpha', SVG, render)
    damage(join(space(), entry))
    const again = await open('cache').thumbnail('alpha', SVG, render)
    expect(again.rendered).toBe(true)
    expect(again.image.equals(cards[1])).toBe(true)
    expect(calls).toBe(2)
    // The damaged file is gone, and the one entry of the key holds what its name says.
    expect(files()).toEqual([again.entry])
    expect(sha256(readFileSync(join(space(), again.entry)))).toBe(again.entry.slice(65, 129))
  })

  it('renders when an entry was removed after the folder was listed (another build pruned it)', async () => {
    const { entry } = await open('cache').thumbnail('alpha', SVG, render)
    const sleeves = open('cache')
    rmSync(join(space(), entry))
    expect((await sleeves.thumbnail('alpha', SVG, render)).rendered).toBe(true)
    expect(calls).toBe(2)
  })

  it.each([
    ['a changed SVG byte', { svg: Buffer.from(String(SVG).replace('<rect/>', '<rect x="1"/>')) }],
    ['a changed recipe field', { inputs: { ...INPUTS, recipe: { ...RECIPE, quality: 80 } } }],
    ['a changed version string', { inputs: { ...INPUTS, versions: { ...INPUTS.versions, vips: '8.0.1' } } }],
    ['a changed code hash', { inputs: { ...INPUTS, code: 'e'.repeat(64) } }],
    ['another platform', { inputs: { ...INPUTS, platform: 'win32' } }],
    ['another architecture', { inputs: { ...INPUTS, arch: 'arm64' } }],
  ])('misses after %s, and leaves the other entry for the build it belongs to', async (_name, { svg = SVG, inputs = INPUTS }) => {
    const before = await open('cache').thumbnail('alpha', SVG, render)
    const changed = open('cache', inputs)
    expect(changed.listed(svg)).toBe(false)
    const after = await changed.thumbnail('alpha', svg, render)
    expect(after.rendered).toBe(true)
    expect(after.entry.slice(0, 64)).not.toBe(before.entry.slice(0, 64))
    expect(calls).toBe(2)
    // A changed sleeve stays in its key space; anything else moves to another one.
    if (inputs === INPUTS) expect(files()).toEqual([before.entry, after.entry].sort())
    else expect([files(), files(inputs)]).toEqual([[before.entry], [after.entry]])
    expect((await open('cache').thumbnail('alpha', SVG, render)).rendered).toBe(false)
  })

  it('renders everything in fresh mode, whatever the cache holds, and writes the entries', async () => {
    await open('cache').thumbnail('alpha', SVG, async () => cards[0])
    const fresh = open('fresh')
    const again = await fresh.thumbnail('alpha', SVG, async () => { calls++; return cards[0] })
    expect(again.rendered).toBe(true)
    expect(calls).toBe(1)
    expect(fresh.close()).toEqual({ renders: 1, hits: 0, pruned: 0 })
    expect(files()).toEqual([again.entry])
  })

  it('keeps one entry a key when a second render of the same sleeve gives other bytes', async () => {
    const first = await open('fresh').thumbnail('alpha', SVG, render)
    const second = await open('fresh').thumbnail('alpha', SVG, render)
    expect(second.entry).not.toBe(first.entry)
    expect(files()).toEqual([second.entry])
  })

  it('leaves no temporary file behind, also when the render or its check fails', async () => {
    await open('cache').thumbnail('alpha', SVG, render)
    await expect(open('cache').thumbnail('beta', Buffer.from('<svg id="beta"/>'), async () => { throw new Error('librsvg said no') })).rejects.toThrow('librsvg said no')
    await expect(open('cache').thumbnail('gamma', Buffer.from('<svg id="gamma"/>'), async () => Buffer.alloc(20000))).rejects.toThrow(/gamma sleeve is not usable/)
    expect(files().filter(name => !/^[0-9a-f]{64}-[0-9a-f]{64}\.jpg$/.test(name))).toEqual([])
    expect(files()).toHaveLength(1)
  })

  it('opens fresh or as cache and nothing else', () => {
    expect(() => open('warm')).toThrow(/fresh or as cache/)
  })
})

describe('what may enter the cache', () => {
  it('takes a 1200 x 630 JPEG of a real picture', async () => {
    expect(await unusable(cards[0])).toBeNull()
    expect(cards[0].length).toBeGreaterThan(USABLE.minBytes)
  })

  it.each([
    ['no bytes', async () => undefined, /gave no bytes/],
    ['a text', async () => 'x'.repeat(20000), /gave no bytes/],
    ['bytes that are no picture', async () => Buffer.alloc(20000, 7), /cannot be read as a picture/],
    ['a PNG', async () => noise().png().toBuffer(), /is png, not a JPEG/],
    ['another size', async () => noise(1200, 628).jpeg().toBuffer(), /is 1200 x 628, not 1200 x 630/],
    ['a small file', async () => sharp({ create: { width: 1200, height: 630, channels: 3, background: '#e9e2d0' } }).jpeg().toBuffer(), /bytes, and a card has more than 10000/],
    ['a flat field', async () => sharp({ create: { width: 1200, height: 630, channels: 3, background: '#e9e2d0' } }).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer().then(flat => Buffer.concat([flat.subarray(0, 2), Buffer.from([0xff, 0xfe, 0x40, 0x02]), Buffer.alloc(0x4000, 0x20), flat.subarray(2)])), /flat field/],
  ])('refuses %s, writes nothing, and names the sleeve', async (_name, bad, reason) => {
    const image = await bad()
    expect(await unusable(image)).toMatch(reason)
    const sleeves = open('cache')
    await expect(sleeves.thumbnail('alpha', SVG, async () => image)).rejects.toThrow(/^The card rendered from the alpha sleeve is not usable: /)
    expect(files()).toEqual([])
    // Nothing was kept, so the next build renders (and judges) it again.
    expect(open('cache').listed(SVG)).toBe(false)
  })

  it('judges a render by the recipe it was opened with', async () => {
    const wide = { ...RECIPE, width: 1600 }
    expect(await unusable(cards[0], wide)).toMatch(/is 1200 x 630, not 1600 x 630/)
    await expect(open('cache', { ...INPUTS, recipe: wide }).thumbnail('alpha', SVG, render)).rejects.toThrow(/not 1600 x 630/)
  })
})

describe('pruning and keeping', () => {
  const other = Buffer.from('<svg id="other"/>'), third = Buffer.from('<svg id="third"/>')

  const ANOTHER = { ...INPUTS, code: 'a'.repeat(64) }, THIRD = { ...INPUTS, code: 'b'.repeat(64) }
  const age = (path, ms) => { const then = new Date(Date.now() - ms); utimesSync(path, then, then) }

  /** This space holding alpha and other, a young and an old temporary file and a foreign file; two other spaces, one unused for longer than UNUSED_MS; a foreign file and folder beside them. */
  async function seed() {
    const sleeves = open('cache')
    const kept = await sleeves.thumbnail('alpha', SVG, async () => cards[0])
    const unused = await sleeves.thumbnail('other', other, async () => cards[1])
    const young = '.' + kept.entry + '.1.abc.tmp', old = '.' + unused.entry + '.2.def.tmp'
    for (const name of [young, old, 'README']) writeFileSync(join(space(), name), 'x')
    age(join(space(), young), UNUSED_MS - 60_000)
    age(join(space(), old), UNUSED_MS + 60_000)
    for (const inputs of [ANOTHER, THIRD]) await open('cache', inputs).thumbnail('alpha', SVG, async () => cards[2])
    age(space(ANOTHER), UNUSED_MS - 60_000)
    age(space(THIRD), UNUSED_MS + 60_000)
    mkdirSync(join(dir, 'notes'))
    age(join(dir, 'notes'), UNUSED_MS + 60_000)
    writeFileSync(join(dir, 'README'), 'x')
    return { kept, unused, young }
  }

  it('removes in fresh mode the entries of its space the build did not use, and what nobody used for UNUSED_MS, and nothing else', async () => {
    const { kept, unused, young } = await seed()
    const fresh = open('fresh')
    await fresh.thumbnail('alpha', SVG, async () => cards[0])
    const added = await fresh.thumbnail('third', third, async () => cards[2])
    expect(existsSync(join(space(), unused.entry))).toBe(true)
    // The unused entry, the old temporary file and the space unused for longer than UNUSED_MS.
    expect(fresh.close()).toEqual({ renders: 2, hits: 0, pruned: 3 })
    expect(files()).toEqual([young, 'README', kept.entry, added.entry].sort())
    expect(readdirSync(dir).sort()).toEqual([keySpace(INPUTS), keySpace(ANOTHER), 'README', 'notes'].sort())
    expect(files(ANOTHER)).toHaveLength(1)
  })

  it('removes no entry of its space in cache mode, but what nobody used for UNUSED_MS', async () => {
    const { kept, unused, young } = await seed()
    const sleeves = open('cache')
    await sleeves.thumbnail('alpha', SVG, render)
    expect(sleeves.close()).toEqual({ renders: 0, hits: 1, pruned: 2 })
    expect(files()).toEqual([young, 'README', kept.entry, unused.entry].sort())
    expect(readdirSync(dir).sort()).toEqual([keySpace(INPUTS), keySpace(ANOTHER), 'README', 'notes'].sort())
  })

  it('marks its space used when it opens it, so another build does not remove it', async () => {
    await open('cache', ANOTHER).thumbnail('alpha', SVG, render)
    age(space(ANOTHER), UNUSED_MS + 60_000)
    open('cache', ANOTHER)
    expect(open('cache').close().pruned).toBe(0)
    expect(files(ANOTHER)).toHaveLength(1)
  })

  it('renders and keeps an entry when another build removed its space after it was opened', async () => {
    const sleeves = open('cache')
    rmSync(space(), { recursive: true })
    const { entry, rendered } = await sleeves.thumbnail('alpha', SVG, render)
    expect(rendered).toBe(true)
    expect(files()).toEqual([entry])
  })

  it('closes when another build pruned its space while it was open', async () => {
    const opened = open('cache', ANOTHER)
    age(space(ANOTHER), UNUSED_MS + 60_000)
    expect(open('cache').close().pruned).toBe(1)
    expect(opened.close()).toEqual({ renders: 0, hits: 0, pruned: 0 })
  })

  it('opens its space when another build moves it aside between creating and marking it', async () => {
    await open('cache').thumbnail('alpha', SVG, render)
    let once = true
    const sleeves = await replaced('utimesSync', (real, path, ...rest) => {
      if (once && path === space()) { once = false; fs.renameSync(path, path + '.1.abc.trash') }
      return real(path, ...rest)
    }, () => open('cache'))
    expect(sleeves.listed(SVG)).toBe(false)
    expect((await sleeves.thumbnail('alpha', SVG, render)).rendered).toBe(true)
    expect(files()).toHaveLength(1)
  })

  it('gives the card and keeps nothing when another build moves its space aside during the write', async () => {
    let once = true
    const card = await replaced('renameSync', (real, from, to) => {
      if (once && String(from).endsWith('.tmp')) { once = false; real(space(), space() + '.1.abc.trash') }
      return real(from, to)
    }, () => open('cache').thumbnail('alpha', SVG, render))
    expect(card).toMatchObject({ image: cards[0], rendered: true })
    expect(open('cache').listed(SVG)).toBe(false)
    expect(files()).toEqual([])
  })

  it('fails no build when a removal fails, and leaves what it could not remove to the next build', async () => {
    await open('cache', ANOTHER).thumbnail('alpha', SVG, render)
    age(space(ANOTHER), UNUSED_MS + 60_000)
    const sleeves = open('cache')
    // What a recursive remove meets when another build writes into the folder it empties.
    const busy = Object.assign(new Error('ENOTEMPTY: directory not empty, rmdir'), { code: 'ENOTEMPTY' })
    await replaced('rmSync', (real, path, ...rest) => { if (String(path).includes(keySpace(ANOTHER))) throw busy; return real(path, ...rest) }, () => {
      expect(sleeves.close().pruned).toBe(1)
    })
    // Moved aside in one step: no build opens or writes it again, and the next build removes it.
    expect(existsSync(space(ANOTHER))).toBe(false)
    expect(readdirSync(dir).filter(name => name.endsWith('.trash'))).toHaveLength(1)
    open('cache').close()
    expect(readdirSync(dir)).toEqual([keySpace(INPUTS)])
  })

  it('keeps a card rendered with { keep: false } only when the build keeps it, and nothing it did not render so', async () => {
    const read = await open('cache').thumbnail('alpha', SVG, render)
    const sleeves = open('cache')
    expect((await sleeves.thumbnail('alpha', SVG, render, { keep: false })).rendered).toBe(false)
    const kept = await sleeves.thumbnail('other', other, render, { keep: false })
    const dropped = await sleeves.thumbnail('third', third, render, { keep: false })
    expect([kept.rendered, dropped.rendered]).toEqual([true, true])
    expect(files()).toEqual([read.entry])
    expect(sleeves.listed(other)).toBe(false)
    const foreign = 'f'.repeat(64) + '-' + 'a'.repeat(64) + '.jpg'
    sleeves.keep([kept.entry, read.entry, foreign, 'README'])
    expect(files()).toEqual([read.entry, kept.entry].sort())
    expect(readFileSync(join(space(), kept.entry)).equals(kept.image)).toBe(true)
    expect(sleeves.listed(other)).toBe(true)
    // Not kept: the next build renders it again.
    expect((await open('cache').thumbnail('third', third, render)).rendered).toBe(true)
  })
})

describe('where and how', () => {
  it('reads the mode from MODWERK_SLEEVES: unset renders everything, "cache" reads, anything else is an error', () => {
    expect(sleeveMode({})).toBe('fresh')
    expect(sleeveMode({ MODWERK_SLEEVES: '' })).toBe('fresh')
    expect(sleeveMode({ MODWERK_SLEEVES: 'cache' })).toBe('cache')
    for (const value of ['1', 'true', 'Cache', 'fresh', 'off']) expect(() => sleeveMode({ MODWERK_SLEEVES: value }), value).toThrow(/MODWERK_SLEEVES is "cache" or unset/)
  })

  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  /** A scratch clone with a second work tree. */
  function checkout() {
    const repo = join(dir, 'repo'), tree = join(dir, 'tree')
    mkdirSync(repo)
    git(repo, 'init', '-q', '-b', 'main')
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'first')
    git(repo, '-c', 'core.hooksPath=/dev/null', 'worktree', 'add', '-q', tree, '-b', 'other')
    return { repo, tree }
  }

  it('keeps the entries under node_modules/.tmp in CI, the path main\'s cache saves, also in a Git checkout', () => {
    const { repo, tree } = checkout()
    expect(cacheDir(repo, { CI: 'true' })).toBe(join(repo, 'node_modules', '.tmp', 'sleeves'))
    expect(cacheDir(tree, { CI: '1' })).toBe(join(tree, 'node_modules', '.tmp', 'sleeves'))
    const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8')
    expect(workflow).toMatch(/^ {12}node_modules\/\.tmp$/m)
  })

  it('keeps them under the Git common directory elsewhere, shared by a clone\'s work trees and out of reach of npm ci', () => {
    const { repo, tree } = checkout()
    const expected = join(git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim(), 'modwerk-cache', 'sleeves')
    expect(expected).toContain(join('repo', '.git', 'modwerk-cache'))
    expect(cacheDir(repo, {})).toBe(expected)
    expect(cacheDir(tree, {})).toBe(expected)
    expect(cacheDir(tree, { CI: '' })).toBe(expected)
  })

  it('opens fresh when MODWERK_SLEEVES is unset and no mode is named, so it renders over what the cache holds', async () => {
    const saved = process.env.MODWERK_SLEEVES
    try {
      await open('cache').thumbnail('alpha', SVG, render)
      delete process.env.MODWERK_SLEEVES
      expect(openSleeves({ dir, inputs: INPUTS }).mode).toBe('fresh')
      expect((await openSleeves({ dir, inputs: INPUTS }).thumbnail('alpha', SVG, render)).rendered).toBe(true)
      process.env.MODWERK_SLEEVES = 'cache'
      expect((await openSleeves({ dir, inputs: INPUTS }).thumbnail('alpha', SVG, render)).rendered).toBe(false)
    } finally {
      if (saved === undefined) delete process.env.MODWERK_SLEEVES
      else process.env.MODWERK_SLEEVES = saved
    }
  })

  it('falls back to node_modules/.tmp outside a Git checkout', () => {
    const plain = join(dir, 'plain')
    mkdirSync(plain)
    expect(cacheDir(plain, {})).toBe(join(plain, 'node_modules', '.tmp', 'sleeves'))
  })

  it('judges the price of a render only in a build that reads the cache, with the check table\'s cap and the policy\'s switch', () => {
    const { capCpuMs } = check('build:bundle').perUnit.sleeveRenders
    const fail = policy().sleevePrice === 'fail'
    expect(sleevePrice('cache', {})).toEqual({ capCpuMs: capCpuMs.local, fail })
    expect(sleevePrice('cache', { CI: 'true' })).toEqual({ capCpuMs: capCpuMs.ci, fail })
    expect(capCpuMs.local).toBeLessThanOrEqual(capCpuMs.ci)
    // The deploy and a plain build render every sleeve fresh and judge none, on any setting.
    expect(sleevePrice('fresh', {})).toBeNull()
    expect(sleevePrice('fresh', { CI: 'true' })).toBeNull()
  })
})

describe('the counts a build reports', () => {
  const saved = { file: process.env.MODWERK_WORK_UNITS, step: process.env.MODWERK_WORK_STEP }
  afterEach(() => {
    for (const [name, value] of [['MODWERK_WORK_UNITS', saved.file], ['MODWERK_WORK_STEP', saved.step]]) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })

  it('counts a render for each sleeve without a usable entry and none for a hit, also when nothing rendered', async () => {
    const units = join(dir, 'units.jsonl')
    process.env.MODWERK_WORK_UNITS = units
    process.env.MODWERK_WORK_STEP = 'build:bundle'
    const cold = open('cache')
    await cold.thumbnail('alpha', SVG, render)
    await cold.thumbnail('other', Buffer.from('<svg id="other"/>'), render)
    cold.close()
    const warm = open('cache')
    await warm.thumbnail('alpha', SVG, render)
    warm.close()
    const records = readWorkUnits(units)
    rmSync(units)
    // Only the renders: the bound, the sleeves the change touched, comes from the entry point, never from the cache.
    expect(records).toEqual([{ step: 'build:bundle', unit: 'sleeveRenders', n: 2 }, { step: 'build:bundle', unit: 'sleeveRenders', n: 0 }])
    const judged = { scope: 'library', N: 145, changed: 1, ran: ['build:bundle'] }
    expect(verifyWorkUnits(records, { ...judged, changedSleeves: 2 })).toEqual([])
    expect(verifyWorkUnits(records, { ...judged, changedSleeves: 1 })).toMatchObject([{ step: 'build:bundle', unit: 'sleeveRenders', count: 2, allowed: 1 }])
  })
})
