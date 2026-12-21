import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { expect, it, vi } from 'vitest'
import { seo } from './seo.ts'
import { sitePageHtml, SITE_PAGES } from './site-pages.ts'

const startup = readFileSync(new URL('../public/app-startup.js', import.meta.url), 'utf8')
const app = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

function pages(base = './', hiatus = true, assets = {}) {
  const html = app.replaceAll('%BASE_URL%', base)
  const index = { type: 'asset', fileName: 'index.html', source: html }
  const page = { type: 'asset', fileName: 'submit/index.html', source: sitePageHtml(html, SITE_PAGES[0], base) }
  const workspace = { type: 'chunk', facadeModuleId: '/repo/src/Workspace.tsx', fileName: 'assets/Workspace-A.js',
    viteMetadata: { importedCss: new Set(['assets/Workspace-B.css']) } }
  const plugin = seo(hiatus)
  plugin.configResolved({ base })
  plugin.generateBundle.call({ emitFile() {} }, {}, { 'index.html': index, [page.fileName]: page, [workspace.fileName]: workspace, ...assets })
  return { home: index.source, direct: page.source }
}

function start(html, url, fetch) {
  const { window } = new JSDOM(html, { url })
  const { document } = window
  runInNewContext(startup, { window, document, URL, fetch })
  return document
}

function assets(document) {
  return Array.from(document.head.querySelectorAll('link[rel="modulepreload"], link[rel="preload"]'), link => link.href)
}

it.each(['./', '/project/'])('preloads the workspace from the app base for direct links under %s', base => {
  const { home, direct } = pages(base)
  const root = new URL(base, 'https://modwerk.app/')
  for (const document of [start(direct, new URL('submit/', root)), start(home, new URL('#overview', root)), start(home, new URL('#account', root))]) {
    expect(assets(document)).toEqual(['assets/Workspace-A.js', 'assets/Workspace-B.css'].map(path => new URL(path, root).href))
    expect(document.querySelector('link[rel="preload"][as="style"][crossorigin]')).toBeTruthy()
    expect(document.querySelector('link[rel="stylesheet"]')).toBeNull()
  }
})

it.each(['pointerover', 'focusin'])('only prepares the interface once on %s over its link', event => {
  const { home } = pages()
  for (const hash of ['', '#hiatus', '#restore/digitakt-ii', '#modding-guidelines/topic', '#octabam']) {
    const document = start(home, 'https://modwerk.app/' + hash)
    document.body.innerHTML = '<a href="#restore">Restore</a><a href="#overview"><svg></svg></a>'
    const point = selector => document.querySelector(selector).dispatchEvent(new document.defaultView.Event(event, { bubbles: true }))
    point('a')
    expect(assets(document)).toEqual([])
    point('svg')
    point('a[href="#overview"]')
    expect(assets(document)).toHaveLength(2)
  }
})

it('preloads the interface on the regular homepage when the note is off', () => {
  expect(assets(start(pages('./', false).home, 'https://modwerk.app/'))).toHaveLength(2)
})

it('starts only the hashed catalogs alongside the workspace and leaves the note light', () => {
  const catalogs = ['assets/machine-modules-a1.json', 'assets/module-documents-b_2.json', 'assets/module-changelogs-c-3.json']
  const files = [...catalogs, 'module-releases.json', 'assets/module-documents.json', 'assets/other-a1.json']
  const { home, direct } = pages('/project/', true, Object.fromEntries(files.map(fileName => [fileName, { type: 'asset', fileName }])))
  const base = 'https://modwerk.app/project/'
  for (const [html, path] of [[direct, 'submit/'], [home, '#overview'], [home, '#restore']]) {
    const fetch = vi.fn(async () => new Response('{}'))
    const document = start(html, base + path, fetch)
    if (path === '#restore') {
      expect(fetch).not.toHaveBeenCalled()
      document.body.innerHTML = '<a href="#overview">Visit the interface</a>'
      for (const event of ['pointerover', 'focusin']) document.querySelector('a').dispatchEvent(new document.defaultView.Event(event, { bubbles: true }))
    }
    expect(fetch.mock.calls).toEqual(catalogs.map(file => [base + file, { cache: 'force-cache' }]))
    expect([...document.defaultView.modwerkCatalogs.keys()]).toEqual(catalogs.map(file => base + file))
  }
})
