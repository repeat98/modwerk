import { useEffect, useState } from 'react'
import { api } from '../community/api'
import { newsFeed } from './news-feed'

/** When this browser last opened the News page (an ISO instant), kept on the device like the workspace. */
const SEEN_KEY = 'modwerk.news.seen'
const CHANGED = 'modwerk:news-seen'
const seen = () => { try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' } }
/** The News page calls this once it shows: the sidebar's dot goes out until something newer arrives. */
export function markNewsSeen(now = new Date()) {
  try { localStorage.setItem(SEEN_KEY, now.toISOString()) } catch { /* private mode: the dot stays, nothing else changes */ }
  window.dispatchEvent(new Event(CHANGED))
}

/** The feed's latest activity: the newest mail or comment (GET /api/news/latest) or base release, whichever is later. */
export async function latestNews(): Promise<string> {
  const { latest } = await api<{ latest: string | null }>('/news/latest')
  const release = newsFeed(null)[0], releaseAt = release ? new Date(release.at).toISOString() : ''
  const mail = latest ? new Date(latest.replace(' ', 'T') + (latest.endsWith('Z') || latest.includes('T') ? '' : 'Z')).toISOString() : ''
  return mail > releaseAt ? mail : releaseAt
}

/** Whether the News page has a post or comment this browser has not seen: the sidebar's dot. A first visit shows it. */
export function useNewsUnread() {
  const [latest, setLatest] = useState(''), [mark, setMark] = useState(seen)
  useEffect(() => {
    let active = true
    latestNews().then(value => { if (active) setLatest(value) }, () => { /* offline or not deployed yet: no dot */ })
    const update = () => setMark(seen())
    window.addEventListener(CHANGED, update); window.addEventListener('storage', update)
    return () => { active = false; window.removeEventListener(CHANGED, update); window.removeEventListener('storage', update) }
  }, [])
  return !!latest && latest > mark
}
