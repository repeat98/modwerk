// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { check } from './checks.mjs'
import { RECIPE, USABLE, cacheDir, codeHash, keyInputs, openSleeves, sha256, sleeveCapCpuMs, sleeveKey, sleeveMode, unusable } from './sleeve-cache.mjs'
import { readWorkUnits, verifyWorkUnits } from './work-units.mjs'

const scratch = mkdtempSync(join(tmpdir(), 'modwerk-sleeves-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

const INPUTS = { recipe: RECIPE, code: 'c'.repeat(64), versions: { sharp: '1.0.0', vips: '8.0.0', rsvg: '2.0.0' }, platform: 'linux', arch: 'x64', cpu: 'Test CPU' }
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
const files = () => readdirSync(dir).sort()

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
      'the processor': { cpu: 'Another CPU' },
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
    for (const name of ['recipe', 'code', 'versions', 'platform', 'arch', 'cpu']) expect(() => sleeveKey({ ...INPUTS, svg: SVG, [name]: undefined }), name).toThrow(name)
  })

  it('takes its inputs from the rendering code, every library sharp carries, and this machine', () => {
    const a = join(dir, 'a.ts'), b = join(dir, 'b.mjs')
    writeFileSync(a, 'one'); writeFileSync(b, 'two')
    const inputs = keyInputs([a, b])
    expect(inputs).toEqual({ recipe: RECIPE, code: codeHash([a, b]), versions: sharp.versions, platform: process.platform, arch: process.arch, cpu: expect.any(String) })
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
    expect(readFileSync(join(dir, miss.entry)).equals(cards[0])).toBe(true)
    expect(first.close()).toEqual({ renders: 1, changed: 1, hits: 0, pruned: 0 })

    const second = open('cache')
    expect(second.listed(SVG)).toBe(true)
    const hit = await second.thumbnail('alpha', SVG, render)
    expect(hit.rendered).toBe(false)
    expect(hit.entry).toBe(miss.entry)
    expect(hit.image.equals(cards[0])).toBe(true)
    expect(calls).toBe(1)
    expect(second.close()).toEqual({ renders: 0, changed: 0, hits: 1, pruned: 0 })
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
    damage(join(dir, entry))
    const again = await open('cache').thumbnail('alpha', SVG, render)
    expect(again.rendered).toBe(true)
    expect(again.image.equals(cards[1])).toBe(true)
    expect(calls).toBe(2)
    // The damaged file is gone, and the one entry of the key holds what its name says.
    expect(files()).toEqual([again.entry])
    expect(sha256(readFileSync(join(dir, again.entry)))).toBe(again.entry.slice(65, 129))
  })

  it('renders when an entry was removed after the folder was listed (another build pruned it)', async () => {
    const { entry } = await open('cache').thumbnail('alpha', SVG, render)
    const sleeves = open('cache')
    rmSync(join(dir, entry))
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
    ['another processor', { inputs: { ...INPUTS, cpu: 'Another CPU' } }],
  ])('misses after %s, and leaves the other entry for the build it belongs to', async (_name, { svg = SVG, inputs = INPUTS }) => {
    const before = await open('cache').thumbnail('alpha', SVG, render)
    const changed = open('cache', inputs)
    expect(changed.listed(svg)).toBe(false)
    const after = await changed.thumbnail('alpha', svg, render)
    expect(after.rendered).toBe(true)
    expect(after.entry.slice(0, 64)).not.toBe(before.entry.slice(0, 64))
    expect(calls).toBe(2)
    expect(files()).toEqual([before.entry, after.entry].sort())
    expect((await open('cache').thumbnail('alpha', SVG, render)).rendered).toBe(false)
  })

  it('renders everything in fresh mode, whatever the cache holds, and writes the entries', async () => {
    await open('cache').thumbnail('alpha', SVG, async () => cards[0])
    const fresh = open('fresh')
    const again = await fresh.thumbnail('alpha', SVG, async () => { calls++; return cards[0] })
    expect(again.rendered).toBe(true)
    expect(calls).toBe(1)
    expect(fresh.close()).toEqual({ renders: 1, changed: 1, hits: 0, pruned: 0 })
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

describe('pruning and forgetting', () => {
  const other = Buffer.from('<svg id="other"/>'), third = Buffer.from('<svg id="third"/>')

  it('removes in fresh mode the entries the build did not use, and stale temporary files, and nothing else', async () => {
    const seed = open('cache')
    const kept = await seed.thumbnail('alpha', SVG, async () => cards[0])
    const unused = await seed.thumbnail('other', other, async () => cards[1])
    const young = join(dir, '.' + kept.entry + '.1.abc.tmp'), old = join(dir, '.' + unused.entry + '.2.def.tmp'), foreign = join(dir, 'README')
    for (const path of [young, old, foreign]) writeFileSync(path, 'x')
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000)
    utimesSync(old, twoHoursAgo, twoHoursAgo)

    const fresh = open('fresh')
    await fresh.thumbnail('alpha', SVG, async () => cards[0])
    const added = await fresh.thumbnail('third', third, async () => cards[2])
    expect(existsSync(join(dir, unused.entry))).toBe(true)
    expect(fresh.close()).toEqual({ renders: 2, changed: 2, hits: 0, pruned: 2 })
    expect(files()).toEqual([young, foreign, join(dir, kept.entry), join(dir, added.entry)].map(path => path.slice(dir.length + 1)).sort())
  })

  it('prunes nothing in cache mode', async () => {
    const seed = open('cache')
    await seed.thumbnail('alpha', SVG, render)
    await seed.thumbnail('other', other, render)
    const sleeves = open('cache')
    await sleeves.thumbnail('alpha', SVG, render)
    expect(sleeves.close()).toEqual({ renders: 0, changed: 0, hits: 1, pruned: 0 })
    expect(files()).toHaveLength(2)
  })

  it('forgets entries this build wrote, so the next build renders them again, and no entry it only read', async () => {
    const read = await open('cache').thumbnail('alpha', SVG, render)
    const sleeves = open('cache')
    await sleeves.thumbnail('alpha', SVG, render)
    const written = await sleeves.thumbnail('other', other, render)
    const foreign = 'f'.repeat(64) + '-' + 'a'.repeat(64) + '.jpg'
    writeFileSync(join(dir, foreign), 'x')
    sleeves.forget([written.entry, foreign, 'README'])
    expect(files()).toEqual([read.entry, foreign].sort())
    expect(sleeves.listed(other)).toBe(false)
    expect((await open('cache').thumbnail('other', other, render)).rendered).toBe(true)
  })
})

describe('where and how', () => {
  it('reads the mode from MODWERK_SLEEVES: unset renders everything, "cache" reads, anything else is an error', () => {
    expect(sleeveMode({})).toBe('fresh')
    expect(sleeveMode({ MODWERK_SLEEVES: '' })).toBe('fresh')
    expect(sleeveMode({ MODWERK_SLEEVES: 'cache' })).toBe('cache')
    for (const value of ['1', 'true', 'Cache', 'fresh', 'off']) expect(() => sleeveMode({ MODWERK_SLEEVES: value }), value).toThrow(/MODWERK_SLEEVES is "cache" or unset/)
  })

  it('keeps the entries under node_modules/.tmp in CI, the path main\'s cache saves', () => {
    expect(cacheDir('/repo', { CI: 'true' })).toBe(join('/repo', 'node_modules', '.tmp', 'sleeves'))
    const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8')
    expect(workflow).toMatch(/^ {12}node_modules\/\.tmp$/m)
  })

  it('keeps them under the Git common directory elsewhere, shared by a clone\'s work trees and out of reach of npm ci', () => {
    const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    const repo = join(dir, 'repo'), tree = join(dir, 'tree')
    mkdirSync(repo)
    git(repo, 'init', '-q', '-b', 'main')
    git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'first')
    git(repo, 'worktree', 'add', '-q', tree, '-b', 'other')
    const expected = join(git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim(), 'modwerk-cache', 'sleeves')
    expect(expected).toContain(join('repo', '.git', 'modwerk-cache'))
    expect(cacheDir(repo, {})).toBe(expected)
    expect(cacheDir(tree, {})).toBe(expected)
    expect(cacheDir(tree, { CI: '' })).toBe(expected)
  })

  it('falls back to node_modules/.tmp outside a Git checkout', () => {
    const plain = join(dir, 'plain')
    mkdirSync(plain)
    expect(cacheDir(plain, {})).toBe(join(plain, 'node_modules', '.tmp', 'sleeves'))
  })

  it('takes the price cap of a render from the check table: local, or CI\'s', () => {
    const { capCpuMs } = check('build:bundle').perUnit.sleeveRenders
    expect(sleeveCapCpuMs({})).toBe(capCpuMs.local)
    expect(sleeveCapCpuMs({ CI: 'true' })).toBe(capCpuMs.ci)
    expect(capCpuMs.local).toBeLessThanOrEqual(capCpuMs.ci)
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
    expect(records).toEqual([
      { step: 'build:bundle', unit: 'sleeveRenders', n: 2 }, { step: 'build:bundle', unit: 'changedSleeves', n: 2 },
      { step: 'build:bundle', unit: 'sleeveRenders', n: 0 }, { step: 'build:bundle', unit: 'changedSleeves', n: 0 },
    ])
    // The table's formula for the step holds for these counts, and breaks for a render nothing asked for.
    const judged = { scope: 'library', N: 145, changed: 1, ran: ['build:bundle'] }
    expect(verifyWorkUnits(records, judged)).toEqual([])
    expect(verifyWorkUnits([...records, { step: 'build:bundle', unit: 'sleeveRenders', n: 1 }], judged)).toMatchObject([{ step: 'build:bundle', unit: 'sleeveRenders', count: 3, allowed: 2 }])
  })
})
