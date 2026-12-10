// @vitest-environment jsdom
// A private Stability link (#stability-view/<secret>) opens the read-only view inside the site without an account. The
// secret stays in the hash fragment: it goes out only in the X-Stability-Share header of the view's own read, never in
// a URL, a request body, the page title, a usage count or the page.
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext, emptySession } from './community/context'
import { STABILITY_DAYS, STABILITY_SHARE_GONE, type PublicStability } from './community/stability-contract'
import { pageTitle } from './site-metadata'

vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
})

const TOKEN = 'Kp7-Qz_'.repeat(6) + 'm'
const day = (index: number) => new Date(Date.parse('2026-11-01T00:00:00Z') + index * 86400000).toISOString().slice(0, 10)
const data: PublicStability = {
  generatedAt: '2026-11-30T12:30:00.000Z', through: '2026-11-30T12:00:00.000Z', minSharers: 5, from: day(0), to: day(29),
  totals: { hours: null, problems: null, problemsPer100h: null, warnings: null, warningsPer100h: null }, bases: [],
  daily: Array.from({ length: STABILITY_DAYS }, (_, index) => ({ start: day(index), closed: index < STABILITY_DAYS - 1, shown: false, hours: null, problems: null, warnings: null, cpuMean: null, cpuP95: null, dspMean: null, dspP95: null, dropoutShare: null })),
}
type Sent = { url: string; headers: Headers; body: string }
let root: Root, container: HTMLDivElement, sent: Sent[]
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  sent = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), headers = new Headers(init?.headers)
    sent.push({ url, headers, body: typeof init?.body === 'string' ? init.body : '' })
    if (url.endsWith('/stability/shared')) return headers.get('X-Stability-Share') === TOKEN ? Response.json(data) : Response.json({ error: STABILITY_SHARE_GONE }, { status: 404 })
    return new Response('{}', { status: 404 })
  }))
  vi.stubGlobal('Worker', class { terminate = vi.fn() })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  for (const name of ['scrollTo', 'scrollIntoView']) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: () => {} })
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false } })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.location.hash = '' })

async function open(hash: string, session = emptySession) {
  window.location.hash = hash
  const value = { session, loading: false, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  for (let index = 0; index < 5; index++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
}

it('opens the read-only view for a visitor, the secret only in the header of its own read', async () => {
  const errors = vi.spyOn(console, 'error'), logs = vi.spyOn(console, 'log'), warnings = vi.spyOn(console, 'warn')
  await open('stability-view/' + TOKEN)
  expect(container.querySelector('h1')?.textContent).toBe('Stability · shared by Modwerk')
  expect(container.querySelector('#stability-units-title')?.textContent).toBe('Octatrack units')
  expect(container.textContent).not.toContain('Page not found')
  expect(container.textContent).not.toContain('Admin workspace')
  expect(document.title).toBe(pageTitle('Stability'))
  expect(container.innerHTML).not.toContain(TOKEN)
  expect(document.head.innerHTML).not.toContain(TOKEN)
  // No menu entry leads here.
  expect(container.querySelector('a[href*="stability-view"], a[href*="admin/stability"]')).toBeNull()
  const reads = sent.filter(request => request.url.endsWith('/stability/shared'))
  expect(reads.length).toBeGreaterThan(0)
  expect(reads.every(request => request.headers.get('X-Stability-Share') === TOKEN && !request.headers.has('Authorization') && !request.headers.has('X-Octamod-Admin'))).toBe(true)
  for (const request of sent) {
    expect(request.url).not.toContain(TOKEN)
    expect(request.body).not.toContain(TOKEN)
    if (!request.url.endsWith('/stability/shared')) expect([...request.headers.values()].join(' ')).not.toContain(TOKEN)
  }
  // The page is counted under its fixed key only.
  const views = sent.filter(item => item.body.includes('page_view'))
  expect(views.length).toBeGreaterThan(0)
  for (const request of views) expect(JSON.parse(request.body).page).toBe('stability-view')
  for (const spy of [errors, logs, warnings]) for (const call of spy.mock.calls) expect(call.map(String).join(' ')).not.toContain(TOKEN)
})

it('shows the expired page for a withdrawn link, and for an address that cannot hold one without asking the server', async () => {
  await open('stability-view/' + 'n'.repeat(43))
  expect(container.querySelector('h1')?.textContent).toBe('This link has expired or was withdrawn')
  expect(container.querySelector('.stability-chart')).toBeNull()
  sent = []
  await open('stability-view/not-a-link')
  expect(container.querySelector('h1')?.textContent).toBe('This link has expired or was withdrawn')
  expect(sent.filter(request => request.url.endsWith('/stability/shared'))).toEqual([])
  expect(document.title).toBe(pageTitle('Stability'))
})

it('keeps the secret out of the sign-in links a signed-out viewer can open, and out of storage after following one', async () => {
  await open('stability-view/' + TOKEN, { ...emptySession, available: true })
  const bell = container.querySelector<HTMLButtonElement>('.notification-bell-button')
  expect(bell).not.toBeNull()
  await act(async () => bell!.click())
  const links = [...container.querySelectorAll<HTMLAnchorElement>('a[href^="#account/"]')]
  expect(links.length).toBeGreaterThan(0)
  for (const link of links) expect(link.getAttribute('href')).not.toContain('stability-view')
  expect(container.innerHTML).not.toContain(TOKEN)
  // Following Create account remembers where to return after verification: the forum, not the link.
  await open('account/register?next=' + encodeURIComponent('stability-view/' + TOKEN), { ...emptySession, available: true })
  const stored = Object.keys(localStorage).map(key => localStorage.getItem(key) ?? '').join(' ')
  expect(stored).not.toContain(TOKEN)
  expect(container.innerHTML).not.toContain(TOKEN)
})
