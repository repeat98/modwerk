import { useEffect, useState } from 'react'
import type { DiagnosticReading } from '../community/octatrack-diagnostics-contract'
import { CARD_SET } from '../engine/elekloader/card-write'
import type { OctatrackLink, UnitHealth } from '../engine/elekloader/octatrack-link'
import { PARTLY_RESTORED } from '../engine/elekloader/restore-outcomes'
import type { RestoreReport } from '../engine/elekloader/upload-usb'
import { useOctatrackLink } from './useOctatrackLink'

/** The base's self-test record (read-only, never uploaded), read once for each running set while the Octatrack page
 * is open and while startup or a card write is pending. Undefined while unknown, null from a base without one. */
export function useOctatrackHealth(link: OctatrackLink | null) {
  const state = useOctatrackLink(link)
  const key = state.status === 'ready' && state.identity?.canSubmit ? state.identity.base + '|' + (state.active ?? '') : ''
  const [health, setHealth] = useState<{ key: string; link: OctatrackLink; value: UnitHealth | null }>()
  // A reconnect can have the same base and set even when this start skipped the saved modules.
  if (!key && health) setHealth(undefined)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!link || !key) return
    let live = true, again: ReturnType<typeof setTimeout> | undefined
    const controller = new AbortController()
    // Another tab or a load holding the unit skips this round; ask again shortly.
    link.health(controller.signal, undefined, true).then(value => {
      if (!live) return
      setHealth({ key, link, value: value ?? null })
      // A failed card write retries on the unit even when the separate live flags did not answer (#2255).
      if (value?.saved === 0 || value?.saved === CARD_SET.saveFailed || value?.card === 'pending' || value?.card === 'failed')
        again = setTimeout(() => setAttempt(n => n + 1), 2000)
    },
      error => { if (live && (error as { retry?: boolean })?.retry) again = setTimeout(() => setAttempt(n => n + 1), 2000) })
    return () => { live = false; controller.abort(); clearTimeout(again) }
  }, [link, key, attempt])
  return health?.key === key && health.link === link ? health.value : undefined
}

/** After a start that loaded only part of the card's set: what its restore did with each module (request 43), read once
 * for that reading. Undefined otherwise, and from a base before the request or when the read fails, so the page keeps
 * its plain "not all loaded" line. */
export function useRestoreOutcomes(link: OctatrackLink | null, health: DiagnosticReading | null | undefined) {
  const key = health && (PARTLY_RESTORED as readonly number[]).includes(health.saved) ? health : undefined
  const [report, setReport] = useState<{ key: DiagnosticReading; value: RestoreReport | undefined }>()
  useEffect(() => {
    if (!link || !key) return
    let live = true
    const controller = new AbortController()
    Promise.resolve().then(() => link.restoreOutcomes(controller.signal)).then(value => { if (live) setReport({ key, value }) }, () => { if (live) setReport({ key, value: undefined }) })
    return () => { live = false; controller.abort() }
  }, [link, key])
  return report && report.key === key ? report.value : undefined
}
