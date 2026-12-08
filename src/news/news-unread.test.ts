// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { latestNews, markNewsSeen, useNewsUnread } from './news-unread'
import { newsFeed } from './news-feed'

let root: Root, container: HTMLDivElement
function Dot() { const unread = useNewsUnread(); return createElement('span', { 'data-dot': unread ? 'dot' : 'none' }) }
const shown = () => container.querySelector('span')?.getAttribute('data-dot')
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); localStorage.clear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })

it('shows the dot until the page was opened after the latest mail, comment or base release', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ latest: '2026-12-05 07:48:08' })))
  const latestRelease = new Date(newsFeed(null)[0].at)
  expect(await latestNews()).toBe(latestRelease > new Date('2026-12-05T07:48:08Z') ? latestRelease.toISOString() : '2026-12-05T07:48:08.000Z')
  await act(async () => root.render(createElement(Dot)))
  expect(shown()).toBe('dot')
  await act(async () => { markNewsSeen(new Date('2027-01-01T00:00:00Z')) })
  expect(shown()).toBe('none')
  await act(async () => { markNewsSeen(new Date('2026-11-01T00:00:00Z')) })
  expect(shown()).toBe('dot')
})

it('shows no dot while the feed cannot be read', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  await act(async () => root.render(createElement(Dot)))
  expect(shown()).toBe('none')
})
