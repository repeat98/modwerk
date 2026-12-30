import { useEffect, useState } from 'react'
import { OctatrackDiagnosticsAdmin } from '../components/OctatrackDiagnostics'
import { scopedApi, type Session } from './api'
import { ForumTime } from './ForumTime'

/** Each GET checks the grant. Clear the open viewer as well, even without a manual refresh. */
export function AccountDiagnostics({ memberId, until }: { memberId: string; until: number }) {
  const [unavailable, setUnavailable] = useState(() => Date.now() >= until)
  useEffect(() => {
    const client = scopedApi()
    let timer: number, cancelled = false
    function schedule() {
      if (cancelled) return
      const remaining = until - Date.now()
      if (remaining <= 0 || !client.current()) { setUnavailable(true); return }
      timer = window.setTimeout(verify, Math.min(remaining, 30000))
    }
    async function verify() {
      if (cancelled) return
      if (Date.now() >= until || !client.current()) { setUnavailable(true); return }
      try {
        const { user } = await client.request<Session>('/auth/session')
        if (cancelled) return
        if (user?.id !== memberId || user.diagnosticsUntil !== until) { setUnavailable(true); return }
        schedule()
      } catch { if (!cancelled) setUnavailable(true) }
    }
    schedule()
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [memberId, until])
  if (unavailable) return <p className="service-note" role="status">Diagnostics access ended or couldn’t be verified. Reload to check your access.</p>
  return <>
    <p className="service-note">Read-only access until <ForumTime value={new Date(until).toISOString()}/>. Keep reports and names private.</p>
    <OctatrackDiagnosticsAdmin/>
  </>
}
