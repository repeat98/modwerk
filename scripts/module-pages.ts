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
import { baseEffectContent, digiContent, octatrackContent } from './seo-content.ts'
import { DT2_BASE_EFFECTS, DT2_BASE_EFFECT_MACHINE, type Dt2BaseEffect } from '../src/devices/dt2-base-effects.ts'
import { RECIPE, cacheDir, keyInputs, openSleeves, sleeveMode, sleevePrice, type SleeveKeyInputs, type SleeveMode, type SleevePrice, type Sleeves } from './sleeve-cache.mjs'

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

/** What a cached card is keyed by besides its sleeve: this file and the cache's own, the recipe, sharp's libraries, the platform and architecture. */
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

/** A Digitakt II effect built into the base: its page, with the card of the Octatrack module whose sleeve it wears. */
export function baseEffectPageHtml(html: string, effect: Dt2BaseEffect, imagePath: string, base: string): string {
  const { appUrl, siteName } = siteUrls(html, base)
  const name = DEVICES_BY_ID[DT2_BASE_EFFECT_MACHINE].name
  const pageUrl = new URL(deviceModulePath(DT2_BASE_EFFECT_MACHINE, effect.id), appUrl).href
  const title = pageTitle(`${effect.title} for Elektron ${name}`, siteName)
  const imageUrl = new URL(imagePath, appUrl).href, alt = effect.title + ' for ' + name
  const page = pageMetadataHtml(html, title, pageUrl, {
    description: effect.summary, 'og:title': title, 'og:description': effect.summary, 'og:url': pageUrl, 'og:image': imageUrl, 'og:image:alt': alt,
    'twitter:title': title, 'twitter:description': effect.summary, 'twitter:image': imageUrl, 'twitter:image:alt': alt,
  }).replace(/<base href="[^"]*"\s*\/>/, `<base href="${escapeHtml(base.startsWith('/') ? base : '../../../')}" />`)
  return pageContentHtml(page, baseEffectContent(effect, appUrl))
}

export type SleeveRender ={ name: string; entry: string; rendered: boolean; cpuMs: number }
export type SleeveReport = { sleeves: SleeveRender[]; renders: number; hits: number; pruned: number; averageCpuMs: number }

export type RenderOptions = { price?: SleevePrice | null; svg?: (name: string) => Buffer; render?: (svg: Buffer) => Promise<Buffer> }

/**
 * The cards of the named sleeves, through the cache: an entry is read, a miss is rendered, checked and kept.
 * `price` (sleevePrice) judges each render's CPU against its cap, so a change that makes a sleeve dearer to draw shows in
 * its own pull request: `problem` names the renders above the cap, and with `fail` the call throws it instead.
 * A judged render is kept only at the end, and only within the cap: a dear sleeve, a build that fails or one stopped
 * halfway leaves nothing a later build would read without judging it.
 * The clock is the whole process's, so the price is judged where the process does nothing else: pass null where other
 * work shares the process (a test worker beside other test files).
 */
export async function renderThumbnails(names: readonly string[], sleeves: Sleeves, { price = null, svg = sleeveSvg, render = renderSleeve }: RenderOptions = {}): Promise<{ thumbnails: Buffer[]; report: SleeveRender[]; problem: string | null }> {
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
    const cards = await Promise.all(batch.map((name, index) => sleeves.thumbnail(name, sources[start + index], timed(name), { keep: !price })))
    const wallTotal = [...wallMs.values()].reduce((sum, value) => sum + value, 0)
    for (const [index, name] of batch.entries()) {
      const { image, entry, rendered } = cards[index]
      thumbnails.push(image)
      report.push({ name, entry, rendered, cpuMs: rendered ? (wallTotal > 0 ? cpuMs * wallMs.get(name)! / wallTotal : cpuMs / wallMs.size) : 0 })
    }
  }
  if (!price) return { thumbnails, report, problem: null }
  const problem = sleevePriceProblem(report, price.capCpuMs)
  if (problem && price.fail) throw new Error(problem)
  sleeves.keep(report.filter(sleeve => sleeve.rendered && sleeve.cpuMs <= price.capCpuMs).map(sleeve => sleeve.entry))
  return { thumbnails, report, problem }
}

/** Why renders cost too much, naming the dearest sleeve above the cap; null while every render is within it. Entries read from the cache are not judged. */
export function sleevePriceProblem(report: readonly SleeveRender[], capCpuMs: number): string | null {
  const over = report.filter(sleeve => sleeve.rendered && sleeve.cpuMs > capCpuMs).sort((a, b) => b.cpuMs - a.cpuMs)
  if (!over.length) return null
  const [dearest, ...more] = over
  return `Rendering the sleeve public/module-sleeves/${dearest.name}.svg costs ${Math.round(dearest.cpuMs)} ms of CPU, above the cap of ${capCpuMs} ms a render `
    + `(scripts/checks.mjs, build:bundle sleeveRenders)${more.length ? `; ${more.length} more render${more.length === 1 ? ' is' : 's are'} above it` : ''}. `
    + 'Make the sleeve or its rendering (scripts/module-pages.ts) cheaper: every deploy and every build that misses the cache pays this price.'
}

export type SleeveOptions = { dir?: string; mode?: SleeveMode; price?: SleevePrice | null }

/** The mode and price of a build: what `options` names, the rest from MODWERK_SLEEVES and CI (sleeveMode, sleevePrice). */
export function sleeveOptions({ mode, price }: SleeveOptions = {}, env: Record<string, string | undefined> = process.env): { mode: SleeveMode; price: SleevePrice | null } {
  const resolved = mode ?? sleeveMode(env)
  return { mode: resolved, price: price === undefined ? sleevePrice(resolved, env) : price }
}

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
      const { mode, price } = sleeveOptions(options)
      const sleeves = openSleeves({ dir: options.dir ?? cacheDir(config.root), mode, inputs: sleeveInputs() })
      const names = [...MODULES.map(module => module.id), ...DIGI_MODS.map(mod => mod.device + '-' + mod.id)]
      const { thumbnails: images, report, problem } = await renderThumbnails(names, sleeves, { price })
      const thumbnails = images.slice(0, MODULES.length), cards = images.slice(MODULES.length)
      const { renders, hits, pruned } = sleeves.close()
      last = { sleeves: report, renders, hits, pruned, averageCpuMs: renders ? report.reduce((sum, sleeve) => sum + sleeve.cpuMs, 0) / renders : 0 }
      config.logger?.info(`module pages: ${renders} sleeve${renders === 1 ? '' : 's'} rendered${renders ? ` at ${Math.round(last.averageCpuMs)} ms of CPU each` : ''}, ${hits} read from the cache${pruned ? `, ${pruned} unused removed` : ''}`)
      // Under sleevePrice "report" (scripts/check-policy.json) the price is printed and fails nothing.
      if (problem) config.logger?.warn(problem)
      const moduleCards = new Map<string, string>()
      for (const [index, module] of MODULES.entries()) {
        const thumbnail = thumbnails[index]
        const hash = createHash('sha256').update(thumbnail).digest('hex').slice(0, 12)
        const imagePath = `module-thumbnails/${module.id}-${hash}.jpg`
        moduleCards.set(module.id, imagePath)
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
      // The Digitakt II's effects built into the base: a page each, so a shared link or a reload opens it, not 404.html.
      for (const effect of DT2_BASE_EFFECTS) {
        const imagePath = moduleCards.get(effect.id)
        if (!imagePath) throw new Error(`The Digitakt II page of ${effect.id} takes the card of the Octatrack module ${effect.id}, which has none.`)
        this.emitFile({ type: 'asset', fileName: deviceModulePath(DT2_BASE_EFFECT_MACHINE, effect.id) + 'index.html', source: baseEffectPageHtml(html, effect, imagePath, config.base) })
      }
    },
  }
}
