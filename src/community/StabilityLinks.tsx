// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { api, post } from './api'
import { stabilityViewHref } from '../routing'
import {
  STABILITY_SHARE_DAYS, STABILITY_SHARE_DEFAULT_DAYS, STABILITY_SHARE_LABEL_MAX,
  type StabilityShare, type StabilityShareCreated, type StabilityShareDays,
} from './stability-contract'


const LOCALE = 'en-US'
const date = (iso: string) => new Date(iso).toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
const moment = (iso: string) => new Date(iso).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }) + ' UTC'
const STATUS = { active: 'Active', expired: 'Expired', revoked: 'Withdrawn' } as const
const errorText = (error: unknown) => error instanceof Error ? error.message : 'The request could not be completed.'

/** Share in the admin Stability view: private read-only links for people without an account, such as an instrument's
 * maker or device maintainers (POST/GET /api/admin/stability/shares). A new link is shown once, then only its label. */
export function StabilityLinks() {
  const [open, setOpen] = useState(false)
  const panel = useId()
  return <div className="stability-links">
    <div className="stability-links-bar">
      <button type="button" className="button button-quiet" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}>{open ? 'Close sharing' : 'Share'}</button>
    </div>
    {open && <section id={panel} className="configuration-section stability-links-panel" aria-labelledby={panel + '-title'}><SharePanel titleId={panel + '-title'} /></section>}
  </div>
}

function SharePanel({ titleId }: { titleId: string }) {
  const [label, setLabel] = useState(''), [days, setDays] = useState<StabilityShareDays>(STABILITY_SHARE_DEFAULT_DAYS)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [created, setCreated] = useState<{ label: string; url: string } | null>(null), [copied, setCopied] = useState('')
  const [shares, setShares] = useState<StabilityShare[] | null>(null), [listError, setListError] = useState('')
  const link = useRef<HTMLInputElement>(null)
  const load = () => api<{ shares: StabilityShare[] }>('/admin/stability/shares').then(answer => { setShares(answer.shares); setListError('') }, reason => setListError(errorText(reason)))
  useEffect(() => { void load() }, [])

  async function create(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError(''); setCopied('')
    try {
      const made = await post<StabilityShareCreated>('/admin/stability/shares', { label: label.trim(), days })
      setCreated({ label: made.label, url: stabilityViewHref(made.token) }); setLabel('')
      await load()
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }
  async function copy() {
    if (!created) return
    try { await navigator.clipboard.writeText(created.url); setCopied('Link copied.') }
    catch { link.current?.focus(); link.current?.select(); setCopied('The link is selected: copy it with Ctrl+C (⌘C on a Mac).') }
  }
  async function revoke(share: StabilityShare) {
    if (!window.confirm(`Withdraw the link for “${share.label}”? It stops working at once and can’t be turned back on.`)) return
    setBusy(true); setListError('')
    try { await post('/admin/stability/shares/' + share.id + '/revoke', {}); await load() }
    catch (reason) { setListError(errorText(reason)) } finally { setBusy(false) }
  }

  return <>
    <h2 id={titleId}>Share this view</h2>
    <p className="service-note">A private link opens this view read-only, without an account: the same anonymous figures, the machine tabs and charts, and nothing else of the admin workspace. Send it to the people it is for, such as an instrument’s maker or a device maintainer. Anyone holding the link can open it until it expires or you withdraw it.</p>
    {created ? <div className="stability-links-created" role="status">
      <p><strong>Link for {created.label}</strong> · shown only now. Copy it before you close this; afterwards only its name is listed.</p>
      <div className="stability-links-copy">
        <input ref={link} readOnly value={created.url} aria-label={'Link for ' + created.label} onFocus={event => event.currentTarget.select()} />
        <button type="button" className="button button-primary" onClick={() => void copy()}>Copy</button>
        <button type="button" className="button button-quiet" onClick={() => { setCreated(null); setCopied('') }}>Done</button>
      </div>
      {copied && <p className="stability-links-copied">{copied}</p>}
    </div> : <form className="community-form stability-links-form" onSubmit={event => void create(event)}>
      <label>Who it is for<input value={label} maxLength={STABILITY_SHARE_LABEL_MAX} required onChange={event => setLabel(event.target.value)} placeholder="Elektron, product team" /></label>
      <label>Expires after<select value={days} onChange={event => setDays(Number(event.target.value) as StabilityShareDays)}>
        {STABILITY_SHARE_DAYS.map(value => <option key={value} value={value}>{value} days</option>)}</select></label>
      <div className="stability-links-actions"><button type="submit" className="button button-primary" disabled={busy || !label.trim()}>{busy ? 'Working…' : 'Create link'}</button></div>
    </form>}
    {error && <p className="file-error" role="alert">{error}</p>}

    <h3 className="stability-links-heading">Shared links</h3>
    {listError && <p className="file-error" role="alert">{listError}</p>}
    {shares === null ? !listError && <p role="status">Loading the links…</p>
      : !shares.length ? <p className="stability-empty">No links yet.</p>
      : <div className="stability-table is-open"><table>
        <caption className="sr-only">Shared links</caption>
        <thead><tr><th scope="col">For</th><th scope="col">Created</th><th scope="col">Expires</th><th scope="col">Last opened</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
        <tbody>{shares.map(share => <tr key={share.id} data-status={share.status}>
          <th scope="row">{share.label}</th><td>{date(share.createdAt)}</td><td>{date(share.expiresAt)}</td>
          <td>{share.lastViewedAt ? moment(share.lastViewedAt) : 'never'}</td>
          <td><span className="pill">{STATUS[share.status]}{share.revokedAt ? ' ' + date(share.revokedAt) : ''}</span></td>
          <td>{share.status === 'active' && <button type="button" className="text-button" disabled={busy} aria-label={'Withdraw the link for ' + share.label} onClick={() => void revoke(share)}>Withdraw</button>}</td>
        </tr>)}</tbody>
      </table></div>}
    <p className="stability-chart-note">Last opened is updated at most once an hour. Links are deleted 30 days after they expire or are withdrawn.</p>
  </>
}
