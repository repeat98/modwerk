// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { api, onCommunityReconnect } from './api'
import { STABILITY_SHARE_GONE, STABILITY_SHARE_HEADER, type StabilityAnswer } from './stability-contract'

export const STABILITY_POLL_MS = 30000

/** The admin Stability figures (GET /api/admin/stability), read again every 30 s while the tab is visible, at once when
 * it becomes visible or the connection returns. A failed read keeps the last figures and reports the error beside them.
 * The last successful figures belong to one machine and one viewer only.
 *
 * With `token`, a share link's secret, the same figures come from GET /api/stability/shared, the secret in the
 * X-Stability-Share header only. A link that no longer opens sets `gone`, drops the figures and stops reading. */
export function useStability(enabled = true, token?: string, machine = 'octatrack') {
  const [result, setResult] = useState<{ token?: string; machine: string; data: StabilityAnswer | null; error: string }>()
  const [expired, setExpired] = useState<string>()
  const gone = token !== undefined && expired === token
  const current = result?.machine === machine && result.token === token ? result : null
  // When the last read settled: the page's clock for "Updated … ago", kept here so rendering stays pure.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!enabled || gone) return
    const query = machine === 'octatrack' ? '' : '?machine=' + encodeURIComponent(machine)
    let cancelled = false, pending = false
    const controller = new AbortController()
    const load = async () => {
      if (pending) return
      pending = true
      try {
        const value = token === undefined
          ? await api<StabilityAnswer>('/admin/stability' + query, { signal: controller.signal, referrerPolicy: 'no-referrer' })
          : await api<StabilityAnswer>('/stability/shared' + query, { signal: controller.signal, referrerPolicy: 'no-referrer', cache: 'no-store', headers: { [STABILITY_SHARE_HEADER]: token } })
        if (('machine' in value ? value.machine : 'octatrack') !== machine) throw new Error('The server has no figures for this machine yet.')
        if (!cancelled) setResult({ machine, token, data: value, error: '' })
      } catch (reason) {
        if (cancelled || controller.signal.aborted) return
        // The server's one answer for an unknown, expired or withdrawn link.
        if (token !== undefined && reason instanceof Error && reason.message === STABILITY_SHARE_GONE) { setExpired(token); setResult(undefined) }
        else setResult(last => ({ machine, token, data: last?.machine === machine && last.token === token ? last.data : null,
          error: reason instanceof Error ? reason.message : 'The stability figures are unavailable.' }))
      } finally { pending = false; if (!cancelled) setNow(Date.now()) }
    }
    const visible = () => { if (document.visibilityState === 'visible') void load() }
    void load()
    const reconnected = onCommunityReconnect(visible)
    const timer = window.setInterval(visible, STABILITY_POLL_MS)
    document.addEventListener('visibilitychange', visible); window.addEventListener('online', visible)
    return () => { cancelled = true; controller.abort(); reconnected(); window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible) }
  }, [enabled, token, gone, machine])
  return { data: current?.data ?? null, error: current?.error ?? '', loading: enabled && !gone && !current, now, gone }
}
