// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BetaInvitationPage } from './BetaInvitationPage'
import { BrandName } from '../components/BrandName'
import { CommunityContext, emptySession } from './context'
import { BETA_RISKS_PREVIOUS, BETA_RISKS_VERSION, BETA_TESTER_LIMIT } from '../config/beta-invitation'
import { DEVELOPMENT_DISCORD_URL } from '../config/development-discord'
import type { Session } from './api'

const mocks = vi.hoisted(() => ({ api: vi.fn(), post: vi.fn(), refresh: vi.fn(async () => {}) }))
vi.mock('./api', () => ({ api: mocks.api, post: mocks.post }))
let root: Root, container: HTMLDivElement
const member: Session = { available: true, admin: false, user: { id: 'member', username: 'member', displayName: 'Member', verified: true } }
const pending = { status: 'pending', testers: BETA_TESTER_LIMIT - 1, limit: BETA_TESTER_LIMIT, risksVersion: BETA_RISKS_VERSION }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.clearAllMocks()
  mocks.api.mockResolvedValue(pending); mocks.post.mockResolvedValue({ ...pending, status: 'active', testers: BETA_TESTER_LIMIT })
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const render = (session: Session = member, child: ReactNode = createElement(BetaInvitationPage, { campaign: 'public' })) => act(() => root.render(createElement(CommunityContext.Provider, { value: { session, refresh: mocks.refresh, refreshDeveloper: async () => {}, developer: null, catalog: [] }, children: child })))

it('shows the risks to visitors and preserves this invitation as their sign-in destination', async () => {
  await render(emptySession)
  expect(container.textContent).toContain('make your device unusable')
  expect(container.textContent).toContain('Recovery is not guaranteed')
  expect(container.textContent).toContain('recover without the Octatrack’s USB')
  expect(container.textContent).toContain('CompactFlash card reader')
  // The beta covers the Digitakt II too: what it needs, and that its way back is MIDI DIN, not USB.
  expect(container.textContent).toContain('a Digitakt II on OS 1.17')
  expect(container.textContent).toContain('To recover a Digitakt II you also need a MIDI interface with DIN ports')
  expect(container.textContent).toContain('sent over MIDI DIN from its startup menu: it can’t be recovered over USB')
  expect(container.textContent).toContain('with Elektron Transfer')
  expect(container.textContent).toContain(`limited to ${BETA_TESTER_LIMIT} people`)
  expect(container.textContent).not.toContain('You need an Octatrack (MKI or MKII), a USB cable')
  expect(container.textContent).toContain('only in #beta-testers on Discord, not through the report forms on this site')
  expect(container.querySelector('a[href^="#account/login"]')?.getAttribute('href')).toBe('#account/login?next=beta%2Fjoin%2Fpublic')
  expect(container.querySelector('.beta-invitation-discord a')?.getAttribute('href')).toBe(DEVELOPMENT_DISCORD_URL)
  expect(mocks.api).not.toHaveBeenCalled(); expect(mocks.post).not.toHaveBeenCalled()
})
it('prompts for Discord on arrival while risk acceptance remains required before joining', async () => {
  await render()
  expect(mocks.post).not.toHaveBeenCalled()
  const discord = container.querySelector<HTMLAnchorElement>('.beta-invitation-discord a')!
  expect(discord.href).toBe(DEVELOPMENT_DISCORD_URL)
  expect(discord.target).toBe('_blank')
  expect(container.textContent).toContain('Join our development Discord')
  discord.addEventListener('click', event => event.preventDefault())
  await act(() => discord.click())
  expect(mocks.post).not.toHaveBeenCalled()
  const checkbox = container.querySelector<HTMLInputElement>('input[type=checkbox]')!
  const submit = container.querySelector<HTMLButtonElement>('button[type=submit]')!
  expect(checkbox.checked).toBe(false); expect(submit.disabled).toBe(true)
  await act(() => checkbox.click())
  expect(submit.disabled).toBe(false)
  await act(() => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(mocks.post).toHaveBeenCalledWith('/auth/beta-invitations/public', { acceptRisks: true, risksVersion: BETA_RISKS_VERSION })
  expect(mocks.refresh).toHaveBeenCalledOnce()
  expect(container.querySelector('h1')?.textContent).toBe('You have beta access')
  expect(container.querySelector('a')?.getAttribute('href')).toBe(DEVELOPMENT_DISCORD_URL)
  // The next step after joining is the machine's setup, where its base install guide lives.
  expect([...container.querySelectorAll('a')].find(link => link.textContent === 'Set up your Octatrack')?.getAttribute('href')).toBe('#octatrack/setup')
  expect([...container.querySelectorAll('a')].find(link => link.textContent === 'Set up your Digitakt II')?.getAttribute('href')).toBe('#digitakt-ii/setup')
})
it('joins with the previous risk text from a Worker not yet deployed, and asks for a reload on a text it doesn’t know', async () => {
  mocks.api.mockResolvedValue({ ...pending, risksVersion: BETA_RISKS_PREVIOUS })
  await render()
  await act(() => container.querySelector<HTMLInputElement>('input[type=checkbox]')!.click())
  await act(() => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(mocks.post).toHaveBeenCalledWith('/auth/beta-invitations/public', { acceptRisks: true, risksVersion: BETA_RISKS_PREVIOUS })
  await act(() => root.unmount()); root = createRoot(container)
  mocks.api.mockResolvedValue({ ...pending, risksVersion: 'modwerk-beta-risks-2099-01-01' })
  await render()
  expect(container.querySelector('form')).toBeNull()
  expect(container.textContent).toContain('The risk reminder has changed. Reload this page before joining.')
})
it('shows a full pool with no join action, including when the last place disappears during acceptance', async () => {
  await render()
  await act(() => container.querySelector<HTMLInputElement>('input')!.click())
  mocks.post.mockRejectedValueOnce(new Error(`The beta tester pool is full (${BETA_TESTER_LIMIT} people).`))
  mocks.api.mockResolvedValue({ ...pending, status: 'full', testers: BETA_TESTER_LIMIT })
  await act(() => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(container.textContent).toContain(`All ${BETA_TESTER_LIMIT} beta places are taken`)
  expect(container.querySelector('input')).toBeNull()
})
it('ties the beta branding to real access', async () => {
  const beta = { ...member, user: { ...member.user!, betaTester: true } }
  await render(beta, createElement(BrandName, { session: beta }))
  expect(container.querySelector('.brand-beta-badge')?.textContent).toBe('Beta')
  await render(member, createElement(BrandName, { session: member }))
  expect(container.querySelector('.brand-beta-badge')).toBeNull()
})
