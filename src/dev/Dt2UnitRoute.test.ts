// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import App from '../App'
import { DT2_UNIT_ROUTE } from '../devices/registry'

const beta = vi.hoisted(() => {
  window.matchMedia = (query: string) => ({
    matches: false, media: query, onchange: null, addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
  })
  return { allowed: false, createUsbKit: vi.fn(() => { throw new Error('The mock page must not create a USB kit') }) }
})
vi.mock('../community/beta-access', async original => ({
  ...await original<typeof import('../community/beta-access')>(),
  hasBetaUi: () => beta.allowed,
  hasUsbLinkAccess: () => beta.allowed,
}))
vi.mock('../components/beta', async original => ({
  ...await original<typeof import('../components/beta')>(),
  createUsbKit: beta.createUsbKit,
}))

let root: Root, container: HTMLDivElement
beforeEach(() => {
  beta.createUsbKit.mockClear()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: () => {} })
  window.history.replaceState(null, '', '/#' + DT2_UNIT_ROUTE)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each([
  ['drop-before-restore', ['Track Names', 'Chord Arp'], 'Trial active', 'Reconnected to the same session.'],
  ['drop-after-restore', ['Track Names'], 'Previous set restored', 'Reconnected to the same session.'],
  ['drop-new-session', ['Track Names'], 'Box checked', 'New session detected.'],
  ['drop-no-reply', ['Track Names', 'Chord Arp'], 'Undo result unknown', 'Reconnect reply unconfirmed.'],
  ['drop-short-ident', ['Track Names', 'Chord Arp'], 'Undo result unknown', 'Reconnect reply unconfirmed.'],
] as const)('shows the reconnect result after %s on the routed beta unit page', async (scenario, expected, result, session) => {
  beta.allowed = true
  await act(() => root.render(createElement(App)))
  const status = () => container.querySelector('main .octatrack-hub .hub-view-status')
  const button = (name: string) => [...status()?.querySelectorAll('button') ?? []].find(item => item.textContent === name)
  await vi.waitFor(() => expect(button('Try')?.disabled).toBe(false), { timeout: 4000 })
  expect(container.querySelector('main .hub-page-heading h1')?.textContent).toBe('Your Digitakt II')
  expect(container.querySelector('nav[aria-label="Your Digitakt II"] a[aria-current="page"]')?.getAttribute('href')).toBe('#' + DT2_UNIT_ROUTE)
  const picker = status()!.querySelector('select')!
  await act(() => {
    picker.value = scenario
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(() => button('Try')!.click())
  await vi.waitFor(() => expect(button('Undo')?.disabled).toBe(false))
  await act(() => button('Undo')!.click())
  await vi.waitFor(() => expect(status()?.textContent).toContain('Undo result unknown'))
  expect(status()?.textContent).toContain('Last confirmed set')
  await act(() => button('Reconnect')!.click())
  await vi.waitFor(() => expect(status()?.textContent).toContain(session))
  expect(status()?.textContent).toContain(result)
  const reconnectUnconfirmed = result === 'Undo result unknown'
  expect(status()?.textContent).toContain(reconnectUnconfirmed ? 'Last confirmed set' : 'On the box')
  expect([...status()!.querySelectorAll('.hub-unit-modules strong')].map(item => item.textContent)).toEqual(expected)
  expect(button('Keep')?.disabled).toBe(true)
  if (reconnectUnconfirmed) {
    expect(button('Reconnect')?.disabled).toBe(false)
    await act(() => button('Reconnect')!.click())
    await vi.waitFor(() => expect(status()?.textContent).toContain('Previous set restored'))
    expect(status()?.textContent).toContain('On the box')
    expect([...status()!.querySelectorAll('.hub-unit-modules strong')].map(item => item.textContent)).toEqual(['Track Names'])
  }
  expect(beta.createUsbKit).not.toHaveBeenCalled()
})

it('does not mount the mock page when beta access is off', async () => {
  beta.allowed = false
  await act(() => root.render(createElement(App)))
  await vi.waitFor(() => expect(container.textContent).toContain('Page not found'))
  expect(container.querySelector('.elektron-trial-panel')).toBeNull()
})
