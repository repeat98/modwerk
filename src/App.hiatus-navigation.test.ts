// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { HiatusContext } from './components/hiatus-context'

const viewport = vi.hoisted(() => {
  const size = { width: 1440 }
  window.matchMedia = (media: string) => ({
    media, matches: size.width <= Number(/max-width: (\d+)px/.exec(media)?.[1]),
    onchange: null, addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
  })
  return size
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it.each([1440, 768, 390])('keeps the note in navigation, and recovery in the phone menu, at %ipx', async width => {
  viewport.width = width
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.stubGlobal('Worker', class { terminate() {} })
  vi.stubGlobal('scrollTo', vi.fn())
  for (const name of ['scrollTo', 'scrollIntoView']) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: vi.fn() })
  window.history.replaceState(null, '', '/#digitone')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = (value: 'open' | 'paused' | null) => act(() => root.render(createElement(HiatusContext.Provider, { value }, createElement(App))))
  try {
    await render('open')
    await act(() => vi.dynamicImportSettled())
    expect(container.querySelector('main a:is([href="#hiatus"], [href^="#restore"])')).toBeNull()
    if (width === 390) {
      await act(() => container.querySelector<HTMLButtonElement>('.mobile-menu-button')!.click())
      const help = document.querySelectorAll('#mobile-menu-panel [aria-label="Help"] a')
      expect([...help].map(a => a.getAttribute('href'))).toEqual(['#base', '#restore/digitone', '#faq', '#hiatus'])
    } else {
      const sidebar = container.querySelector(width === 768 ? '#navigation-drawer .sidebar' : '.sidebar')!
      expect(sidebar.querySelector('.sidebar-resources a[href="#base"]')).toBeTruthy()
      expect(sidebar.querySelector('a[href^="#restore"]')).toBeNull()
      expect(sidebar.querySelector('.sidebar-bottom a[href="#hiatus"] + .sidebar-account')).toBeTruthy()
    }
    await render('paused')
    expect(document.querySelector('a[href="#hiatus"]')?.textContent).toBe('Modwerk is on hiatus')
    expect(!!document.querySelector('a[href="#restore/digitone"]')).toBe(width === 390)
    await render(null)
    expect(document.querySelector('a:is([href="#hiatus"], [href^="#restore"])')).toBeNull()
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})
