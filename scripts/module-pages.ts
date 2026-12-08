import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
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

/** A module's sleeve (public/module-sleeves, by library id) as a 1200 × 630 sharing card; the sleeve bleeds to fill it, cropped to its drawing without the card's extra paper. */
export async function sleeveThumbnail(key: string): Promise<Buffer> {
  const sleeve = readFileSync(new URL(`../public/module-sleeves/${key}.svg`, import.meta.url), 'utf8')
  return sharp(Buffer.from(sleeve.replace('<svg ', '<svg width="1200" height="630" ').replace(/viewBox="[^"]*"/, 'viewBox="-130 -14 560 200"'))).jpeg({ quality: 90 }).toBuffer()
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

async function renderThumbnails<T>(modules: readonly T[], render: (module: T) => Promise<Buffer>): Promise<Buffer[]> {
  // Sharp and filesystem reads share libuv's worker pool. Only queue two images at a time.
  const batchSize = 2
  const thumbnails: Buffer[] = []
  for (let start = 0; start < modules.length; start += batchSize) {
    const batch = modules.slice(start, start + batchSize)
    thumbnails.push(...await Promise.all(batch.map(render)))
  }
  return thumbnails
}

export function modulePages(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'octamod-module-pages',
    apply: 'build',
    enforce: 'post',
    configResolved(resolved) { config = resolved },
    async generateBundle(_options, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') throw new Error('Missing built app HTML for module previews.')
      const html = String(index.source)
      this.emitFile({ type: 'asset', fileName: '404.html', source: notFoundPageHtml(html, config.base) })
      const thumbnails = await renderThumbnails(MODULES, module => sleeveThumbnail(module.id))
      const cards = await renderThumbnails(DIGI_MODS, mod => sleeveThumbnail(mod.device + '-' + mod.id))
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
