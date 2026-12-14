// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LapsedDiagnosticsGate } from './LapsedDiagnostics'
import { askForDiagnostics, diagnosticsLapsed } from '../community/diagnostics-sharing'
import type { DiagnosticPreference } from '../community/octatrack-diagnostics'
import type { OctatrackLink } from '../engine/elekloader/octatrack-link'

const requests = vi.hoisted(() => [] as string[])
vi.mock('../community/api', () => ({ api: async (path: string) => { requests.push(path); return {} }, post: async (path: string) => { requests.push(path); return {} } }))
vi.mock('../community/context', () => ({ useCommunity: () => ({ session: { user: { id: 'u1', username: 'tester_1' } }, refresh: async () => {} }) }))
vi.mock('../community/octatrack-diagnostics', () => {
  const preference = { accountId: 'u1', available: true, enabled: false, ready: true, busy: false, error: '', notice: '', hasChoice: false, saved: false, lastSent: null }
  return { diagnosticPreference: () => preference, subscribeDiagnosticPreference: () => () => {}, changeDiagnosticSharing: async () => false }
})

beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.replaceChildren(); localStorage.clear(); requests.length = 0 })

describe('diagnostics offer for a tester without a live choice', () => {
  it('can be made unless sharing is already on or unavailable', () => {
    const preference = { available: true, enabled: false } as DiagnosticPreference
    expect(askForDiagnostics(preference, false)).toBe(true)
    expect(askForDiagnostics({ ...preference, enabled: true }, false)).toBe(false)
    expect(askForDiagnostics({ ...preference, available: false }, false)).toBe(false)
    expect(askForDiagnostics(preference, true)).toBe(false)
  })

  it('is due after a new consent version, but not for a tester who turned sharing off under the current one', () => {
    const preference = { accountId: 'm1', ready: true, available: true, enabled: false, hasChoice: false } as DiagnosticPreference
    expect(diagnosticsLapsed(preference, 'm1', false)).toBe(true)
    expect(diagnosticsLapsed({ ...preference, hasChoice: true }, 'm1', false)).toBe(false)
    expect(diagnosticsLapsed({ ...preference, enabled: true }, 'm1', false)).toBe(false)
    expect(diagnosticsLapsed({ ...preference, ready: false }, 'm1', false)).toBe(false)
    expect(diagnosticsLapsed(preference, 'm2', false)).toBe(false)
    expect(diagnosticsLapsed(preference, 'm1', true)).toBe(false)
  })

  it('opens with Not now and no beta wording, lets the tester go on without sharing, and asks only once', async () => {
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container)
    await act(() => root.render(createElement(LapsedDiagnosticsGate, { enabled: true })))
    await act(() => { vi.advanceTimersByTime(1500) })
    const offer = document.querySelector('dialog.diagnostics-invitation[open]')!
    const buttons = [...offer.querySelectorAll('button')].map(button => button.textContent)
    expect(buttons).toContain('Not now'); expect(buttons).not.toContain('Leave beta')
    expect(offer.querySelector('[aria-label="Close diagnostics invitation"]')).not.toBeNull()
    expect(offer.textContent).not.toMatch(/beta/i)
    expect(requests).toEqual([]) // no note to fetch or accept first
    await act(() => [...offer.querySelectorAll('button')].find(button => button.textContent === 'Not now')!.click())
    for (let second = 0; second < 10; second++) await act(() => { vi.advanceTimersByTime(1000) })
    expect(document.querySelector('dialog[open]')).toBeNull()
    await act(() => root.unmount())
    // Once: the next visit doesn't ask again.
    const again = createRoot(container)
    await act(() => again.render(createElement(LapsedDiagnosticsGate, { enabled: true })))
    for (let second = 0; second < 5; second++) await act(() => { vi.advanceTimersByTime(1000) })
    expect(document.querySelector('dialog[open]')).toBeNull()
    await act(() => again.unmount())
  })

  it('stays away on the pages it is not enabled on', async () => {
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container)
    await act(() => root.render(createElement(LapsedDiagnosticsGate, { enabled: false })))
    for (let second = 0; second < 3; second++) await act(() => { vi.advanceTimersByTime(1000) })
    expect(document.querySelector('dialog')).toBeNull()
    await act(() => root.unmount())
  })

  it('waits while another dialog is open or something runs on the unit', async () => {
    const update = document.createElement('dialog'); update.className = 'base-install-dialog'; update.setAttribute('open', ''); document.body.append(update)
    const state: { status: string; baseUpdate?: string } = { status: 'ready' }
    const link = { getState: () => state } as unknown as OctatrackLink
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container)
    await act(() => root.render(createElement(LapsedDiagnosticsGate, { enabled: true, link })))
    for (let second = 0; second < 4; second++) await act(() => { vi.advanceTimersByTime(1000) })
    expect(document.querySelector('dialog.diagnostics-invitation')).toBeNull() // the base update's window is open
    update.remove(); state.status = 'sending'; state.baseUpdate = 'writing'
    for (let second = 0; second < 4; second++) await act(() => { vi.advanceTimersByTime(1000) })
    expect(document.querySelector('dialog.diagnostics-invitation')).toBeNull() // the unit is busy
    state.status = 'ready'; state.baseUpdate = 'done'
    await act(() => { vi.advanceTimersByTime(1000) })
    expect(document.querySelector('dialog.diagnostics-invitation[open]')).not.toBeNull()
    await act(() => root.unmount())
  })
})
