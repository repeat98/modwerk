// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { STABILITY_DAYS, type PublicStability, type StabilityDay } from './stability-contract'
import { StabilityAdmin, StabilityReport } from './StabilityAdmin'
import { api } from './api'

vi.mock('./api', async original => ({ ...await original<typeof import('./api')>(), api: vi.fn() }))
vi.mock('../../sdk/machines/octatrack/base-releases.json', async () => ({ default: (await import('./stability-releases.fixture')).STABILITY_TEST_RELEASES }))

const bucket = (start: string, index: number): StabilityDay => ({ start, closed: index < STABILITY_DAYS - 1, shown: true, hours: 10, problems: { freeze: index, crash: 0, stall: 0 }, warnings: { hot: 1, shed: 0 }, cpuMean: 500, cpuP95: 600, dspMean: 550, dspP95: 700, dropoutShare: 0 })
const day = (index: number) => new Date(Date.parse('2026-11-01T00:00:00Z') + index * 86400000).toISOString().slice(0, 10)
const data: PublicStability = {
  generatedAt: '2026-11-30T12:30:00.000Z', through: '2026-11-30T12:00:00.000Z', minSharers: 5, from: day(0), to: day(29),
  totals: { hours: 300, problems: null, problemsPer100h: null, warnings: null, warningsPer100h: null },
  daily: Array.from({ length: STABILITY_DAYS }, (_, index) => bucket(day(index), index)), bases: [],
}
let root: Root, container: HTMLDivElement
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const chart = (title: string) => [...container.querySelectorAll('section.stability-chart')].find(section => section.querySelector('h3')?.textContent === title)!

it('inspects columns with the keyboard and shows the same data as a table', async () => {
  await act(() => root.render(createElement(StabilityReport, { data, error: '', loading: false, now: Date.parse('2026-11-30T12:31:00Z') })))
  const problems = chart('Problems per 100 hours'), columns = problems.querySelectorAll<HTMLButtonElement>('.stability-columns button')
  expect(columns).toHaveLength(STABILITY_DAYS)
  expect(columns[29].getAttribute('aria-pressed')).toBe('true')
  columns[29].focus()
  await act(() => { columns[29].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })) })
  expect(document.activeElement).toBe(columns[0])
  expect(problems.querySelector('.statistics-selected')?.textContent).toBe('Nov 1: 0.00 problems per 100 hours, none logged over 10.0 hours')
  await act(() => { columns[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
  expect(problems.querySelector('.statistics-selected')?.textContent).toContain('Nov 2: 10.00 problems per 100 hours (1 UI froze)')
  expect(chart('Load warnings per 100 hours').querySelector('.statistics-selected')?.textContent).toBe('Nov 30: 10.00 warnings per 100 hours (1 Load at 90% or more) over 10.0 hours, day so far. Base 0.8.5 released')
  for (const title of ['CPU', 'DSP, busier core', 'Windows with a dropout']) expect(chart(title).querySelectorAll('.stability-columns button')).toHaveLength(STABILITY_DAYS)
  expect(container.querySelector('.statistics-resolution')).toBeNull()
  // A release day says so when it is inspected.
  await act(() => columns[25].click())
  expect(problems.querySelector('.statistics-selected')?.textContent).toBe('Nov 26: 250.00 problems per 100 hours (25 UI froze) over 10.0 hours. Base 0.8.3 released')

  const table = [...problems.querySelectorAll<HTMLButtonElement>('.stability-chart-head button')].find(button => button.textContent === 'Table')!
  await act(() => table.click())
  expect(table.getAttribute('aria-pressed')).toBe('true')
  expect((problems.querySelector('.stability-chart-body') as HTMLElement).hidden).toBe(true)
  expect(problems.querySelectorAll('tbody tr')).toHaveLength(STABILITY_DAYS)
})

it('announces only the columns the reader picks, not the figures a poll brings in', async () => {
  const render = (value: PublicStability) => act(() => root.render(createElement(StabilityReport, { data: value, error: '', loading: false, now: Date.parse('2026-11-30T12:31:00Z') })))
  await render(data)
  const live = () => [...chart('Problems per 100 hours').querySelectorAll('[aria-live]')]
  expect(live()).toHaveLength(1)
  expect(live()[0].textContent).toBe('')
  const later = { ...data, generatedAt: '2026-11-30T13:05:00.000Z', daily: data.daily.map((day, index) => index === STABILITY_DAYS - 1 ? { ...day, hours: 12 } : day) }
  await render(later)
  expect(chart('Problems per 100 hours').querySelector('.statistics-selected')?.textContent).toContain('over 12.0 hours')
  expect(live()[0].textContent).toBe('')
  const columns = chart('Problems per 100 hours').querySelectorAll<HTMLButtonElement>('.stability-columns button')
  await act(() => columns[1].click())
  expect(live()[0].textContent).toContain('Nov 2: 10.00 problems per 100 hours')
  await render({ ...later, daily: later.daily.map((day, index) => index === 1 ? { ...day, hours: 20 } : day) })
  expect(chart('Problems per 100 hours').querySelector('.statistics-selected')?.textContent).toContain('over 20.0 hours')
  expect(live()[0].textContent).toContain('over 10.0 hours')
})

it('marks all four log sources live, keeps the tab in the URL and skips reads for unsupported devices', async () => {
  vi.mocked(api).mockResolvedValue(data)
  const open = (machine?: string) => act(async () => root.render(createElement(StabilityAdmin, { machine })))
  await open()
  const tabs = () => [...container.querySelectorAll<HTMLButtonElement>('[role="tablist"] [role="tab"]')]
  const names = tabs().map(tab => tab.textContent)
  expect(names[0]).toBe('Octatrack MKI / MKII Live')
  expect(names).toContain('Digitakt mk1'); expect(names).toContain('Analog Rytm MKII Live'); expect(new Set(names).size).toBe(names.length)
  expect(tabs().filter(tab => tab.querySelector('.stability-tab-live')).map(tab => tab.id).sort()).toEqual(
    ['analog-rytm-mkii', 'digitakt-ii', 'model-cycles', 'octatrack'].map(id => 'stability-tab-' + id))
  expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('Machine')
  expect(tabs()[0].getAttribute('aria-selected')).toBe('true'); expect(tabs()[0].tabIndex).toBe(0); expect(tabs()[1].tabIndex).toBe(-1)
  const panel = container.querySelector('[role="tabpanel"]')!
  expect(panel.getAttribute('aria-labelledby')).toBe('stability-tab-octatrack'); expect(tabs()[0].getAttribute('aria-controls')).toBe(panel.id)
  expect(panel.querySelector('h2')?.textContent).toBe('Octatrack units')
  expect(api).toHaveBeenCalledWith('/admin/stability', expect.anything())
  expect(container.textContent).not.toMatch(/Share diagnostics|Share your diagnostics/)

  // Arrow keys move between tabs; Enter (a click) opens one through the URL.
  tabs()[0].focus()
  await act(() => { tabs()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
  expect(document.activeElement).toBe(tabs()[1])
  await act(() => { tabs()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })) })
  expect(document.activeElement).toBe(tabs().at(-1))
  const digitakt = tabs().find(tab => tab.textContent === 'Digitakt mk1')!
  await act(() => digitakt.click())
  expect(window.location.hash).toBe('#admin/stability?machine=digitakt')
  vi.mocked(api).mockClear()
  await open('digitakt')
  expect(tabs().find(tab => tab.getAttribute('aria-selected') === 'true')?.textContent).toBe('Digitakt mk1')
  expect(container.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe('stability-tab-digitakt')
  expect(container.querySelector('.stability-construction .pill')?.textContent).toBe('In construction')
  expect(container.querySelector('.stability-construction')?.textContent).toContain('no stability figures')
  // True of every machine, also one with no Modwerk base (the Zoom effect pedals).
  expect(container.querySelector('.stability-construction')?.textContent).not.toContain('its base')
  expect(container.querySelector('.stability-construction a')?.getAttribute('href')).toBe('#digitakt')
  expect(container.querySelector('.stability-chart')).toBeNull()
  expect(api).not.toHaveBeenCalled()

  await act(() => tabs()[0].click())
  expect(window.location.hash).toBe('#admin/stability')
  await open('octatrack')
  expect(container.querySelector('.stability-construction')).toBeNull()
  expect(container.querySelectorAll('.stability-chart')).toHaveLength(5)
  // An unknown machine opens the Octatrack.
  await open('no-such-machine')
  expect(tabs()[0].getAttribute('aria-selected')).toBe('true')
})

it('changes data and charts with the selected machine, including gaps and separately sampled DT2 meters', async () => {
  for (const machine of ['digitakt-ii', 'model-cycles', 'analog-rytm-mkii']) {
    const dt2 = machine === 'digitakt-ii'
    vi.mocked(api).mockResolvedValueOnce({ ...data, machine, daily: data.daily.map(({ start, closed }, i) => ({
      start, closed, log: { windows: 12, freezes: 0, cpuMean: dt2 ? null : 315, hot: dt2 ? null : 1 },
      timing: i === 0 ? null : { windows: 12, slow: 3 }, readings: dt2 ? { count: 6, cpuMean: 452, dspMean: 354 } : null,
    })) })
    await act(async () => root.render(createElement(StabilityAdmin, { machine })))
    expect(api).toHaveBeenLastCalledWith('/admin/stability?machine=' + machine, expect.anything())
    expect(container.textContent).not.toMatch(/Audio dropouts|By base version|busier core|In construction/)
    expect(chart('Windows with a UI gap ≥1 s').querySelector('.statistics-selected')?.textContent).toContain('25.0%')
    expect(chart('Windows with a UI gap ≥1 s').querySelectorAll('button.is-gap')).toHaveLength(1)
    if (dt2) {
      expect(chart('Sampled DSP').querySelector('.statistics-selected')?.textContent).toContain('35.4% · 6 readings')
      expect(chart('High CPU load')).toBeUndefined()
    } else {
      expect(chart('Average CPU').querySelector('.statistics-selected')?.textContent).toContain('31.5%')
      expect(chart('Sampled DSP')).toBeUndefined()
    }
  }
})
