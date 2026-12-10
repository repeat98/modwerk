// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'
import { DEVICES, isZd2Pedal } from './devices/registry'
import { isZoomSetDevice } from './devices/zoom-effects'
import { fakeUnit } from './dev/octatrack-link-fake'
import { asBeta } from './catalog/beta-fixture'

// A production build (not a dev build) with the Octatrack base path's switch flipped per test.
const release = vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
  return { on: false }
})
vi.mock('./config/octatrack-base', () => ({ get OCTATRACK_BASE_RELEASED() { return release.on } }))
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))

const session = { available: true, admin: false, user: { id: 'plain', displayName: 'Plain', username: 'plain', avatar: null, verified: true, betaTester: false } }
const betaPedal = DEVICES.find(device => device.family === 'zoom' && !isZd2Pedal(device) && !isZoomSetDevice(device.id))!
let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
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

describe('desktop navigation', () => {
  it('opens the narrow sidebar as a drawer and restores the previous results position after reviewing a set', async () => {
    const matchMedia = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...matchMedia(query), matches: query === '(max-width: 1024px)' }))
    vi.stubGlobal('Worker', class { terminate = vi.fn() })
    await open('digitakt')
    const drawer = container.querySelector<HTMLDialogElement>('#navigation-drawer')!
    // jsdom exposes the open attribute but doesn't implement the native dialog methods.
    drawer.showModal = () => { drawer.open = true }
    drawer.close = () => { drawer.open = false }
    expect(drawer.open).toBe(false)
    await act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')!.click())
    expect(drawer.open).toBe(true)
    expect(drawer.querySelector('details')?.open).toBe(true)
    await act(() => drawer.querySelector<HTMLAnchorElement>('.primary-nav [aria-current]')!.click())
    expect(drawer.open).toBe(false)

    const main = container.querySelector('main')!
    const scrollTo = vi.fn()
    Object.defineProperty(main, 'scrollTo', { value: scrollTo })
    main.scrollTop = 840
    main.dispatchEvent(new Event('scroll'))
    await open('digitakt/configuration')
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 })
    await open('digitakt')
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 840 })
    await open('digitone')
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 })
  })

  it('returns from a machine library to the overview through the topbar', async () => {
    await open('analog-rytm-mkii')
    expect(container.querySelector('[aria-label="Project independence"]')).toBeNull()
    const breadcrumb = container.querySelector<HTMLElement>('.app-toolbar nav[aria-label="Breadcrumb"]')!
    expect(breadcrumb.querySelector('[aria-current="page"]')?.textContent).toBe('Modules')
    const home = breadcrumb.querySelector<HTMLAnchorElement>('a[aria-label="Overview"]')!
    expect(home.getAttribute('href')).toBe('#overview')
    await act(async () => {
      home.click()
      await vi.waitFor(() => expect(window.location.hash).toBe('#overview'))
    })
    expect(breadcrumb.querySelector('[aria-current="page"]')).toBe(home)
    expect(container.querySelector('main h1')?.textContent).toBe('Choose your machine')
    expect(container.querySelectorAll('main [aria-label="Project independence"]')).toHaveLength(1)
  })

  it('puts an Octatrack module under its machine and category in the breadcrumb', async () => {
    await open('module/airwindows-chorus')
    const trail = container.querySelector('nav[aria-label="Breadcrumb"]')!
    expect(Array.from(trail.querySelectorAll('a.breadcrumb-parent'), link => [link.textContent, link.getAttribute('href')])).toEqual([['Octatrack', '#octatrack/categories'], ['Effects', '#octatrack/effects']])
  })

  it('sends an old Octatrack category link (#effects) to its place under the machine (#octatrack/effects)', async () => {
    await open('effects')
    expect(window.location.hash).toBe('#octatrack/effects')
  })

  it('keeps global destinations in the sidebar and category links with the library results', async () => {
    await open('octatrack/effects')
    const sidebar = container.querySelector('aside[aria-label="App sidebar"]')!
    const main = container.querySelector('main')!
    const primary = sidebar.querySelector('nav[aria-label="Main navigation"]')!
    expect(Array.from(primary.querySelectorAll('a'), link => link.querySelector('span')?.textContent)).toEqual(['Overview', 'Module library', 'Bookmarked', 'Picks'])
    expect(main.querySelector('nav[aria-label="Module library"] [aria-current="page"]')?.getAttribute('href')).toBe('#octatrack/effects')
    expect(sidebar.querySelector('a[href="#octatrack/effects"]')).toBeNull()
    expect(sidebar.querySelector('a[href="#base"] .sidebar-feature-new')).toBeNull()
    // Without a Ko-fi total (the stubbed fetch fails), Support Modwerk shows no goal chip and no New badge.
    expect(sidebar.querySelector('a[href="#support"] :is(.sidebar-feature-new, .support-goal-chip)')).toBeNull()
    expect(sidebar.querySelector('a[href="#news"]')?.textContent).toContain('News')
    const resources = sidebar.querySelector('details')!
    expect(resources.open).toBe(true)
    resources.open = false
    await open('library')
    expect(resources.open).toBe(false)

    const forum = resources.querySelector('a[href="#forum"]')!
    expect(forum.parentElement?.querySelector('.sidebar-online')?.textContent).toContain('online')
    await open('forum')
    expect(resources.open).toBe(true)
    expect(forum.getAttribute('aria-current')).toBe('page')
    resources.open = false
    await open('forum/thread/sidebar-test')
    expect(resources.open).toBe(true)
    expect(forum.getAttribute('aria-current')).toBe('location')

    await open('credits')
    expect(sidebar.querySelector('details')?.open).toBe(true)
    expect(sidebar.querySelector('nav[aria-label="Resources"] [aria-current="page"]')?.textContent).toContain('Credits')
  })
})

describe('releasing the Octatrack base path to a member who is not a beta tester', () => {
  it('opens the Octatrack page and module sets, and keeps beta-only Zoom pages and beta modules closed', () => asBeta(async () => {
    release.on = true
    await open('octatrack')
    await vi.waitFor(() => expect(document.title).toContain('Your Octatrack'))
    expect(window.location.hash).toBe('#octatrack')
    expect(container.querySelector('a.configuration-button')?.getAttribute('aria-label')).toMatch(/^Open module set,/)
    await open('configuration')
    expect(container.querySelector('a.configuration-button')).toBeNull()
    await vi.waitFor(() => expect(container.querySelector('.sidebar-workspace a[href="#octatrack/set"]')).not.toBeNull())
    await act(async () => root.unmount()); root = createRoot(container)
    await open(betaPedal.id + '/pedal')
    await vi.waitFor(() => expect(window.location.hash).toBe('#' + betaPedal.id))
    await act(async () => root.unmount()); root = createRoot(container)
    await open('module/airwindows-chorus')
    await vi.waitFor(() => expect(container.textContent).toContain('Module temporarily unavailable'))
  }))
  it('offers a USB-only module in every browser: without USB it reaches the unit as the card file', async () => {
    release.on = true
    await open('module/ring-sc') // RINGMOD SC: its package needs the key bus, so only the base loads it
    await vi.waitFor(() => expect(container.querySelector('.module-configure-action')).not.toBeNull())
    expect(container.querySelector('[aria-label="Project independence"]')).toBeNull()
    expect(container.querySelector('.module-configure-action.is-blocked')).toBeNull()
    expect(container.querySelector('.add-block-detail')).toBeNull()
    await act(async () => root.unmount()); root = createRoot(container)
    // Chrome or Edge on a computer: offered as usual, synced over USB.
    vi.stubGlobal('isSecureContext', true); Object.defineProperty(navigator, 'usb', { value: fakeUnit('none').usb, configurable: true })
    try {
      await open('module/ring-sc')
      await vi.waitFor(() => expect(container.querySelector('.module-configure-action')).not.toBeNull())
      expect(container.querySelector('.module-configure-action.is-blocked')).toBeNull()
      expect(container.querySelector('.add-block-detail')).toBeNull()
    } finally { delete (navigator as { usb?: unknown }).usb }
  })
  it('changes nothing while the switch is off', async () => {
    release.on = false
    await open('octatrack')
    await vi.waitFor(() => expect(window.location.hash).toBe('#library'))
    expect(container.querySelector('a.configuration-button')?.getAttribute('aria-label')).toMatch(/^Open configuration,/)
  })
})
