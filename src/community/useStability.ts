// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { api, onCommunityReconnect } from './api'
import { STABILITY_SHARE_GONE, STABILITY_SHARE_HEADER, type PublicStability } from './stability-contract'

export const STABILITY_POLL_MS = 30000

/** The admin Stability figures (GET /api/admin/stability), read again every 30 s while the tab is visible, at once when
 * it becomes visible or the connection returns. A failed read keeps the last figures and reports the error beside them.
 * `enabled` is false while another machine's tab is open; the last figures stay.
 *
 * With `token`, a share link's secret, the same figures come from GET /api/stability/shared, the secret in the
 * X-Stability-Share header only. A link that no longer opens sets `gone`, drops the figures and stops reading. */
export function useStability(enabled = true, token?: string) {
  const [data, setData] = useState<PublicStability | null>(null)
  const [gone, setGone] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  // When the last read settled: the page's clock for "Updated … ago", kept here so rendering stays pure.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!enabled || gone) return
    let cancelled = false, pending = false
    const controller = new AbortController()
    const load = async () => {
      if (pending) return
      pending = true
      try {
        const value = token === undefined
          ? await api<PublicStability>('/admin/stability', { signal: controller.signal, referrerPolicy: 'no-referrer' })
          : await api<PublicStability>('/stability/shared', { signal: controller.signal, referrerPolicy: 'no-referrer', cache: 'no-store', headers: { [STABILITY_SHARE_HEADER]: token } })
        if (!cancelled) { setData(value); setError('') }
      } catch (reason) {
        if (cancelled || controller.signal.aborted) return
        // The server's one answer for an unknown, expired or withdrawn link.
        if (token !== undefined && reason instanceof Error && reason.message === STABILITY_SHARE_GONE) { setGone(true); setData(null); setError('') }
        else setError(reason instanceof Error ? reason.message : 'The stability figures are unavailable.')
      } finally { pending = false; if (!cancelled) { setLoading(false); setNow(Date.now()) } }
    }
    const visible = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    const reconnected = onCommunityReconnect(visible)
    const timer = window.setInterval(visible, STABILITY_POLL_MS)
    document.addEventListener('visibilitychange', visible); window.addEventListener('online', visible)
    return () => { cancelled = true; controller.abort(); reconnected(); window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible) }
  }, [enabled, token, gone])
  return { data, error, loading: enabled && !gone && loading, now, gone }
}
