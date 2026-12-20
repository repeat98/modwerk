import { useEffect, useState } from 'react'
import { api, post } from './api'
import { EMAIL_FREQUENCY_CHOICES, type EmailFrequencySurveyResults } from './notification-contract'

const endpoint = '/admin/email-frequency-survey'

export function EmailFrequencySurveyAdmin() {
  const [results, setResults] = useState<EmailFrequencySurveyResults | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  function load(request: Promise<EmailFrequencySurveyResults>, signal?: AbortSignal) {
    void request.then(next => {
      if (!signal?.aborted) setResults(next)
    }).catch(error => {
      if (!signal?.aborted) setError(error instanceof Error ? error.message : 'The survey could not be loaded.')
    }).finally(() => { if (!signal?.aborted) setBusy(false) })
  }

  useEffect(() => {
    const controller = new AbortController()
    load(api<EmailFrequencySurveyResults>(endpoint, { signal: controller.signal }), controller.signal)
    return () => controller.abort()
  }, [])

  function update(open?: boolean) {
    setBusy(true)
    setError('')
    load(open === undefined ? api<EmailFrequencySurveyResults>(endpoint) : post<EmailFrequencySurveyResults>(endpoint, { open }, 'PATCH'))
  }

  return <section className="configuration-section email-frequency-survey-admin">
    <h2>Email frequency survey</h2>
    <p className="service-note">When open, the survey appears in the floating news widget for signed-in members who haven’t answered or dismissed it.</p>
    {results && <>
      <p className="service-note" role="status">{results.open ? 'Voting is open.' : 'Voting is closed.'}</p>
      <dl className="announcement-card-counts" aria-label="Votes by answer">
        {EMAIL_FREQUENCY_CHOICES.map(({ label, value }) => <div key={value}><dt>{label}</dt><dd>{results.counts[value]}</dd></div>)}
      </dl>
    </>}
    {error && <p className="file-error" role="alert">{error}</p>}
    <div className="announcement-actions">
      {results && <button type="button" className="button button-quiet" disabled={busy} onClick={() => update(!results.open)}>{results.open ? 'Close survey' : 'Open survey'}</button>}
      <button type="button" className="button button-quiet" disabled={busy} onClick={() => update()}>{busy ? 'Loading…' : 'Refresh totals'}</button>
    </div>
  </section>
}
