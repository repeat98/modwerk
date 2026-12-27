import type { Plugin, ResolvedConfig } from 'vite'
import { siteUrls } from './module-pages.ts'
import { escapeHtml, pageMetadataHtml, pageContentHtml } from './page-html.ts'
import { pageTitle } from '../src/site-metadata.ts'
import { developerContent, faqContent, machineContent, machineModules, newsContent, projectsContent, supportContent } from './seo-content.ts'
import { DEVICES_BY_ID, PATH_PAGES } from '../src/devices/registry.ts'
import { PROJECT_TITLE, PROJECT_DESCRIPTION, PROJECT_PREVIEW_IMAGE, PROJECT_PREVIEW_ALT } from '../src/projects/projects.ts'
import { SUBMIT_DESCRIPTION, SUBMIT_PREVIEW_IMAGE, SUBMIT_PREVIEW_ALT } from '../src/community/developer-guidance.ts'
import { SUPPORT_DESCRIPTION, SUPPORT_PREVIEW_IMAGE, SUPPORT_PREVIEW_ALT } from '../src/config/support.ts'
import { NEWS_DESCRIPTION } from '../src/news/news-feed.ts'

/** A page with a real path, so search engines can index it and a link to it can carry its own card: original artwork in `public/` (docs/SOCIAL-PREVIEW.md), else the site's. Each path is also a route in `src/routing.ts`. */
export type SitePage = { path: string; name: string; description: string; image?: string; alt?: string; content: (appUrl: URL) => string }

/** Machines drawn on their own card (docs/social-preview/<device>.svg), by device id: the card's version and what it shows. The rest share machine.svg at v1. */
export const MACHINE_CARDS: Record<string, { version: number; drawing: string }> = {
  'digitakt-ii': { version: 2, drawing: 'A cut-paper drawing of the Digitakt II from above, its screen, eight encoders and sixteen trig keys, one red key lifting out.' },
}

function machinePage(device: string, path = device + '/'): SitePage {
  const name = DEVICES_BY_ID[device].name, count = machineModules(device).length
  const description = `Community mods for the Elektron ${name}: ${count === 1 ? 'one module' : count + ' modules'} on Modwerk. Pick what fits together, build in your browser and try it on your unit. The official OS always restores it.`
  // Each machine's card is exported once from docs/social-preview/machine.svg, or its own drawing (docs/SOCIAL-PREVIEW.md).
  const card = MACHINE_CARDS[device] ?? { version: 1, drawing: 'A cut-paper drawing of an instrument with module blocks sliding in, one of them red.' }
  return { path, name: name + ' mods', description, image: `${path.slice(0, -1)}-social-preview-v${card.version}.jpg`, alt: name + ' mods on Modwerk. ' + card.drawing, content: appUrl => machineContent(device, description, appUrl) }
}

export const SITE_PAGES: SitePage[] = [
  { path: 'submit/', name: 'Start developing', description: SUBMIT_DESCRIPTION, image: SUBMIT_PREVIEW_IMAGE, alt: SUBMIT_PREVIEW_ALT, content: developerContent },
  { path: 'projects/', name: PROJECT_TITLE, description: PROJECT_DESCRIPTION, image: PROJECT_PREVIEW_IMAGE, alt: PROJECT_PREVIEW_ALT, content: projectsContent },
  { path: 'support/', name: 'Support Modwerk', description: SUPPORT_DESCRIPTION, image: SUPPORT_PREVIEW_IMAGE, alt: SUPPORT_PREVIEW_ALT, content: supportContent },
  { path: 'news/', name: 'News', description: NEWS_DESCRIPTION, content: newsContent },
  { path: 'faq/', name: 'FAQ', description: 'Answers about Modwerk mods for the Elektron Octatrack, Digitakt, Digitone and Analog Rytm: installing, syncing and removing modules, getting back to the official OS, accounts and reporting problems.', content: faqContent },
  // The Octatrack's library is the `library` route; `octatrack` is the unit's own page.
  machinePage('octatrack', 'library/'),
  ...PATH_PAGES.filter(route => DEVICES_BY_ID[route]).map(device => machinePage(device)),
]

/** The built app page with the page's title, description and preview card, loading its assets relative to its own depth. */
export function sitePageHtml(html: string, page: SitePage, base: string): string {
  const { appUrl, siteName } = siteUrls(html, base)
  const pageUrl = new URL(page.path, appUrl).href, title = pageTitle(page.name, siteName)
  const image: Record<string, string> = page.image && page.alt ? { 'og:image': new URL(page.image, appUrl).href, 'og:image:alt': page.alt, 'twitter:image': new URL(page.image, appUrl).href, 'twitter:image:alt': page.alt } : {}
  const values: Record<string, string> = {
    description: page.description,
    'og:title': title, 'og:description': page.description, 'og:url': pageUrl,
    'twitter:title': title, 'twitter:description': page.description, ...image,
  }
  const result = pageMetadataHtml(html, title, pageUrl, values)
    .replace(/<base href="[^"]*"\s*\/>/, `<base href="${escapeHtml(base.startsWith('/') ? base : '../'.repeat(page.path.split('/').length - 1))}" />`)
  return pageContentHtml(result, page.content(appUrl))
}

export function sitePages(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'modwerk-site-pages',
    apply: 'build',
    enforce: 'post',
    configResolved(resolved) { config = resolved },
    generateBundle(_options, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') throw new Error('Missing built app HTML for site pages.')
      const html = String(index.source)
      for (const page of SITE_PAGES) this.emitFile({ type: 'asset', fileName: page.path + 'index.html', source: sitePageHtml(html, page, config.base) })
    },
  }
}
