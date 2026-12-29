import { useEffect, useState } from 'react'
import { api, post } from './api'
import { ForumTime } from './ForumTime'
import { profileHref } from '../routing'

const path = '/admin/diagnostics-access'
type Member = { id: string; username: string; displayName: string; accessUntil: number | null }
type Grant = Member & { accessUntil: number }

function Identity({ member }: { member: Member }) {
  return <strong>{member.displayName} · <a href={profileHref(member.username)}>@{member.username}</a></strong>
}

export function DiagnosticsAccessAdmin() {
  const [grants, setGrants] = useState<Grant[]>()
  const [name, setName] = useState(''), [member, setMember] = useState<Member>()
  const [days, setDays] = useState(7), [busy, setBusy] = useState(false)
  const [error, setError] = useState(''), [note, setNote] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let cancelled = false
    void api<Grant[]>(path).then(rows => { if (!cancelled) setGrants(rows) })
      .catch(error => { if (!cancelled) setError(error.message) })
    return () => { cancelled = true }
  }, [revision])

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNote('')
    try { await action() }
    catch (error) { setError(error instanceof Error ? error.message : 'Unable to update access.') }
    finally { setBusy(false) }
  }
  async function find() {
    const found = await api<Member>(path + '?username=' + encodeURIComponent(name.trim()))
    if (found.accessUntil && found.accessUntil > Date.now()) {
      setNote('@' + found.username + ' already has access.')
      setRevision(value => value + 1)
    } else setMember(found)
  }
  async function grant(target: Member) {
    const { accessUntil } = await post<{ accessUntil: number }>(path, { userId: target.id, username: target.username, days }, 'PUT')
    setGrants(rows => [...(rows ?? []).filter(row => row.id !== target.id), { ...target, accessUntil }])
    setName(''); setMember(undefined); setDays(7)
    setNote('@' + target.username + ' can now open Your account → Diagnostics.')
  }
  async function revoke(target: Grant) {
    await post(path, { userId: target.id, accessUntil: target.accessUntil }, 'DELETE')
    setGrants(rows => rows?.filter(row => row.id !== target.id))
    setNote('Revoked diagnostics access for @' + target.username + '.')
  }

  return <section className="configuration-section" aria-labelledby="diagnostics-access-heading">
    <div className="section-title"><h2 id="diagnostics-access-heading">Diagnostics access</h2>
      <button type="button" className="text-button" disabled={busy} onClick={() => {
        setMember(undefined); setError(''); setNote(''); setGrants(undefined); setRevision(value => value + 1)
      }}>Refresh</button>
    </div>
    <p className="service-note">Appoint a trusted member to help administer diagnostics. They can read all shared reports, including usernames and device logs. They get no other admin permissions.</p>
    {!grants && !error && <p role="status">Loading access…</p>}
    {grants?.map(target => <article key={target.id} className="inbox-issue section-title">
      <div className="admin-record-name"><Identity member={target}/><small>Expires <ForumTime value={new Date(target.accessUntil).toISOString()}/></small></div>
      <button type="button" className="button button-quiet" disabled={busy} aria-label={'Revoke access for @' + target.username}
        onClick={() => void run(() => revoke(target))}>Revoke access</button>
    </article>)}
    {grants && (member ? <div className="inbox-issue">
      <div className="section-title"><Identity member={member}/>
        <button type="button" className="text-button" disabled={busy} onClick={() => { setMember(undefined); setError('') }}>Change member</button>
      </div>
      <div className="community-form diagnostics-access-form">
        <label>Duration<select value={days} disabled={busy} onChange={event => setDays(Number(event.target.value))}>
          {[7, 30, 90].map(value => <option key={value} value={value}>{value} days</option>)}
        </select></label>
        <button type="button" className="button button-primary" disabled={busy}
          onClick={() => void run(() => grant(member))}>Grant diagnostics access</button>
      </div>
    </div> : <form className="community-form diagnostics-access-form" onSubmit={event => { event.preventDefault(); void run(find) }}>
      <label>Modwerk username<input value={name} onChange={event => setName(event.target.value)} disabled={busy}
        required maxLength={25} placeholder="@username" autoComplete="off" autoCapitalize="none" spellCheck={false}/></label>
      <button type="submit" className="button button-quiet" disabled={busy || !name.trim()}>Find member</button>
    </form>)}
    {note && <p className="success-note" role="status">{note}</p>}
    {error && <p className="file-error" role="alert">{error}</p>}
  </section>
}
