// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useId, useState, type ReactNode } from 'react'
import { useStability } from './useStability'
import { StabilityLinks } from './StabilityLinks'
import {
  STABILITY_PAUSED_MINUTES, STABILITY_PROBLEMS, STABILITY_PROBLEM_LABELS, STABILITY_WARNINGS,
  hasStability, type MachineDay, type MachineStability, type PublicStability, type StabilityAnswer, type StabilityDay, type StabilityProblem, type StabilityWarning,
} from './stability-contract'
import { adminHref } from './admin-navigation'
import { percent } from '../config/octatrack-load'
import { columnKeyDown, columnPath, nextColumn } from '../components/chart-columns'
import { availableModules } from '../catalog/availability'
import { machineOverview } from '../overview/overview'
import { deviceHref, deviceTitle, type DeviceProfile } from '../devices/registry'
import baseReleases from '../../sdk/machines/octatrack/base-releases.json' with { type: 'json' }
import './stability-admin.css'

const DEFAULT = 'octatrack'
/** The machines in the order and with the names of the site's machine overview (#overview). */
const MACHINES: DeviceProfile[] = machineOverview(availableModules(false)).machines.map(machine => machine.device)
/** The machine a route or tab names, the Octatrack when it names none. */
const stabilityMachine = (machine?: string | null) => MACHINES.find(device => device.id === machine) ?? MACHINES.find(device => device.id === DEFAULT)!
const stabilityHref = (machine: string) => adminHref('stability') + (machine === DEFAULT ? '' : '?machine=' + encodeURIComponent(machine))

/** The UTC day each published base version was released (sdk/machines/octatrack/base-releases.json), as versions by day. */
const RELEASES = new Map<string, string[]>()
for (const [version, day] of Object.entries((baseReleases as { releases: Record<string, string> }).releases)) RELEASES.set(day, [...RELEASES.get(day) ?? [], version])
const releaseText = (versions: string[]) => versions.map(version => 'Base ' + version + ' released').join(', ')

/** #admin/stability: how units run, from the diagnostics people chose to share (GET /api/admin/stability). `machine` is
 * the route's ?machine=, the Octatrack when absent or unknown. Share makes a private read-only link (StabilityLinks). */
export function StabilityAdmin({ machine }: { machine?: string | null }) {
  const selected = stabilityMachine(machine)
  const stability = useStability(hasStability(selected.id), undefined, selected.id)
  return <div className="stability-admin">
    <StabilityLinks />
    <StabilityMachines selected={selected.id} stability={stability} onSelect={id => { window.location.hash = stabilityHref(id) }} />
  </div>
}

/** The machine tabs and the open machine's panel, with a placeholder only for devices without logs. Shared
 * by the admin view and a share link's read-only view (StabilityView.tsx); `onSelect` opens another machine. */
export function StabilityMachines({ selected, stability, onSelect }: {
  selected?: string | null; stability: { data: StabilityAnswer | null; error: string; loading: boolean; now: number }; onSelect: (machine: string) => void
}) {
  const device = stabilityMachine(selected), panel = useId() + '-panel'
  const { data, ...status } = stability
  return <>
    <MachineTabs selected={device.id} panel={panel} onSelect={onSelect} />
    <div role="tabpanel" id={panel} aria-labelledby={'stability-tab-' + device.id}>
      {device.id === DEFAULT ? <StabilityReport {...status} data={data && !('machine' in data) ? data : null} />
        : hasStability(device.id) ? <MachineReport key={device.id} {...status} title={deviceTitle(device)} data={data && 'machine' in data && data.machine === device.id ? data : null} />
          : <InConstruction device={device} />}
    </div>
  </>
}

/** One tab per machine, named as on the machine overview (variants small). Arrow keys, Home and End move between them, Enter or Space opens one. */
function MachineTabs({ selected, panel, onSelect }: { selected: string; panel: string; onSelect: (machine: string) => void }) {
  return <div className="stability-machines" role="tablist" aria-label="Machine">
    {MACHINES.map((device, index) => {
      const chosen = device.id === selected
      return <button key={device.id} type="button" role="tab" id={'stability-tab-' + device.id} aria-selected={chosen} aria-controls={panel} tabIndex={chosen ? 0 : -1}
        onClick={() => { if (!chosen) onSelect(device.id) }}
        onKeyDown={event => {
          const next = nextColumn(event.key, index, MACHINES.length)
          if (next === null) return
          event.preventDefault()
          ;(event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
        }}>
        {device.name}{!!device.variants?.length && <small> {device.variants.join(' / ')}</small>}{hasStability(device.id) && <> <span className="stability-tab-live"><span className="stability-live-dot" aria-hidden="true" />Live</span></>}
      </button>
    })}
  </div>
}

function InConstruction({ device }: { device: DeviceProfile }) {
  const title = deviceTitle(device)
  return <section className="configuration-section stability-construction" aria-labelledby="stability-construction-title">
    <div className="section-title"><h2 id="stability-construction-title">{title}</h2><span className="pill">In construction</span></div>
    <p>Modwerk doesn’t receive diagnostics from the {title} yet, so there are no stability figures for it. They appear here once its mods send a unit log like the Octatrack’s base does.</p>
    <a className="text-button" href={deviceHref(device.id)}>Open the {title} page →</a>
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
/** `releases`: the base versions released that UTC day, drawn as a marker line. */
type Column = { key: string; label: string; partial: boolean; gap: string | null; segments: Segment[]; describe: string; releases: string[] }
type LegendItem = { series: string; label: string; line?: boolean }

/** A row of columns, one button per day: arrow keys, Home and End inspect them, and a gap (fewer sharers than the
 * threshold) is hatched and named, never drawn as zero. `overlay` draws lines over the columns instead of bars. A day a
 * base version was released gets a dashed line, labelled with the version at the top, and says so in its readout, its
 * label and the table. */
function ColumnChart({ title, scale, columns, max, format, legend, overlay, table, empty, note, fewer }: {
  fewer: string; title: string; scale: string; columns: Column[]; max: number; format: (value: number) => string; legend?: LegendItem[]
  overlay?: ReactNode; table: { head: string[]; rows: string[][] }; empty?: string; note?: ReactNode
}) {
  const id = useId(), [view, setView] = useState<'chart' | 'table'>('chart'), [selection, setSelection] = useState(''), [announced, setAnnounced] = useState('')
  const found = columns.findIndex(column => column.key === selection), chosen = found >= 0 ? found : columns.length - 1, selected = columns[chosen]
  const said = (column: Column) => column.describe + (column.releases.length ? '. ' + releaseText(column.releases) : '')
  // Only what the reader picks is announced: the polling changes the readout every few minutes on its own.
  const select = (column: Column) => { setSelection(column.key); setAnnounced(said(column)) }
  const gaps = columns.some(column => column.gap)
  const marked = columns.flatMap((column, index) => column.releases.length ? [{ column, index }] : [])
  const at = (index: number) => (index + .5) / columns.length * 100 + '%'
  return <section className="stability-chart" aria-labelledby={id + '-title'}>
    <div className="stability-chart-head"><h3 id={id + '-title'}>{title}</h3>
      {!empty && <button type="button" className="text-button" aria-pressed={view === 'table'} onClick={() => setView(value => value === 'table' ? 'chart' : 'table')}>Table</button>}</div>
    {empty || !selected ? <p className="stability-empty">{empty ?? 'Nothing to show yet.'}</p> : <>
      <div className="stability-chart-body" hidden={view === 'table'}>
        <p className="statistics-scale">{scale}</p>
        {marked.length > 0 && <div className="stability-release-labels" aria-hidden="true">
          {marked.map(({ column, index }) => <span key={column.key} style={{ left: at(index) }}>{column.releases.join(' · ')}</span>)}</div>}
        <div className="stability-plot">
          <div className="stability-y" aria-hidden="true"><span>{format(max)}</span><span>{format(max / 2)}</span><span>{format(0)}</span></div>
          <div className="stability-area">
            <div className={'stability-columns' + (overlay ? ' is-line' : '')} role="group" aria-label={title + '. Use the arrow keys to inspect each column.'}
              aria-describedby={marked.length ? id + '-releases' : undefined}>
              {columns.map((column, position) => <button key={column.key} type="button"
                className={(column.gap ? 'is-gap' : '') + (column.partial ? ' is-partial' : '')} aria-pressed={position === chosen} tabIndex={position === chosen ? 0 : -1}
                aria-label={said(column)} title={said(column)} onClick={() => select(column)} onMouseEnter={() => select(column)}
                onKeyDown={event => columnKeyDown(event, position, columns.length, next => select(columns[next]))}>
                {!overlay && !column.gap && (column.segments.some(segment => segment.value > 0)
                  ? column.segments.map(segment => <span key={segment.series} data-series={segment.series} style={{ height: Math.min(100, segment.value / max * 100) + '%' }} />)
                  : <span className="stability-zero" />)}
              </button>)}
            </div>
            {overlay}
            {marked.length > 0 && <div className="stability-release-lines" aria-hidden="true">{marked.map(({ column, index }) => <i key={column.key} style={{ left: at(index) }} />)}</div>}
          </div>
        </div>
        {marked.length > 0 && <p className="sr-only" id={id + '-releases'}>{marked.map(({ column }) => column.label + ': ' + releaseText(column.releases)).join('; ')}.</p>}
        <div className="chart-dates"><span>{columns[0].label}</span><span>{columns.at(-1)!.label}{columns.at(-1)!.partial ? ' · so far' : ''}</span></div>
        {(legend || gaps || marked.length > 0) && <ul className="stability-legend">{legend?.map(item => <li key={item.series} data-series={item.series} className={item.line ? 'is-line' : undefined}><i aria-hidden="true" />{item.label}</li>)}
          {gaps && <li className="is-gap-key"><i aria-hidden="true" />Hatched: {fewer.toLowerCase()}</li>}
          {marked.length > 0 && <li className="is-release-key"><i aria-hidden="true" />Base version released</li>}</ul>}
        <p className="statistics-selected" aria-hidden="true">{said(selected)}</p>
        <p className="sr-only" aria-live="polite">{announced}</p>
      </div>
      <div className="stability-table" hidden={view === 'chart'}><table><caption className="sr-only">{title}</caption>
        <thead><tr>{[...table.head, ...marked.length ? ['Base released'] : []].map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
        <tbody>{table.rows.map((cells, index) => <tr key={index}>{[...cells, ...marked.length ? [releaseText(columns[index].releases)] : []].map((cell, position) => position ? <td key={position}>{cell}</td> : <th key={position} scope="row">{cell}</th>)}</tr>)}</tbody></table></div>
    </>}
    {note && <p className="stability-chart-note">{note}</p>}
  </section>
}


/** Each series names its own denominator. A missing series stays hatched even if another
 * stream from the same instrument reached the publication threshold that day. */
function MachineChart({ title, data, series, value, format = whole, detail, note, percentScale = false }: {
  title: string; data: MachineStability; series: string; value: (day: MachineDay) => number | null
  format?: (n: number) => string; detail: (day: MachineDay) => string; note: string; percentScale?: boolean
}) {
  const fewer = `Fewer than ${data.minSharers} members with readings`
  const rows = data.daily.map(day => {
    const n = value(day), label = dayLabel(day.start), name = label + (day.closed ? '' : ' (so far)')
    const text = n === null ? fewer : format(n), context = n === null ? '' : detail(day)
    const column: Column = { key: day.start, label, partial: !day.closed, releases: [], gap: n === null ? fewer : null,
      segments: n === null ? [] : [{ series, value: n }], describe: name + ': ' + text + (context ? ' · ' + context : '') }
    return { column, cells: [name, text, context], n }
  })
  const peak = Math.max(0, ...rows.map(row => row.n ?? 0))
  const max = percentScale && peak <= 100 ? 100 : niceMax(peak)
  return <ColumnChart title={title} columns={rows.map(row => row.column)} max={max} format={format} fewer={fewer}
    scale={'Per UTC day · scale 0–' + format(max)} note={note}
    empty={rows.every(row => row.n === null) ? fewer + ' in any day so far.' : undefined}
    table={{ head: ['Day', title, 'Coverage'], rows: rows.map(row => row.cells) }} />
}

const asPercent = (n: number) => fixed(n, 1) + '%'
const logged = (day: MachineDay) => plural(day.log!.windows, 'window')
const sampled = (day: MachineDay) => plural(day.readings!.count, 'reading')
const hours = (n: number) => hoursText(n) + ' h'

function MachineReport({ title, data, error, loading, now }: {
  title: string; data: MachineStability | null; error: string; loading: boolean; now: number
}) {
  const through = data?.through, fresh = !error && through && now - Date.parse(through) <= STABILITY_PAUSED_MINUTES * 60000
  const dt2 = data?.machine === 'digitakt-ii'
  const windows = data?.daily.reduce((n, d) => n + (d.log?.windows ?? 0), 0) ?? 0
  const freezes = data?.daily.reduce((n, d) => n + (d.log?.freezes ?? 0), 0) ?? 0
  const timing = data?.daily.reduce((n, d) => n + (d.timing?.windows ?? 0), 0) ?? 0
  const slow = data?.daily.reduce((n, d) => n + (d.timing?.slow ?? 0), 0) ?? 0
  const empty = <span className="stability-hidden">Waiting for data</span>
  return <>
    <section className="configuration-section stability-summary" aria-labelledby="stability-units-title" aria-busy={loading}>
      <div className="section-title"><div><h2 id="stability-units-title">{title} units</h2>
        {data && <p className="service-note stability-status">{through ? 'Counted up to ' + timeLabel(through) : 'Waiting for the first hour'} · {dayLabel(data.from)} – {dayLabel(data.to)} UTC</p>}
      </div>
      {data && <span className={'stability-live' + (fresh ? '' : ' is-paused')}><span className="stability-live-dot" aria-hidden="true" />{fresh ? 'Updated hourly' : 'Catching up'}</span>}</div>
      {loading && <p role="status">Loading the stability figures…</p>}
      {error && <p className="file-error" role="alert">{error} {data && 'Showing the last figures received.'}</p>}
      {data && <>
        <p className="stability-intro">Each chart needs at least {data.minSharers} verified members sharing that measurement on this machine in one UTC day. Guests can add readings. Administrators and developers are excluded.</p>
        <dl className="stability-tiles">
          <div><dt>Hours logged</dt><dd>{windows ? hoursText(windows / 12) : empty}</dd><small>{windows ? plural(windows, 'five-minute window') : 'Complete five-minute windows only'}</small></div>
          <div><dt>UI freezes</dt><dd>{windows ? whole(freezes) : empty}</dd><small>Logged when the screen responds again after at least five seconds</small></div>
          <div><dt>Windows with a UI gap ≥1 s</dt><dd>{timing ? share(slow / timing) : empty}</dd><small>{timing ? whole(slow) + ' of ' + plural(timing, 'timed window') : 'Only windows with UI timing'}</small></div>
        </dl>
      </>}
    </section>
    {data && <>
      <section className="configuration-section stability-section" aria-labelledby="stability-log-title">
        <h2 id="stability-log-title">Device log</h2>
        <p className="stability-lead">The log starts over at power-on. A freeze that ends in a restart can be lost. Dates show when the site received each record.</p>
        <div className="stability-pair">
          <MachineChart title="Hours logged" data={data} series="hours" format={hours} value={d => d.log ? d.log.windows / 12 : null} detail={logged}
            note="Each complete window adds five minutes, including time away from the computer." />
          <MachineChart title="UI freezes" data={data} series="freeze" value={d => d.log?.freezes ?? null} detail={d => hours(d.log!.windows / 12)}
            note="A freeze means the screen stopped updating for at least five seconds." />
          <MachineChart title="Windows with a UI gap ≥1 s" data={data} series="gap" format={asPercent}
            value={d => d.timing ? 100 * d.timing.slow / d.timing.windows : null} detail={d => whole(d.timing!.slow) + ' of ' + plural(d.timing!.windows, 'window')}
            note="The longest pause between screen updates reached one second at least once in the window." />
          {!dt2 && <MachineChart title="High CPU load" data={data} series="hot" value={d => d.log?.hot ?? null} detail={logged}
            note="Times the device logged CPU load at or above 90%." />}
        </div>
      </section>
      <section className="configuration-section stability-section" aria-labelledby="stability-load-title">
        <h2 id="stability-load-title">{dt2 ? 'Live load samples' : 'CPU load'}</h2>
        {dt2 ? <>
          <p className="stability-lead">These optional half-second readings come from the open device page. They can capture changes and spikes. They add no logged hours.</p>
          <div className="stability-pair">{(['cpuMean', 'dspMean'] as const).map(metric =>
            <MachineChart key={metric} title={metric === 'cpuMean' ? 'Sampled CPU' : 'Sampled DSP'} data={data} series={metric} format={asPercent} percentScale
              value={d => d.readings ? d.readings[metric] / 10 : null} detail={sampled} note="Mean of fresh readings with both meters complete." />)}
          </div>
        </> : <MachineChart title="Average CPU" data={data} series="cpuMean" format={asPercent} percentScale
          value={d => d.log?.cpuMean == null ? null : d.log.cpuMean / 10} detail={logged} note="Mean of the five-minute CPU readings in the device log." />}
      </section>
      <details className="statistics-definitions stability-definitions"><summary>How these figures are counted</summary>
        <p>Each update waits for {data.minSharers} eligible members per machine and measurement. Hatching marks days without enough data. A zero means the devices logged time and reported none of that event.</p>
        <p>Figures cover 30 UTC days. At day close the server keeps only anonymous totals and drops unpublished readings. These logs identify a set or controller, so the charts combine builds without assigning them to a base version.</p>
      </details>
    </>}
  </>
}

type Labelled = StabilityDay & { label: string; partial: boolean; releases: string[] }
const soFar = (day: Labelled) => day.partial ? ', day so far' : ''
const dayCell = (day: Labelled) => day.label + (day.partial ? ' (so far)' : '')

function LoadChart({ title, days, mean, p95, fewer }: { title: string; days: Labelled[]; mean: 'cpuMean' | 'dspMean'; p95: 'cpuP95' | 'dspP95'; fewer: string }) {
  const columns: Column[] = days.map(day => {
    const gap = day[mean] == null && day[p95] == null ? fewer : null
    return { key: day.start, label: day.label, partial: day.partial, gap, segments: [], releases: day.releases,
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
    return { key: day.start, label: day.label, partial: day.partial, gap, segments: parts ?? [], releases: day.releases,
      describe: day.label + ': ' + (gap ?? rate(total) + ' ' + noun + ' per 100 hours' + (found ? ' (' + found + ')' : ', none logged') + ' over ' + hoursText(day.hours!) + ' hours') + soFar(day) }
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

const INTRO = 'How Modwerk Octatrack units are running, from the diagnostics members and visitors chose to share. These are anonymous totals only: no report, name or unit is shown. New figures are added once an hour, and only in batches that at least 5 members stand behind; administrators and developers are left out.'

/** Pure rendering of one answer, kept apart from the polling so its markup can be tested without a backend. */
export function StabilityReport({ data, error, loading, now, polling = true }: { data: PublicStability | null; error: string; loading: boolean; now: number; polling?: boolean }) {
  const summary = (status: ReactNode, badge: ReactNode, body: ReactNode) => <section className="configuration-section stability-summary" aria-labelledby="stability-units-title" aria-busy={loading}>
    <div className="section-title"><div><h2 id="stability-units-title">Octatrack units</h2>{status}</div>{badge}</div>
    <p className="stability-intro">{INTRO}</p>
    {body}
  </section>
  if (!data) return summary(null, null,
    error ? <><p className="file-error" role="alert">{error}</p>{polling && <p className="service-note">The view tries again every 30 seconds.</p>}</> : <p role="status">Loading the stability figures…</p>)

  const fewer = `Fewer than ${data.minSharers} members`
  const through = data.through ? Date.parse(data.through) : null, fresh = !error && through !== null && now - through <= STABILITY_PAUSED_MINUTES * 60000
  const days: Labelled[] = data.daily.map(day => ({ ...day, label: dayLabel(day.start), partial: !day.closed, releases: RELEASES.get(day.start) ?? [] }))
  const nobody = days.every(day => !day.shown)
  const hidden = <span className="stability-hidden">{fewer}</span>
  const { totals } = data

  return <>
    {summary(<p className="service-note stability-status">{through === null ? 'No hour counted yet' : <>Counted up to {timeLabel(data.through!)} ({ago(now - through)})</>} · {dayLabel(data.from)} – {dayLabel(data.to)} UTC</p>,
      <span className={'stability-live' + (fresh ? '' : ' is-paused')}><span className="stability-live-dot" aria-hidden="true" />{fresh ? 'Updated hourly' : 'Paused'}</span>,
      <>
        {error && <p className="file-error" role="alert">Couldn’t update: {error} Showing the figures counted up to {data.through ? timeLabel(data.through) : 'now'}.</p>}
        {nobody && <p className="service-note stability-nobody">No day has {data.minSharers} sharing members behind it yet, so the figures below stay hidden until more people share.</p>}
        <dl className="stability-tiles">
          <div><dt>Hours logged</dt><dd>{totals.hours == null ? hidden : hoursText(totals.hours)}</dd><small>Time the units were on, from their own logs, on the days shown</small></div>
          <div><dt>Problems per 100 hours</dt><dd>{totals.problemsPer100h == null ? hidden : rate(totals.problemsPer100h)}</dd>
            <small>{totals.problems ? plural(sum(totals.problems), 'problem') + ': ' + STABILITY_PROBLEMS.map(kind => whole(totals.problems![kind]) + ' ' + PROBLEM_WORDS[kind]).join(', ') : 'UI freezes, crashes and DSP stalls'}</small></div>
          <div><dt>Load warnings per 100 hours</dt><dd>{totals.warningsPer100h == null ? hidden : rate(totals.warningsPer100h)}</dd>
            <small>{totals.warnings ? STABILITY_WARNINGS.map(kind => whole(totals.warnings![kind]) + ' ' + PROBLEM_WORDS[kind]).join(', ') : 'Times the guards stepped in to protect the unit'}</small></div>
        </dl>
      </>)}

    <section className="configuration-section stability-section" aria-labelledby="stability-load-title">
      <h2 id="stability-load-title">Load</h2>
      <p className="stability-lead">The CPU runs the screen, the sequencer and the modules’ code; each DSP runs the sound of four tracks, and the busier of the two counts. Both come from the units’ own 5-minute logs, which also cover time they ran without a computer, so a shorter spike is smoothed out; busy is the level 95% of those averages stayed at or under.</p>
      <div className="stability-pair">
        <LoadChart title="CPU" days={days} mean="cpuMean" p95="cpuP95" fewer={fewer} />
        <LoadChart title="DSP, busier core" days={days} mean="dspMean" p95="dspP95" fewer={fewer} />
      </div>
    </section>

    <section className="configuration-section stability-section" aria-labelledby="stability-problems-title">
      <h2 id="stability-problems-title">Problems and load warnings</h2>
      <p className="stability-lead">Problems are what a musician notices: the screen freezing, a crash, or the sound stopping when a DSP stalls. Load warnings are the base’s guards at work: the load reached 90%, or the frame guard skipped a track’s effects for a moment so the sound kept running. A warning means the guards protected the unit, not that something broke.</p>
      <div className="stability-pair">
        <RateChart title="Problems per 100 hours" kinds={STABILITY_PROBLEMS} pick={day => day.problems} noun="problems" days={days} fewer={fewer}
          note="Counted by the day the site received the unit’s log, which can be later than the day they happened if the unit ran without a computer." />
        <RateChart title="Load warnings per 100 hours" kinds={STABILITY_WARNINGS} pick={day => day.warnings} noun="warnings" days={days} fewer={fewer}
          note="Times the guards stepped in. They keep the unit playing; many in a row point to a set that asks a lot of the CPU or the DSPs." />
      </div>
    </section>

    <section className="configuration-section stability-section" aria-labelledby="stability-dropouts-title">
      <h2 id="stability-dropouts-title">Audio dropouts</h2>
      <DropoutChart days={days} fewer={fewer} />
    </section>

    <section className="configuration-section stability-section" aria-labelledby="stability-bases-title">
      <h2 id="stability-bases-title">By base version</h2>
      {data.bases.length ? <div className="stability-table is-open"><table>
        <caption className="sr-only">Figures by base version, 30 days</caption>
        <thead><tr><th scope="col">Base</th><th scope="col">Hours logged</th><th scope="col">Problems per 100 hours</th><th scope="col">Load warnings per 100 hours</th></tr></thead>
        <tbody>{data.bases.map(base => <tr key={base.version}><th scope="row">{base.label}</th>
          <td>{base.hours == null ? hidden : hoursText(base.hours)}</td>
          <td>{base.problemsPer100h == null ? hidden : rate(base.problemsPer100h)}</td>
          <td>{base.warningsPer100h == null ? hidden : rate(base.warningsPer100h)}</td></tr>)}</tbody>
      </table></div> : <p className="stability-empty">No base version has had {data.minSharers} sharing members on one full day yet.</p>}
      <p className="stability-chart-note">Every layout of a version counts together, from full UTC days only. A base shows for a day when at least {data.minSharers} members ran it; when fewer than {data.minSharers} would be left on the bases that don’t show, the smallest one is left out that day too. The dashed lines on the charts mark the UTC day each base version was released.</p>
    </section>

    <details className="statistics-definitions stability-definitions"><summary>How these figures are counted</summary>
      <p>Everything comes from the diagnostics members and visitors chose to share, from people whose sharing is switched on. Once an hour the server adds up the reports it received in the previous hour and keeps only anonymous totals; this view never sees a report, account, guest ID or module list.</p>
      <p>Only members count towards the {data.minSharers}: verified, not suspended, and not developers, administrators, module authors or maintainers. Visitors without an account add their figures but never count towards the {data.minSharers}. A new hour is added to its day only once the hours still waiting come from at least {data.minSharers} such members who logged time, so two updates in a row always differ by {data.minSharers} people or more. Hours still waiting when a day ends, or from someone who stops sharing, are left out.</p>
      <p>Developer accounts and units on development builds (any base that is not a published version) are left out entirely, so the figures show what musicians get. Each start of a unit counts under the base it ran, also when its log reaches the site after an update.</p>
      <p>Each day is frozen once it is over: reports withdrawn or deleted later don’t change it, and days drop off after 30 days. The hours, load, problems and dropouts come from the small log the Octatrack keeps of its own, also while no computer is connected, which the site receives at the next connection; a log record counts once, in the hour the site first received it, however often it is sent again. Dropouts weigh every sharer the same, so one unit can’t make a spike; problem and warning rates add up everyone’s incidents over everyone’s hours.</p>
      <p>These figures measure the units and the base. They are not the per-module grades on library cards: <a href="#faq/mods-stability">Are the mods stable?</a> explains those. What a report contains is in <a href="#faq/diagnostics">What do diagnostics send?</a> and the <a href="#privacy">privacy notice</a>.</p>
    </details>
  </>
}

function DropoutChart({ days, fewer }: { days: Labelled[]; fewer: string }) {
  const max = 1 // the whole of the time, so a day's bar shows its true share
  const why = (day: Labelled) => day.partial ? 'shown once the day is over' : fewer + ' with frame timing'
  const columns: Column[] = days.map(day => ({ key: day.start, label: day.label, partial: day.partial, gap: day.dropoutShare == null ? why(day) : null, releases: day.releases,
    segments: day.dropoutShare == null ? [] : [{ series: 'dropout', value: day.dropoutShare }],
    describe: day.label + ': ' + (day.dropoutShare == null ? why(day) : share(day.dropoutShare) + ' of 5-minute windows had a late audio frame, on average per sharer') }))
  return <ColumnChart fewer={fewer} title="Windows with a dropout" scale={'Share of 5-minute windows with a late audio frame, the mean over sharers, per full UTC day · scale 0–' + share(max)} columns={columns} max={max} format={share}
    empty={columns.every(column => column.gap) ? 'No full day has enough sharing members with frame timing yet, so there are no dropouts to show.' : undefined}
    table={{ head: ['Day', 'Windows with a dropout'], rows: days.map(day => [dayCell(day), day.dropoutShare == null ? why(day) : share(day.dropoutShare)]) }}
    note="A window counts when two audio frames were more than 515 µs apart: one frame takes 363 µs, and past about 515 µs the DSPs run short of sound. Each sharer’s own share counts once, so one unit can’t make a spike; bases before frame timing leave gaps." />
}
