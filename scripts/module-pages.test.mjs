import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { MODULES } from '../src/catalog/modules.ts'
import { digiModulePageHtml, modulePageHtml, modulePages, notFoundPageHtml, renderThumbnails, sleeveInputs, sleeveOptions, sleevePriceProblem, sleeveSvg } from './module-pages.ts'
import { escapeHtml } from './page-html.ts'
import { policy } from './check-policy.mjs'
import { check } from './checks.mjs'
import { RECIPE, cacheDir, openSleeves, sha256, unusable } from './sleeve-cache.mjs'
import { DIGI_MODS, digiModuleDocument } from '../src/devices/digi-mods.ts'
import { DEVICES_BY_ID } from '../src/devices/registry.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'modwerk-module-pages-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace('%BASE_URL%', './')
const analog = MODULES.find(module => module.id === 'analog-bassdrum')

it('provides module-specific cards to crawlers without executing JavaScript', () => {
  const page = modulePageHtml(html, analog, 'module-thumbnails/analog-bassdrum-hash.jpg', './')
  expect(page).toContain('<base href="../../" />')
  expect(page).toContain('<meta property="og:title" content="Analog BD for Elektron Octatrack · Modwerk" />')
  expect(page).toContain('<meta property="og:url" content="https://modwerk.app/module/analog-bassdrum/" />')
  expect(page).toContain('<link rel="canonical" href="https://modwerk.app/module/analog-bassdrum/" />')
  expect(page).toContain('<meta property="og:image" content="https://modwerk.app/module-thumbnails/analog-bassdrum-hash.jpg" />')
  expect(page).toContain('<meta name="twitter:image" content="https://modwerk.app/module-thumbnails/analog-bassdrum-hash.jpg" />')
  expect(page).not.toContain('modwerk-social-preview-v3.jpg')
  expect(page.match(/property="og:image"/g)).toHaveLength(1)
  expect(page).toContain('<h1>Analog BD for Elektron Octatrack</h1>')
  expect(page).toContain('<h2>Controls</h2>')
  expect(page).toContain('<h2>Test evidence</h2>')
  expect(page.match(/rel="canonical"/g)).toHaveLength(1)
})

it('keeps canonical URLs, thumbnails and app assets under a Pages project base', () => {
  const page = modulePageHtml(html, analog, 'module-thumbnails/analog.jpg', '/octamod/')
  expect(page).toContain('<base href="/octamod/" />')
  expect(page).toContain('content="https://modwerk.app/octamod/module/analog-bassdrum/"')
  expect(page).toContain('content="https://modwerk.app/octamod/module-thumbnails/analog.jpg"')
})

it('boots the app from an absolute base for paths without a page, and keeps crawlers off that copy', () => {
  const page = notFoundPageHtml(html, './')
  expect(page).toContain('<base href="https://modwerk.app/" />')
  expect(page).toContain('<meta name="robots" content="noindex" />')
  expect(page).toContain('<div id="root"></div>')
  expect(page).toContain('<meta property="og:url" content="https://modwerk.app/" />')
  expect(page).not.toContain('<link rel="canonical"')
  expect(notFoundPageHtml(html, '/octamod/')).toContain('<base href="/octamod/" />')
})

it('escapes catalog text in metadata and titles', () => {
  const page = modulePageHtml(html, { ...analog, name: 'A & B <C>', description: 'A "quoted" <description>' }, 'module-thumbnails/analog.jpg', './')
  expect(page).toContain('<title>A &amp; B &lt;C&gt; for Elektron Octatrack · Modwerk</title>')
  expect(page).toContain('content="A &quot;quoted&quot; &lt;description&gt;"')
  expect(page).not.toContain('<description>')
})

it.each(['./', '/octamod/'])('gives both Digi machines independent pages under %s', base => {
  for (const device of ['digitakt', 'digitone']) {
    const id = { digitakt: 'euclidean', digitone: 'kitbank' }[device]
    const mod = DIGI_MODS.find(mod => mod.device === device && mod.id === id)
    const page = digiModulePageHtml(html, mod, 'module-thumbnails/digi.jpg', base)
    const root = 'https://modwerk.app/' + (base.startsWith('/') ? 'octamod/' : '')
    expect(page).toContain(`<link rel="canonical" href="${root}${device}/module/${id}/" />`)
    expect(page.match(/rel="canonical"/g)).toHaveLength(1)
    expect(page).toContain(`<base href="${base.startsWith('/') ? base : '../../../'}" />`)
    expect(page).toContain(digiModuleDocument(mod).version)
    expect(page).toContain('<h2>How to use it</h2>')
  }
})

const digiSleeve = mod => mod.device + '-' + mod.id
const sleeveNames = [...MODULES.map(module => module.id), ...DIGI_MODS.map(digiSleeve)]

describe('the generated module catalog', () => {
  const assets = new Map()
  const served = new Map()
  let peak = 0
  let report
  // The cards come through the sleeve cache, as in the check's build: a sleeve is rendered here only when the shared cache
  // has no entry for it. The setup budget follows those misses, never the size of the library.
  const listing = openSleeves({ dir: cacheDir(root), mode: 'cache', inputs: sleeveInputs() })
  // A module without a sleeve counts as a miss here; the build below fails for it and names it.
  const misses = sleeveNames.filter(name => { try { return !listing.listed(sleeveSvg(name)) } catch { return true } })
  const dir = join(scratch, 'cache'), folder = join(dir, basename(listing.folder))
  beforeAll(async () => {
    // The shared cache is only read here: its entries are copied to a scratch cache, and the misses are rendered into that.
    // No price is judged here (the CPU clock is the whole process's, and other test files share this one), so nothing
    // rendered here may enter the shared cache: the build:bundle step still renders and judges each of these sleeves.
    // "the price of a render" below judges the rule with renders of a known cost.
    mkdirSync(folder, { recursive: true })
    for (const name of readdirSync(listing.folder)) {
      try { copyFileSync(join(listing.folder, name), join(folder, name)) } catch (error) { if (error.code !== 'ENOENT') throw error }
    }
    const plugin = modulePages({ sleeves: { dir, mode: 'cache', price: null } })
    plugin.configResolved({ root, base: './' })
    const toBuffer = sharp.prototype.toBuffer
    let active = 0
    const render = vi.spyOn(sharp.prototype, 'toBuffer').mockImplementation(async function (...args) {
      active++
      peak = Math.max(peak, active)
      try { return await toBuffer.apply(this, args) }
      finally { active-- }
    })
    try {
      await plugin.generateBundle.call({ emitFile({ fileName, source }) { assets.set(fileName, source) } }, {}, { 'index.html': { type: 'asset', source: html } })
    } finally {
      render.mockRestore()
    }
    report = plugin.api.sleeves()
    for (const sleeve of report.sleeves) served.set(sleeve.name, sleeve)
  }, 30_000 + 1500 * misses.length)

  it('builds the canonical and legacy module pages with at most two thumbnail renders in flight', () => {
    expect(peak).toBeLessThanOrEqual(2)
    expect(report.sleeves.map(sleeve => sleeve.name)).toEqual(sleeveNames)
    expect(report.renders).toBe(report.sleeves.filter(sleeve => sleeve.rendered).length)
    expect(report.hits).toBe(sleeveNames.length - report.renders)
    // Reading through the cache never removes an entry: only a build that rendered everything knows what is unused.
    expect(report.pruned).toBe(0)
    const canonical = assets.get('module/fm-synth/index.html')
    const legacy = assets.get('module/synth/index.html')
    expect(assets.get('404.html')).toContain('<base href="https://modwerk.app/" />')
    expect(canonical).toContain('<title>FM Synth for Elektron Octatrack · Modwerk</title>')
    expect(canonical).toContain('<link rel="canonical" href="https://modwerk.app/module/fm-synth/" />')
    expect(canonical).toContain('<meta property="og:url" content="https://modwerk.app/module/fm-synth/" />')
    expect(legacy).toBe(canonical)
    const loop = assets.get('digitakt-ii/module/loop/index.html')
    expect(loop).toContain('<link rel="canonical" href="https://modwerk.app/digitakt-ii/module/loop/" />')
    expect(assets.get('digitakt-ii/module/elastic/index.html')).toBe(loop)
    for (const mod of DIGI_MODS) {
      const page = assets.get(`${mod.device}/module/${mod.id}/index.html`)
      expect(page).toContain(`<h1>${escapeHtml(mod.title)} for Elektron ${escapeHtml(DEVICES_BY_ID[mod.device].name)}</h1>`)
    }
  })

  async function expectThumbnail(name) {
    const image = assets.get(`module-thumbnails/${name}.jpg`)
    expect(image, name).toBeInstanceOf(Buffer)
    expect(assets.get(`module-thumbnails/${name}-${sha256(image).slice(0, 12)}.jpg`), name).toBe(image)
    // Read or rendered, the card is the bytes its cache entry is named after, under this sleeve's key.
    const { entry, rendered } = served.get(name)
    expect(entry, name).toBe(listing.key(sleeveSvg(name)) + '-' + sha256(image) + '.jpg')
    // An entry was judged when it was rendered and the hash proves it unchanged. A card rendered here is judged here, by
    // the rules in scripts/sleeve-cache.mjs: that file is in the key, so a changed rule makes every entry a miss.
    if (rendered) expect(await unusable(image), name).toBeNull()
  }

  it.each(MODULES)('serves a usable JPEG of $name from the library thumbnail', module => expectThumbnail(module.id))

  it.each(DIGI_MODS)('serves a usable JPEG of $device $title from its saved thumbnail', mod => expectThumbnail(digiSleeve(mod)))

  it('renders each module\'s own sleeve as its share image', () => {
    expect(assets.get('module-thumbnails/analog-bassdrum.jpg').equals(assets.get('module-thumbnails/tapeecho.jpg'))).toBe(false)
  })

  // The same four on every run: the first and last Octatrack module and the first and last of the other machines.
  const sample = [...new Set([MODULES[0].id, MODULES.at(-1).id, digiSleeve(DIGI_MODS[0]), digiSleeve(DIGI_MODS.at(-1))])]

  it('renders a sample of four sleeves fresh, twice, to the very bytes the cache served', async () => {
    expect(sample).toHaveLength(4)
    const fresh = []
    for (const run of ['first', 'second']) {
      const sleeves = openSleeves({ dir: join(scratch, 'sample-' + run), mode: 'fresh', inputs: sleeveInputs() })
      const { thumbnails, report: renders } = await renderThumbnails(sample, sleeves)
      expect(renders.map(sleeve => sleeve.rendered)).toEqual([true, true, true, true])
      for (const [index, sleeve] of renders.entries()) expect(readFileSync(join(sleeves.folder, sleeve.entry)).equals(thumbnails[index]), sleeve.name).toBe(true)
      fresh.push(thumbnails)
    }
    for (const [index, name] of sample.entries()) {
      expect(fresh[0][index].equals(fresh[1][index]), `Two fresh renders of the ${name} sleeve differ, so the renderer is not deterministic on this machine and a cache entry cannot stand for a render. Stop and report it (scripts/sleeve-cache.mjs).`).toBe(true)
      expect(fresh[0][index].equals(assets.get(`module-thumbnails/${name}.jpg`)), `The cache served other bytes for the ${name} sleeve than a fresh render gives: its key misses something the render depends on (sleeveKey in scripts/sleeve-cache.mjs).`).toBe(true)
    }
  }, 60_000)

  it('judges and prints the price of what the check\'s bundle step renders, and fails for it under "fail"', async () => {
    // The scratch cache loses one sleeve: a build that reads it renders that one and reads the rest.
    const [name] = sample
    rmSync(join(folder, served.get(name).entry))
    const dear = new RegExp(`^Rendering the sleeve public/module-sleeves/${name}\\.svg costs \\d+ ms of CPU, above the cap of 0 ms`)
    // As the check's bundle step runs it: the mode from MODWERK_SLEEVES; the price given, since this process's clock is shared.
    const build = async price => {
      const warnings = []
      const plugin = modulePages({ sleeves: { dir, price } })
      plugin.configResolved({ root, base: './', logger: { info() {}, warn: message => warnings.push(message) } })
      await plugin.generateBundle.call({ emitFile() {} }, {}, { 'index.html': { type: 'asset', source: html } })
      return { report: plugin.api.sleeves(), warnings }
    }
    const saved = process.env.MODWERK_SLEEVES
    process.env.MODWERK_SLEEVES = 'cache'
    try {
      const { report, warnings } = await build({ capCpuMs: 0, fail: false })
      expect(report).toMatchObject({ renders: 1, hits: sleeveNames.length - 1 })
      expect(warnings).toEqual([expect.stringMatching(dear)])
      // Reported and not kept: the next build renders and judges it again, and under "fail" that build fails.
      await expect(build({ capCpuMs: 0, fail: true })).rejects.toThrow(dear)
    } finally {
      if (saved === undefined) delete process.env.MODWERK_SLEEVES
      else process.env.MODWERK_SLEEVES = saved
    }
  }, 30_000)
})

describe('rendering through the sleeve cache', () => {
  let card
  beforeAll(async () => { card = await sharp({ create: { width: RECIPE.width, height: RECIPE.height, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).jpeg({ quality: 60 }).toBuffer() })
  let count = 0
  const open = (mode = 'cache') => openSleeves({ dir: join(scratch, 'renders-' + count), mode, inputs: sleeveInputs() })
  const svg = name => Buffer.from(`<svg id="${name}"/>`)
  // Busy until the process has used that much CPU: the clock the price is measured with, so the bounds below hold under any load.
  const burn = ms => { const from = process.cpuUsage(); for (let used = process.cpuUsage(from); used.user + used.system < ms * 1000;) used = process.cpuUsage(from) }

  it('gives the cards in the order asked, two renders in flight at most, and reads them from the cache the next time', async () => {
    count++
    const names = ['a', 'b', 'c', 'd', 'e']
    let active = 0, peak = 0, renders = 0
    const render = async () => {
      renders++
      peak = Math.max(peak, ++active)
      await new Promise(resolve => setTimeout(resolve, 5))
      active--
      return card
    }
    const cold = await renderThumbnails(names, open(), { svg, render })
    expect(peak).toBe(2)
    expect(renders).toBe(5)
    expect(cold.report.map(sleeve => [sleeve.name, sleeve.rendered])).toEqual(names.map(name => [name, true]))
    expect(cold.thumbnails).toHaveLength(5)
    const warm = await renderThumbnails(['e', 'a', 'f'], open(), { svg, render })
    expect(renders).toBe(6)
    expect(warm.report.map(sleeve => [sleeve.name, sleeve.rendered, sleeve.cpuMs > 0])).toEqual([['e', false, false], ['a', false, false], ['f', true, true]])
    expect(warm.report[0].entry).toBe(cold.report[4].entry)
    expect(warm.report[1].entry).toBe(cold.report[0].entry)
  })

  it('fails for a module without a sleeve before anything renders, and names the file', async () => {
    count++
    let renders = 0
    await expect(renderThumbnails(['analog-bassdrum', 'no-such-module'], open(), { render: async () => { renders++; return card } }))
      .rejects.toThrow('No sleeve public/module-sleeves/no-such-module.svg to render the no-such-module sharing card from')
    expect(renders).toBe(0)
  })

  it('renders fresh and judges no price unless MODWERK_SLEEVES says cache, and then judges with the check table\'s cap', () => {
    const { capCpuMs } = check('build:bundle').perUnit.sleeveRenders
    const fail = policy().sleevePrice === 'fail'
    // The deploy and a plain build, here and in CI.
    expect(sleeveOptions({}, {})).toEqual({ mode: 'fresh', price: null })
    expect(sleeveOptions({}, { CI: 'true' })).toEqual({ mode: 'fresh', price: null })
    // The check's bundle step.
    expect(sleeveOptions({}, { MODWERK_SLEEVES: 'cache' })).toEqual({ mode: 'cache', price: { capCpuMs: capCpuMs.local, fail } })
    expect(sleeveOptions({}, { MODWERK_SLEEVES: 'cache', CI: 'true' })).toEqual({ mode: 'cache', price: { capCpuMs: capCpuMs.ci, fail } })
    // What the caller names wins over the environment.
    expect(sleeveOptions({ mode: 'fresh' }, { MODWERK_SLEEVES: 'cache' })).toEqual({ mode: 'fresh', price: null })
    expect(sleeveOptions({ mode: 'cache', price: null }, {})).toEqual({ mode: 'cache', price: null })
    expect(() => sleeveOptions({}, { MODWERK_SLEEVES: 'yes' })).toThrow(/MODWERK_SLEEVES is "cache" or unset/)
  })

  it('sets the recipe\'s size and viewBox on the sleeve it renders', () => {
    const source = String(sleeveSvg('analog-bassdrum'))
    expect(source).toContain('<svg width="1200" height="630" ')
    expect(source).toContain('viewBox="-130 -14 560 200"')
    expect(source).not.toContain('viewBox="-200 -39 700 250"')
  })

  describe('the price of a render', () => {
    // Renders of a known cost: each burns CPU on this thread. "slow" has a batch to itself, so its batch's CPU is its own.
    const names = ['quick', 'other', 'slow']
    const render = async bytes => { burn(String(bytes).includes('slow') ? 150 : 30); return card }

    const above = /^Rendering the sleeve public\/module-sleeves\/slow\.svg costs \d+ ms of CPU, above the cap of 100 ms a render \(scripts\/checks\.mjs, build:bundle sleeveRenders\)[;.] /

    it('fails above the cap under "fail", names the dearest sleeve, and keeps no entry of the failed build', async () => {
      count++
      await expect(renderThumbnails(names, open(), { price: { capCpuMs: 100, fail: true }, svg, render })).rejects.toThrow(above)
      // Nothing was kept: the same build fails again instead of reading what it was not allowed to render.
      expect(names.map(name => open().listed(svg(name)))).toEqual([false, false, false])
      await expect(renderThumbnails(names, open(), { price: { capCpuMs: 100, fail: true }, svg, render })).rejects.toThrow(above)
    })

    it('reports above the cap under "report", naming the sleeve, and keeps only the renders within it', async () => {
      count++
      const { problem, report } = await renderThumbnails(names, open(), { price: { capCpuMs: 100, fail: false }, svg, render })
      expect(problem).toMatch(above)
      expect(report.map(sleeve => sleeve.rendered)).toEqual([true, true, true])
      expect(report[2].cpuMs).toBeGreaterThan(100)
      expect(names.map(name => open().listed(svg(name)))).toEqual(report.map(sleeve => sleeve.cpuMs <= 100))
      // The dear render was not kept, so a build after the switch to "fail" renders and judges it again.
      await expect(renderThumbnails(names, open(), { price: { capCpuMs: 100, fail: true }, svg, render })).rejects.toThrow(above)
    })

    it('keeps nothing it has not judged when another sleeve fails the build, so the next build judges the dear one', async () => {
      count++
      const broken = async bytes => { if (String(bytes).includes('broken')) throw new Error('librsvg said no'); return render(bytes) }
      // "slow" and "quick" render in the first batch, "broken" in the second. A batch's CPU is shared by wall time, and
      // "slow" starts first, so its wall time spans both burns and it bears most of the batch's CPU.
      await expect(renderThumbnails(['slow', 'quick', 'broken'], open(), { price: { capCpuMs: 100, fail: true }, svg, render: broken })).rejects.toThrow('librsvg said no')
      expect(['slow', 'quick'].map(name => open().listed(svg(name)))).toEqual([false, false])
      await expect(renderThumbnails(['slow', 'quick'], open(), { price: { capCpuMs: 100, fail: true }, svg, render })).rejects.toThrow(above)
    })

    it('passes within the cap, records the CPU of each render, and judges nothing when nothing was rendered', async () => {
      count++
      const { report, problem } = await renderThumbnails(names, open(), { price: { capCpuMs: 60_000, fail: true }, svg, render })
      expect(problem).toBeNull()
      expect(report.map(sleeve => sleeve.rendered)).toEqual([true, true, true])
      const [quick, other, slow] = report.map(sleeve => sleeve.cpuMs)
      expect(slow).toBeGreaterThanOrEqual(150)
      expect(quick + other).toBeGreaterThanOrEqual(60)
      expect(slow).toBeGreaterThan(Math.max(quick, other))
      const warm = await renderThumbnails(names, open(), { price: { capCpuMs: 0, fail: true }, svg, render })
      expect(warm.report.map(sleeve => [sleeve.rendered, sleeve.cpuMs])).toEqual([[false, 0], [false, 0], [false, 0]])
      expect(warm.problem).toBeNull()
    })

    it('judges each render on its own, not an average a cheap majority hides a dear sleeve in, nor the sleeves read from the cache', () => {
      const report = [
        { name: 'read', entry: 'r', rendered: false, cpuMs: 9000 }, { name: 'plain', entry: 'p', rendered: true, cpuMs: 1000 },
        { name: 'ornate', entry: 'o', rendered: true, cpuMs: 3000 }, { name: 'gilded', entry: 'g', rendered: true, cpuMs: 2500 },
        ...Array.from({ length: 20 }, (_, index) => ({ name: 'cheap' + index, entry: 'c' + index, rendered: true, cpuMs: 100 })),
      ]
      expect(sleevePriceProblem(report, 3000)).toBeNull()
      expect(sleevePriceProblem(report, 2000)).toMatch(/^Rendering the sleeve public\/module-sleeves\/ornate\.svg costs 3000 ms of CPU, above the cap of 2000 ms a render .*; 1 more render is above it\. /)
      expect(sleevePriceProblem(report, 999)).toMatch(/ornate\.svg costs 3000 ms .*; 2 more renders are above it\. /)
      expect(sleevePriceProblem(report.slice(0, 1), 0)).toBeNull()
      expect(sleevePriceProblem([], 0)).toBeNull()
    })
  })
})
