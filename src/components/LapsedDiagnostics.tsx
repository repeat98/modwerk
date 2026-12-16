import { useEffect, useState, useSyncExternalStore } from 'react'
import { DiagnosticsInvitation } from './DiagnosticsInvitation'
import { useCommunity } from '../community/context'
import { diagnosticPreference, subscribeDiagnosticPreference } from '../community/octatrack-diagnostics'
import { browserRequestsPrivacy } from '../community/usage'
import { diagnosticsLapsed, invitationAnswered, rememberInvitationAnswer } from '../community/diagnostics-sharing'
import { mayAsk } from '../community/diagnostics-reask'
import type { OctatrackLink } from '../engine/elekloader/octatrack-link'

/** Beta testers only (App.tsx): a tester without a live diagnostics choice is offered sharing once, on any page but the
 * FAQ, the account and the legal pages, as the ordinary invitation. A Not now to it, or to the invitation anywhere else, is
 * remembered in this browser (invitationAnswered). The offer waits, as the welcome and the re-ask do, while another dialog
 * is open or something runs on the unit (`link`): a lapsed consent and a due base update come on the same visit. Nothing on
 * the site depends on the answer. */
export function LapsedDiagnosticsGate({ enabled, link = null }: { enabled: boolean; link?: OctatrackLink | null }) {
  const { session } = useCommunity(), memberId = session.user!.id
  const preference = useSyncExternalStore(subscribeDiagnosticPreference, diagnosticPreference, diagnosticPreference)
  const [open, setOpen] = useState(false)
  // Not now ends the offer for this visit, so it never comes back every second.
  const [declined, setDeclined] = useState(false)
  const lapsed = !declined && diagnosticsLapsed(preference, memberId, browserRequestsPrivacy()) && !invitationAnswered(memberId)
  useEffect(() => {
    if (!enabled || open || !lapsed) return
    const show = () => { if (mayAsk(link?.getState())) setOpen(true) }
    show()
    const timer = window.setInterval(show, 1000)
    return () => window.clearInterval(timer)
  }, [enabled, open, lapsed, link])
  return open ? <DiagnosticsInvitation onClose={shared => { if (!shared) rememberInvitationAnswer(memberId); setDeclined(true); setOpen(false) }} /> : null
}
