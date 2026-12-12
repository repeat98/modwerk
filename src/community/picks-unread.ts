// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { api, onCommunityReconnect } from './api'

/** When this browser last opened the Picks page (an ISO instant), kept on the device like News's mark. */
const SEEN_KEY = 'modwerk.picks.seen'
const CHANGED = 'modwerk:picks-seen'
/** How often an open tab asks again, so a maintainer's change lights the dot without a reload. */
const POLL_MS = 60000
const seen = () => { try { return localStorage.getItem(SEEN_KEY) } catch { return '' } }

/** The Picks page calls this when it shows, and after a maintainer saves their own picks: the badge or dot goes out. */
export function markPicksSeen(now = new Date()) {
  try { localStorage.setItem(SEEN_KEY, now.toISOString()) } catch { /* private mode: nothing is remembered */ }
  window.dispatchEvent(new Event(CHANGED))
}

/** When a maintainer last saved picks that show (GET /api/community/picks/latest), as an ISO instant, or ''. */
export async function latestPicks(): Promise<string> {
  const { latest } = await api<{ latest: string | null }>('/community/picks/latest')
  return latest ? new Date(latest).toISOString() : ''
}

/** The sidebar's mark on Picks: "new" until this browser first opens the page, then "dot" while a maintainer has
 *  saved picks since the last visit, else null. A browser that cannot store the visit (seen() is '') shows nothing.
 *  An open tab asks again every minute while visible, on returning to the tab and after an outage. */
export function usePicksBadge(): 'new' | 'dot' | null {
  const [latest, setLatest] = useState(''), [mark, setMark] = useState(seen)
  useEffect(() => {
    let active = true
    const read = () => { latestPicks().then(value => { if (active) setLatest(value) }, () => { /* offline: keep what we had */ }) }
    read()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') read() }, POLL_MS)
    const visible = () => { if (document.visibilityState === 'visible') read() }
    const reconnected = onCommunityReconnect(read)
    const update = () => setMark(seen())
    document.addEventListener('visibilitychange', visible)
    window.addEventListener(CHANGED, update); window.addEventListener('storage', update)
    return () => {
      active = false; window.clearInterval(timer); reconnected()
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener(CHANGED, update); window.removeEventListener('storage', update)
    }
  }, [])
  if (mark === null) return 'new'
  return mark && latest > mark ? 'dot' : null
}
