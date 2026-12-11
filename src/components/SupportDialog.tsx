import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { countSupportPrompt, trackUsage } from '../community/usage'
import { pageBusy } from '../community/public-announcement'
import { answerSupportPrompt, dueSupportPrompt, noteSupportVisit, type SupportPromptAnswer, type SupportPromptKind, type SupportPromptReason } from '../community/support-prompt'
import { SUPPORT_COSTS, SUPPORT_URL, type SupportCosts as Costs } from '../config/support'
import { apiUrl } from '../hosting'

const PAGE_LOADED_AT = Date.now()
const euro = (amount: number) => '€' + amount.toLocaleString('en', { maximumFractionDigits: 0 })
const kofiLabel = 'Support on Ko-fi (opens in a new tab)'

/** This UTC month's Ko-fi tips in euros from the webhook, or `euros: null` while it is not connected. */
export type KofiCoverage = { month: string; euros: number | null }
let coverageRequest: Promise<KofiCoverage | null> | undefined
function readCoverage(value: unknown): KofiCoverage | null {
  const data = value as Partial<KofiCoverage> | null
  return data && typeof data.month === 'string' && /^\d{4}-\d{2}$/.test(data.month) && (data.euros === null || typeof data.euros === 'number' && Number.isFinite(data.euros) && data.euros >= 0) ? { month: data.month, euros: data.euros } : null
}
/** Asked once per page load, for the sidebar's goal chip, and shared with the support page and the thank-you. Sends nothing
 * but the request; the reply may be cached for five minutes. */
export function useKofiCoverage() {
  const [coverage, setCoverage] = useState<KofiCoverage | null>(null)
  useEffect(() => {
    let live = true
    // Dev preview (?preview=goal-rainbow): this month at 160% of the running costs, so the rainbow shows without real tips.
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'goal-rainbow') coverageRequest ??= Promise.resolve({ month: new Date().toISOString().slice(0, 7), euros: Math.ceil(SUPPORT_COSTS.monthly * 1.6) })
    coverageRequest ??= fetch(apiUrl('/support/coverage'), { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(reply => reply.ok ? reply.json() : null).then(readCoverage).catch(() => null)
    void coverageRequest.then(value => { if (live) setCoverage(value) })
    return () => { live = false }
  }, [])
  return coverage
}
const monthName = (month: string) => { const date = new Date(month + '-01T00:00:00Z'); return Number.isNaN(date.getTime()) ? month : date.toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }

/** The running costs from `SUPPORT_COSTS`, and a bar for what Ko-fi covered: the webhook's total for this month plus any
 * tips entered by hand for the same month. */
/** What tips covered of the running costs this month: the webhook's total plus tips entered by hand for the same month,
 * or null with no bar to draw (no webhook and nothing entered). */
export function costsCovered(costs: Costs, coverage: KofiCoverage | null) {
  const live = coverage && coverage.euros !== null ? coverage : null
  const month = live?.month ?? costs.month
  const extra = costs.month && costs.month === month && costs.covered !== undefined ? Math.max(0, costs.covered) : 0
  const covered = live ? live.euros! + extra : costs.month && costs.covered !== undefined ? extra : null
  return covered !== null && month ? { covered, month } : null
}

/** How far through a UTC month `now` is, 0 to 1: a past month is over, a later one has not begun. */
export function monthElapsed(month: string, now = new Date()) {
  const [year, index] = month.split('-').map(Number)
  const start = Date.UTC(year, index - 1, 1), end = Date.UTC(year, index, 1)
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)))
}

/** Points the total may trail the month's own progress and still count as on pace, so a month's first days never look behind. */
const PACE_GRACE = 10
/** The chip's colour: behind the month (red), on pace (ochre), covered (green) and from 150% a rainbow with a diamond. */
export type GoalState = 'behind' | 'on-pace' | 'covered' | 'rainbow'
export function goalState(percent: number, elapsed: number): GoalState {
  if (percent >= 150) return 'rainbow'
  if (percent >= 100) return 'covered'
  return percent < elapsed * 100 - PACE_GRACE ? 'behind' : 'on-pace'
}

/** This month's tips against the running costs: the share in whole percent (rounded down, so 100 means covered and it
 * keeps counting past 100), what is still needed or over in euros, and the chip's colour for how far the month has gone. */
export function costsProgress(costs: Costs, coverage: KofiCoverage | null, now = new Date()) {
  const current = costs.monthly > 0 ? costsCovered(costs, coverage) : null
  if (!current) return null
  const { covered, month } = current, goal = costs.monthly, percent = Math.floor(covered / goal * 100), elapsed = monthElapsed(month, now)
  return { covered, month, goal, percent, elapsed, state: goalState(percent, elapsed), needed: Math.max(0, Math.ceil(goal - covered)), over: Math.max(0, Math.floor(covered - goal)) }
}

/** The month's progress as a short line: what is still needed and whether that keeps pace with the month, or how much tips went over. */
export function progressDetail(progress: NonNullable<ReturnType<typeof costsProgress>>) {
  const { covered, goal, month, needed, over, elapsed, state } = progress
  const pace = `, ${state === 'behind' ? 'behind' : 'on pace'} with the month ${Math.round(elapsed * 100)}% gone`
  return `${euro(covered)} of ${euro(goal)} running costs in ${monthName(month)}: ` + (needed > 0 ? `${euro(needed)} still needed${pace}` : over > 0 ? `${euro(over)} over, thank you!` : 'covered, thank you!')
}

/** The diamond a goal at 150% or more wears, beside its rainbow. */
export function GoalDiamond({ size }: { size: number }) {
  return <svg className="support-goal-diamond" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h12l4 6-10 12L2 9Z" /><path d="M2 9h20M9 3 7.5 9 12 21l4.5-12L15 3" /></svg>
}

/** The sidebar's chip next to Support Modwerk: a mini bar and the month's share of the running costs, 0% to 100% and past it,
 * coloured by `goalState`. */
export function SupportGoalChip({ costs = SUPPORT_COSTS, coverage, now }: { costs?: Costs; coverage: KofiCoverage | null; now?: Date }) {
  const progress = costsProgress(costs, coverage, now)
  if (!progress) return null
  const detail = progressDetail(progress)
  return <span className="support-goal-chip" data-state={progress.state} title={detail}>
    {progress.state === 'rainbow' ? <GoalDiamond size={11} />
      : <span className="support-goal-track" aria-hidden="true"><span style={{ width: Math.min(100, progress.percent) + '%' }} /></span>}
    <span aria-hidden="true">{progress.percent}%</span>
    <span className="sr-only">{detail}</span>
  </span>
}
/** The chip with this month's live total. */
export function LiveSupportGoalChip() { return <SupportGoalChip coverage={useKofiCoverage()} /> }

/** From 150% the whole site celebrates: `data-goal="rainbow"` on <html> gives the primary calls to action the chip's
 * rainbow (styles.css). Renders nothing. */
export function GoalCelebration({ costs = SUPPORT_COSTS, coverage, now }: { costs?: Costs; coverage: KofiCoverage | null; now?: Date }) {
  const rainbow = costsProgress(costs, coverage, now)?.state === 'rainbow'
  useEffect(() => {
    if (!rainbow) return
    const root = document.documentElement
    root.dataset.goal = 'rainbow'
    return () => { delete root.dataset.goal }
  }, [rainbow])
  return null
}
/** The celebration with this month's live total. */
export function LiveGoalCelebration() { return <GoalCelebration coverage={useKofiCoverage()} /> }

export function SupportCosts({ costs = SUPPORT_COSTS, coverage = null }: { costs?: Costs; coverage?: KofiCoverage | null }) {
  if (!(costs.monthly > 0)) return null
  const split = costs.hosting !== undefined && costs.tokens !== undefined ? ` (hosting ${euro(costs.hosting)} · tokens ${euro(costs.tokens)})` : ''
  const { covered = null, month = undefined } = costsCovered(costs, coverage) ?? {}
  return <figure className="support-costs">
    <figcaption>Running costs: about <strong>{euro(costs.monthly)} a month</strong> for hosting and tokens{split}.</figcaption>
    {covered !== null && month && <>
      <div className="support-costs-bar" role="img" aria-label={`Ko-fi covered ${euro(covered)} of ${euro(costs.monthly)} in ${monthName(month)}`}><span style={{ width: Math.min(100, Math.round(covered / costs.monthly * 100)) + '%' }} /></div>
      <p>Ko-fi covered {euro(covered)} of {euro(costs.monthly)} in {monthName(month)}</p>
    </>}
  </figure>
}

/** One quiet line on the screens that end an install. */
export function SupportLine({ url = SUPPORT_URL }: { url?: string }) {
  if (!url) return null
  return <p className="support-line"><span className="support-heart"><Icon name="heart" size={14} /></span><span>Modwerk takes a lot of evenings, and I pay for the hosting and tokens myself. <a href={url} target="_blank" rel="noopener noreferrer" aria-label={kofiLabel} onClick={() => { trackUsage('support_link_opened'); countSupportPrompt('line-kofi'); answerSupportPrompt('kofi') }}>Support on Ko-fi<span aria-hidden="true"> ↗</span></a></span></p>
}

const THANKS_TITLE: Record<SupportPromptKind, (count: number) => string> = {
  installs: count => `Your ${count}th install with Modwerk`,
  days: count => `${count} days with Modwerk`,
  base: () => 'Your instrument runs the Modwerk base',
}

/** The thank-you for frequent use (support-prompt.ts). It closes at once like every dialog. */
export function SupportMilestoneDialog({ reason, url, costs, onAnswer }: { reason: SupportPromptReason; url: string; costs?: Costs; onAnswer: (answer: SupportPromptAnswer, closed?: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const coverage = useKofiCoverage()
  useEffect(() => {
    const element = dialog.current, previousFocus = document.activeElement
    element?.showModal()
    return () => { element?.close(); if (previousFocus instanceof HTMLElement) previousFocus.focus() }
  }, [])
  return <dialog ref={dialog} className="app-dialog support-dialog support-milestone" aria-labelledby="support-milestone-title" aria-describedby="support-milestone-message" onCancel={event => { event.preventDefault(); onAnswer('later', true) }}>
    <h2 id="support-milestone-title"><span className="support-heart"><Icon name="heart" size={20} /></span>{THANKS_TITLE[reason.kind](reason.count)}</h2>
    <p id="support-milestone-message">Glad it’s useful! Modwerk takes a lot of my evenings, and I pay for the hosting and the tokens it’s built with myself. If you’d like to chip in, a coffee on Ko-fi helps keep it running. Everything stays free either way.</p>
    <SupportCosts costs={costs} coverage={coverage} />
    <p className="service-note">Each device’s maintainer has a Ko-fi too: <a href="#support" onClick={() => onAnswer('later')}>see the support page</a>. Module authors have their own cups on their module pages.</p>
    <div className="dialog-actions">
      <button type="button" className="text-button support-milestone-never" onClick={() => onAnswer('never')}>Don’t show again</button>
      <button type="button" className="button button-quiet" autoFocus onClick={() => onAnswer('later')}>Not now</button>
      <a className="button button-primary" href={url} target="_blank" rel="noopener noreferrer" onClick={() => { trackUsage('support_link_opened'); onAnswer('kofi') }} aria-label={kofiLabel}>Support on Ko-fi <span aria-hidden="true">↗</span></a>
    </div>
  </dialog>
}

const PREVIEW_REASONS: SupportPromptReason[] = [{ kind: 'installs', count: 25 }, { kind: 'days', count: 10 }, { kind: 'base', count: 1 }]
/** Development only (`?preview=support-thanks`): each thank-you with example costs, and the install-screen line. */
export function SupportMilestonePreview() {
  const [reason, setReason] = useState<SupportPromptReason | null>(PREVIEW_REASONS[0])
  return <section className="configuration-section">
    <h2>Support thank-you preview</h2>
    <p className="service-note">Development preview with the live SUPPORT_COSTS. Below: the line on install screens.</p>
    <p className="success-note" role="status">Done.</p>
    <SupportLine />
    <div className="dialog-actions">{PREVIEW_REASONS.map(item => <button key={item.kind} type="button" className="button button-quiet" onClick={() => setReason(item)}>{THANKS_TITLE[item.kind](item.count)}</button>)}</div>
    {reason && <SupportMilestoneDialog key={reason.kind} reason={reason} url={SUPPORT_URL} costs={SUPPORT_COSTS} onAnswer={() => setReason(null)} />}
  </section>
}

const calm = () => !pageBusy() && !document.querySelector('.public-announcement')

/** Counts this visit's day and shows a thank-you earned on an earlier visit, once the page has settled and nothing else
 * is open. */
export function SupportMilestone({ enabled, url = SUPPORT_URL }: { enabled: boolean; url?: string }) {
  const [reason, setReason] = useState<SupportPromptReason | null>(null)
  useEffect(() => { noteSupportVisit() }, [])
  useEffect(() => {
    if (!enabled || !url || reason || !dueSupportPrompt(PAGE_LOADED_AT)) return
    let timer: number | undefined
    function check() {
      if (!calm()) { window.clearTimeout(timer); timer = undefined; return }
      timer ??= window.setTimeout(() => {
        timer = undefined
        const due = dueSupportPrompt(PAGE_LOADED_AT)
        if (!due || !calm()) return
        answerSupportPrompt('later') // shown once and the cooldown starts, even if the tab closes before an answer
        countSupportPrompt(`${due.kind}-shown`)
        setReason(due)
      }, 4000)
    }
    const observer = new MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    document.addEventListener('visibilitychange', check)
    document.addEventListener('focusin', check); document.addEventListener('focusout', check)
    check()
    return () => { window.clearTimeout(timer); observer.disconnect(); document.removeEventListener('visibilitychange', check); document.removeEventListener('focusin', check); document.removeEventListener('focusout', check) }
  }, [enabled, url, reason])
  if (!reason) return null
  return <SupportMilestoneDialog reason={reason} url={url} onAnswer={(answer, closed) => {
    countSupportPrompt(`${reason.kind}-${closed ? 'closed' : answer}`)
    answerSupportPrompt(answer)
    setReason(null)
  }} />
}
