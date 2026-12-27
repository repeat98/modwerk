// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BetaJoinPrompt } from '../components/BetaJoinPrompt'
import { BetaInvitationPage } from './BetaInvitationPage'
import { BETA_RISKS_VERSION, BETA_TESTER_LIMIT } from '../config/beta-invitation'
import { CommunityContext } from './context'

const service = vi.hoisted(() => ({ api: vi.fn(), post: vi.fn(), refresh: vi.fn(async () => {}) }))
vi.mock('./api', () => ({ api: service.api, post: service.post }))
const session = { available: true, admin: false, user: { id: 'guest', username: 'guest', displayName: 'Member', verified: true } }
const pending = { status: 'pending', testers: BETA_TESTER_LIMIT - 1, limit: BETA_TESTER_LIMIT, risksVersion: BETA_RISKS_VERSION }
let root: Root, host: HTMLDivElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.resetAllMocks()
  Object.defineProperty(navigator, 'usb', { value: {}, configurable: true })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(() => root.unmount())
  host.remove()
  Reflect.deleteProperty(navigator, 'usb')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function loseReply(prompt: boolean, status: 'active' | 'full' | 'pending' | 'offline' | 'stale') {
  service.api.mockImplementation(async (path: string) => path === '/auth/beta-join' ? { placesLeft: 1, limit: BETA_TESTER_LIMIT } : pending)
  const campaign = prompt ? 'public' : 'a'.repeat(32)
  const path = '/auth/beta-invitations/' + campaign
  const value = { session, refresh: service.refresh, developer: null, catalog: [], refreshDeveloper: async () => {} }
  const content = prompt ? createElement(BetaJoinPrompt, { machine: 'digitakt-ii' }) : createElement(BetaInvitationPage, { campaign })
  await act(async () => { root.render(createElement(CommunityContext.Provider, { value }, content)) })
  await act(() => vi.advanceTimersByTimeAsync(1600))
  const join = host.querySelector<HTMLButtonElement>('button.button-primary')!
  expect(join.disabled).toBe(true)
  await act(() => host.querySelector<HTMLInputElement>('input[type=checkbox]')!.click())
  expect(join.disabled).toBe(false)
  service.post.mockRejectedValueOnce(new Error('The reply was lost.'))
  if (status === 'offline') service.api.mockRejectedValueOnce(new Error('Still offline.'))
  else if (status === 'stale') service.api.mockResolvedValueOnce({ ...pending, risksVersion: 'other-version' })
  else service.api.mockResolvedValueOnce({ ...pending, status, testers: status === 'pending' ? pending.testers : pending.limit })
  await act(async () => { join.click() })
  expect(service.post).toHaveBeenCalledOnce()
  expect(service.post).toHaveBeenCalledWith(path, { acceptRisks: true, risksVersion: BETA_RISKS_VERSION })
  expect(service.api.mock.calls.filter(([url]) => url === path)).toHaveLength(2)
}

for (const prompt of [true, false]) {
  const view = prompt ? 'the Digitakt II prompt' : 'the invitation page'
  it('refreshes access on ' + view + ' if joining succeeded but its reply was lost', async () => {
    await loseReply(prompt, 'active')
    expect(service.refresh).toHaveBeenCalledOnce()
    expect(host.textContent).not.toContain('The reply was lost.')
  })
  it('retires the form on ' + view + ' if someone else took the final place', async () => {
    await loseReply(prompt, 'full')
    expect(host.querySelector('input[type=checkbox]')).toBeNull()
    expect(host.textContent).toContain('All ' + BETA_TESTER_LIMIT + ' beta places are taken')
    expect(host.textContent).not.toContain('1 of ' + BETA_TESTER_LIMIT + ' places left')
    expect(service.refresh).not.toHaveBeenCalled()
  })
  it('asks for a reload on ' + view + ' if the risks have changed', async () => {
    await loseReply(prompt, 'stale')
    expect(host.querySelector('input[type=checkbox]')).toBeNull()
    expect(host.textContent).toContain('Reload this page before joining')
    expect(service.refresh).not.toHaveBeenCalled()
  })
  it.each(['pending', 'offline'] as const)('leaves a retry on ' + view + ' if the follow-up read is %s', async status => {
    await loseReply(prompt, status)
    expect(host.textContent).toContain('The reply was lost.')
    expect(service.refresh).not.toHaveBeenCalled()
  })
}
