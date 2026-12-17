// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { PublicAnnouncement } from './PublicAnnouncement'
import { CommunityContext, emptySession } from './context'
import type { Session } from './api'
import type { BellItem } from './notification-contract'

const mocks = vi.hoisted(() => ({ api: vi.fn(), request: vi.fn() }))
vi.mock('./api', () => ({ api: mocks.api, scopedApi: () => ({ request: mocks.request, current: () => true }) }))
vi.mock('./usage', () => ({ trackAnnouncement: vi.fn(), trackUsage: vi.fn() }))

it('gives the survey the news slot only for members and resumes the news after a vote', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const news: BellItem = {
    id: 'announcement-' + 'a'.repeat(32), kind: 'announcement', seen: false, title: 'Latest news',
    excerpt: 'A new release is available.', created_at: '2026-12-16', url: '#library', module_id: null,
    actor: null, actorOfficial: true, thread_id: null, post_id: null, rating: null, issue_id: null, github_actor: null,
  }
  const member: Session = { available: true, admin: false, user: { id: 'member', username: 'member', displayName: 'Member', verified: true } }
  const render = (session: Session) => act(() => root.render(createElement(CommunityContext.Provider, {
    value: { session, catalog: [], developer: null, refresh: async () => {}, refreshDeveloper: async () => {} },
  }, createElement(PublicAnnouncement, { enabled: true, next: 'library' }))))
  const settle = () => act(() => vi.advanceTimersByTimeAsync(4000))
  const title = () => container.querySelector('h2')?.textContent
  const survey = () => container.querySelector('[aria-label="Email frequency survey"]')
  mocks.api.mockResolvedValue({ items: [news], showEmailFrequencySurvey: true })
  mocks.request.mockResolvedValue({ answer: 'about-right' })
  try {
    await render(emptySession)
    await settle()
    expect(survey()).toBeNull()
    expect(title()).toBe(news.title)
    expect(mocks.api.mock.calls[0][0]).toBe('/announcements')

    await render(member)
    await settle()
    expect(container.querySelectorAll('aside')).toHaveLength(1)
    const choices = [...survey()!.querySelectorAll<HTMLButtonElement>('.email-frequency-survey-actions button')]
    expect(choices.map(button => button.textContent)).toEqual(['About right', 'Too often'])
    expect(choices.every(button => button.querySelector('svg[aria-hidden="true"]'))).toBe(true)
    expect(survey()!.querySelector('a')?.getAttribute('href')).toBe('#account/notifications')
    const vote = choices[0]
    await act(() => vote.click())
    expect(mocks.request).toHaveBeenCalledWith('/announcements/email-frequency-survey', expect.objectContaining({ method: 'POST', body: JSON.stringify({ answer: 'about-right' }) }))
    expect(survey()!.querySelector('[role="status"]')?.textContent).toBe('Thanks for your feedback!')
    expect(survey()!.querySelector('a')?.getAttribute('href')).toBe('#account/notifications')

    await act(() => survey()!.querySelector('button')!.click())
    await settle()
    expect(survey()).toBeNull()
    expect(title()).toBe(news.title)
  } finally {
    await act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
