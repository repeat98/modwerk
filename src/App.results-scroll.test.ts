// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import App from './App'
import { readCatalogBrowse } from './catalog/catalog-browse'
import { startRouting } from './routing'

const viewport = vi.hoisted(() => {
  const size = { width: 390 }
  window.matchMedia = (media: string) => ({
    media, matches: size.width <= Number(/max-width: (\d+)px/.exec(media)?.[1]),
    onchange: null, addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
  })
  return size
})

vi.mock('./community/bookmarks', async original => ({
  ...await original<typeof import('./community/bookmarks')>(),
  useBookmarks: () => ['miniverb', 'tapeecho'],
}))

beforeAll(() => {
  const base = document.createElement('base')
  base.href = '/'
  document.head.append(base)
  startRouting([])
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})

it.each([
  { width: 390, path: '/library/', route: 'library' },
  { width: 390, path: '/#all/effects', route: 'all/effects' },
  { width: 390, path: '/#bookmarks', route: 'bookmarks' },
  { width: 1440, path: '/library/', route: 'library' },
])('restores $route via history and Back to results at $width px', async ({ width, path, route }) => {
  viewport.width = width
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('Worker', class { terminate() {} })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  // jsdom has no layout. Model the document and content pane as independent scroll surfaces.
  vi.stubGlobal('scrollY', 0)
  vi.stubGlobal('scrollTo', ({ top }: ScrollToOptions) => { if (top !== undefined) vi.stubGlobal('scrollY', top) })
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value(this: HTMLElement, { top }: ScrollToOptions) { if (top !== undefined) this.scrollTop = top } })
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
  window.history.replaceState(null, '', path)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const click = (selector: string) => act(async () => container.querySelector<HTMLAnchorElement>(selector)!.click())
  const card = '.module-card-heading > a'
  try {
    await act(async () => root.render(createElement(App)))
    await vi.waitFor(async () => {
      await act(() => vi.dynamicImportSettled())
      expect(container.querySelector(card)).toBeTruthy()
    })
    const main = container.querySelector('main')!
    const scroller = width === 390 ? window : main
    const position = () => width === 390 ? window.scrollY : main.scrollTop
    function scroll(top: number) {
      scroller.scrollTo({ top })
      scroller.dispatchEvent(new Event('scroll'))
    }

    scroll(2450)
    await click(card)
    expect(container.querySelector('.detail-page')).toBeTruthy()
    expect(position()).toBe(0)
    expect(readCatalogBrowse()?.route).toBe(route)
    scroll(380)
    await act(async () => {
      const back = new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }))
      window.history.back()
      await back
    })
    expect(container.querySelector(card)).toBeTruthy()
    expect(position()).toBe(2450)

    scroll(1360)
    await click(card)
    await click('.module-browse-context .back-link')
    expect(container.querySelector(card)).toBeTruthy()
    expect(position()).toBe(1360)

    if (route === 'library') {
      await click('a[href="#octatrack/effects"]')
      expect(position()).toBe(0)
    }
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
}, 20000)
