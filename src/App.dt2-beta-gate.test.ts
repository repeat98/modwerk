// @vitest-environment jsdom
// The Digitakt II beta in a released build (USB_LINK off), on a computer and on a phone: its library stays open to everyone,
// every way to its page and its set leads people without beta access to the beta gate or to Join beta with the places
// taken, and its sidebar card is the Octatrack's. Beta testers keep their page.
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'
import type { Session } from './community/api'

const media = vi.hoisted(() => {
  const state = { phone: false }
  window.matchMedia = (query: string) => ({ matches: state.phone && query.includes('max-width: 600px'), media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
  return state
})
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))

const visitor: Session = { available: true, admin: false, user: null }
const member: Session = { available: true, admin: false, user: { id: 'plain', displayName: 'Plain', username: 'plain', avatar: null, verified: true, betaTester: false } }
const tester: Session = { available: true, admin: false, user: { id: 'tester', displayName: 'Tester', username: 'tester', avatar: null, verified: true, betaTester: true } }
const requestMIDIAccess = vi.fn()
let root: Root, container: HTMLDivElement
beforeEach(() => {
  media.phone = false
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('/auth/beta-join') ? Response.json({ placesLeft: 100, limit: 140 }) : new Response('{}', { status: 404 })))
  vi.stubGlobal('Worker', class { terminate = vi.fn() })
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: requestMIDIAccess })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  for (const name of ['scrollTo', 'scrollIntoView']) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: () => {} })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); requestMIDIAccess.mockClear()
  delete (navigator as { requestMIDIAccess?: unknown }).requestMIDIAccess
  localStorage.clear()
})

async function open(hash: string, session: Session, loading = false) {
  window.location.hash = hash
  const value = { session, loading, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  await act(() => vi.dynamicImportSettled())
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
  await act(() => vi.dynamicImportSettled())
}
const gate = () => document.querySelector<HTMLDialogElement>('dialog.beta-gate[open]')
const link = (scope: ParentNode | null, text: string) => [...scope?.querySelectorAll('a') ?? []].find(item => item.textContent === text)
const sidebar = () => container.querySelector('.sidebar')!

describe('the Digitakt II page', () => {
  it.each([false, true])('keeps Base firmware on Digitakt II after Setup, with installation behind the beta gate (phone %s)', async phone => {
    media.phone = phone
    await open('#digitakt-ii/setup', tester)
    await open('#base', tester)
    expect(container.querySelector('.base-picker [aria-pressed="true"]')?.textContent).toBe('Digitakt II')
    await open('#digitakt-ii', visitor)
    await open('#base', visitor)
    expect(gate()).toBeNull()
    const setup = container.querySelector<HTMLAnchorElement>('.base-device a.button-primary')
    expect(setup?.getAttribute('href')).toBe('#digitakt-ii/setup')
    await open(setup!.getAttribute('href')!, visitor)
    await vi.waitFor(() => expect(gate()).not.toBeNull())
    expect(requestMIDIAccess).not.toHaveBeenCalled()
  })

  it('opens under the beta gate for visitors and members without beta access, and asks for no MIDI', async () => {
    for (const session of [visitor, member]) for (const route of ['digitakt-ii/unit', 'digitakt-ii/set', 'digitakt-ii/setup']) {
      await open('#' + route, session)
      await vi.waitFor(() => expect(gate()).not.toBeNull())
      expect(link(gate(), 'Join beta 40/140')?.getAttribute('href')).toBe('#beta/join/public')
      expect(link(gate(), 'Back to the library')?.getAttribute('href')).toBe('#digitakt-ii')
      expect(container.querySelector('.beta-gate-page')?.hasAttribute('inert')).toBe(true)
      expect(container.textContent).not.toContain('Page not found')
      expect(window.location.hash).toBe('#' + route)
    }
    expect(requestMIDIAccess).not.toHaveBeenCalled()
  })
  it('shows the page without asking while the session loads, and to beta testers without the gate', async () => {
    await open('#digitakt-ii/unit', visitor, true)
    expect(gate()).toBeNull()
    expect(container.querySelector('.beta-gate-page')).not.toBeNull()
    await open('#digitakt-ii/unit', tester)
    await vi.waitFor(() => expect(container.querySelector('.hub-console')).not.toBeNull())
    expect(gate()).toBeNull()
    expect(container.querySelector('.beta-gate-page')).toBeNull()
  })
  it('leads the old build page to the set page for everyone', async () => {
    for (const session of [visitor, tester]) {
      await open('#digitakt-ii/configuration', session)
      await vi.waitFor(() => expect(window.location.hash).toBe('#digitakt-ii/set'))
    }
  })
  it('shows a beta tester on a phone the page, which says this browser can’t reach the unit', async () => {
    media.phone = true
    await open('#digitakt-ii/unit', tester)
    await vi.waitFor(() => expect(container.textContent).toContain('This browser can’t use MIDI'))
  })
})

describe('the Digitakt II library', () => {
  it('offers Join beta with the places taken, the Octatrack’s sidebar card leading to the gate, and no build card', async () => {
    await open('#digitakt-ii', visitor)
    await vi.waitFor(() => expect(link(container.querySelector('.discovery-tools'), 'Join beta 40/140')?.getAttribute('href')).toBe('#beta/join/public'))
    const card = sidebar().querySelector('a.sidebar-device.instrument-item.is-unit')!
    expect(card.getAttribute('href')).toBe('#digitakt-ii/set')
    expect(card.textContent).toContain('Not connected')
    expect(card.querySelector('.instrument-editing')?.textContent).toContain('No module set yet')
    expect(link(sidebar(), 'Connect Digitakt II')?.getAttribute('href')).toBe('#digitakt-ii/unit')
    expect(sidebar().querySelector('.sidebar-build')).toBeNull()
    expect(container.textContent).not.toContain('Build in your browser')
    expect(container.querySelector('.status-bar')?.textContent).not.toContain('builds in preview')
    expect(container.querySelector('.configuration-button')?.getAttribute('href')).toBe('#digitakt-ii/set')
    expect(container.textContent).not.toContain('Want to see more mods here?')
    expect(requestMIDIAccess).not.toHaveBeenCalled()
  })
  it('keeps Build firmware for beta testers, leading to their set page, with the same sidebar card', async () => {
    await open('#digitakt-ii', tester)
    await vi.waitFor(() => expect(sidebar().querySelector('a.sidebar-device.instrument-item.is-unit')).not.toBeNull())
    expect(link(container.querySelector('.discovery-tools'), 'Build firmware')?.getAttribute('href')).toBe('#digitakt-ii/set')
    expect(sidebar().querySelector('a.instrument-item')?.getAttribute('href')).toBe('#digitakt-ii/set')
    expect(sidebar().querySelector('.sidebar-build')).toBeNull()
    expect(gate()).toBeNull()
  })
  it('offers Join beta in the phone dock, before any module is added', async () => {
    media.phone = true
    await open('#digitakt-ii', visitor)
    await vi.waitFor(() => expect(link(container.querySelector('.library-dock'), 'Join beta 40/140')?.getAttribute('href')).toBe('#beta/join/public'))
  })
})

describe('the Octatrack beside it', () => {
  it('keeps its own sidebar card, leading to its set page and connecting from its step', async () => {
    await open('#library', visitor)
    await vi.waitFor(() => expect(sidebar().querySelector('a.instrument-item.is-unit')?.getAttribute('href')).toBe('#octatrack/set'))
    expect(sidebar().querySelector('.instrument-action')?.tagName).toBe('BUTTON')
    expect(container.querySelector('.configuration-button')?.getAttribute('href')).toBe('#octatrack/set')
    expect(gate()).toBeNull()
  })
})
