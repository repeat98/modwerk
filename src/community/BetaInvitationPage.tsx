import { useEffect, useState } from 'react'
import { DeviceImage } from '../devices/DeviceImage'
import { DEVICES_BY_ID } from '../devices/registry'
import { Icon } from '../components/Icon'
import { BASE_RECOVERY_NOTICE, BETA_NEEDS, BETA_REPORTING_NOTICE, DT2_RECOVERY_NOTICE, FLASHING_RISKS, INDEPENDENCE_NOTICE } from '../firmware-notices'
import { BETA_TESTER_LIMIT, betaInvitationRoute, betaRisksAccepted } from '../config/beta-invitation'
import { DEVELOPMENT_DISCORD_URL } from '../config/development-discord'
import { api, post } from './api'
import { acceptBetaInvitation, type BetaInvitation as Invitation } from './beta-join'
import { useCommunity } from './context'
import { accountHref } from './member-access'

export function BetaInvitationPage({ campaign }: { campaign: string }) {
  const { session, loading, refresh } = useCommunity()
  const [invitation, setInvitation] = useState<Invitation | null>(null), [error, setError] = useState(''), [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false)
  const verified = !!(session.user?.verified && session.user.username)
  const valid = /^(public|[a-f0-9]{32})$/.test(campaign)
  useEffect(() => {
    if (!valid || !verified) return
    const controller = new AbortController()
    void api<Invitation>('/auth/beta-invitations/' + campaign, { signal: controller.signal }).then(value => { if (!controller.signal.aborted) setInvitation(value) }).catch(failure => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [campaign, valid, verified, session.user?.id])
  async function join() {
    if (!accepted || busy || !invitation || invitation.status !== 'pending') return
    setBusy(true); setError('')
    try {
      const result = await acceptBetaInvitation(campaign, invitation.risksVersion)
      setInvitation(result)
      if (result.status === 'active') await refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Beta access could not be granted. Please try again.')
    } finally { setBusy(false) }
  }
  const active = invitation?.status === 'active'
  const limit = invitation ? invitation.limit : BETA_TESTER_LIMIT
  const remaining = limit !== null && invitation ? Math.max(0, limit - invitation.testers) : null
  const discordInvitation = <div className="beta-invitation-discord">
    <Icon name="message" size={20} />
    <div><h2>Feedback and bugs</h2><p>{BETA_REPORTING_NOTICE}</p></div>
    <a className="text-button" href={DEVELOPMENT_DISCORD_URL} target="_blank" rel="noreferrer" onClick={() => {
      if (active) void post('/auth/beta-discord-invite', {}).catch(() => {})
    }}>Join our development Discord <Icon name="external" size={14} /><span className="sr-only"> (opens in a new tab)</span></a>
  </div>
  const machines = [
    { id: 'digitakt-ii', name: 'Digitakt II', version: 'OS 1.17', recovery: DT2_RECOVERY_NOTICE },
    { id: 'octatrack', name: 'Octatrack', version: 'MKI / MKII', recovery: BASE_RECOVERY_NOTICE },
  ]
  return <section className="beta-invitation-page">
    <header className="beta-invitation-header">
      <h1>{active ? 'You have beta access' : 'Join the Modwerk beta'}</h1>
      {active ? <p role="status">Your account can now use beta features. Choose your instrument to get started.</p>
        : <p>Try new modules on your own gear and tell us what breaks.</p>}
      {!active && limit !== null && valid && <div className="beta-invitation-capacity">
        {remaining !== null && <strong>{remaining === 0 ? 'Full' : remaining === 1 ? '1 place left' : `${remaining} places left`}</strong>}
        <span>The shared beta is limited to {limit} people. First come, first served.</span>
      </div>}
      {!loading && valid && !session.user && <div className="beta-invitation-actions">
        <a className="button button-primary" href={accountHref('login', betaInvitationRoute(campaign))}>Sign in to continue <Icon name="arrow" size={16} /></a>
        <a className="button button-quiet" href={accountHref('register', betaInvitationRoute(campaign))}>Create account</a>
      </div>}
    </header>
    {active && discordInvitation}
    {!active && <div className="beta-invitation-needs"><h2>What you’ll need</h2><p>{BETA_NEEDS}</p></div>}
    <div className="beta-invitation-machines">
      {machines.map(machine => <section key={machine.id}>
        <div className="beta-invitation-instrument">
          <DeviceImage device={DEVICES_BY_ID[machine.id]} eager />
          <div><h2>{machine.name}</h2><span>{machine.version}</span></div>
        </div>
        {active ? <a className="button button-primary" href={`#${machine.id}/setup`}>Set up your {machine.name}</a> : <p>{machine.recovery}</p>}
      </section>)}
    </div>
    {!active && <>
      <div className="beta-invitation-risks">
        <Icon name="warn" size={20} />
        <div><h2>Before you join</h2>
          <p>Beta features are experimental. Back up your projects and samples before trying custom firmware.</p>
          <p>{FLASHING_RISKS}</p>
          <p>{INDEPENDENCE_NOTICE}</p>
        </div>
      </div>
      {valid && discordInvitation}
      <div className="beta-invitation-footer">
        {loading ? <p role="status">Checking your account…</p>
          : !valid ? <p className="file-error" role="alert">This beta invitation is unavailable.</p>
          : !session.user ? null
          : !verified ? <p>Verify your email and complete your profile in <a className="text-button" href="#account">Account</a> before joining.</p>
          : invitation?.status === 'full' ? <p role="status">All {invitation.limit ?? BETA_TESTER_LIMIT} beta places are taken. You can still use the public features.</p>
          : invitation?.status === 'pending' && betaRisksAccepted(invitation.risksVersion) ? <form onSubmit={event => { event.preventDefault(); void join() }}>
            <label className="beta-invitation-accept"><input type="checkbox" required checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)} /><span>I understand these risks and want to join the experimental beta.</span></label>
            <button type="submit" className="button button-primary" disabled={!accepted || busy}>{busy ? 'Joining…' : 'Accept risks and join beta'}</button>
          </form>
          : invitation?.status === 'pending' ? <p className="file-error" role="alert">The risk reminder has changed. Reload this page before joining.</p>
          : !error && <p role="status">Checking your invitation…</p>}
        <p>Sharing diagnostics is optional. Joining doesn’t change your email preferences.</p>
      </div>
    </>}
    {error && <p className="file-error" role="alert">{error}</p>}
  </section>
}
