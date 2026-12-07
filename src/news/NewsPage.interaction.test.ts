// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NewsPage } from './NewsPage'
import { BASE_RELEASES } from '../components/base-releases'
import type { NewsResponse } from './news-feed'

const news: NewsResponse = {
  mails: [{ id: 'm1', subject: 'This week on Modwerk · 30 Nov', body: 'Hey guys,\\\nhere’s what happened.\n\n## New modules\n\n- ![](/module-thumbnails/miniverb.jpg)\n\n  **[Mini Verb](https://modwerk.app/#module/miniverb)** Octatrack', sent_at: '2026-12-01 09:00:00' }],
  announcements: [{ id: 'announcement-a1', title: 'The forum is open', excerpt: 'Come say hi.', url: '#forum', module_id: null, created_at: '2026-12-02 12:00:00' }],
}
let root: Root, container: HTMLDivElement
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const titles = () => [...container.querySelectorAll('.news-entry h3')].map(title => title.textContent?.trim())
const show = (label: string) => act(() => { [...container.querySelectorAll<HTMLButtonElement>('.news-heading button')].find(button => button.textContent === label)!.click() })

it('shows news mails, announcements and base releases newest first, filtered by kind', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(news)))
  await act(async () => root.render(createElement(NewsPage)))
  const base = Object.values(BASE_RELEASES).flat().length
  expect(container.querySelectorAll('.news-entry')).toHaveLength(base + 2)
  expect(titles().slice(0, 2)).toEqual(['The forum is open', 'This week on Modwerk · 30 Nov'])
  expect(container.querySelector('.news-month h2')?.textContent).toBe('December 2026')
  // The digest's module picture comes from the site's own files.
  expect(container.querySelector<HTMLImageElement>('.news-entry-mail img')?.getAttribute('src')).toBe('/module-thumbnails/miniverb.jpg')
  expect(container.querySelector('.news-entry-announcement a')?.getAttribute('href')).toBe('#forum')
  await show('News mail')
  expect(titles()).toEqual(['This week on Modwerk · 30 Nov'])
  await show('Base firmware')
  expect(container.querySelectorAll('.news-entry-base')).toHaveLength(base)
  expect(container.querySelector('.news-entry-base')?.textContent).toContain(BASE_RELEASES.octatrack[0].title)
  await show('Announcements')
  expect(titles()).toEqual(['The forum is open'])
})

it('still lists the base releases when news cannot be loaded', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  await act(async () => root.render(createElement(NewsPage)))
  expect(container.querySelector('[role="status"]')?.textContent).toContain('could not be loaded')
  expect(container.querySelectorAll('.news-entry-base').length).toBe(Object.values(BASE_RELEASES).flat().length)
})
