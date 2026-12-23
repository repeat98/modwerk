import { useEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'
import { LinkHero } from './LinkHero'
import { api } from '../community/api'
import { acceptBetaInvitation } from '../community/beta-join'
import { useCommunity } from '../community/context'
import { accountHref } from '../community/member-access'
import { BETA_RISKS_VERSION, BETA_TESTER_LIMIT, betaInvitationRoute } from '../config/beta-invitation'
import { BETA_NEEDS, FLASHING_RISKS, INDEPENDENCE_NOTICE } from '../firmware-notices'

// shortcut: one key per public round, so "Not now" lasts for this round only; a later round needs a new key.
const KEY = 'modwerk.beta-join:2026-10-24'
const ROUTE = betaInvitationRoute('public')
// What a tester signs up for now that loading over USB is for everyone (OCTATRACK_BASE_RELEASED): new modules first and
// the beta-only pages. Diagnostics are then offered once (LapsedDiagnostics.tsx), never required.
const ASKS: [IconName, string, string][] = [
  ['wave', 'Try new modules first', 'Beta modules and the Digitakt II page go to testers before everyone else, over USB like any other module.'],
  ['message', 'Report bugs on Discord', 'In #beta-testers, under the same name as here.'],
  ['shield', 'Share diagnostics if you like', 'They show where a build or sync went wrong. It’s optional; you’re asked after joining.'],
  ['warn', 'Have a way back', 'To restore the original OS if USB stops working: a MIDI interface with DIN ports, the only way back for an Octatrack or a Digitakt II that doesn’t start. An Octatrack that still starts can also take it from the card with a CompactFlash card reader.'],
]

function betaJoinDismissed() {
  try { return localStorage.getItem(KEY) === 'dismissed' } catch { return false }
}

/** Members and visitors without beta access, on a computer (App.tsx), while an administrator keeps the public round open
 * and places are left. It waits until the tab is visible and no other dialog is open. Once someone joins, the session
 * gives them beta access and App drops this prompt. Its drawing shows the machine of the page it opens on (`machine`):
 * the Digitakt II there, the Octatrack everywhere else. */
export function BetaJoinPrompt({ machine = 'octatrack' }: { machine?: 'octatrack' | 'digitakt-ii' }) {
  const { session, refresh } = useCommunity()
  const dialog = useRef<HTMLDialogElement>(null)
  // The pool's size as the Worker gives it. The risks shown here are always the current text, so that is the version sent.
  const [unavailable, setUnavailable] = useState('')
  const [limit, setLimit] = useState(BETA_TESTER_LIMIT)
  const [places, setPlaces] = useState(0), [open, setOpen] = useState(false), [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const user = session.user, verified = !!(user?.verified && user.username), usb = typeof navigator !== 'undefined' && 'usb' in navigator
  useEffect(() => {
    if (betaJoinDismissed()) return
    const controller = new AbortController()
    void api<{ placesLeft: number; limit?: number }>('/auth/beta-join', { signal: controller.signal }).then(async ({ placesLeft, limit = BETA_TESTER_LIMIT }) => {
      if (placesLeft && verified) {
        const invitation = await api<{ status: string; risksVersion?: string }>('/auth/beta-invitations/public', { signal: controller.signal })
        // A member whose earlier invitation was used or revoked can't join this way, so they aren't asked.
        if (invitation.status !== 'pending') placesLeft = 0
      }
      if (!controller.signal.aborted) { setPlaces(placesLeft); setLimit(limit) }
    }).catch(() => {})
    return () => controller.abort()
  }, [verified, user?.id])
  useEffect(() => {
    if (!places || open) return
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) setOpen(true) }, 1500)
    return () => window.clearInterval(timer)
  }, [places, open])
  useEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    element.showModal(); element.querySelector('h2')?.focus()
    return () => element.close()
  }, [open])
  function later() {
    try { localStorage.setItem(KEY, 'dismissed') } catch { /* Closed for this visit when storage is blocked. */ }
    setOpen(false); setPlaces(0)
  }
  async function join() {
    if (!accepted || busy) return
    setBusy(true); setError('')
    try {
      const result = await acceptBetaInvitation('public', BETA_RISKS_VERSION)
      if (result.status === 'active') await refresh()
      else if (result.status === 'full') setUnavailable('All ' + (result.limit ?? limit) + ' beta places are taken.')
      else setUnavailable('The risk reminder has changed. Reload this page before joining.')
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Couldn’t join the beta. Please try again.') }
    finally { setBusy(false) }
  }
  if (!open) return null
  return <dialog ref={dialog} className="base-install-dialog beta-join is-intro" aria-labelledby="beta-join-title" aria-describedby="beta-join-intro" onCancel={event => { event.preventDefault(); later() }}>
    <button type="button" className="icon-button base-install-close" aria-label="Close" onClick={later}><Icon name="close" size={18} /></button>
    <LinkHero machine={machine} />
    {unavailable ? <>
      <h2 id="beta-join-title" className="link-title" tabIndex={-1}>Modwerk beta</h2>
      <p id="beta-join-intro" role="status">{unavailable}</p>
      <button type="button" className="button button-quiet" onClick={later}>Close</button>
    </> : <>
      <h2 id="beta-join-title" className="link-title" tabIndex={-1}>The beta is open for new testers</h2>
      <p id="beta-join-intro" className="base-install-intro">Beta testers try new modules before everyone else and tell us what breaks. It’s open to new testers for a short time, while places last.</p>
      {/* Without WebUSB this is all that matters here: said before the cards, not under them. */}
      {!usb && <p className="file-error" role="alert">Beta modules load over USB, which this browser can’t do. Open Modwerk in Chrome or Edge on a computer to join.</p>}
      <ul className="link-promises">{ASKS.map(([icon, lead, rest]) => <li key={lead}><span className="link-feature-icon" aria-hidden="true"><Icon name={icon} size={18} /></span><span><strong>{lead}</strong><span className="link-feature-rest"> {rest}</span></span></li>)}</ul>
      <p className="link-needs">{BETA_NEEDS}</p>
      {!usb ? null
        : !user ? <p className="base-install-note">Sign in or create an account to join.</p>
        : !verified ? <p className="base-install-note">Verify your email and choose a username in your account first.</p>
        : <>
          <p className="link-needs">Beta features are experimental: expect bugs. {FLASHING_RISKS} Back up your projects and samples first (on a Digitakt II with Elektron Transfer). {INDEPENDENCE_NOTICE}</p>
          <label className="risk-accept"><input type="checkbox" checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)} /><span>I’ll try beta modules and report bugs in #beta-testers. I understand the risks.</span></label>
        </>}
    {error && <p className="file-error" role="alert">{error}</p>}
    <footer className="base-install-footer">
      <p className="link-hint">{places} of {limit} places left</p>
      <div className="base-install-actions">
        <button type="button" className="button button-quiet" onClick={later}>Not now</button>
        {usb && (!user ? <>
          <a className="button button-quiet" href={accountHref('login', ROUTE)}>Sign in</a>
          {session.registrationAvailable && <a className="button button-primary" href={accountHref('register', ROUTE)}>Create account</a>}
        </> : !verified ? <a className="button button-primary" href="#account">Open account</a>
          : <button type="button" className="button button-primary" disabled={!accepted || busy} onClick={() => void join()}>{busy ? 'Joining…' : 'Join the beta'}</button>)}
      </div>
    </footer>
    </>}
  </dialog>
}
