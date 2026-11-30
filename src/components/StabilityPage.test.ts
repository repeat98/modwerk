import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { STABILITY_DAYS, STABILITY_MIN_SHARERS, type PublicStability, type StabilityDay } from '../community/stability-contract'
import { StabilityReport } from './StabilityPage'
import { columnPath } from './chart-columns'

const NOW = Date.parse('2026-11-30T13:32:00.000Z')
const day = (index: number) => new Date(Date.parse('2026-11-01T00:00:00Z') + index * 86400000).toISOString().slice(0, 10)
const hidden = (start: string, closed = true): StabilityDay => ({ start, closed, sharers: null, hours: null, problems: null, warnings: null, cpuMean: null, cpuP95: null, dspMean: null, dspP95: null, dropoutShare: null })
const full = (start: string, index: number, closed = true): StabilityDay => ({ start, closed, sharers: 6 + index % 3, hours: 40.5 + index, problems: { freeze: index % 2, crash: index % 5 === 0 ? 1 : 0, stall: 0 }, warnings: { hot: 2, shed: 0 },
  cpuMean: 520 + index, cpuP95: 640, dspMean: 610, dspP95: 760, dropoutShare: closed ? index % 4 ? 0.0125 : 0 : null })

function data(kind: 'full' | 'hidden' | 'mixed'): PublicStability {
  const pick = (start: string, index: number) => {
    const closed = index < STABILITY_DAYS - 1
    return kind === 'full' || kind === 'mixed' && index % 3 ? full(start, index, closed) : hidden(start, closed)
  }
  return {
    generatedAt: '2026-11-30T13:30:00.000Z', through: '2026-11-30T13:00:00.000Z', minSharers: STABILITY_MIN_SHARERS, from: day(0), to: day(STABILITY_DAYS - 1),
    totals: kind === 'hidden' ? { sharers: null, sharersDay: null, hours: null, problems: null, problemsPer100h: null, warnings: null, warningsPer100h: null }
      : { sharers: 12, sharersDay: day(STABILITY_DAYS - 2), hours: 1534.6, problems: { freeze: 3, crash: 1, stall: 0 }, problemsPer100h: 0.26, warnings: { hot: 9, shed: 2 }, warningsPer100h: 0.72 },
    daily: Array.from({ length: STABILITY_DAYS }, (_, index) => pick(day(index), index)),
    bases: kind === 'hidden' ? [] : [
      { version: '0.8.4', label: 'Base 0.8.4', sharers: 9, hours: 1200.2, problemsPer100h: 0.25, warningsPer100h: 0.5 },
      { version: '0.8.3', label: 'Base 0.8.3', sharers: null, hours: 210, problemsPer100h: 0, warningsPer100h: 1.43 },
    ],
  }
}
const render = (value: PublicStability | null, error = '', loading = false, polling = true, invite?: { enabled: boolean; onShare: () => void }) =>
  renderToStaticMarkup(createElement(StabilityReport, { data: value, error, loading, now: NOW, polling, invite }))
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('Stability report', () => {
  it('shows the totals with problems and load warnings apart, a column per day in each chart, and the base table', () => {
    const html = render(data('full')), words = text(html)
    expect(html).toContain('<h1>Stability</h1>')
    expect(words).toContain('Updated hourly'); expect(words).not.toContain('Live')
    expect(words).toContain('Counted up to Nov 30, 13:00 UTC (32 minutes ago)')
    expect(words).toMatch(/People sharing 12 On Nov 29, the last full UTC day/)
    expect(words).toContain('1,535')
    expect(words).toContain('Problems per 100 hours 0.26 4 problems: 3 UI freezes, 1 crashes, 0 DSP stalls')
    expect(words).toContain('Load warnings per 100 hours 0.72 9 times at 90% load or more, 2 times the frame guard skipped tracks')
    expect(words).toContain('A warning means the guards protected the unit')
    // CPU, DSP, problems, warnings and dropouts: thirty days each, and nothing by the hour or about syncs.
    expect(html.match(/tabindex="-?\d"/g)?.length).toBe(STABILITY_DAYS * 5)
    expect(html).not.toMatch(/48 hours|USB sync|Syncs|last hour|per hour, your time/i)
    expect(words).toContain('Base 0.8.4'); expect(words).toContain('9 sharers'); expect(words).toContain('1,200')
    expect(words).toContain('Base 0.8.3 Fewer than 5 members 210 0.00 1.43')
    expect(words).not.toContain('Older or development')
    expect(html).toContain('href="#faq/mods-stability"'); expect(html).toContain('href="#faq/diagnostics"'); expect(html).toContain('href="#privacy"')
    expect(html).toContain('day so far'); expect(words).toContain('shown once the day is over')
    expect(words).toContain('Developer accounts and units on development builds')
    expect(html).not.toMatch(/NaN|undefined|Infinity|null/)
  })

  it('puts the call to share beside the heading, before any figure', () => {
    const asked = render(data('full'), '', false, true, { enabled: false, onShare: () => {} })
    const header = asked.slice(asked.indexOf('<header'), asked.indexOf('</header>'))
    expect(header).toContain('<h1>Stability</h1>'); expect(header).toContain('Updated hourly')
    expect(header).toMatch(/<aside class="stability-share"[^>]*>.*Share your diagnostics.*Share diagnostics<\/button><\/aside>/)
    expect(asked.indexOf('stability-share')).toBeLessThan(asked.indexOf('stability-tiles'))
    const thanked = text(render(data('full'), '', false, true, { enabled: true, onShare: () => {} }))
    expect(thanked).toContain('Thank you for sharing'); expect(thanked).not.toContain('Share diagnostics')
    // Also before the figures load.
    expect(render(null, '', true, true, { enabled: false, onShare: () => {} })).toContain('stability-share')
  })

  it('renders figures below the threshold as named gaps, never as zero', () => {
    const html = render(data('mixed')), words = text(html)
    expect(html).toContain('class="is-gap"')
    expect(html).toMatch(/aria-label="Nov 1: Fewer than 5 members"/)
    expect(words).toContain('Hatched: fewer than 5 members')
    expect(html).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('says why nothing shows while fewer than five members share', () => {
    const html = render(data('hidden')), words = text(html)
    expect(words).toContain('No day has 5 sharing members behind it yet')
    expect(words).toMatch(/People sharing Fewer than 5 members/)
    expect(words).toContain('Problems per 100 hours Fewer than 5 members')
    expect(words).toContain('Load warnings per 100 hours Fewer than 5 members')
    expect(words).toContain('so there is no load to show yet')
    expect(words).toContain('No base version has had 5 sharing members on one full day yet.')
    expect(html).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('shows loading, an error without figures, and keeps the last figures beside a later error', () => {
    expect(render(null, '', true)).toContain('Loading the stability figures')
    expect(text(render(null, 'Couldn’t reach the Modwerk community service.'))).toContain('Couldn’t reach the Modwerk community service. The page tries again every 30 seconds.')
    const kept = text(render(data('full'), 'Couldn’t reach the Modwerk community service.'))
    expect(kept).toContain('Couldn’t update: Couldn’t reach the Modwerk community service. Showing the figures counted up to Nov 30, 13:00 UTC.')
    expect(kept).toContain('Paused'); expect(kept).toMatch(/People sharing 12 /)
    // Without community services nothing polls, so the page promises no 30-second retry.
    const down = text(render(null, 'Community services are unavailable right now. The page tries again when they return.', false, false))
    expect(down).toContain('tries again when they return'); expect(down).not.toContain('The page tries again every 30 seconds')
  })

  it('marks figures as paused when no hour was counted for more than two hours', () => {
    expect(text(render({ ...data('full'), through: '2026-11-30T12:00:00.000Z' }))).toContain('Updated hourly')
    const stale = text(render({ ...data('full'), through: '2026-11-30T10:00:00.000Z' }))
    expect(stale).toContain('Paused'); expect(stale).toContain('4 hours ago')
    expect(text(render({ ...data('hidden'), through: null }))).toContain('No hour counted yet')
  })
})

describe('column lines', () => {
  it('breaks at gaps and draws a lone value as a dot', () => {
    expect(columnPath([500, 600, null, 250, null], 1000)).toBe('M0.5,50.00 L1.5,40.00 M3.5,75.00 l0.01,0')
    expect(columnPath([null, null], 1000)).toBe('')
  })
})
