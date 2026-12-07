// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NewsPage } from './NewsPage'
import { BASE_RELEASES } from '../components/base-releases'
import type { NewsResponse } from './news-feed'

const news: NewsResponse = {
  mails: [{ id: 'm1', subject: 'This week on Modwerk · 30 Nov', body: 'Hey guys,\\\nhere’s what happened.\n\n## New modules\n\n- ![](/module-thumbnails/miniverb.jpg)\n\n  **[Mini Verb](https://modwerk.app/#module/miniverb)** Octatrack', sent_at: '2026-12-01 09:00:00' }],
  announcements: [
    { id: 'announcement-a1', title: 'Support Modwerk', excerpt: 'Each device has a maintainer.', url: '#support', module_id: null, created_at: '2026-12-02 12:00:00' },
    { id: 'announcement-a2', title: 'Grainbox is now available', excerpt: 'Open the module.', url: '#module/grainbox', module_id: 'grainbox', created_at: '2026-12-03 12:00:00' },
  ],
}
let root: Root, container: HTMLDivElement
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const titles = () => [...container.querySelectorAll('.news-post > h2')].map(title => title.textContent?.trim())
const show = (label: string) => act(() => { [...container.querySelectorAll<HTMLButtonElement>('.news-filter button')].find(button => button.textContent === label)!.click() })

it('shows news mails, announcements and base releases newest first, filtered by kind, without single module releases', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(news)))
  await act(async () => root.render(createElement(NewsPage)))
  const base = Object.values(BASE_RELEASES).flat().length
  expect(container.querySelectorAll('.news-post')).toHaveLength(base + 2)
  expect(titles().slice(0, 2)).toEqual(['Support Modwerk', 'This week on Modwerk · 30 Nov'])
  expect(container.textContent).not.toContain('Grainbox')
  // The digest's module picture comes from the site's own files.
  expect(container.querySelector<HTMLImageElement>('.news-mail-body img')?.getAttribute('src')).toBe('/module-thumbnails/miniverb.jpg')
  expect(container.querySelector('.news-post.is-announcement h2 a')?.getAttribute('href')).toBe('#support')
  await show('News mail')
  expect(titles()).toEqual(['This week on Modwerk · 30 Nov'])
  // A long mail folds until opened.
  const long = 'x'.repeat(700), longNews = { ...news, mails: [{ ...news.mails[0], body: long }] }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(longNews)))
  await act(async () => root.render(createElement(NewsPage, { key: 'long' })))
  const toggle = container.querySelector<HTMLButtonElement>('.news-post.is-mail button[aria-expanded]')!
  expect(container.querySelector('.news-mail-body')?.classList.contains('is-folded')).toBe(true)
  await act(() => { toggle.click() })
  expect(container.querySelector('.news-mail-body')?.classList.contains('is-folded')).toBe(false)
  expect(toggle.textContent).toBe('Show less')
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(news)))
  await act(async () => root.render(createElement(NewsPage, { key: 'short' })))
  await show('Base firmware')
  expect(container.querySelectorAll('.news-post.is-base')).toHaveLength(base)
  expect(container.querySelector('.news-post.is-base')?.textContent).toContain(BASE_RELEASES.octatrack[0].title)
})

it('still lists the base releases when news cannot be loaded', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  await act(async () => root.render(createElement(NewsPage)))
  expect(container.querySelector('[role="status"]')?.textContent).toContain('could not be loaded')
  expect(container.querySelectorAll('.news-post.is-base').length).toBe(Object.values(BASE_RELEASES).flat().length)
})
