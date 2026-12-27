import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { MACHINE_CARDS, SITE_PAGES, sitePageHtml, sitePages } from './site-pages.ts'
import { forumPages } from './forum-pages.ts'
import { PATH_PAGES } from '../src/devices/registry.ts'
import { DIGI_MODS } from '../src/devices/digi-mods.ts'
import { deviceModulePath } from '../src/catalog/module-links.ts'
import { EXTERNAL_PROJECTS } from '../src/projects/projects.ts'
import { SUBMIT_PREVIEW_ALT, SUBMIT_PREVIEW_IMAGE } from '../src/community/developer-guidance.ts'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace('%BASE_URL%', './')

it('gives the page its own title, description, canonical URL and card', () => {
  const page = sitePageHtml(html, SITE_PAGES[0], './')
  expect(page).toContain('<base href="../" />')
  expect(page).toContain('<title>Start developing · Modwerk</title>')
  expect(page).toContain('<link rel="canonical" href="https://modwerk.app/submit/" />')
  expect(page).toContain('<meta property="og:url" content="https://modwerk.app/submit/" />')
  expect(page).toContain('<meta property="og:image" content="https://modwerk.app/submit-social-preview-v3.jpg" />')
  expect(page).toContain('<meta name="twitter:image" content="https://modwerk.app/submit-social-preview-v3.jpg" />')
  expect(page).toContain('<meta name="twitter:image:alt" content="' + SUBMIT_PREVIEW_ALT + '" />')
  expect(existsSync(new URL('../public/' + SUBMIT_PREVIEW_IMAGE, import.meta.url))).toBe(true)
  expect(page).not.toContain('modwerk-social-preview-v3.jpg')
  expect(page.match(/rel="canonical"/g)).toHaveLength(1)
  expect(page).toContain('<h1>Start developing</h1>')
  expect(page).toContain('Every first release is reviewed before it goes live.')
  expect(page).toContain('Test on your unit')
  expect(sitePageHtml(html, SITE_PAGES[0], '/octamod/')).toContain('<base href="/octamod/" />')
})

it('emits each page with its own artwork', () => {
  const plugin = sitePages()
  plugin.configResolved({ base: './' })
  const assets = []
  plugin.generateBundle.call({ emitFile(asset) { assets.push(asset) } }, {}, { 'index.html': { type: 'asset', source: html } })
  expect(assets.map(asset => asset.fileName).slice(0, 6)).toEqual(['submit/index.html', 'projects/index.html', 'support/index.html', 'news/index.html', 'faq/index.html', 'library/index.html'])
  expect(assets[0].source).toContain('https://modwerk.app/submit-social-preview-v3.jpg')
  expect(assets[1].source).toContain('https://modwerk.app/projects-social-preview-v3.jpg')
  expect(assets[2].source).toContain('https://modwerk.app/support-social-preview-v2.jpg')
  expect(assets[2].source).toContain('<link rel="canonical" href="https://modwerk.app/support/" />')
  expect(assets[2].source).toContain('https://github.com/npp1993')
  expect(assets[3].source).toContain('<link rel="canonical" href="https://modwerk.app/news/" />')
  expect(assets[3].source).toContain('<h2>Base firmware releases</h2>')
  expect(assets[3].source).toContain('Octatrack 0.8.5 The same CPU answer right after a pattern change')
})

it('prerenders every external link on a canonical directory page', () => {
  const page = sitePageHtml(html, SITE_PAGES.find(page => page.path === 'projects/'), './')
  expect(page).toContain('<h1>Other projects</h1>')
  expect(page).toContain('<link rel="canonical" href="https://modwerk.app/projects/" />')
  expect(page).toContain('These projects cannot be added to a Modwerk configuration.')
  expect(page).not.toContain('<h1>Start developing</h1>')
  for (const project of EXTERNAL_PROJECTS) expect(page).toContain('href="' + project.repository + '"')
})

it('emits a static page for every route the app moves to a path, so none of them answers 404', async () => {
  const site = sitePages(), forum = forumPages(undefined), assets = []
  site.configResolved({ base: './' }); forum.configResolved({ base: './' })
  const context = { emitFile(asset) { assets.push(asset) }, warn() {} }, bundle = { 'index.html': { type: 'asset', source: html } }
  site.generateBundle.call(context, {}, bundle)
  await forum.generateBundle.call(context, {}, bundle)
  const names = assets.map(asset => asset.fileName)
  for (const route of PATH_PAGES) expect(names).toContain(route + '/index.html')
  expect(new Set(names).size).toBe(names.length)
})

it('lists every library module on its machine page and every answer on the FAQ page', () => {
  const page = path => sitePageHtml(html, SITE_PAGES.find(item => item.path === path), './')
  const octatrack = page('library/')
  expect(octatrack).toContain('<title>Octatrack mods · Modwerk</title>')
  expect(octatrack).toContain('<link rel="canonical" href="https://modwerk.app/library/" />')
  expect(octatrack).toContain('<h1>Octatrack mods</h1>')
  expect(octatrack).toContain('href="https://modwerk.app/module/')
  expect(octatrack).toContain('https://modwerk.app/library-social-preview-v1.jpg')
  // Pages without their own artwork keep the site's card.
  expect(page('faq/')).toContain('modwerk-social-preview')
  const digitakt = page('digitakt/')
  expect(digitakt).toContain('<link rel="canonical" href="https://modwerk.app/digitakt/" />')
  expect(digitakt).toContain('<base href="../" />')
  for (const mod of DIGI_MODS.filter(mod => mod.device === 'digitakt')) expect(digitakt).toContain('href="https://modwerk.app/' + deviceModulePath('digitakt', mod.id) + '"')
  const faq = page('faq/')
  expect(faq).toContain('<h1>Frequently asked questions</h1>')
  expect(faq).toContain('<h4>How do I install mods on my Octatrack?</h4>')
  expect(faq).toContain('<h2>Analog Rytm</h2>')
})

it('ships the card every page names', () => {
  for (const page of SITE_PAGES) if (page.image) expect(existsSync(new URL('../public/' + page.image, import.meta.url)), page.image).toBe(true)
  expect(SITE_PAGES.filter(page => page.name.endsWith(' mods')).every(page => page.image)).toBe(true)
})

it('gives a machine with its own drawing that card, and keeps the earlier versions for links already shared', () => {
  const page = sitePageHtml(html, SITE_PAGES.find(item => item.path === 'digitakt-ii/'), './')
  expect(page).toContain('<meta property="og:image" content="https://modwerk.app/digitakt-ii-social-preview-v2.jpg" />')
  expect(page).toContain('<meta name="twitter:image:alt" content="Digitakt II mods on Modwerk. A cut-paper drawing of the Digitakt II from above')
  expect(sitePageHtml(html, SITE_PAGES.find(item => item.path === 'digitakt/'), './')).toContain('https://modwerk.app/digitakt-social-preview-v1.jpg')
  for (const [device, { version }] of Object.entries(MACHINE_CARDS)) {
    expect(existsSync(new URL(`../docs/social-preview/${device}.svg`, import.meta.url)), device).toBe(true)
    for (let earlier = 1; earlier <= version; earlier++) expect(existsSync(new URL(`../public/${device}-social-preview-v${earlier}.jpg`, import.meta.url)), `${device} v${earlier}`).toBe(true)
  }
})
