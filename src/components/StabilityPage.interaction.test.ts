// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { STABILITY_DAYS, STABILITY_HOURS, type PublicStability, type StabilityBucket } from '../community/stability-contract'
import { StabilityReport } from './StabilityPage'

const bucket = (start: string, index: number): StabilityBucket => ({ start, sharers: 6, hours: 10, problems: { freeze: index, crash: 0, stall: 0, hot: 0, shed: 0 }, cpuMean: 500, cpuP95: 600, dspMean: 550, dspP95: 700, dropoutShare: 0 })
const day = (index: number) => new Date(Date.parse('2026-11-01T00:00:00Z') + index * 86400000).toISOString().slice(0, 10)
const data: PublicStability = {
  generatedAt: '2026-11-30T12:30:00.000Z', minSharers: 5, from: day(0), to: day(29), live: { sharersLastHour: null, loadLastHour: null },
  totals: { sharers: 9, hours: 300, problems: null, problemsPer100h: null },
  daily: Array.from({ length: STABILITY_DAYS }, (_, index) => bucket(day(index), index)),
  hourly: Array.from({ length: STABILITY_HOURS }, (_, index) => bucket(new Date(Date.parse('2026-11-28T13:00:00Z') + index * 3600000).toISOString().slice(0, 13) + ':00:00Z', index)),
  syncs: Array.from({ length: STABILITY_DAYS }, (_, index) => ({ day: day(index), started: 1, kept: 1, failed: 0, undone: 0 })), bases: [],
}
let root: Root, container: HTMLDivElement
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const chart = (title: string) => [...container.querySelectorAll('section.stability-chart')].find(section => section.querySelector('h3')?.textContent === title)!

it('inspects columns with the keyboard, switches the load period without losing focus and shows the same data as a table', async () => {
  await act(() => root.render(createElement(StabilityReport, { data, error: '', loading: false, now: Date.parse('2026-11-30T12:31:00Z') })))
  const problems = chart('Problems per 100 hours'), columns = problems.querySelectorAll<HTMLButtonElement>('.stability-columns button')
  expect(columns[29].getAttribute('aria-pressed')).toBe('true')
  columns[29].focus()
  await act(() => { columns[29].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })) })
  expect(document.activeElement).toBe(columns[0])
  expect(problems.querySelector('.statistics-selected')?.textContent).toBe('Nov 1: 0.00 problems per 100 hours, none logged over 10.0 hours from 6 sharers')
  await act(() => { columns[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
  expect(problems.querySelector('.statistics-selected')?.textContent).toContain('Nov 2: 10.00 problems per 100 hours (1 UI froze)')

  const cpu = chart('CPU'), days = [...cpu.querySelectorAll<HTMLButtonElement>('.statistics-resolution button')].find(button => button.textContent === '30 days')!
  expect(cpu.querySelectorAll('.stability-columns button')).toHaveLength(STABILITY_HOURS)
  days.focus()
  await act(() => days.click())
  expect(document.activeElement).toBe(days)
  expect(chart('CPU').querySelectorAll('.stability-columns button')).toHaveLength(STABILITY_DAYS)
  expect(chart('DSP, busier core').querySelectorAll('.stability-columns button')).toHaveLength(STABILITY_DAYS)

  const table = [...problems.querySelectorAll<HTMLButtonElement>('.stability-chart-head button')].find(button => button.textContent === 'Table')!
  await act(() => table.click())
  expect(table.getAttribute('aria-pressed')).toBe('true')
  expect((problems.querySelector('.stability-chart-body') as HTMLElement).hidden).toBe(true)
  expect(problems.querySelectorAll('tbody tr')).toHaveLength(STABILITY_DAYS)
})
