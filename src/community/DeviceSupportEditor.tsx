// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { api, post } from './api'
import { apiUrl } from '../hosting'
import { koFiUrl } from './creator-support'
import { deviceNames, SUPPORT_CURRENCIES, type DeviceSupportSettings } from './device-support'

/** Creator settings for a device maintainer: their Ko-fi link, monthly goal and Ko-fi webhook on the support page. */
export function DeviceSupportEditor({ login }: { login: string }) {
  const [settings, setSettings] = useState<DeviceSupportSettings | null>(null)
  const [link, setLink] = useState(''), [goal, setGoal] = useState(''), [currency, setCurrency] = useState('EUR'), [token, setToken] = useState(''), [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  function load(result: DeviceSupportSettings) { setSettings(result); setLink(result.koFiUrl); setGoal(result.goal === null ? '' : String(result.goal)); setCurrency(result.currency); setToken(''); setConsent(false) }
  useEffect(() => {
    let cancelled = false
    // Answers 401 for an account no device names: the section then stays hidden.
    void api<DeviceSupportSettings>('/developer/device-support').then(result => { if (!cancelled) load(result) }).catch(() => { if (!cancelled) setSettings(null) })
    return () => { cancelled = true }
  }, [login])
  if (!settings) return null
  const devices = deviceNames(settings.devices).join(', ')
  if (settings.owner) return <section className="configuration-section"><h2>Device support</h2><p>You maintain {devices}. Your card on the <a href="#support">support page</a> uses the site’s Ko-fi, its webhook and the running costs in <code>src/config/support.ts</code>.</p></section>
  async function save(extra: Record<string, unknown> = {}) {
    setBusy(true); setError(''); setNotice('')
    try {
      const body: Record<string, unknown> = { koFiUrl: koFiUrl(link), goal: goal.trim() ? Number(goal) : null, currency, ...extra }
      if (token.trim() && !('disconnect' in extra)) Object.assign(body, { token: token.trim(), consent })
      load(await post<DeviceSupportSettings>('/developer/device-support', body, 'PATCH'))
      setNotice('disconnect' in extra ? 'Ko-fi webhook disconnected.' : 'Device support saved.')
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to save device support.') }
    finally { setBusy(false) }
  }
  return <section className="configuration-section device-support-editor" aria-labelledby="device-support-title">
    <h2 id="device-support-title">Device support</h2>
    <p>You maintain {devices}. Your card on the <a href="#support">support page</a> links your Ko-fi and shows a bar for this month’s tips against your goal.</p>
    <form className="community-form" onSubmit={event => { event.preventDefault(); void save() }}>
      <label htmlFor="device-support-link">Your Ko-fi page<input id="device-support-link" type="url" inputMode="url" placeholder="https://ko-fi.com/yourname" value={link} maxLength={1000} disabled={busy} onChange={event => setLink(event.target.value)}/></label>
      <div className="device-support-goal">
        <label htmlFor="device-support-goal">Monthly goal<input id="device-support-goal" type="number" inputMode="numeric" min={1} max={100000} step={1} placeholder="50" value={goal} disabled={busy} onChange={event => setGoal(event.target.value)}/></label>
        <label htmlFor="device-support-currency">Currency<select id="device-support-currency" value={currency} disabled={busy} onChange={event => setCurrency(event.target.value)}>{SUPPORT_CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}</select></label>
      </div>
      <fieldset className="device-support-webhook">
        <legend>Ko-fi webhook {settings.connected ? <span className="pill">Connected</span> : <span className="pill">Not connected</span>}</legend>
        <p className="service-note">The bar counts the tips Ko-fi reports. On <a href="https://ko-fi.com/manage/webhooks" target="_blank" rel="noreferrer">Ko-fi’s webhooks page ↗</a>, set the webhook URL to <code>{new URL(apiUrl('/kofi/webhook'), window.location.href).href}</code>, then paste the verification token shown there. Modwerk keeps the amount, currency and month of each tip, and only tips in your goal’s currency count toward your bar. A supporter who leaves their tip public on Ko-fi also appears by their Ko-fi name on the support page’s supporters wall, without any amount or ranking.</p>
        <label htmlFor="device-support-token">{settings.connected ? 'New verification token' : 'Verification token'}<input id="device-support-token" type="password" autoComplete="off" spellCheck={false} value={token} maxLength={128} disabled={busy} onChange={event => setToken(event.target.value)}/></label>
        {token.trim() && <label className="device-support-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)}/><span>Show this month’s total of my tips and my goal publicly on the support page.</span></label>}
      </fieldset>
      <div className="forum-actions"><button className="button button-quiet" disabled={busy || (!!token.trim() && !consent)} type="submit">{busy ? 'Saving…' : 'Save device support'}</button>{settings.connected && <button className="text-button" type="button" disabled={busy} onClick={() => void save({ disconnect: true })}>Disconnect webhook</button>}</div>
      {error && <p className="file-error" role="alert">{error}</p>}{notice && <p className="success-note" role="status">{notice}</p>}
    </form>
  </section>
}
