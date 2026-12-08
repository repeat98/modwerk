import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { MODULES } from '../src/catalog/modules.ts'
import { digiModulePageHtml, modulePageHtml, modulePages, notFoundPageHtml, renderThumbnails, sleeveInputs, sleevePriceProblem, sleeveSvg } from './module-pages.ts'
import { escapeHtml } from './page-html.ts'
import { RECIPE, cacheDir, openSleeves, sha256 } from './sleeve-cache.mjs'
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
  // The cards come through the sleeve cache, as in the check's build: a sleeve is rendered here only when the cache has
  // no entry for it. The setup budget follows those misses, never the size of the library.
  const dir = cacheDir(root)
  const listing = openSleeves({ dir, mode: 'cache', inputs: sleeveInputs() })
  // A module without a sleeve counts as a miss here; the build below fails for it and names it.
  const misses = sleeveNames.filter(name => { try { return !listing.listed(sleeveSvg(name)) } catch { return true } })
  beforeAll(async () => {
    // No price cap here: the CPU clock is the whole process's, and other test files share this one. The build:bundle step
    // judges the price of the real renders; "the price of a render" below judges the rule with renders of a known cost.
    const plugin = modulePages({ sleeves: { dir, mode: 'cache', capCpuMs: null } })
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
    // An entry was judged when it was rendered and the hash proves it unchanged. A card rendered here is judged here.
    if (!rendered) return
    const metadata = await sharp(image).metadata()
    expect(metadata).toMatchObject({ format: 'jpeg', width: 1200, height: 630 })
    expect(image.length).toBeGreaterThan(10000)
    const statistics = await sharp(image).stats()
    expect(statistics.channels.some(channel => channel.stdev > 10)).toBe(true)
  }

  it.each(MODULES)('serves a usable JPEG of $name from the library thumbnail', module => expectThumbnail(module.id))

  it.each(DIGI_MODS)('serves a usable JPEG of $device $title from its saved thumbnail', mod => expectThumbnail(digiSleeve(mod)))

  it('renders each module\'s own sleeve as its share image', () => {
    expect(assets.get('module-thumbnails/analog-bassdrum.jpg').equals(assets.get('module-thumbnails/tapeecho.jpg'))).toBe(false)
    expect(new Set(report.sleeves.map(sleeve => sleeve.entry)).size).toBe(sleeveNames.length)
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
      for (const [index, sleeve] of renders.entries()) expect(readFileSync(join(sleeves.dir, sleeve.entry)).equals(thumbnails[index]), sleeve.name).toBe(true)
      fresh.push(thumbnails)
    }
    for (const [index, name] of sample.entries()) {
      expect(fresh[0][index].equals(fresh[1][index]), `Two fresh renders of the ${name} sleeve differ, so the renderer is not deterministic on this machine and a cache entry cannot stand for a render. Stop and report it (scripts/sleeve-cache.mjs).`).toBe(true)
      expect(fresh[0][index].equals(assets.get(`module-thumbnails/${name}.jpg`)), `The cache served other bytes for the ${name} sleeve than a fresh render gives: its key misses something the render depends on (sleeveKey in scripts/sleeve-cache.mjs).`).toBe(true)
    }
  }, 60_000)
})

describe('rendering through the sleeve cache', () => {
  let card
  beforeAll(async () => { card = await sharp({ create: { width: RECIPE.width, height: RECIPE.height, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).jpeg({ quality: 60 }).toBuffer() })
  let count = 0
  const open = (mode = 'cache') => openSleeves({ dir: join(scratch, 'renders-' + count), mode, inputs: sleeveInputs() })
  const svg = name => Buffer.from(`<svg id="${name}"/>`)
  // Busy until the process has used that much CPU: the clock the price is measured with, so the bounds below hold under any load.
  const burn = ms => { const from = process.cpuUsage(); for (let used = from; used.user + used.system < ms * 1000;) used = process.cpuUsage(from) }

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

    it('fails above the cap, names the dearest sleeve, and keeps no entry of the failed build', async () => {
      count++
      await expect(renderThumbnails(names, open(), { capCpuMs: 20, svg, render })).rejects.toThrow(
        /^Rendering a sleeve costs \d+ ms of CPU on average over 3 renders, above the cap of 20 ms \(scripts\/checks\.mjs, build:bundle sleeveRenders\)\. The dearest is public\/module-sleeves\/slow\.svg at \d+ ms\./)
      // Nothing was kept: the same build fails again instead of reading what it was not allowed to render.
      expect(names.map(name => open().listed(svg(name)))).toEqual([false, false, false])
      await expect(renderThumbnails(names, open(), { capCpuMs: 20, svg, render })).rejects.toThrow(/above the cap of 20 ms/)
    })

    it('passes within the cap, records the CPU of each render, and judges nothing when nothing was rendered', async () => {
      count++
      const { report } = await renderThumbnails(names, open(), { capCpuMs: 60_000, svg, render })
      expect(report.map(sleeve => sleeve.rendered)).toEqual([true, true, true])
      const [quick, other, slow] = report.map(sleeve => sleeve.cpuMs)
      expect(slow).toBeGreaterThanOrEqual(150)
      expect(quick + other).toBeGreaterThanOrEqual(60)
      expect(slow).toBeGreaterThan(Math.max(quick, other))
      const warm = await renderThumbnails(names, open(), { capCpuMs: 0, svg, render })
      expect(warm.report.map(sleeve => [sleeve.rendered, sleeve.cpuMs])).toEqual([[false, 0], [false, 0], [false, 0]])
    })

    it('judges the average of the renders, not the sleeves read from the cache', () => {
      const report = [
        { name: 'read', entry: 'r', rendered: false, cpuMs: 0 }, { name: 'plain', entry: 'p', rendered: true, cpuMs: 1000 },
        { name: 'ornate', entry: 'o', rendered: true, cpuMs: 3000 },
      ]
      expect(sleevePriceProblem(report, 2000)).toBeNull()
      expect(sleevePriceProblem(report, 1999)).toMatch(/costs 2000 ms of CPU on average over 2 renders, above the cap of 1999 ms .* The dearest is public\/module-sleeves\/ornate\.svg at 3000 ms\./)
      expect(sleevePriceProblem(report.slice(0, 2), 999)).toMatch(/over 1 render, .*plain\.svg at 1000 ms/)
      expect(sleevePriceProblem(report.slice(0, 1), 0)).toBeNull()
      expect(sleevePriceProblem([], 0)).toBeNull()
    })
  })
})
