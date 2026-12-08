import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import type { Plugin, ResolvedConfig } from 'vite'
import { MODULES } from '../src/catalog/modules.ts'
import { deviceModulePath, modulePath } from '../src/catalog/module-links.ts'
import type { FirmwareModule } from '../src/catalog/modules.ts'
import { DIGI_MODS, type DigiMod } from '../src/devices/digi-mods.ts'
import { DEVICES_BY_ID } from '../src/devices/registry.ts'
import { escapeHtml, pageMetadataHtml, pageContentHtml } from './page-html.ts'
import { pageTitle } from '../src/site-metadata.ts'
import { digiContent, octatrackContent } from './seo-content.ts'
import { RECIPE, cacheDir, keyInputs, openSleeves, sleeveCapCpuMs, type SleeveKeyInputs, type SleeveMode, type Sleeves } from './sleeve-cache.mjs'

/** A module's sleeve (public/module-sleeves, by library id) as the SVG its card is rendered from: the recipe's size, cropped to the drawing without the card's extra paper. */
export function sleeveSvg(key: string): Buffer {
  let sleeve: string
  try { sleeve = readFileSync(new URL(`../public/module-sleeves/${key}.svg`, import.meta.url), 'utf8') }
  catch (error) { throw new Error(`No sleeve public/module-sleeves/${key}.svg to render the ${key} sharing card from (docs/MODULE_SLEEVES.md).`, { cause: error }) }
  return Buffer.from(sleeve.replace('<svg ', `<svg width="${RECIPE.width}" height="${RECIPE.height}" `).replace(/viewBox="[^"]*"/, `viewBox="${RECIPE.viewBox}"`))
}

/** The 1200 × 630 sharing card of a sleeve SVG; the sleeve bleeds to fill it. What decides its bytes besides the SVG is in sleeveInputs(). */
export function renderSleeve(svg: Buffer): Promise<Buffer> {
  return sharp(svg).jpeg({ quality: RECIPE.quality }).toBuffer()
}

/** What a cached card is keyed by besides its sleeve: this file and the cache's own, the recipe, sharp's libraries and the machine. */
export function sleeveInputs(): SleeveKeyInputs {
  return keyInputs(['./module-pages.ts', './sleeve-cache.mjs'].map(file => fileURLToPath(new URL(file, import.meta.url))))
}

/** The public site URL from the built page's own Open Graph tags, under the Pages project path when there is one. */
export function siteUrls(html: string, base: string) {
  const home = html.match(/<meta property="og:url" content="([^"]+)"/)?.[1]
  if (!home) throw new Error('Missing public site URL for module previews.')
  return { appUrl: new URL(base.startsWith('/') ? base : '.', home), siteName: html.match(/<meta property="og:site_name" content="([^"]+)"/)?.[1] ?? 'Modwerk' }
}

/** GitHub Pages serves this for every path without a file: it boots the app from an absolute base so thread and profile paths open client-side. */
export function notFoundPageHtml(html: string, base: string): string {
  const { appUrl } = siteUrls(html, base)
  return html
    .replace(/\s*<link rel="canonical" href="[^"]*"\s*\/>/g, '')
    .replace(/<base href="[^"]*"\s*\/>/, `<base href="${escapeHtml(base.startsWith('/') ? base : appUrl.href)}" />`)
    .replace(/<title>/, '<meta name="robots" content="noindex" />\n    <title>')
}

export function modulePageHtml(html: string, module: FirmwareModule, imagePath: string, base: string): string {
  const { appUrl, siteName } = siteUrls(html, base)
  const pageUrl = new URL(modulePath(module.id), appUrl).href
  const imageUrl = new URL(imagePath, appUrl).href
  const title = pageTitle(module.name + ' for Elektron Octatrack', siteName)
  const alt = module.name + ' module thumbnail'
  const values: Record<string, string> = {
    description: module.description,
    'og:title': title, 'og:description': module.description, 'og:url': pageUrl,
    'og:image': imageUrl, 'og:image:alt': alt,
    'twitter:title': title, 'twitter:description': module.description,
    'twitter:image': imageUrl, 'twitter:image:alt': alt,
  }
  const page = pageMetadataHtml(html, title, pageUrl, values)
    .replace(/<base href="[^"]*"\s*\/>/, `<base href="${escapeHtml(base.startsWith('/') ? base : '../../')}" />`)
  return pageContentHtml(page, octatrackContent(module, appUrl))
}

export function digiModulePageHtml(html: string, mod: DigiMod, imagePath: string, base: string): string {
  const { appUrl, siteName } = siteUrls(html, base)
  const pageUrl = new URL(deviceModulePath(mod.device, mod.id), appUrl).href
  const title = pageTitle(`${mod.title} for Elektron ${DEVICES_BY_ID[mod.device].name}`, siteName)
  const imageUrl = new URL(imagePath, appUrl).href, alt = mod.title + ' for ' + DEVICES_BY_ID[mod.device].name
  const page = pageMetadataHtml(html, title, pageUrl, {
    description: mod.summary, 'og:title': title, 'og:description': mod.summary, 'og:url': pageUrl, 'og:image': imageUrl, 'og:image:alt': alt,
    'twitter:title': title, 'twitter:description': mod.summary, 'twitter:image': imageUrl, 'twitter:image:alt': alt,
  }).replace(/<base href="[^"]*"\s*\/>/, `<base href="${escapeHtml(base.startsWith('/') ? base : '../../../')}" />`)
  return pageContentHtml(page, digiContent(mod, appUrl))
}

export type SleeveRender = { name: string; entry: string; rendered: boolean; cpuMs: number }
export type SleeveReport = { sleeves: SleeveRender[]; renders: number; hits: number; pruned: number; averageCpuMs: number }

export type RenderOptions = { capCpuMs?: number | null; svg?: (name: string) => Buffer; render?: (svg: Buffer) => Promise<Buffer> }

/**
 * The cards of the named sleeves, through the cache: an entry is read, a miss is rendered, checked and kept.
 * `capCpuMs` is the CPU a render may cost on average over this call's renders (scripts/checks.mjs); above it the call
 * fails and names the dearest sleeve, so a change that makes sleeves dearer to draw fails in its own pull request. The
 * entries of a failed call are dropped: the next build renders and judges them again instead of reading them.
 * The clock is the whole process's, so the cap is judged where the process does nothing else: pass null where other
 * work shares the process (a test worker beside other test files).
 */
export async function renderThumbnails(names: readonly string[], sleeves: Sleeves, { capCpuMs = null, svg = sleeveSvg, render = renderSleeve }: RenderOptions = {}): Promise<{ thumbnails: Buffer[]; report: SleeveRender[] }> {
  // Sharp and filesystem reads share libuv's worker pool. Only queue two images at a time.
  const batchSize = 2
  const thumbnails: Buffer[] = [], report: SleeveRender[] = []
  // Read every sleeve before anything renders: a module without one fails here at once, whatever the cache holds.
  const sources = names.map(svg)
  for (let start = 0; start < names.length; start += batchSize) {
    const batch = names.slice(start, start + batchSize)
    // CPU from the batch's first render starting to its last ending, shared between its renders by their wall time.
    let active = 0, from = process.cpuUsage(), cpuMs = 0
    const wallMs = new Map<string, number>()
    const timed = (name: string) => async (bytes: Buffer) => {
      if (active++ === 0) from = process.cpuUsage()
      const started = performance.now()
      try { return await render(bytes) }
      finally {
        wallMs.set(name, performance.now() - started)
        if (--active === 0) { const used = process.cpuUsage(from); cpuMs += (used.user + used.system) / 1000 }
      }
    }
    const cards = await Promise.all(batch.map((name, index) => sleeves.thumbnail(name, sources[start + index], timed(name))))
    const wallTotal = [...wallMs.values()].reduce((sum, value) => sum + value, 0)
    for (const [index, name] of batch.entries()) {
      const { image, entry, rendered } = cards[index]
      thumbnails.push(image)
      report.push({ name, entry, rendered, cpuMs: rendered ? (wallTotal > 0 ? cpuMs * wallMs.get(name)! / wallTotal : cpuMs / wallMs.size) : 0 })
    }
  }
  const problem = capCpuMs === null ? null : sleevePriceProblem(report, capCpuMs)
  if (problem) {
    sleeves.forget(report.filter(sleeve => sleeve.rendered).map(sleeve => sleeve.entry))
    throw new Error(problem)
  }
  return { thumbnails, report }
}

/** Why the renders of a build cost too much, naming the dearest sleeve; null while their average CPU is within the cap. */
export function sleevePriceProblem(report: readonly SleeveRender[], capCpuMs: number): string | null {
  const rendered = report.filter(sleeve => sleeve.rendered)
  if (!rendered.length) return null
  const average = rendered.reduce((sum, sleeve) => sum + sleeve.cpuMs, 0) / rendered.length
  if (average <= capCpuMs) return null
  const dearest = rendered.reduce((worst, sleeve) => (sleeve.cpuMs > worst.cpuMs ? sleeve : worst))
  return `Rendering a sleeve costs ${Math.round(average)} ms of CPU on average over ${rendered.length} render${rendered.length === 1 ? '' : 's'}, above the cap of ${capCpuMs} ms `
    + `(scripts/checks.mjs, build:bundle sleeveRenders). The dearest is public/module-sleeves/${dearest.name}.svg at ${Math.round(dearest.cpuMs)} ms. `
    + 'Make the sleeve or its rendering (scripts/module-pages.ts) cheaper; every build that misses the cache and every deploy pays this price for each sleeve.'
}

export type SleeveOptions = { dir?: string; mode?: SleeveMode; capCpuMs?: number | null }

/** `sleeves` overrides where and how the cards are cached (MODWERK_SLEEVES and the checkout decide otherwise); `api.sleeves()` is the last build's report. */
export function modulePages({ sleeves: options = {} }: { sleeves?: SleeveOptions } = {}): Plugin<{ sleeves(): SleeveReport | null }> {
  let config: ResolvedConfig
  let last: SleeveReport | null = null
  return {
    name: 'octamod-module-pages',
    apply: 'build',
    enforce: 'post',
    api: { sleeves: () => last },
    configResolved(resolved) { config = resolved },
    async generateBundle(_options, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') throw new Error('Missing built app HTML for module previews.')
      const html = String(index.source)
      this.emitFile({ type: 'asset', fileName: '404.html', source: notFoundPageHtml(html, config.base) })
      const sleeves = openSleeves({ dir: options.dir ?? cacheDir(config.root), mode: options.mode, inputs: sleeveInputs() })
      const names = [...MODULES.map(module => module.id), ...DIGI_MODS.map(mod => mod.device + '-' + mod.id)]
      const { thumbnails: images, report } = await renderThumbnails(names, sleeves, { capCpuMs: options.capCpuMs === undefined ? sleeveCapCpuMs() : options.capCpuMs })
      const thumbnails = images.slice(0, MODULES.length), cards = images.slice(MODULES.length)
      const { renders, hits, pruned } = sleeves.close()
      last = { sleeves: report, renders, hits, pruned, averageCpuMs: renders ? report.reduce((sum, sleeve) => sum + sleeve.cpuMs, 0) / renders : 0 }
      config.logger?.info(`module pages: ${renders} sleeve${renders === 1 ? '' : 's'} rendered${renders ? ` at ${Math.round(last.averageCpuMs)} ms of CPU each` : ''}, ${hits} read from the cache${pruned ? `, ${pruned} unused removed` : ''}`)
      for (const [index, module] of MODULES.entries()) {
        const thumbnail = thumbnails[index]
        const hash = createHash('sha256').update(thumbnail).digest('hex').slice(0, 12)
        const imagePath = `module-thumbnails/${module.id}-${hash}.jpg`
        this.emitFile({ type: 'asset', fileName: imagePath, source: thumbnail })
        // The weekly news digest links each module's card by its community ID (server/news-mail.ts).
        this.emitFile({ type: 'asset', fileName: `module-thumbnails/${module.id}.jpg`, source: thumbnail })
        const page = modulePageHtml(html, module, imagePath, config.base)
        this.emitFile({ type: 'asset', fileName: modulePath(module.id) + 'index.html', source: page })
        // Keep existing links loadable; startRouting replaces them with the public canonical URL.
        if (modulePath(module.id) !== `module/${module.id}/`) {
          this.emitFile({ type: 'asset', fileName: `module/${module.id}/index.html`, source: page })
        }
      }
      for (const [index, mod] of DIGI_MODS.entries()) {
        const card = cards[index]
        const imagePath = `module-thumbnails/${mod.device}-${mod.id}-${createHash('sha256').update(card).digest('hex').slice(0, 12)}.jpg`
        this.emitFile({ type: 'asset', fileName: imagePath, source: card })
        this.emitFile({ type: 'asset', fileName: `module-thumbnails/${mod.device}-${mod.id}.jpg`, source: card })
        const path = deviceModulePath(mod.device, mod.id)
        const page = digiModulePageHtml(html, mod, imagePath, config.base)
        this.emitFile({ type: 'asset', fileName: path + 'index.html', source: page })
        const legacy = `${mod.device}/module/${mod.id}/`
        if (legacy !== path) this.emitFile({ type: 'asset', fileName: legacy + 'index.html', source: page })
      }
    },
  }
}
