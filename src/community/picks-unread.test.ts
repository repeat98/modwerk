// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { markPicksSeen, usePicksBadge } from './picks-unread'

let root: Root, container: HTMLDivElement
function Badge() { return createElement('span', { 'data-badge': usePicksBadge() ?? 'none' }) }
const shown = () => container.querySelector('span')?.getAttribute('data-badge')
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); localStorage.clear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })

it('says New until the page is first opened, then shows a dot while a maintainer has saved picks since', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ latest: '2026-12-09T10:00:00.000Z' })))
  await act(async () => root.render(createElement(Badge)))
  expect(shown()).toBe('new')
  await act(async () => { markPicksSeen(new Date('2026-12-10T00:00:00Z')) })
  expect(shown()).toBe('none')
  await act(async () => { markPicksSeen(new Date('2026-12-08T00:00:00Z')) })
  expect(shown()).toBe('dot')
})

it('shows only New, never a dot, while the latest picks cannot be read', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  await act(async () => root.render(createElement(Badge)))
  expect(shown()).toBe('new')
  await act(async () => { markPicksSeen(new Date('2026-12-08T00:00:00Z')) })
  expect(shown()).toBe('none')
})

it('lights the dot again in an open tab once a maintainer changes their picks', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  try {
    let latest = '2026-12-09T10:00:00.000Z'
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ latest })))
    markPicksSeen(new Date('2026-12-10T00:00:00Z'))
    await act(async () => root.render(createElement(Badge)))
    expect(shown()).toBe('none')
    latest = '2026-12-10T13:00:00.000Z'
    await act(async () => { vi.advanceTimersByTime(60000) })
    await act(async () => { await Promise.resolve() })
    expect(shown()).toBe('dot')
  } finally { vi.useRealTimers() }
})

it('asks again when the tab becomes visible', async () => {
  let latest = '2026-12-09T10:00:00.000Z'
  const fetch = vi.fn(async () => Response.json({ latest }))
  vi.stubGlobal('fetch', fetch)
  markPicksSeen(new Date('2026-12-10T00:00:00Z'))
  await act(async () => root.render(createElement(Badge)))
  expect(shown()).toBe('none')
  latest = '2026-12-10T13:00:00.000Z'
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(shown()).toBe('dot')
})
