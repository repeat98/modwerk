// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useId, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useCommunity } from '../community/context'
import { diagnosticPreference, subscribeDiagnosticPreference } from '../community/octatrack-diagnostics'
import { DiagnosticsInvitation } from './DiagnosticsInvitation'
import { useStability } from '../community/useStability'
import { STABILITY_PROBLEMS, STABILITY_PROBLEM_LABELS, STABILITY_STALE_MINUTES, type PublicStability, type StabilityBucket, type StabilityHour, type StabilityProblem } from '../community/stability-contract'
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
    {asking && <DiagnosticsInvitation onClose={() => setAsking(false)} />}
  </>
}

/** The call to share: the figures only grow with more sharers. `enabled` thanks someone who already shares. */
function ShareCall({ enabled, onShare }: { enabled: boolean; onShare: () => void }) {
  return <section className="stability-share" aria-labelledby="stability-share-title">
    <div><h2 id="stability-share-title">{enabled ? 'Thank you for sharing your diagnostics' : 'Share your diagnostics'}</h2>
      <p>{enabled ? 'Your reports count towards these figures and help us find bugs. You can stop at any time in Settings.'
        : 'Every figure here comes from people who share. Your reports help us find and fix freezes, crashes and failed syncs, and they make this page more accurate for everyone. Private, deleted after 30 days, and you can stop at any time.'}</p></div>
    {!enabled && <button type="button" className="button button-primary" onClick={onShare}>Share diagnostics</button>}
  </section>
}

const LOCALE = 'en-US'
const whole = (value: number) => value.toLocaleString(LOCALE)
const fixed = (value: number, digits: number) => value.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })
const hoursText = (value: number) => value >= 100 ? whole(Math.round(value)) : fixed(value, 1)
const share = (value: number) => fixed(value * 100, value < .01 ? 2 : 1) + '%'
const rate = (value: number) => fixed(value, 2)
const plural = (value: number, word: string) => whole(value) + ' ' + word + (value === 1 ? '' : 's')
const dayLabel = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString(LOCALE, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const hourLabel = (start: string) => new Date(start).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function ago(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60000))
  return minutes < 1 ? 'just now' : minutes < 60 ? plural(minutes, 'minute') + ' ago' : plural(Math.round(minutes / 60), 'hour') + ' ago'
}
/** The smallest 1, 2, 2.5 or 5 times a power of ten at or above `value`, for a chart's top line. */
function niceMax(value: number) {
  if (!(value > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 2.5, 5, 10].map(step => step * power).find(step => step >= value - 1e-9)!
}
const PROBLEM_WORDS: Record<StabilityProblem, string> = { freeze: 'UI freezes', crash: 'crashes', stall: 'DSP stalls', hot: 'times at 90% load or more', shed: 'times the frame guard skipped tracks' }
const sum = (problems: Record<StabilityProblem, number>) => STABILITY_PROBLEMS.reduce((total, kind) => total + problems[kind], 0)

type Segment = { series: string; value: number }
type Column = { key: string; label: string; partial: boolean; gap: string | null; segments: Segment[]; describe: string }
type LegendItem = { series: string; label: string; line?: boolean }

/** A row of columns, one button per day or hour: arrow keys, Home and End inspect them, and a gap (fewer sharers than
 * the threshold) is hatched and named, never drawn as zero. `overlay` draws lines over the columns instead of bars. */
function ColumnChart({ title, scale, columns, max, format, legend, overlay, table, empty, note, tools, fewer }: {
  fewer: string; title: string; scale: string; columns: Column[]; max: number; format: (value: number) => string; legend?: LegendItem[]
  overlay?: ReactNode; table: { head: string[]; rows: string[][] }; empty?: string; note?: ReactNode; tools?: ReactNode
}) {
  const id = useId(), [view, setView] = useState<'chart' | 'table'>('chart'), [selection, setSelection] = useState(''), [announced, setAnnounced] = useState('')
  const found = columns.findIndex(column => column.key === selection), chosen = found >= 0 ? found : columns.length - 1, selected = columns[chosen]
  // Only what the reader picks is announced: the polling changes the readout every few minutes on its own.
  const select = (column: Column) => { setSelection(column.key); setAnnounced(column.describe) }
  const gaps = columns.some(column => column.gap)
  return <section className="stability-chart" aria-labelledby={id + '-title'}>
    <div className="stability-chart-head"><h3 id={id + '-title'}>{title}</h3>{tools}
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

type Labelled = { label: string; partial: boolean }
type Bucketed = StabilityBucket & Labelled
const partialWord = (hourly: boolean) => hourly ? ', hour so far' : ', day so far'

function LoadChart({ title, buckets, hourly, mean, p95, tools, fewer }: { title: string; buckets: (StabilityHour & Labelled)[]; hourly: boolean; mean: 'cpuMean' | 'dspMean'; p95: 'cpuP95' | 'dspP95'; tools?: ReactNode; fewer: string }) {
  const columns: Column[] = buckets.map(bucket => {
    const gap = bucket[mean] == null && bucket[p95] == null ? fewer : null
    return { key: bucket.start, label: bucket.label, partial: bucket.partial, gap, segments: [],
      describe: bucket.label + ': ' + (gap ?? 'average ' + percent(bucket[mean]) + ', busy ' + percent(bucket[p95])) + (bucket.partial ? partialWord(hourly) : '') }
  })
  const empty = columns.every(column => column.gap) ? fewer + ' in this period, so there is no load to show yet.' : undefined
  const overlay = <svg className="stability-lines" viewBox={`0 0 ${buckets.length} 100`} preserveAspectRatio="none" aria-hidden="true">
    <path className="stability-p95" d={columnPath(buckets.map(bucket => bucket[p95]), 1000)} fill="none" />
    <path className="stability-mean" d={columnPath(buckets.map(bucket => bucket[mean]), 1000)} fill="none" />
  </svg>
  return <ColumnChart fewer={fewer} title={title} scale={(hourly ? 'Per hour, your time' : 'Per UTC day') + ' · scale 0–100%'} columns={columns} max={1000} format={percent} overlay={overlay} tools={tools} empty={empty}
    legend={[{ series: 'mean', label: 'Average', line: true }, { series: 'p95', label: 'Busy: 95% of 5-minute averages at or below', line: true }]}
    table={{ head: [hourly ? 'Hour' : 'Day', 'Average', 'Busy (95%)'], rows: buckets.map(bucket => [bucket.label + (bucket.partial ? ' (so far)' : ''), bucket[mean] == null ? fewer : percent(bucket[mean]), bucket[p95] == null ? fewer : percent(bucket[p95])]) }} />
}

const PROBLEM_SERIES = STABILITY_PROBLEMS.map(kind => ({ series: kind, label: STABILITY_PROBLEM_LABELS[kind] }))
const SYNC_SERIES = [{ series: 'kept', label: 'Kept' }, { series: 'failed', label: 'Failed' }, { series: 'undone', label: 'Undone' }] as const

/** Pure rendering of one answer, kept apart from the polling so its markup can be tested without a backend. */
export function StabilityReport({ data, error, loading, now, polling = true, invite }: { data: PublicStability | null; error: string; loading: boolean; now: number; polling?: boolean; invite?: { enabled: boolean; onShare: () => void } }) {
  const [resolution, setResolution] = useState<'hours' | 'days'>('hours')
  const intro = (badge?: ReactNode) => <header className="stability-heading">
    <div className="stability-title"><h1>Stability</h1>{badge}</div>
    <p>How Modwerk Octatrack units are running, from the diagnostics members and visitors chose to share. These are anonymous totals only: no report, name or unit is ever shown, and a figure appears once at least 5 sharers stand behind it. The page updates every 30 seconds.</p>
  </header>
  if (!data) return <div className="stability-page">{intro()}
    {error ? <><p className="file-error" role="alert">{error}</p>{polling && <p className="service-note">The page tries again every 30 seconds.</p>}</> : <div className="loading-panel" role="status">Loading the stability figures…</div>}
  </div>

  const fewer = `Fewer than ${data.minSharers} sharers`
  const age = now - Date.parse(data.generatedAt), fresh = !error && age <= STABILITY_STALE_MINUTES * 60000
  const days: Bucketed[] = data.daily.map((bucket, index) => ({ ...bucket, label: dayLabel(bucket.start), partial: index === data.daily.length - 1 }))
  const hours: (StabilityHour & Labelled)[] = data.hourly.map((bucket, index) => ({ ...bucket, label: hourLabel(bucket.start), partial: index === data.hourly.length - 1 }))
  const nobody = data.totals.sharers === null && data.daily.every(bucket => bucket.sharers === null) && data.hourly.every(bucket => bucket.sharers === null)

  // Problems per 100 hours, each kind its own stacked part: both the problems and the hours need the threshold.
  const problemRates = days.map(bucket => bucket.problems && bucket.hours ? STABILITY_PROBLEMS.map(kind => ({ series: kind, value: bucket.problems![kind] / bucket.hours! * 100 })) : null)
  const problemMax = niceMax(Math.max(0, ...problemRates.map(rates => rates ? rates.reduce((total, part) => total + part.value, 0) : 0)))
  const problemColumns: Column[] = days.map((bucket, index) => {
    const rates = problemRates[index], gap = rates ? null : bucket.hours === 0 && bucket.problems ? 'No hours logged' : fewer
    const total = rates?.reduce((all, part) => all + part.value, 0) ?? 0
    const kinds = bucket.problems ? STABILITY_PROBLEMS.filter(kind => bucket.problems![kind]).map(kind => whole(bucket.problems![kind]) + ' ' + STABILITY_PROBLEM_LABELS[kind]).join(', ') : ''
    return { key: bucket.start, label: bucket.label, partial: bucket.partial, gap, segments: rates ?? [],
      describe: bucket.label + ': ' + (gap ?? rate(total) + ' problems per 100 hours' + (kinds ? ' (' + kinds + ')' : ', none logged') + ' over ' + hoursText(bucket.hours!) + ' hours' + (bucket.sharers != null ? ' from ' + plural(bucket.sharers, 'sharer') : '')) + (bucket.partial ? partialWord(false) : '') }
  })

  const dropoutMax = niceMax(Math.max(.01, ...days.map(bucket => bucket.dropoutShare ?? 0)))
  const dropoutColumns: Column[] = days.map(bucket => ({ key: bucket.start, label: bucket.label, partial: bucket.partial, gap: bucket.dropoutShare == null ? fewer : null,
    segments: bucket.dropoutShare == null ? [] : [{ series: 'dropout', value: bucket.dropoutShare }],
    describe: bucket.label + ': ' + (bucket.dropoutShare == null ? fewer + ' or no frame timing' : share(bucket.dropoutShare) + ' of 5-minute windows had a late audio frame') + (bucket.partial ? partialWord(false) : '') }))

  const syncDays = data.syncs.map((day, index) => ({ ...day, label: dayLabel(day.day), partial: index === data.syncs.length - 1 }))
  const syncMax = niceMax(Math.max(1, ...syncDays.map(day => day.kept + day.failed + day.undone)))
  const syncColumns: Column[] = syncDays.map(day => ({ key: day.day, label: day.label, partial: day.partial, gap: null,
    segments: SYNC_SERIES.map(({ series }) => ({ series, value: day[series] })),
    describe: day.label + ': ' + plural(day.started, 'sync') + ' started, ' + whole(day.kept) + ' kept, ' + whole(day.failed) + ' failed, ' + whole(day.undone) + ' undone' + (day.partial ? partialWord(false) : '') }))
  const week = data.syncs.slice(-7), weekSum = (key: 'started' | 'kept' | 'failed' | 'undone') => week.reduce((total, day) => total + day[key], 0)
  const started = weekSum('started'), kept = weekSum('kept')

  const live = data.live.loadLastHour, liveSharers = data.live.sharersLastHour
  const resolutionControl = <div className="statistics-resolution" role="group" aria-label="Load period">
    <button type="button" aria-pressed={resolution === 'hours'} onClick={() => setResolution('hours')}>48 hours</button>
    <button type="button" aria-pressed={resolution === 'days'} onClick={() => setResolution('days')}>30 days</button></div>
  const loadBuckets = resolution === 'hours' ? hours : days
  const hidden = <span className="stability-hidden">{fewer}</span>

  return <div className="stability-page" aria-busy={loading}>
    {intro(<span className={'stability-live' + (fresh ? '' : ' is-paused')}><span className="stability-live-dot" aria-hidden="true" />{fresh ? 'Live' : 'Paused'}</span>)}
    <p className="stability-status">
      <span>Updated {timeLabel(data.generatedAt)} ({ago(age)}) · computed every 5 minutes · {dayLabel(data.from)} – {dayLabel(data.to)} UTC</span></p>
    {error && <p className="file-error" role="alert">Couldn’t update: {error} Showing the figures from {timeLabel(data.generatedAt)}.</p>}
    {nobody && <p className="service-note stability-nobody">Fewer than {data.minSharers} people share diagnostics yet, so the figures below stay hidden until more do. USB sync counts come from everyone and show already.</p>}

    <dl className="stability-tiles">
      <div><dt>People sharing</dt><dd>{data.totals.sharers == null ? hidden : whole(data.totals.sharers)}</dd>
        <small>Last 30 days · {liveSharers == null ? 'fewer than ' + data.minSharers + ' with a unit connected in the last hour' : whole(liveSharers) + ' with a unit connected in the last hour'}</small></div>
      <div><dt>Hours logged</dt><dd>{data.totals.hours == null ? hidden : hoursText(data.totals.hours)}</dd><small>Time the units were on, from their own logs, on the days shown</small></div>
      <div><dt>Problems per 100 hours</dt><dd>{data.totals.problemsPer100h == null ? hidden : rate(data.totals.problemsPer100h)}</dd>
        <small>{data.totals.problems ? plural(sum(data.totals.problems), 'problem') + ' logged: ' + STABILITY_PROBLEMS.map(kind => whole(data.totals.problems![kind]) + ' ' + PROBLEM_WORDS[kind]).join(', ') : 'Freezes, crashes, DSP stalls, overloads and skipped tracks'}</small></div>
      <div><dt>USB syncs kept, 7 days</dt><dd>{started ? Math.round(kept / started * 100) + '%' : 'No syncs yet'}</dd>
        <small>{whole(kept)} kept of {plural(started, 'sync')} started · {whole(weekSum('failed'))} failed · {whole(weekSum('undone'))} undone · everyone</small></div>
    </dl>

    <section className="stability-section" aria-labelledby="stability-load-title">
      <h2 id="stability-load-title">Load</h2>
      <p className="stability-lead">{live && liveSharers != null
        ? <>Last hour, across {plural(liveSharers, 'sharer')} with a unit connected: the CPU averages <strong>{percent(live.cpuMean)}</strong> and the busier DSP <strong>{percent(live.dspMean)}</strong>.</>
        : <>Live load shows once at least {data.minSharers} sharers have a unit connected in the same hour.</>}{' '}
        The CPU runs the screen, the sequencer and the modules’ code; each DSP runs the sound of four tracks, and the busier of the two counts. Both are read from 5-minute averages, so a shorter spike is smoothed out; busy is the level 95% of those averages stayed at or under.</p>
      <div className="stability-pair">
        <LoadChart title="CPU" buckets={loadBuckets} hourly={resolution === 'hours'} mean="cpuMean" p95="cpuP95" tools={resolutionControl} fewer={fewer} />
        <LoadChart title="DSP, busier core" buckets={loadBuckets} hourly={resolution === 'hours'} mean="dspMean" p95="dspP95" fewer={fewer} />
      </div>
      <p className="stability-chart-note">{resolution === 'hours' ? '48 hours: live readings from units connected to the site, every 30 seconds.' : '30 days: the units’ own 5-minute logs, which also cover time they ran without a computer.'}</p>
    </section>

    <section className="stability-section" aria-labelledby="stability-problems-title">
      <h2 id="stability-problems-title">Problems and dropouts</h2>
      <div className="stability-pair">
        <ColumnChart fewer={fewer} title="Problems per 100 hours" scale={'Per UTC day · scale 0–' + rate(problemMax)} columns={problemColumns} max={problemMax} format={rate} legend={PROBLEM_SERIES}
          empty={problemColumns.every(column => column.gap) ? fewer + ' in these 30 days, so there are no problem rates to show yet.' : undefined}
          table={{ head: ['Day', 'Per 100 hours', 'Hours', ...STABILITY_PROBLEMS.map(kind => STABILITY_PROBLEM_LABELS[kind])], rows: days.map((bucket, index) => [bucket.label + (bucket.partial ? ' (so far)' : ''),
            problemRates[index] ? rate(problemRates[index]!.reduce((total, part) => total + part.value, 0)) : problemColumns[index].gap!, bucket.hours == null ? fewer : hoursText(bucket.hours),
            ...STABILITY_PROBLEMS.map(kind => bucket.problems ? whole(bucket.problems[kind]) : fewer)]) }}
          note="Problems count by the day the site received the unit’s log, which can be later than the day they happened if the unit ran without a computer." />
        <ColumnChart fewer={fewer} title="Audio dropouts" scale={'Share of 5-minute windows with a late audio frame, per UTC day · scale 0–' + share(dropoutMax)} columns={dropoutColumns} max={dropoutMax} format={share}
          empty={dropoutColumns.every(column => column.gap) ? fewer + ' with frame timing in these 30 days, so there are no dropouts to show yet.' : undefined}
          table={{ head: ['Day', 'Windows with a dropout'], rows: days.map(bucket => [bucket.label + (bucket.partial ? ' (so far)' : ''), bucket.dropoutShare == null ? fewer : share(bucket.dropoutShare)]) }}
          note="A window counts when two audio frames were more than 515 µs apart: one frame takes 363 µs, and past about 515 µs the DSPs run short of sound. Bases before frame timing leave gaps too." />
      </div>
    </section>

    <section className="stability-section" aria-labelledby="stability-syncs-title">
      <h2 id="stability-syncs-title">USB syncs</h2>
      <ColumnChart fewer={fewer} title="Syncs per day" scale={'Every USB sync from this site, per UTC day · scale 0–' + whole(syncMax)} columns={syncColumns} max={syncMax} format={value => whole(Math.round(value))} legend={[...SYNC_SERIES]}
        table={{ head: ['Day', 'Started', 'Kept', 'Failed', 'Undone'], rows: syncDays.map(day => [day.label + (day.partial ? ' (so far)' : ''), whole(day.started), whole(day.kept), whole(day.failed), whole(day.undone)]) }}
        note="These counts come from everyone who syncs, sharing diagnostics or not, and carry no identifier, so they show without the 5-sharer rule. Failed includes cancelled syncs." />
    </section>

    <section className="stability-section" aria-labelledby="stability-bases-title">
      <h2 id="stability-bases-title">By base version</h2>
      {data.bases.length ? <div className="stability-table is-open"><table>
        <caption className="sr-only">Figures by base version, 30 days</caption>
        <thead><tr><th scope="col">Base</th><th scope="col">Running it now</th><th scope="col">Hours logged</th><th scope="col">Problems per 100 hours</th><th scope="col">Syncs kept</th></tr></thead>
        <tbody>{data.bases.map(base => <tr key={base.version}><th scope="row">{base.label}</th>
          <td>{base.sharers == null ? hidden : plural(base.sharers, 'sharer')}</td>
          <td>{base.hours == null ? hidden : hoursText(base.hours)}</td>
          <td>{base.problemsPer100h == null ? hidden : rate(base.problemsPer100h)}</td>
          <td>{base.syncs == null ? hidden : whole(base.syncs.kept) + ' of ' + whole(base.syncs.started) + (base.syncs.failed ? ' · ' + whole(base.syncs.failed) + ' failed' : '')}</td></tr>)}</tbody>
      </table></div> : <p className="stability-empty">No base version has {data.minSharers} sharers behind it yet.</p>}
      <p className="stability-chart-note">Every layout of a version counts together. Running it now counts sharers whose latest report came from that base; the other columns count what was logged while it ran, so a base people have moved on from keeps its history.</p>
    </section>

    {invite && <ShareCall {...invite}/>}
    <details className="statistics-definitions stability-definitions"><summary>How these figures are counted</summary>
      <p>Everything except the USB sync counts comes from the diagnostics members and visitors chose to share: reports from the last 30 days, from people whose sharing is switched on. Members count once they have confirmed their email. The server adds the reports up and sends this page only the totals; no report, account, guest ID, module list or development base leaves it.</p>
      <p>Each figure, and each day or hour of a chart, shows only when at least {data.minSharers} different sharers stand behind it. Below that it says “{fewer}” or leaves a hatched gap, never a zero. No figure can be worked out from the others either: the 30-day totals add up only the days that show, and a base’s figure stays hidden too when fewer than {data.minSharers} sharers would be left outside the bases that show.</p>
      <p>Hours, daily load, problems and dropouts come from the small log the Octatrack keeps of its own, also while no computer is connected, which the site receives at the next connection. They are placed by the time the site received them, so they can arrive up to about 15 minutes late, or days late for a unit that ran on its own. The 48-hour load comes from units connected to the site at the time.</p>
      <p>People sharing counts accounts and browsers: someone who shares from several browsers, or signed in and signed out, counts more than once, and one person with several units counts once. USB sync counts come from everyone who syncs, without any identifier.</p>
      <p>This page measures the units and the base. It is not the per-module grades on library cards: <a href="#faq/mods-stability">Are the mods stable?</a> explains those. What a report contains is in <a href="#faq/diagnostics">What do diagnostics send?</a> and the <a href="#privacy">privacy notice</a>.</p>
    </details>
  </div>
}
