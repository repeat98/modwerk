import { describe, expect, it } from 'vitest'
import { newsFeed, type NewsResponse } from './news-feed'
import { BASE_RELEASES, baseReleaseDays, type BaseRelease } from '../components/base-releases'

const release = (version: string, note: string): BaseRelease => ({ version, title: 'Base ' + version, note, changes: [{ area: 'CPU', detail: 'Faster.' }] })
const news: NewsResponse = {
  mails: [{ id: 'm1', subject: 'This week on Modwerk', body: 'Hi', sent_at: '2026-11-30 09:00:00' }, { id: 'm2', subject: 'October', body: 'Hi', sent_at: '2026-10-31 18:00:00' }],
  announcements: [
    { id: 'announcement-a1', title: 'Support Modwerk', excerpt: 'Each device has a maintainer.', url: '#support', module_id: null, created_at: '2026-11-15 12:00:00' },
    { id: 'announcement-a2', title: 'Mini Verb is now available', excerpt: 'Open the module.', url: '#module/miniverb', module_id: 'miniverb', created_at: '2026-11-16 12:00:00' },
    { id: 'announcement-a3', title: 'Dice Lock is now available', excerpt: 'Open the module.', url: '#analog-rytm-mkii/module/dice-lock', module_id: null, created_at: '2026-11-17 12:00:00' },
  ],
}

describe('news feed', () => {
  it('merges news mails, announcements and every machine’s base releases, newest first, leaving single module releases to the library', () => {
    const items = newsFeed(news, { octatrack: [release('0.8.5', '2026-11-29-a'), release('0.8.4', '2026-11-27-b')], rytm: [{ title: 'Voices', note: '2026-11-11-rytm', changes: [] }], zoom: [] })
    expect(items.map(item => item.id)).toEqual(['base-octatrack-0.8.5', 'mail-m1', 'base-octatrack-0.8.4', 'announcement-a1', 'base-rytm-2026-11-11-rytm', 'mail-m2'])
    // The Octatrack's recorded release day wins over the day its note was written.
    expect(items[0].day).toBe('2026-11-30')
    expect(items.find(item => item.kind === 'announcement')).toMatchObject({ href: '#support', body: 'Each device has a maintainer.' })
  })

  it('still lists the base releases when news could not be loaded', () => {
    const items = newsFeed(null)
    expect(items.length).toBe(Object.values(BASE_RELEASES).flat().length)
    expect(items.every(item => item.kind === 'base')).toBe(true)
  })

  it('keeps each machine’s changelog order and dates a release by its recorded release day', () => {
    const octatrack = newsFeed(null).filter(item => item.kind === 'base' && item.machine === 'octatrack').map(item => item.kind === 'base' && item.release.version)
    expect(octatrack).toEqual(BASE_RELEASES.octatrack.map(item => item.version))
    const days = Object.fromEntries(BASE_RELEASES.octatrack.map((item, index) => [item.version, baseReleaseDays('octatrack')[index]]))
    // 0.7.8's note was written on 3 November; it shipped on 17 November. 0.7.5's note (12 November) predates 0.7.4's release.
    expect(days['0.7.8']).toBe('2026-11-17')
    expect(days['0.7.5']).toBe(days['0.7.4'])
    expect(Object.values(days)).toEqual([...Object.values(days)].sort().reverse())
  })
})
