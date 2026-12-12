// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'
import type { Session } from './community/api'

// The layout follows the matchMedia answer; each test picks phone or desktop before the app renders.
const media = vi.hoisted(() => ({ phone: false }))
vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: query === '(max-width: 600px)' ? media.phone : query === '(max-width: 1024px)' ? media.phone : false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
})
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))

const visitor: Session = { available: true, admin: false, user: null }
let root: Root, container: HTMLDivElement, windowTops: number[] = [], paneTops: number[] = []
beforeEach(() => {
  windowTops = []; paneTops = []
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  vi.spyOn(window, 'scrollTo').mockImplementation(((options: ScrollToOptions) => { windowTops.push(options.top ?? 0); setWindowY(options.top ?? 0) }) as typeof window.scrollTo)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: () => {} })
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value(this: HTMLElement, options: ScrollToOptions) { if (this.matches('.workspace-content')) { paneTops.push(options.top ?? 0); this.scrollTop = options.top ?? 0 } } })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); setWindowY(0)
})

function setWindowY(y: number) { Object.defineProperty(window, 'scrollY', { configurable: true, value: y }) }
async function open(hash: string) {
  window.location.hash = hash
  const value = { session: visitor, loading: false, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  await act(() => vi.dynamicImportSettled())
}
async function go(hash: string) {
  await act(async () => { window.location.hash = hash; window.dispatchEvent(new Event('hashchange')) })
  await act(() => vi.dynamicImportSettled())
}
const moduleLink = () => vi.waitFor(() => { const link = container.querySelector<HTMLAnchorElement>('.module-card .module-card-heading > a'); if (!link) throw new Error('no card'); return link })

describe('library scroll position', () => {
  it('returns a phone to the same place in the library after opening a module', async () => {
    media.phone = true
    await open('library')
    const href = (await moduleLink()).getAttribute('href')!
    // Phones scroll the document, not the content pane.
    setWindowY(1800); window.dispatchEvent(new Event('scroll'))
    await go(href.replace(/^#/, ''))
    expect(windowTops.at(-1)).toBe(0)
    await go('library')
    expect(windowTops.at(-1)).toBe(1800)
  }, 20000)

  it('returns a desktop to the same place in the library after opening a module', async () => {
    media.phone = false
    await open('library')
    const href = (await moduleLink()).getAttribute('href')!
    const pane = container.querySelector<HTMLElement>('.workspace-content')!
    pane.scrollTop = 900; pane.dispatchEvent(new Event('scroll'))
    await go(href.replace(/^#/, ''))
    expect(paneTops.at(-1)).toBe(0)
    await go('library')
    expect(paneTops.at(-1)).toBe(900)
    expect(windowTops.at(-1)).toBe(0)
  }, 20000)
})
