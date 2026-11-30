import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { STABILITY_DAYS, STABILITY_HOURS, STABILITY_MIN_SHARERS, type PublicStability, type StabilityBucket } from '../community/stability-contract'
import { StabilityReport } from './StabilityPage'
import { columnPath } from './chart-columns'

const NOW = Date.parse('2026-11-30T12:32:00.000Z')
const day = (index: number) => new Date(Date.parse('2026-11-01T00:00:00Z') + index * 86400000).toISOString().slice(0, 10)
const hour = (index: number) => new Date(Date.parse('2026-11-28T13:00:00Z') + index * 3600000).toISOString().slice(0, 13) + ':00:00Z'
const hidden = (start: string): StabilityBucket => ({ start, sharers: null, hours: null, problems: null, cpuMean: null, cpuP95: null, dspMean: null, dspP95: null, dropoutShare: null })
const full = (start: string, index: number): StabilityBucket => ({ start, sharers: 6 + index % 3, hours: 40.5 + index, problems: { freeze: index % 2, crash: index % 5 === 0 ? 1 : 0, stall: 0, hot: 2, shed: 0 },
  cpuMean: 520 + index, cpuP95: 640, dspMean: 610, dspP95: 760, dropoutShare: index % 4 ? 0.0125 : 0 })
const syncs = (count: number) => Array.from({ length: STABILITY_DAYS }, (_, index) => ({ day: day(index), started: count, kept: Math.max(0, count - 1), failed: count ? 1 : 0, undone: 0 }))

function data(kind: 'full' | 'hidden' | 'mixed'): PublicStability {
  const pick = (start: string, index: number) => kind === 'full' || kind === 'mixed' && index % 3 ? full(start, index) : hidden(start)
  return {
    generatedAt: '2026-11-30T12:30:00.000Z', minSharers: STABILITY_MIN_SHARERS, from: day(0), to: day(STABILITY_DAYS - 1),
    live: kind === 'hidden' ? { sharersLastHour: null, loadLastHour: null } : { sharersLastHour: 7, loadLastHour: { cpuMean: 534, cpuP95: 660, dspMean: 612, dspP95: 780 } },
    totals: kind === 'hidden' ? { sharers: null, hours: null, problems: null, problemsPer100h: null }
      : { sharers: 12, hours: 1534.6, problems: { freeze: 3, crash: 1, stall: 0, hot: 9, shed: 2 }, problemsPer100h: 0.98 },
    daily: Array.from({ length: STABILITY_DAYS }, (_, index) => pick(day(index), index)),
    hourly: Array.from({ length: STABILITY_HOURS }, (_, index) => pick(hour(index), index)),
    syncs: syncs(kind === 'hidden' ? 0 : 4),
    bases: kind === 'hidden' ? [] : [
      { version: '0.8.4', label: 'Base 0.8.4', sharers: 9, hours: 1200.2, problemsPer100h: 0.75, syncs: { started: 40, kept: 37, failed: 2 } },
      { version: 'other', label: 'Older or development bases', sharers: null, hours: 210, problemsPer100h: null, syncs: null },
    ],
  }
}
const render = (value: PublicStability | null, error = '', loading = false, polling = true) => renderToStaticMarkup(createElement(StabilityReport, { data: value, error, loading, now: NOW, polling }))
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('Stability report', () => {
  it('shows formatted totals, charts with a column per day and hour, and the base table', () => {
    const html = render(data('full')), words = text(html)
    expect(html).toContain('<h1>Stability</h1>')
    expect(words).toContain('Live'); expect(words).toContain('Updated'); expect(words).toContain('2 minutes ago'); expect(words).toContain('computed every 5 minutes')
    expect(words).toMatch(/People sharing 12 /); expect(words).toContain('7 with a unit connected in the last hour')
    expect(words).toContain('Last hour, across 7 sharers with a unit connected')
    expect(words).toContain('1,535'); expect(words).toContain('0.98')
    // 7 days of 4 started and 3 kept
    expect(words).toContain('USB syncs kept, 7 days 75%'); expect(words).toContain('21 kept of 28 syncs started')
    expect(words).toContain('the CPU averages 53.4%'); expect(words).toContain('the busier DSP 61.2%')
    expect(html.match(/role="group" aria-label="CPU\./g)).toHaveLength(1)
    // Each chart has its columns: CPU and DSP at 48 hours, problems and dropouts at 30 days, syncs at 30 days.
    expect(html.match(/tabindex="-?\d"/g)?.length).toBe(STABILITY_HOURS * 2 + STABILITY_DAYS * 3)
    expect(html).toContain('aria-pressed="true">48 hours</button>')
    expect(words).toContain('Base 0.8.4'); expect(words).toContain('9 sharers'); expect(words).toContain('37 of 40 · 2 failed')
    expect(words).toContain('Older or development bases')
    expect(html).toContain('href="#faq/mods-stability"'); expect(html).toContain('href="#faq/diagnostics"'); expect(html).toContain('href="#privacy"')
    expect(html).toContain('day so far'); expect(html).toContain('hour so far')
    expect(html).not.toMatch(/NaN|undefined|Infinity|null/)
  })

  it('renders figures below the threshold as named gaps, never as zero', () => {
    const html = render(data('mixed')), words = text(html)
    expect(html).toContain('class="is-gap"')
    expect(html).toMatch(/aria-label="Nov 1: Fewer than 5 sharers"/)
    expect(words).toContain('Hatched: fewer than 5 sharers')
    expect(words).toContain('Older or development bases Fewer than 5 sharers 210 Fewer than 5 sharers Fewer than 5 sharers')
    expect(html).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('says why nothing shows while fewer than five people share, and still shows the sync counts', () => {
    const html = render(data('hidden')), words = text(html)
    expect(words).toContain('Fewer than 5 people share diagnostics yet')
    expect(words).toMatch(/People sharing Fewer than 5 sharers/)
    expect(words).toContain('Problems per 100 hours Fewer than 5 sharers')
    expect(words).toContain('No syncs yet')
    expect(words).toContain('so there is no load to show yet')
    expect(words).toContain('No base version has 5 sharers behind it yet.')
    expect(html.match(/role="group" aria-label="Syncs per day\./g)).toHaveLength(1)
    expect(html).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('shows loading, an error without figures, and keeps the last figures beside a later error', () => {
    expect(render(null, '', true)).toContain('Loading the stability figures')
    expect(text(render(null, 'Couldn’t reach the Modwerk community service.'))).toContain('Couldn’t reach the Modwerk community service. The page tries again every 30 seconds.')
    const kept = text(render(data('full'), 'Couldn’t reach the Modwerk community service.'))
    expect(kept).toContain('Couldn’t update: Couldn’t reach the Modwerk community service. Showing the figures from')
    expect(kept).toContain('Paused'); expect(kept).toMatch(/People sharing 12 /)
    // Without community services nothing polls, so the page promises no 30-second retry.
    const down = text(render(null, 'Community services are unavailable right now. The page tries again when they return.', false, false))
    expect(down).toContain('tries again when they return'); expect(down).not.toContain('The page tries again every 30 seconds')
  })

  it('shows no sharer count beside the load, whose own count can differ', () => {
    const html = render(data('full'))
    expect(html).toContain('<th scope="col">Busy (95%)</th></tr>')
    expect(html).not.toMatch(/busy [0-9.]+% · /)
    expect(text(html)).toContain('Busy: 95% of 5-minute averages at or below')
  })

  it('marks an answer older than the stored one may be as paused', () => {
    const old = { ...data('full'), generatedAt: '2026-11-30T12:00:00.000Z' }
    expect(text(render(old))).toContain('Paused'); expect(text(render(old))).toContain('32 minutes ago')
  })
})

describe('column lines', () => {
  it('breaks at gaps and draws a lone value as a dot', () => {
    expect(columnPath([500, 600, null, 250, null], 1000)).toBe('M0.5,50.00 L1.5,40.00 M3.5,75.00 l0.01,0')
    expect(columnPath([null, null], 1000)).toBe('')
  })
})
