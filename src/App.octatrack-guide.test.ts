// @vitest-environment jsdom
import { publishedUsbAudioPackage } from './config/published-usb-audio.fixture'
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { CommunityContext } from './community/context'
import type { Session } from './community/api'
import { fakeUnit } from './dev/octatrack-link-fake'
import { OCTATRACK_DIAGNOSTICS_VERSION } from './community/octatrack-diagnostics-contract'
import { publishedBinding as baseBinding } from './engine/elekloader/published-octatrack.fixture'
import { newConfiguration } from './config/workspace'
import { deviceStore, openDeviceDatabase } from './storage/device'
import { USB_AUDIO_MODULE, usbAudioPreset } from './config/usb-audio'

// A production build with the Octatrack base path released, for a member who is not a beta tester, on a computer whose
// browser has WebUSB and an Octatrack on the original OS plugged in.
const release = vi.hoisted(() => {
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }) as unknown as MediaQueryList
  return { on: true }
})
vi.mock('./config/octatrack-base', () => ({ get OCTATRACK_BASE_RELEASED() { return release.on } }))
// Modwerk's hosted base, which a member without an OS file downloads, and the browser's own save of the .bin.
const hostedImage = vi.hoisted(() => ({ on: false }))
vi.mock('./config/hosted-bases', () => ({
  hostedBases: async () => [], hostedStockEntries: () => [], hostedStockFile: async () => { throw new Error('No hosted OS file in this test.') },
  hostedOctatrackEntry: () => hostedImage.on ? {} : undefined,
  hostedOctatrackBase: async () => ({ buffer: new Uint8Array([1, 2]).buffer, sha256: 'ab'.repeat(32), base: (await import('./engine/elekloader/published-octatrack.fixture')).publishedBinding.identity }),
}))
vi.mock('./config/firmware-filename', async original => ({ ...await original<typeof import('./config/firmware-filename')>(), saveFirmware: vi.fn() }))
// A visitor brings their own OS file, which the worker checks and builds from; the prebuilt base needs a verified account.
vi.mock('./engine/client', async original => ({ ...await original<typeof import('./engine/client')>(), createFirmwareClient: () => ({
  inspect: async (file: File) => ({ name: file.name, bytes: file.size, sha256: (await import('./engine/base')).BASE_FIRMWARE.sha256, version: (await import('./engine/base')).BASE_FIRMWARE.version }),
  buildBase: async () => ({ buffer: new Uint8Array([1, 2]).buffer, sha256: 'ab'.repeat(32), base: (await import('./engine/elekloader/published-octatrack.fixture')).publishedBinding.identity }),
  clear: async () => {}, dispose: () => {},
}) }))
vi.mock('./engine/protocol', async original => ({ ...await original<typeof import('./engine/protocol')>(), USB_LINK: false }))

const member: Session = { available: true, admin: false, user: { id: 'plain', displayName: 'Plain', username: 'plain', verified: true, betaTester: false } }
const visitor: Session = { available: true, admin: false, user: null }
let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('isSecureContext', true)
  Object.defineProperty(navigator, 'usb', { value: fakeUnit('stock').usb, configurable: true })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('base-install-prompt') ? Response.json({ show: true }) : new Response('{}', { status: 404 })))
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  for (const name of ['scrollTo', 'scrollIntoView']) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: () => {} })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals()
  vi.useRealTimers()
  delete (navigator as { usb?: unknown }).usb; sessionStorage.clear(); localStorage.clear(); hostedImage.on = false
})

async function open(hash: string, session = member) {
  window.location.hash = hash
  const value = { session, loading: false, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value }, createElement(App))))
  await act(() => vi.dynamicImportSettled())
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
}
const guide = () => document.querySelector<HTMLDialogElement>('dialog.base-install-dialog[open]')
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const guideButton = (text: string) => [...guide()!.querySelectorAll('button')].find(button => button.textContent?.includes(text))!
const press = (text: string) => act(async () => guideButton(text).click())
/** A first install from the card as a member takes it, up to waiting for the unit: set up, accept, download, copy, install. */
async function installFromCardToConnect(guest = false) {
  hostedImage.on = true
  await vi.waitFor(() => expect(container.querySelector('.instrument-action')?.getAttribute('title')).toBe('Original OS detected. Install once from the card.'), { timeout: 5000 })
  await act(async () => container.querySelector<HTMLButtonElement>('.instrument-action')!.click())
  await vi.waitFor(() => expect(guide()?.querySelector('h2')?.textContent).toBe('Modules now load over USB, for everyone'))
  await press('Set up my Octatrack')
  await vi.waitFor(() => expect(guide()?.querySelector('#base-stage-title')?.textContent).toBe('Download the base'))
  if (guest) { // a guest chooses their own OS file: the prebuilt base needs a verified account
    const input = guide()!.querySelector<HTMLInputElement>('input[type=file]')!
    Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([1])], 'OS 1.40C.bin')], configurable: true })
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  }
  const accept = await vi.waitFor(() => { const input = guide()!.querySelector<HTMLInputElement>('.risk-accept input'); expect(input).not.toBeNull(); return input! }, { timeout: 5000 })
  await act(async () => accept.click())
  await vi.waitFor(() => expect(guideButton('Download base .bin').disabled).toBe(false), { timeout: 5000 })
  await press('Download base .bin')
  if (guest) { // a guest meets the build gate's sign-in prompt first and may skip it, after its countdown
    const skip = await vi.waitFor(() => { const button = document.querySelector<HTMLButtonElement>('.login-prompt-skip'); expect(button?.disabled).toBe(false); return button! }, { timeout: 8000 })
    await act(async () => skip.click()); await press('Download base .bin')
  }
  await vi.waitFor(() => expect(guide()?.querySelector('#base-stage-title')?.textContent).toBe('Copy the file to your card'), { timeout: 5000 })
  await press('File copied'); await press('Octatrack has started')
  await vi.waitFor(() => expect(guide()?.textContent).toContain('Waiting for your Octatrack'), { timeout: 5000 })
}

describe('the Octatrack base path for a member who is not a beta tester', () => {
  it('walks them through the base install from Your Octatrack, not from other pages', async () => {
    await open('library')
    // The unit was read (the sidebar offers the install), and the guide still waits for Your Octatrack.
    await vi.waitFor(() => expect(container.querySelector('.instrument-action')?.getAttribute('title')).toBe('Original OS detected. Install once from the card.'), { timeout: 3000 })
    await wait(2500)
    expect(guide()).toBeNull()
    await act(async () => root.unmount()); root = createRoot(container)
    await open('octatrack')
    await wait(2500)
    expect(guide()).toBeNull()
    await vi.waitFor(() => expect(container.querySelector('.instrument-action')?.getAttribute('title')).toBe('Original OS detected. Install once from the card.'))
    await act(async () => container.querySelector<HTMLButtonElement>('.instrument-action')!.click())
    await vi.waitFor(() => expect(guide()?.querySelector('h2')?.textContent).toBe('Modules now load over USB, for everyone'))
    await act(async () => [...guide()!.querySelectorAll('button')].find(button => button.textContent === 'Set up my Octatrack')!.click())
    await vi.waitFor(() => expect(guide()?.querySelector('#base-stage-title')?.textContent).toBe('Download the base'))
    expect(guide()!.textContent).not.toMatch(/beta/i)
    // Each run of the guide is counted without any identifier: here, that it opened.
    const counts = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/usage/count')).map(([, options]) => JSON.parse(String(options?.body)))
    expect(counts).toContainEqual({ event: 'base_guide_opened' })
  }, 20000)
  it('shows Your Octatrack and its Setup without beta framing, with the module file for the card and no card build', async () => {
    await open('octatrack/setup')
    await vi.waitFor(() => expect(document.title).toContain('Your Octatrack'))
    expect(container.querySelector('h1')?.textContent).toBe('Your Octatrack')
    expect(container.querySelector('.page-heading .module-beta-badge')).toBeNull()
    expect(container.querySelector('.brand-beta-badge')).toBeNull()
    expect(container.querySelector('details.card-install')).toBeNull()
    await vi.waitFor(() => expect(container.querySelector('#card-set-title')?.textContent).toBe('Load from the card'))
    expect(container.textContent).not.toMatch(/card firmware/i)
    expect(container.textContent).not.toContain('#beta-testers')
  })
  it('ends a first install with the diagnostics question for a member who doesn’t share, and keeps the answer in view', async () => {
    const unit = fakeUnit('stock')
    Object.defineProperty(navigator, 'usb', { value: unit.usb, configurable: true })
    let sharing = false
    vi.mocked(fetch).mockImplementation(async (url: string | URL | Request, options?: RequestInit) => {
      if (String(url).includes('base-install-prompt')) return Response.json({ show: true })
      if (!String(url).includes('/octatrack/diagnostics/consent')) return new Response('{}', { status: 404 })
      if (options?.method === 'PUT') sharing = JSON.parse(String(options.body)).enabled
      return Response.json({ accountId: 'plain', enabled: sharing, version: OCTATRACK_DIAGNOSTICS_VERSION, changedAt: sharing ? new Date().toISOString() : null, expiresAt: sharing ? new Date(Date.now() + 86400000).toISOString() : null })
    })
    await open('octatrack')
    await installFromCardToConnect() // the base is downloaded and installed from the card
    unit.base = baseBinding.identity; unit.unplug(); unit.plug('base')
    await vi.waitFor(() => expect(guide()?.textContent).toContain('Help make this work on every Octatrack'), { timeout: 5000 })
    expect(guide()!.querySelector('h2')?.textContent).toBe('The Modwerk base is installed')
    const share = [...guide()!.querySelectorAll('button')].find(button => button.textContent === 'Share diagnostics')!
    await vi.waitFor(() => expect(share.disabled).toBe(false))
    await act(async () => { share.click() })
    // Sharing is on now; the guide keeps its last view with the answer and Continue.
    await vi.waitFor(() => expect(guide()?.textContent).toContain('Thanks. Diagnostics sharing is on.'))
    expect(guide()!.querySelector('h2')?.textContent).toBe('The Modwerk base is installed')
    expect([...guide()!.querySelectorAll('button')].some(button => button.textContent === 'Continue')).toBe(true)
    expect(document.querySelector('dialog.diagnostics-invitation')).toBeNull()
  }, 30000)
  it('asks a visitor the same question at the end of a first install, and shares under a random ID made only then', async () => {
    const unit = fakeUnit('stock')
    Object.defineProperty(navigator, 'usb', { value: unit.usb, configurable: true })
    let sharing = false; const guests: (string | null)[] = []
    vi.mocked(fetch).mockImplementation(async (url: string | URL | Request, options?: RequestInit) => {
      if (!String(url).includes('/octatrack/diagnostics/consent')) return new Response('{}', { status: 404 })
      guests.push(new Headers(options?.headers).get('X-Modwerk-Diagnostics-Guest'))
      if (options?.method === 'PUT') sharing = JSON.parse(String(options.body)).enabled
      return Response.json({ accountId: 'guest', enabled: sharing, version: OCTATRACK_DIAGNOSTICS_VERSION, changedAt: sharing ? new Date().toISOString() : null, expiresAt: sharing ? new Date(Date.now() + 86400000).toISOString() : null })
    })
    await open('octatrack', visitor)
    await installFromCardToConnect(true)
    unit.base = baseBinding.identity; unit.unplug(); unit.plug('base')
    await vi.waitFor(() => expect(guide()?.textContent).toContain('Help make this work on every Octatrack'), { timeout: 5000 })
    expect(guide()!.textContent).toContain('this browser, under a random ID kept here instead of an account')
    expect(guests).toEqual([]); expect(localStorage.getItem('modwerk.diagnostics.guest')).toBeNull() // nothing before the answer
    const share = [...guide()!.querySelectorAll('button')].find(button => button.textContent === 'Share diagnostics')!
    await vi.waitFor(() => expect(share.disabled).toBe(false))
    await act(async () => { share.click() })
    await vi.waitFor(() => expect(guide()?.textContent).toContain('Thanks. Diagnostics sharing is on.'))
    expect(guests[0]).toMatch(/^[a-f0-9]{64}$/); expect(localStorage.getItem('modwerk.diagnostics.guest')).toBe(guests[0])
    const database = await openDeviceDatabase(); await deviceStore(database).forgetFirmware(); database.close()
  }, 15000)
  it('does not offer a visitor the prebuilt base, which needs a verified account, and asks for their own OS file', async () => {
    hostedImage.on = true
    await open('octatrack', visitor)
    await vi.waitFor(() => expect(container.querySelector('.instrument-action')?.getAttribute('title')).toBe('Original OS detected. Install once from the card.'), { timeout: 5000 })
    await act(async () => container.querySelector<HTMLButtonElement>('.instrument-action')!.click())
    await vi.waitFor(() => expect(guide()?.querySelector('h2')?.textContent).toBe('Modules now load over USB, for everyone'))
    await press('Set up my Octatrack')
    await vi.waitFor(() => expect(guide()?.querySelector('#base-stage-title')?.textContent).toBe('Download the base'))
    expect(guide()!.textContent).not.toContain('prebuilt base is ready')
    expect(guide()!.querySelector('.risk-accept input')).toBeNull()
    expect(guideButton('Choose OS 1.40C file')).toBeDefined()
  }, 15000)
  it('does not open the guide again when the page reloads after the base was downloaded', async () => {
    await open('octatrack')
    await installFromCardToConnect()
    // The tab's session storage outlives the reload; the guide's run must not (it once reopened at the step it left).
    await act(async () => root.unmount()); root = createRoot(container)
    await open('octatrack')
    await wait(2500)
    expect(guide()).toBeNull()
    expect(sessionStorage.length).toBe(0)
  }, 20000)
  // A newer base opens no dialog by itself: the sync asks for it, since nothing syncs to an older base.
  it('updates a unit on the previous base from the sync, in the layout of the member’s set with the USB Audio module, in one update', async () => {
    const unit = fakeUnit('base'); unit.base = '500cdb6fd81bfc9c2b18737e7487f3ec2264c1c00c5ebef833e7f751e325d1b7'
    Object.defineProperty(navigator, 'usb', { value: unit.usb, configurable: true })
    const database = await openDeviceDatabase(), store = deviceStore(database)
    const live = newConfiguration('Live', ['everb', USB_AUDIO_MODULE], undefined, undefined, undefined, { ...usbAudioPreset('computer'), layout: 'main', outboxPairs: [1, 0, 0, 0] })
    await store.saveConfiguration(live); await store.setActiveConfiguration(live.id); database.close()
    await open('library')
    await wait(3500)
    expect(guide()).toBeNull()
    await open('octatrack')
    const install = () => [...document.querySelectorAll<HTMLButtonElement>('.hub-view-set button')].find(button => /Install (latest base|base with this layout)/.test(button.textContent ?? '') && !button.disabled)
    await vi.waitFor(() => expect(install()).toBeDefined(), { timeout: 5000 })
    await act(async () => install()!.click())
    await vi.waitFor(() => expect(guide()?.querySelector('h2')?.textContent).toBe('Update the Modwerk base'), { timeout: 5000 })
    expect(guide()!.textContent).toContain(publishedUsbAudioPackage ? 'Load your module set after the base update to restore USB Audio.' : 'Updating takes a minute or two over USB, with USB Audio · Main.')
    expect(guide()!.textContent).not.toContain('USB Audio is off in this base')
  }, 20000)
  it('leads a signed-out visitor on Your Octatrack to sign in', async () => {
    await open('octatrack', visitor)
    const accountLinks = () => container.querySelector('nav[aria-label="Workspace account"]')
    await vi.waitFor(() => expect(accountLinks()).not.toBeNull())
    expect(accountLinks()?.querySelector('a')?.getAttribute('href')).toBe('#account/login?next=octatrack')
    expect(accountLinks()?.querySelector('a:last-child')?.getAttribute('href')).toBe('#account/register?next=octatrack')
    expect(container.querySelector('.hub-page-heading p')?.textContent).toBe('Your module sets stay in this browser.')
  })
})
