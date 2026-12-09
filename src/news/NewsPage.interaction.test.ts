// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NewsPage } from './NewsPage'
import { BASE_RELEASES } from '../components/base-releases'
import type { NewsResponse } from './news-feed'

// The fixture's posts are dated far ahead, so a real base release (BASE_RELEASES, base-releases.json) never sorts above them.
const news: NewsResponse = {
  mails: [{ id: 'm1', subject: 'This week on Modwerk · 30 Nov', body: 'Hey guys,\\\nhere’s what happened.\n\n## New modules\n\n- ![](/module-thumbnails/miniverb.jpg)\n\n  **[Mini Verb](https://modwerk.app/#module/miniverb)** Octatrack', sent_at: '2099-12-01 09:00:00' }],
  announcements: [
    { id: 'announcement-a1', title: 'Support Modwerk', excerpt: 'Each device has a maintainer.', url: '#support', module_id: null, created_at: '2099-12-02 12:00:00' },
    { id: 'announcement-a2', title: 'Grainbox is now available', excerpt: 'Open the module.', url: '#module/grainbox', module_id: 'grainbox', created_at: '2099-12-03 12:00:00' },
  ],
  threads: { 'news-mail-m1': { replies: 2, likes: 3, voted: false } },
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
  // The mail's thread: its counts, the link to its comments, and a visitor's heart leads to sign-in.
  const footer = container.querySelector('.news-post.is-mail .news-post-footer')!
  expect(footer.querySelector('.news-comments')?.textContent).toContain('2')
  expect(footer.querySelector('.news-comments')?.getAttribute('href')).toBe('/forum/thread/news-mail-m1/')
  expect(footer.querySelector('.news-comment')?.getAttribute('href')).toBe('/forum/thread/news-mail-m1/?reply=1')
  expect(footer.querySelector('a.news-like')?.textContent).toContain('3')
  expect(footer.querySelector('a.news-like')?.getAttribute('href')).toContain('#account/login')
  // A mail taller than the fold (measured; jsdom has no layout, so the height is given) folds until opened.
  const long = 'x'.repeat(700), longNews = { ...news, mails: [{ ...news.mails[0], body: long }] }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(longNews)))
  const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2000)
  await act(async () => root.render(createElement(NewsPage, { key: 'long' })))
  height.mockRestore()
  const toggle = container.querySelector<HTMLButtonElement>('.news-post.is-mail button[aria-expanded]')!
  expect(container.querySelector('.news-mail-body')?.classList.contains('is-folded')).toBe(true)
  await act(() => { toggle.click() })
  expect(container.querySelector('.news-mail-body')?.classList.contains('is-folded')).toBe(false)
  expect(toggle.textContent).toBe('Show less')
  // A mail just past the fold (22rem) stays whole: folding it would hide only what the fade covers, and a mail near the fold
  // used to fold and open on its own, over and over, as the fold changed its measured height.
  const near = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400)
  await act(async () => root.render(createElement(NewsPage, { key: 'near' })))
  near.mockRestore()
  expect(container.querySelector('.news-mail-body')?.classList.contains('is-folded')).toBe(false)
  expect(container.querySelector('.news-post.is-mail button[aria-expanded]')).toBeNull()
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(news)))
  await act(async () => root.render(createElement(NewsPage, { key: 'short' })))
  await show('Base firmware')
  expect(container.querySelectorAll('.news-post.is-base')).toHaveLength(base)
  expect(container.querySelector('.news-post.is-base')?.textContent).toContain(BASE_RELEASES.octatrack[0].title)
})

it('still lists the base releases when news cannot be loaded', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  await act(async () => root.render(createElement(NewsPage)))
  // The API client retries a read once before giving up.
  await vi.waitFor(() => expect(container.querySelector('[role="status"]')?.textContent).toContain('could not be loaded'), { timeout: 8000 })
  expect(container.querySelectorAll('.news-post.is-base').length).toBe(Object.values(BASE_RELEASES).flat().length)
})
