// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'
import type { Session } from './community/api'
import { AVAILABLE_MODULES } from './catalog/availability'
import { CATEGORY_INKS } from './catalog/module-sleeves'
import { DIGI_MODS } from './devices/digi-mods'

vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as MediaQueryList
})
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))

const visitor: Session = { available: true, admin: false, user: null }
let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  for (const name of ['scrollTo', 'scrollIntoView']) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: () => {} })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear()
})

async function open(hash: string) {
  window.location.hash = hash
  const value = { session: visitor, loading: false, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  await act(() => vi.dynamicImportSettled())
}
// The colour the sidebar logo's tile is set to; empty is the brand red.
const tile = () => container.querySelector<SVGElement>('.app-brand .brand-mark')?.style.getPropertyValue('--mark-tile')

describe('the sidebar logo’s tile', () => {
  it('takes the colour of the Octatrack category list on screen', async () => {
    await open('octatrack/sequencing')
    expect(tile()).toBe(CATEGORY_INKS.sequencing)
    await act(async () => { window.location.hash = 'octatrack/machines' })
    await vi.waitFor(() => expect(tile()).toBe(CATEGORY_INKS.machines))
  })

  it('takes the colour of the category of the Octatrack module page on screen', async () => {
    for (const category of ['sequencing', 'playback', 'modulation'] as const) {
      const module = AVAILABLE_MODULES.find(item => item.category === category)!
      await act(async () => root.unmount()); root = createRoot(container)
      await open('module/' + module.id)
      await vi.waitFor(() => expect(container.querySelector('h1')?.textContent).toContain(module.name))
      expect(tile(), module.id).toBe(CATEGORY_INKS[category])
    }
  })

  it('takes the colour of the category of another machine’s module page', async () => {
    const mod = DIGI_MODS[0]
    await open(mod.device + '/module/' + mod.id)
    await vi.waitFor(() => expect(tile(), mod.device + '/' + mod.id).toBe(CATEGORY_INKS[mod.libraryCategory]))
  })

  it('stays brand red on pages that are in no category', async () => {
    await open('overview')
    expect(container.querySelector('.app-brand .brand-mark')).not.toBeNull()
    expect(tile()).toBe('')
    await act(async () => { window.location.hash = 'faq' })
    await vi.waitFor(() => expect(container.querySelector('h1')?.textContent).toMatch(/Help|FAQ/))
    expect(tile()).toBe('')
  })
})
