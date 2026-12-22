// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newConfiguration } from '../config/workspace'
import { Dt2BetaGate } from './Dt2BetaGate'

let root: Root, container: HTMLDivElement, places = { placesLeft: 100, limit: 140 }
const requestMIDIAccess = vi.fn()
beforeEach(() => {
  places = { placesLeft: 100, limit: 140 }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('/auth/beta-join') ? Response.json(places) : new Response('{}', { status: 404 })))
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: requestMIDIAccess })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => {
  await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); requestMIDIAccess.mockClear()
  delete (navigator as { requestMIDIAccess?: unknown }).requestMIDIAccess
})
const set = { ...newConfiguration('Live'), moduleIds: ['track-names'], device: 'digitakt-ii' }
async function gate(open = true, view: 'status' | 'set' | 'setup' = 'status') {
  await act(() => root.render(createElement(Dt2BetaGate, { open, view, sets: [set], selectedId: set.id })))
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
}
const dialog = () => container.querySelector<HTMLDialogElement>('dialog.beta-gate')

describe('the Digitakt II page without beta access', () => {
  it('shows the page underneath, out of reach, under a dialog to join the beta with the places taken', async () => {
    await gate()
    const page = container.querySelector('.beta-gate-page')!
    expect(page.hasAttribute('inert')).toBe(true)
    expect(page.textContent).toContain('Not connected')
    expect(dialog()?.hasAttribute('open')).toBe(true)
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Your Digitakt II page is for beta testers')
    const join = [...dialog()!.querySelectorAll('a')].find(link => link.textContent?.startsWith('Join beta'))!
    expect(join.textContent).toBe('Join beta 40/140')
    expect(join.getAttribute('href')).toBe('#beta/join/public')
    expect(join.getAttribute('aria-label')).toBe('Join beta, 40 of 140 places taken, to load modules onto your Digitakt II')
    const back = [...dialog()!.querySelectorAll('a')].find(link => link.textContent === 'Back to the library')!
    expect(back.getAttribute('href')).toBe('#digitakt-ii')
    expect(requestMIDIAccess).not.toHaveBeenCalled()
  })
  it('gates the set page and Setup the same way', async () => {
    for (const view of ['set', 'setup'] as const) {
      await gate(true, view)
      expect(dialog()?.hasAttribute('open')).toBe(true)
      expect(container.querySelector('.beta-gate-page')?.hasAttribute('inert')).toBe(true)
    }
    expect(requestMIDIAccess).not.toHaveBeenCalled()
  })
  it('reads Beta full, disabled, while no place is open', async () => {
    places = { placesLeft: 0, limit: 140 }
    await gate()
    const full = [...dialog()!.querySelectorAll('a')].find(link => link.textContent === 'Beta full')!
    expect(full.hasAttribute('href')).toBe(false)
    expect(full.getAttribute('aria-disabled')).toBe('true')
  })
  it('waits for the session before asking: the page shows without the dialog', async () => {
    await gate(false)
    expect(dialog()).toBeNull()
    expect(container.querySelector('.beta-gate-page')?.hasAttribute('inert')).toBe(true)
    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
  })
  it('goes back to the library on Escape instead of closing over the page', async () => {
    await gate()
    const cancel = new Event('cancel', { cancelable: true })
    await act(() => { dialog()!.dispatchEvent(cancel) })
    expect(cancel.defaultPrevented).toBe(true)
    expect(window.location.hash).toBe('#digitakt-ii')
  })
})
