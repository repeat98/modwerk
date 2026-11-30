// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { api, onCommunityReconnect } from './api'
import type { PublicStability } from './stability-contract'

export const STABILITY_POLL_MS = 30000

/** The admin Stability figures (GET /api/admin/stability), read again every 30 s while the tab is visible, at once when
 * it becomes visible or the connection returns. A failed read keeps the last figures and reports the error beside them.
 * `enabled` is false while another machine's tab is open; the last figures stay. */
export function useStability(enabled = true) {
  const [data, setData] = useState<PublicStability | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  // When the last read settled: the page's clock for "Updated … ago", kept here so rendering stays pure.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!enabled) return
    let cancelled = false, pending = false
    const controller = new AbortController()
    const load = async () => {
      if (pending) return
      pending = true
      try {
        const value = await api<PublicStability>('/admin/stability', { signal: controller.signal, referrerPolicy: 'no-referrer' })
        if (!cancelled) { setData(value); setError('') }
      } catch (reason) {
        if (!cancelled && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'The stability figures are unavailable.')
      } finally { pending = false; if (!cancelled) { setLoading(false); setNow(Date.now()) } }
    }
    const visible = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    const reconnected = onCommunityReconnect(visible)
    const timer = window.setInterval(visible, STABILITY_POLL_MS)
    document.addEventListener('visibilitychange', visible); window.addEventListener('online', visible)
    return () => { cancelled = true; controller.abort(); reconnected(); window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible) }
  }, [enabled])
  return { data, error, loading: enabled && loading, now }
}
