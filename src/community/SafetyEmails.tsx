import { useState, type FormEvent } from 'react'
import { BackLink } from '../components/BackLink'
import { post } from './api'
import { communityModule } from './modules'

/** The build screens' optional box: an email when a module in this set gets a safety fix, no account needed
 * (server/safety-emails.ts). `moduleIds` are community IDs; modules outside the catalog are left out. */
export function SafetyEmails({ moduleIds }: { moduleIds: readonly string[] }) {
  const [wanted, setWanted] = useState(false), [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle'), [error, setError] = useState('')
  const ids = [...new Set(moduleIds)].filter(id => communityModule(id))
  if (!ids.length) return null
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setState('busy'); setError('')
    try { await post('/safety-emails', { email: new FormData(event.currentTarget).get('email'), moduleIds: ids }); setState('sent') }
    catch (error) { setError(error instanceof Error ? error.message : 'The email could not be sent.'); setState('idle') }
  }
  return <section className="safety-emails" aria-label="Safety-fix emails">
    <label className="risk-check"><input type="checkbox" checked={wanted} onChange={event => setWanted(event.target.checked)} /><span>Email me if a module in this set gets a safety fix</span></label>
    {wanted && <>
      {state === 'sent' ? <p className="success-note" role="status">Check your inbox and confirm the address. Until you do, nothing is kept.</p>
        : <form onSubmit={event => void submit(event)}>
          <input type="email" name="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" aria-label="Email address" />
          <button type="submit" className="button button-quiet" disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send confirmation'}</button>
        </form>}
      <p className="safety-emails-hint">Only when a fix repairs a crash, a freeze or lost project data. No account, no news, and every email has a one-click unsubscribe. <a href="#privacy">Privacy</a></p>
    </>}
    {error && <p className="file-error" role="alert">{error}</p>}
  </section>
}

/** The pages behind the mails' links: confirm the address, or delete it with everything kept for it. */
export function SafetyEmailsPage({ token, stop }: { token: string; stop?: boolean }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle'), [error, setError] = useState(''), [modules, setModules] = useState(0)
  async function act() {
    setState('busy'); setError('')
    try {
      if (stop) await post('/safety-emails/unsubscribe', { token })
      else setModules((await post<{ modules: number }>('/safety-emails/confirm', { token })).modules)
      setState('done')
    } catch (error) { setError(error instanceof Error ? error.message : 'That didn’t work. Please try again.'); setState('idle') }
  }
  return <div className="community-page account-page"><BackLink href="#library">Module library</BackLink><div className="page-heading"><div><p className="page-kicker">MODWERK / EMAIL</p><h1>Safety-fix emails</h1><p>An email when a module in your set gets a fix for a crash, a freeze or lost project data. Nothing else.</p></div></div>
    <section className="configuration-section">{state === 'done'
      ? <p className="success-note" role="status">{stop ? 'Your address is deleted. You won’t get these emails any more.' : `Confirmed. We’ll email you if any of ${modules === 1 ? 'this module' : `these ${modules} modules`} gets a safety fix.`}</p>
      : <><p>{stop ? 'Confirm to stop these emails. This deletes your address and the list of modules.' : 'Confirm that we may email this address about safety fixes for the modules in your set.'}</p>
        <button type="button" className="button button-primary" disabled={state === 'busy'} onClick={() => void act()}>{state === 'busy' ? 'Please wait…' : stop ? 'Stop these emails' : 'Confirm'}</button></>}
      {error && <p className="file-error" role="alert">{error}</p>}</section>
  </div>
}
