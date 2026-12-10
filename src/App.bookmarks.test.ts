// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'
import type { Session } from './community/api'
import { PENDING_KEY } from './community/bookmarks'

vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
})
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))

const visitor: Session = { available: true, admin: false, user: null }
const member: Session = { available: true, admin: false, user: { id: 'keeper', displayName: 'Keeper', username: 'keeper', verified: true, betaTester: false } }
let root: Root, container: HTMLDivElement, saved: string[] = [], claims: string[] = []
beforeEach(() => {
  saved = []; claims = []
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // The bookmarks API as server/module-bookmarks.ts answers it, for one member; everything else is unavailable.
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(String(input), 'https://modwerk.test'), match = url.pathname.match(/\/bookmarks(?:\/([a-z0-9-]+))?$/)
    if (!match) return new Response('{}', { status: 404 })
    const id = match[1], method = init?.method ?? 'GET', claim = url.searchParams.get('claim') ?? (init?.body ? JSON.parse(String(init.body)).claim : undefined)
    if (id && method === 'PUT') saved = [id, ...saved.filter(item => item !== id)]
    if (id && method === 'DELETE') saved = saved.filter(item => item !== id)
    if (claim) claims.push(claim)
    return Response.json(claim ? { ids: saved, newAccount: true } : { ids: saved })
  }))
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

async function open(hash: string, session: Session) {
  window.location.hash = hash
  const value = { session, loading: false, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  await act(() => vi.dynamicImportSettled())
}
async function reopen(hash: string, session: Session) { await act(async () => root.unmount()); root = createRoot(container); await open(hash, session) }
const sidebarLink = () => container.querySelector<HTMLAnchorElement>('.primary-nav a[href="#bookmarks"]')
const cards = () => [...container.querySelectorAll('.module-card')]
const cardName = (card: Element) => card.querySelector('.module-card-heading > a')!.textContent!
const firstCard = () => vi.waitFor(() => { const item = cards()[0]; if (!item) throw new Error('no card'); return item })

describe('module bookmarks', () => {
  it('saves a member’s bookmark to the account, lists it on the Bookmarked page and removes it there', async () => {
    await open('library', member)
    expect(sidebarLink()?.textContent).toBe('BookmarkedNew')
    const card = await firstCard(), name = cardName(card)
    const toggle = card.querySelector<HTMLButtonElement>('.bookmark-toggle')!
    expect(toggle.getAttribute('aria-label')).toBe('Bookmark ' + name)
    await act(async () => toggle.click())
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(saved).toHaveLength(1)

    await reopen('bookmarks', member)
    expect(sidebarLink()?.getAttribute('aria-current')).toBe('page')
    await vi.waitFor(() => expect(cards().map(cardName)).toEqual([name]))
    // Opening the page retires the New badge; the count takes its place.
    expect(sidebarLink()?.textContent).toBe('Bookmarked1')

    await act(async () => cards()[0].querySelector<HTMLButtonElement>('.bookmark-toggle')!.click())
    await vi.waitFor(() => expect(container.querySelector('.bookmarks-empty h2')?.textContent).toBe('Nothing bookmarked yet'))
    expect(saved).toEqual([])
  }, 20000)

  it('asks a visitor to sign in, holds the module, and saves it once they are back', async () => {
    await open('library', visitor)
    const card = await firstCard(), name = cardName(card)
    await act(async () => card.querySelector<HTMLButtonElement>('.bookmark-toggle')!.click())
    const dialog = container.querySelector('dialog.login-prompt-dialog[open]')!
    expect(dialog.querySelector('h2')?.textContent).toBe('Sign in to bookmark modules')
    const create = [...dialog.querySelectorAll('a')].find(link => link.textContent === 'Create account')!
    create.addEventListener('click', event => event.preventDefault())
    await act(async () => create.click())
    expect(JSON.parse(localStorage.getItem(PENDING_KEY)!)).toMatchObject({ via: 'create-account' })
    expect(saved).toEqual([])

    await reopen('bookmarks', member)
    await vi.waitFor(() => expect(cards().map(cardName)).toEqual([name]))
    expect(claims).toEqual(['create-account'])
    expect(localStorage.getItem(PENDING_KEY)).toBeNull()
  }, 20000)

  it('invites a visitor on the Bookmarked page to create an account', async () => {
    await open('bookmarks', visitor)
    const page = await vi.waitFor(() => { const item = container.querySelector('.bookmarks-empty'); if (!item) throw new Error('no page'); return item })
    expect(page.querySelector('h2')?.textContent).toBe('Keep the modules you want to come back to')
    expect([...page.querySelectorAll('a')].map(link => link.textContent)).toEqual(['Create a free account', 'Sign in'])
    expect(container.querySelector('.discovery-tools, .popularity-note')).toBeNull()
  })
})
