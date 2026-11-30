// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useId, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useCommunity } from '../community/context'
import { diagnosticPreference, subscribeDiagnosticPreference } from '../community/octatrack-diagnostics'
import { DiagnosticsInvitation } from './DiagnosticsInvitation'
import { useStability } from '../community/useStability'
import {
  STABILITY_PAUSED_MINUTES, STABILITY_PROBLEMS, STABILITY_PROBLEM_LABELS, STABILITY_WARNINGS,
  type PublicStability, type StabilityDay, type StabilityProblem, type StabilityWarning,
} from '../community/stability-contract'
import { percent } from '../config/octatrack-load'
import { columnKeyDown, columnPath } from './chart-columns'
import './stability-page.css'

/** #stability: how Modwerk Octatrack units run, from the diagnostics people chose to share (GET /api/stability). */
export function StabilityPage() {
  const { session, loading: sessionLoading } = useCommunity()
  const { data, error, loading, now } = useStability(session.available)
  const unavailable = !session.available && !sessionLoading ? 'Community services are unavailable right now, so the stability figures can’t be read. The page tries again when they return.' : ''
  const sharing = useSyncExternalStore(subscribeDiagnosticPreference, diagnosticPreference, diagnosticPreference)
  const [asking, setAsking] = useState(false)
  return <>
    <StabilityReport data={data} error={error || unavailable} loading={loading || !session.available && !!sessionLoading} now={now} polling={session.available}
      invite={{ enabled: sharing.enabled, onShare: () => setAsking(true) }} />
    {asking && <DiagnosticsInvitation placement="stability" onClose={() => setAsking(false)} />}
  </>
}

/** The call to share, at the top right beside the heading (under it on phones): the figures only grow with more
 * sharers. `enabled` thanks someone who already shares. */
function ShareCall({ enabled, onShare }: { enabled: boolean; onShare: () => void }) {
  return <aside className="stability-share" aria-labelledby="stability-share-title">
    <h2 id="stability-share-title">{enabled ? 'Thank you for sharing' : 'Share your diagnostics'}</h2>
    <p>{enabled ? 'Your reports help us find bugs, and as a member they count towards these figures. You can stop at any time in Settings.'
      : 'Every figure here comes from people who share. Your reports help us find and fix freezes and crashes. Private, deleted after 30 days, and you can stop at any time.'}</p>
    {!enabled && <button type="button" className="button button-primary" onClick={onShare}>Share diagnostics</button>}
  </aside>
}

const LOCALE = 'en-US'
const whole = (value: number) => value.toLocaleString(LOCALE)
const fixed = (value: number, digits: number) => value.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })
const hoursText = (value: number) => value >= 100 ? whole(Math.round(value)) : fixed(value, 1)
const share = (value: number) => fixed(value * 100, value < .01 ? 2 : 1) + '%'
const rate = (value: number) => fixed(value, 2)
const plural = (value: number, word: string) => whole(value) + ' ' + word + (value === 1 ? '' : 's')
const dayLabel = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString(LOCALE, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const timeLabel = (iso: string) => new Date(iso).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }) + ' UTC'
function ago(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60000))
  return minutes < 1 ? 'just now' : minutes < 60 ? plural(minutes, 'minute') + ' ago' : minutes < 2880 ? plural(Math.round(minutes / 60), 'hour') + ' ago' : plural(Math.round(minutes / 1440), 'day') + ' ago'
}
/** The smallest 1, 2, 2.5 or 5 times a power of ten at or above `value`, for a chart's top line. */
function niceMax(value: number) {
  if (!(value > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 2.5, 5, 10].map(step => step * power).find(step => step >= value - 1e-9)!
}
const PROBLEM_WORDS: Record<StabilityProblem | StabilityWarning, string> = { freeze: 'UI freezes', crash: 'crashes', stall: 'DSP stalls', hot: 'times at 90% load or more', shed: 'times the frame guard skipped tracks' }
const sum = (counts: Record<string, number>) => Object.values(counts).reduce((total, value) => total + value, 0)

type Segment = { series: string; value: number }
type Column = { key: string; label: string; partial: boolean; gap: string | null; segments: Segment[]; describe: string }
type LegendItem = { series: string; label: string; line?: boolean }

/** A row of columns, one button per day or hour: arrow keys, Home and End inspect them, and a gap (fewer sharers than
 * the threshold) is hatched and named, never drawn as zero. `overlay` draws lines over the columns instead of bars. */
function ColumnChart({ title, scale, columns, max, format, legend, overlay, table, empty, note, fewer }: {
  fewer: string; title: string; scale: string; columns: Column[]; max: number; format: (value: number) => string; legend?: LegendItem[]
  overlay?: ReactNode; table: { head: string[]; rows: string[][] }; empty?: string; note?: ReactNode
}) {
  const id = useId(), [view, setView] = useState<'chart' | 'table'>('chart'), [selection, setSelection] = useState(''), [announced, setAnnounced] = useState('')
  const found = columns.findIndex(column => column.key === selection), chosen = found >= 0 ? found : columns.length - 1, selected = columns[chosen]
  // Only what the reader picks is announced: the polling changes the readout every few minutes on its own.
  const select = (column: Column) => { setSelection(column.key); setAnnounced(column.describe) }
  const gaps = columns.some(column => column.gap)
  return <section className="stability-chart" aria-labelledby={id + '-title'}>
    <div className="stability-chart-head"><h3 id={id + '-title'}>{title}</h3>
      {!empty && <button type="button" className="text-button" aria-pressed={view === 'table'} onClick={() => setView(value => value === 'table' ? 'chart' : 'table')}>Table</button>}</div>
    {empty || !selected ? <p className="stability-empty">{empty ?? 'Nothing to show yet.'}</p> : <>
      <div className="stability-chart-body" hidden={view === 'table'}>
        <p className="statistics-scale">{scale}</p>
        <div className="stability-plot">
          <div className="stability-y" aria-hidden="true"><span>{format(max)}</span><span>{format(max / 2)}</span><span>{format(0)}</span></div>
          <div className="stability-area">
            <div className={'stability-columns' + (overlay ? ' is-line' : '')} role="group" aria-label={title + '. Use the arrow keys to inspect each column.'}>
              {columns.map((column, position) => <button key={column.key} type="button"
                className={(column.gap ? 'is-gap' : '') + (column.partial ? ' is-partial' : '')} aria-pressed={position === chosen} tabIndex={position === chosen ? 0 : -1}
                aria-label={column.describe} title={column.describe} onClick={() => select(column)} onMouseEnter={() => select(column)}
                onKeyDown={event => columnKeyDown(event, position, columns.length, next => select(columns[next]))}>
                {!overlay && !column.gap && (column.segments.some(segment => segment.value > 0)
                  ? column.segments.map(segment => <span key={segment.series} data-series={segment.series} style={{ height: Math.min(100, segment.value / max * 100) + '%' }} />)
                  : <span className="stability-zero" />)}
              </button>)}
            </div>
            {overlay}
          </div>
        </div>
        <div className="chart-dates"><span>{columns[0].label}</span><span>{columns.at(-1)!.label}{columns.at(-1)!.partial ? ' · so far' : ''}</span></div>
        {(legend || gaps) && <ul className="stability-legend">{legend?.map(item => <li key={item.series} data-series={item.series} className={item.line ? 'is-line' : undefined}><i aria-hidden="true" />{item.label}</li>)}
          {gaps && <li className="is-gap-key"><i aria-hidden="true" />Hatched: {fewer.toLowerCase()}</li>}</ul>}
        <p className="statistics-selected" aria-hidden="true">{selected.describe}</p>
        <p className="sr-only" aria-live="polite">{announced}</p>
      </div>
      <div className="stability-table" hidden={view === 'chart'}><table><caption className="sr-only">{title}</caption>
        <thead><tr>{table.head.map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
        <tbody>{table.rows.map((row, index) => <tr key={index}>{row.map((cell, position) => position ? <td key={position}>{cell}</td> : <th key={position} scope="row">{cell}</th>)}</tr>)}</tbody></table></div>
    </>}
    {note && <p className="stability-chart-note">{note}</p>}
  </section>
}


type Labelled = StabilityDay & { label: string; partial: boolean }
const soFar = (day: Labelled) => day.partial ? ', day so far' : ''
const dayCell = (day: Labelled) => day.label + (day.partial ? ' (so far)' : '')

function LoadChart({ title, days, mean, p95, fewer }: { title: string; days: Labelled[]; mean: 'cpuMean' | 'dspMean'; p95: 'cpuP95' | 'dspP95'; fewer: string }) {
  const columns: Column[] = days.map(day => {
    const gap = day[mean] == null && day[p95] == null ? fewer : null
    return { key: day.start, label: day.label, partial: day.partial, gap, segments: [],
      describe: day.label + ': ' + (gap ?? 'average ' + percent(day[mean]) + ', busy ' + percent(day[p95])) + soFar(day) }
  })
  const empty = columns.every(column => column.gap) ? fewer + ' in these 30 days, so there is no load to show yet.' : undefined
  const overlay = <svg className="stability-lines" viewBox={`0 0 ${days.length} 100`} preserveAspectRatio="none" aria-hidden="true">
    <path className="stability-p95" d={columnPath(days.map(day => day[p95]), 1000)} fill="none" />
    <path className="stability-mean" d={columnPath(days.map(day => day[mean]), 1000)} fill="none" />
  </svg>
  return <ColumnChart fewer={fewer} title={title} scale="Per UTC day · scale 0–100%" columns={columns} max={1000} format={percent} overlay={overlay} empty={empty}
    legend={[{ series: 'mean', label: 'Average', line: true }, { series: 'p95', label: 'Busy: 95% of 5-minute averages at or below', line: true }]}
    table={{ head: ['Day', 'Average', 'Busy (95%)'], rows: days.map(day => [dayCell(day), day[mean] == null ? fewer : percent(day[mean]), day[p95] == null ? fewer : percent(day[p95])]) }} />
}

/** Per 100 logged hours per day, each kind its own stacked part: problems (freeze, crash, stall) or load warnings
 * (hot, shed). */
function RateChart<K extends StabilityProblem | StabilityWarning>({ title, kinds, pick, noun, days, fewer, note }: {
  title: string; kinds: readonly K[]; pick: (day: StabilityDay) => Record<K, number> | null; noun: string; days: Labelled[]; fewer: string; note: ReactNode
}) {
  const rates = days.map(day => { const counts = pick(day); return counts && day.hours ? kinds.map(kind => ({ series: kind as string, value: counts[kind] / day.hours! * 100 })) : null })
  const max = niceMax(Math.max(0, ...rates.map(parts => parts ? parts.reduce((total, part) => total + part.value, 0) : 0)))
  const columns: Column[] = days.map((day, index) => {
    const parts = rates[index], counts = pick(day), gap = parts ? null : day.hours === 0 && counts ? 'No hours logged' : fewer
    const total = parts?.reduce((all, part) => all + part.value, 0) ?? 0
    const found = counts ? kinds.filter(kind => counts[kind]).map(kind => whole(counts[kind]) + ' ' + STABILITY_PROBLEM_LABELS[kind]).join(', ') : ''
    return { key: day.start, label: day.label, partial: day.partial, gap, segments: parts ?? [],
      describe: day.label + ': ' + (gap ?? rate(total) + ' ' + noun + ' per 100 hours' + (found ? ' (' + found + ')' : ', none logged') + ' over ' + hoursText(day.hours!) + ' hours' + (day.sharers != null ? ' from ' + plural(day.sharers, 'sharer') : '')) + soFar(day) }
  })
  return <ColumnChart fewer={fewer} title={title} scale={'Per UTC day · scale 0–' + rate(max)} columns={columns} max={max} format={rate}
    legend={kinds.map(kind => ({ series: kind, label: STABILITY_PROBLEM_LABELS[kind] }))}
    empty={columns.every(column => column.gap) ? fewer + ' in these 30 days, so there is nothing to show yet.' : undefined}
    table={{ head: ['Day', 'Per 100 hours', 'Hours', ...kinds.map(kind => STABILITY_PROBLEM_LABELS[kind])], rows: days.map((day, index) => {
      const counts = pick(day)
      return [dayCell(day), rates[index] ? rate(rates[index]!.reduce((total, part) => total + part.value, 0)) : columns[index].gap!, day.hours == null ? fewer : hoursText(day.hours), ...kinds.map(kind => counts ? whole(counts[kind]) : fewer)]
    }) }}
    note={note} />
}

/** Pure rendering of one answer, kept apart from the polling so its markup can be tested without a backend. */
export function StabilityReport({ data, error, loading, now, polling = true, invite }: { data: PublicStability | null; error: string; loading: boolean; now: number; polling?: boolean; invite?: { enabled: boolean; onShare: () => void } }) {
  const heading = (badge?: ReactNode) => <header className="stability-heading">
    <div className="stability-intro">
      <div className="stability-title"><h1>Stability</h1>{badge}</div>
      <p>How Modwerk Octatrack units are running, from the diagnostics members and visitors chose to share. These are anonymous totals only: no report, name or unit is ever shown. New figures are added once an hour, and only in batches that at least 5 members stand behind.</p>
    </div>
    {invite && <ShareCall {...invite}/>}
  </header>
  if (!data) return <div className="stability-page">{heading()}
    {error ? <><p className="file-error" role="alert">{error}</p>{polling && <p className="service-note">The page tries again every 30 seconds.</p>}</> : <div className="loading-panel" role="status">Loading the stability figures…</div>}
  </div>

  const fewer = `Fewer than ${data.minSharers} members`
  const through = data.through ? Date.parse(data.through) : null, fresh = !error && through !== null && now - through <= STABILITY_PAUSED_MINUTES * 60000
  const days: Labelled[] = data.daily.map(day => ({ ...day, label: dayLabel(day.start), partial: !day.closed }))
  const nobody = days.every(day => day.sharers === null)
  const hidden = <span className="stability-hidden">{fewer}</span>
  const { totals } = data

  return <div className="stability-page" aria-busy={loading}>
    {heading(<span className={'stability-live' + (fresh ? '' : ' is-paused')}><span className="stability-live-dot" aria-hidden="true" />{fresh ? 'Updated hourly' : 'Paused'}</span>)}
    <p className="stability-status">
      <span>{through === null ? 'No hour counted yet' : <>Counted up to {timeLabel(data.through!)} ({ago(now - through)})</>} · {dayLabel(data.from)} – {dayLabel(data.to)} UTC</span></p>
    {error && <p className="file-error" role="alert">Couldn’t update: {error} Showing the figures counted up to {data.through ? timeLabel(data.through) : 'now'}.</p>}
    {nobody && <p className="service-note stability-nobody">No day has {data.minSharers} sharing members behind it yet, so the figures below stay hidden until more people share.</p>}

    <dl className="stability-tiles">
      <div><dt>People sharing</dt><dd>{totals.sharers == null ? hidden : whole(totals.sharers)}</dd>
        <small>{totals.sharersDay ? 'On ' + dayLabel(totals.sharersDay) + ', the last full UTC day, guests included' : 'On the last full UTC day, guests included'}</small></div>
      <div><dt>Hours logged</dt><dd>{totals.hours == null ? hidden : hoursText(totals.hours)}</dd><small>Time the units were on, from their own logs, on the days shown</small></div>
      <div><dt>Problems per 100 hours</dt><dd>{totals.problemsPer100h == null ? hidden : rate(totals.problemsPer100h)}</dd>
        <small>{totals.problems ? plural(sum(totals.problems), 'problem') + ': ' + STABILITY_PROBLEMS.map(kind => whole(totals.problems![kind]) + ' ' + PROBLEM_WORDS[kind]).join(', ') : 'UI freezes, crashes and DSP stalls'}</small></div>
      <div><dt>Load warnings per 100 hours</dt><dd>{totals.warningsPer100h == null ? hidden : rate(totals.warningsPer100h)}</dd>
        <small>{totals.warnings ? STABILITY_WARNINGS.map(kind => whole(totals.warnings![kind]) + ' ' + PROBLEM_WORDS[kind]).join(', ') : 'Times the guards stepped in to protect the unit'}</small></div>
    </dl>

    <section className="stability-section" aria-labelledby="stability-load-title">
      <h2 id="stability-load-title">Load</h2>
      <p className="stability-lead">The CPU runs the screen, the sequencer and the modules’ code; each DSP runs the sound of four tracks, and the busier of the two counts. Both come from the units’ own 5-minute logs, which also cover time they ran without a computer, so a shorter spike is smoothed out; busy is the level 95% of those averages stayed at or under.</p>
      <div className="stability-pair">
        <LoadChart title="CPU" days={days} mean="cpuMean" p95="cpuP95" fewer={fewer} />
        <LoadChart title="DSP, busier core" days={days} mean="dspMean" p95="dspP95" fewer={fewer} />
      </div>
    </section>

    <section className="stability-section" aria-labelledby="stability-problems-title">
      <h2 id="stability-problems-title">Problems and load warnings</h2>
      <p className="stability-lead">Problems are what a musician notices: the screen freezing, a crash, or the sound stopping when a DSP stalls. Load warnings are the base’s guards at work: the load reached 90%, or the frame guard skipped a track’s effects for a moment so the sound kept running. A warning means the guards protected the unit, not that something broke.</p>
      <div className="stability-pair">
        <RateChart title="Problems per 100 hours" kinds={STABILITY_PROBLEMS} pick={day => day.problems} noun="problems" days={days} fewer={fewer}
          note="Counted by the day the site received the unit’s log, which can be later than the day they happened if the unit ran without a computer." />
        <RateChart title="Load warnings per 100 hours" kinds={STABILITY_WARNINGS} pick={day => day.warnings} noun="warnings" days={days} fewer={fewer}
          note="Times the guards stepped in. They keep the unit playing; many in a row point to a set that asks a lot of the CPU or the DSPs." />
      </div>
    </section>

    <section className="stability-section" aria-labelledby="stability-dropouts-title">
      <h2 id="stability-dropouts-title">Audio dropouts</h2>
      <DropoutChart days={days} fewer={fewer} />
    </section>

    <section className="stability-section" aria-labelledby="stability-bases-title">
      <h2 id="stability-bases-title">By base version</h2>
      {data.bases.length ? <div className="stability-table is-open"><table>
        <caption className="sr-only">Figures by base version, 30 days</caption>
        <thead><tr><th scope="col">Base</th><th scope="col">Sharers on the last full day</th><th scope="col">Hours logged</th><th scope="col">Problems per 100 hours</th><th scope="col">Load warnings per 100 hours</th></tr></thead>
        <tbody>{data.bases.map(base => <tr key={base.version}><th scope="row">{base.label}</th>
          <td>{base.sharers == null ? hidden : plural(base.sharers, 'sharer')}</td>
          <td>{base.hours == null ? hidden : hoursText(base.hours)}</td>
          <td>{base.problemsPer100h == null ? hidden : rate(base.problemsPer100h)}</td>
          <td>{base.warningsPer100h == null ? hidden : rate(base.warningsPer100h)}</td></tr>)}</tbody>
      </table></div> : <p className="stability-empty">No base version has had {data.minSharers} sharing members on one full day yet.</p>}
      <p className="stability-chart-note">Every layout of a version counts together, from full UTC days only. A base shows for a day when at least {data.minSharers} members ran it; when fewer than {data.minSharers} would be left on the bases that don’t show, the smallest one is left out that day too.</p>
    </section>

    <details className="statistics-definitions stability-definitions"><summary>How these figures are counted</summary>
      <p>Everything comes from the diagnostics members and visitors chose to share, from people whose sharing is switched on. Once an hour the server adds up the reports it received in the previous hour and keeps only anonymous totals; this page never sees a report, account, guest ID or module list.</p>
      <p>Only members count towards the {data.minSharers}: verified, not suspended, and not developers, administrators, module authors or maintainers. Visitors without an account add their figures but never count towards the {data.minSharers}. A new hour is added to its day only once the hours still waiting come from at least {data.minSharers} such members who logged time, so two updates in a row always differ by {data.minSharers} people or more. Hours still waiting when a day ends are left out.</p>
      <p>Developer accounts and units on development builds (any base that is not a published version) are left out entirely, so the figures show what musicians get.</p>
      <p>Each day is frozen once it is over: reports withdrawn or deleted later don’t change it, and days drop off after 30 days. The hours, load, problems and dropouts come from the small log the Octatrack keeps of its own, also while no computer is connected, which the site receives at the next connection; a log record counts once, in the hour the site first received it, however often it is sent again. Dropouts weigh every sharer the same, so one unit can’t make a spike; problem and warning rates add up everyone’s incidents over everyone’s hours.</p>
      <p>People sharing counts accounts and browsers on one day: someone who shares from two browsers, or signed in and out, counts twice, and one person with several units counts once.</p>
      <p>This page measures the units and the base. It is not the per-module grades on library cards: <a href="#faq/mods-stability">Are the mods stable?</a> explains those. What a report contains is in <a href="#faq/diagnostics">What do diagnostics send?</a> and the <a href="#privacy">privacy notice</a>.</p>
    </details>
  </div>
}

function DropoutChart({ days, fewer }: { days: Labelled[]; fewer: string }) {
  const max = niceMax(Math.max(.01, ...days.map(day => day.dropoutShare ?? 0)))
  const why = (day: Labelled) => day.partial ? 'shown once the day is over' : fewer + ' with frame timing'
  const columns: Column[] = days.map(day => ({ key: day.start, label: day.label, partial: day.partial, gap: day.dropoutShare == null ? why(day) : null,
    segments: day.dropoutShare == null ? [] : [{ series: 'dropout', value: day.dropoutShare }],
    describe: day.label + ': ' + (day.dropoutShare == null ? why(day) : share(day.dropoutShare) + ' of 5-minute windows had a late audio frame, on average per sharer') }))
  return <ColumnChart fewer={fewer} title="Windows with a dropout" scale={'Share of 5-minute windows with a late audio frame, the mean over sharers, per full UTC day · scale 0–' + share(max)} columns={columns} max={max} format={share}
    empty={columns.every(column => column.gap) ? 'No full day has enough sharing members with frame timing yet, so there are no dropouts to show.' : undefined}
    table={{ head: ['Day', 'Windows with a dropout'], rows: days.map(day => [dayCell(day), day.dropoutShare == null ? why(day) : share(day.dropoutShare)]) }}
    note="A window counts when two audio frames were more than 515 µs apart: one frame takes 363 µs, and past about 515 µs the DSPs run short of sound. Each sharer’s own share counts once, so one unit can’t make a spike; bases before frame timing leave gaps." />
}
