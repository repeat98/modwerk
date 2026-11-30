// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'

vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
})
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))

const session = { available: true, admin: false, user: null }
let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  for (const name of ['scrollTo', 'scrollIntoView']) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: () => {} })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function open(hash: string) {
  window.location.hash = hash
  const value = { session, loading: false, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
}

it('opens #stability as a public page with its title, its Resources link current and the public read', async () => {
  await open('stability')
  await vi.waitFor(() => expect(container.querySelector('h1')?.textContent).toBe('Stability'))
  await vi.waitFor(() => expect(document.title).toBe('Stability · Modwerk'))
  const sidebar = container.querySelector('nav[aria-label="Resources"]')!
  expect(sidebar.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('#stability')
  expect(container.querySelector('.breadcrumb-current')?.textContent).toBe('Stability')
  expect(container.textContent).not.toContain('Page not found')
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith('/api/stability'))).toBe(true)
})
