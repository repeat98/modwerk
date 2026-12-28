// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AccountPage } from './AccountPage'
import { AdminPage } from './AdminPage'
import { AccountMenu } from './AccountMenu'
import { CommunityContext } from './context'
import { api, post, type Session } from './api'
import { safeNext } from './member-access'

const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('./api', async original => ({
  ...await original<typeof import('./api')>(), api: vi.fn(), post: vi.fn(),
  scopedApi: () => ({ request, current: () => true }),
}))

let container: HTMLDivElement, root: Root
const member = { id: 'm1', username: 'reader', displayName: 'Reader', verified: true }
const access = '/admin/diagnostics-access'
const reports = { events: [{ username: 'tester', eventId: 'e1', createdAt: '2026-11-01T00:00:00Z', data: { event: 'sync_failed' } }], counts: [] }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  vi.mocked(api).mockResolvedValue([])
  request.mockResolvedValue(reports)
})
afterEach(async () => {
  await act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
const button = (text: string) => [...container.querySelectorAll('button')].find(item => item.textContent === text)
async function open(route: string, user: Session['user'], admin = false) {
  const value = { session: { user, admin, available: true }, catalog: [], developer: null, refresh: async () => {}, refreshDeveloper: async () => {} }
  await act(async () => root.render(createElement(CommunityContext.Provider, { value },
    createElement(AccountMenu, { route }), createElement(route.startsWith('admin') ? AdminPage : AccountPage, { route }))))
}

it('looks up the exact member, confirms the duration and revokes in one click', async () => {
  await open('admin/accounts', member)
  expect(api).not.toHaveBeenCalled()
  await open('admin/accounts', null, true)
  const input = container.querySelector<HTMLInputElement>('.diagnostics-access-form input')!
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '@reader')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  vi.mocked(api).mockResolvedValueOnce({ ...member, accessUntil: null })
  await act(async () => button('Find member')!.click())
  expect(api).toHaveBeenLastCalledWith(access + '?username=%40reader')
  expect(container.textContent).toContain('@reader')
  expect(post).not.toHaveBeenCalled()
  const select = container.querySelector<HTMLSelectElement>('.diagnostics-access-form select')!
  expect([...select.options].map(option => option.value)).toEqual(['7', '30', '90'])
  await act(() => { select.value = '30'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  const accessUntil = Date.now() + 30 * 86400000
  vi.mocked(post).mockResolvedValueOnce({ accessUntil })
  await act(async () => button('Grant diagnostics access')!.click())
  expect(post).toHaveBeenCalledWith(access, { userId: 'm1', username: 'reader', days: 30 }, 'PUT')
  expect(container.querySelector('time')?.dateTime).toBe(new Date(accessUntil).toISOString())
  await act(async () => button('Revoke access')!.click())
  expect(post).toHaveBeenLastCalledWith(access, { userId: 'm1', accessUntil }, 'DELETE')
  expect(button('Revoke access')).toBeUndefined()
})

it('only opens the private read-only page for the granted member and clears it on account change', async () => {
  const route = 'account/diagnostics'
  expect(safeNext(route)).toBe(route)
  expect(safeNext(route + '/anything')).toBe('forum')
  await open(route, member)
  expect(container.querySelector('a[href="#account/diagnostics"]')).toBeNull()
  expect(request).not.toHaveBeenCalled()
  await open(route, { ...member, diagnosticsUntil: Date.now() + 7 * 86400000 })
  await act(() => container.querySelector<HTMLButtonElement>('.sidebar-account-row')!.click())
  expect(container.querySelectorAll('a[href="#account/diagnostics"]')).toHaveLength(2)
  expect(container.querySelector('a[href="#admin"]')).toBeNull()
  expect(request.mock.calls[0][0]).toBe('/admin/octatrack/diagnostics')
  expect(container.textContent).toContain('@tester')
  expect(container.textContent).toContain('Read-only')
  expect(button('Grant diagnostics access')).toBeUndefined()
  await open(route, { ...member, id: 'another' })
  expect(container.textContent).not.toContain('@tester')
  expect(post).not.toHaveBeenCalled()
})

it('removes records on expiry, including a grant longer than a browser timer can hold', async () => {
  vi.useFakeTimers()
  const reader = { ...member, diagnosticsUntil: Date.now() + 90 * 86400000 }
  await open('account/diagnostics', reader)
  expect(container.textContent).toContain('@tester')
  await act(async () => vi.advanceTimersByTimeAsync(100))
  expect(request).toHaveBeenCalledTimes(1)
  await open('account/diagnostics', { ...member, diagnosticsUntil: Date.now() + 1000 })
  expect(container.textContent).toContain('@tester')
  await act(async () => vi.advanceTimersByTimeAsync(1000))
  expect(container.textContent).not.toContain('@tester')
})

it('removes records on revocation without fetching the reports again', async () => {
  vi.useFakeTimers()
  await open('account/diagnostics', { ...member, diagnosticsUntil: Date.now() + 86400000 })
  expect(container.textContent).toContain('@tester')
  request.mockResolvedValueOnce({ user: member })
  await act(async () => vi.advanceTimersByTimeAsync(30000))
  expect(request).toHaveBeenLastCalledWith('/auth/session')
  expect(container.textContent).not.toContain('@tester')
})

it('clears previously loaded data after a refused refresh', async () => {
  await open('account/diagnostics', { ...member, diagnosticsUntil: Date.now() + 86400000 })
  request.mockRejectedValueOnce(new Error('Access ended.'))
  await act(async () => button('Refresh')!.click())
  expect(container.textContent).not.toContain('@tester')
  expect(container.querySelector('[role=alert]')?.textContent).toBe('Access ended.')
})
