import { useId, useState } from 'react'
import { Icon } from '../components/Icon'
import { scopedApi } from './api'
import { EMAIL_FREQUENCY_CHOICES, type EmailFrequencyResponse } from './notification-contract'

export type EmailFrequencySurveyCardState = 'open' | 'answered' | 'closed'

export function EmailFrequencySurveyCard({ state, onChange }: { state: EmailFrequencySurveyCardState; onChange: (state: EmailFrequencySurveyCardState | null) => void }) {
  const titleId = useId()
  const [accountApi] = useState(scopedApi)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function respond(answer: EmailFrequencyResponse) {
    if (pending) return
    setPending(true)
    setError('')
    if (answer === 'dismissed') onChange(null)
    try {
      const saved = await accountApi.request<{ answer: EmailFrequencyResponse | null }>('/announcements/email-frequency-survey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer }),
      })
      if (answer !== 'dismissed') onChange(saved.answer === 'dismissed' ? null : saved.answer ? 'answered' : 'closed')
    } catch (error) {
      if (answer !== 'dismissed' && accountApi.current()) setError(error instanceof Error ? error.message : 'Please try again.')
    } finally { setPending(false) }
  }

  function dismiss() {
    if (state === 'open') void respond('dismissed')
    else onChange(null)
  }

  return <section className="public-announcement-card" aria-labelledby={titleId} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); dismiss() }
  }}>
    <header>
      <span className="public-announcement-brand"><Icon name="mail" size={20} />Email survey</span>
      <button type="button" className="icon-button" aria-label="Dismiss email survey" disabled={pending} onClick={dismiss}><Icon name="close" size={17} /></button>
    </header>
    <h2 id={titleId}>How do you feel about the number of notification emails from Modwerk?</h2>
    {state === 'open' && <div className="public-announcement-actions email-frequency-survey-actions">{EMAIL_FREQUENCY_CHOICES.map(({ value, label }) =>
      <button key={value} type="button" className="public-announcement-action" disabled={pending} onClick={() => void respond(value)}><Icon name={value === 'about-right' ? 'thumb-up' : 'thumb-down'} size={18} />{label}</button>,
    )}</div>}
    <p role="status">{state === 'answered' ? 'Thanks for your feedback!' : state === 'closed' ? 'This survey has closed.' : pending ? 'Saving…' : 'One response per account. Admins see vote totals.'}</p>
    <a className="email-frequency-survey-settings" href="#account/notifications">Manage email notifications<Icon name="arrow" size={14} /></a>
    {error && <p className="file-error" role="alert">{error}</p>}
  </section>
}
