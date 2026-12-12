// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { GoalCelebration } from './SupportDialog'

const NOW = new Date(Date.UTC(2026, 11, 7))
const coverage = (euros: number) => ({ month: '2026-12', euros })

it('flags the page for the rainbow calls to action from 150% of the running costs, and clears it below or on unmount', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = (euros: number | null) => act(() => root.render(createElement(GoalCelebration, { costs: { monthly: 145 }, coverage: euros === null ? null : coverage(euros), now: NOW })))
  try {
    await render(null)
    expect(document.documentElement.dataset.goal).toBeUndefined()
    await render(217)
    expect(document.documentElement.dataset.goal).toBeUndefined()
    await render(218)
    expect(document.documentElement.dataset.goal).toBe('rainbow')
    expect(host.innerHTML).toBe('')
    await render(200)
    expect(document.documentElement.dataset.goal).toBeUndefined()
    await render(300)
    expect(document.documentElement.dataset.goal).toBe('rainbow')
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
  expect(document.documentElement.dataset.goal).toBeUndefined()
})

it('styles enabled primary buttons and the overview calls to action under the flag, with the chip’s rainbow and still for reduced motion', () => {
  // The flag is only useful while styles.css keys on it; a renamed attribute or class would drop the effect silently.
  const css = readFileSync('src/styles.css', 'utf8')
  expect(css).toContain(':root[data-goal="rainbow"] :is(.button-primary:not(:disabled), .overview-cta > span) {')
  expect(css).toMatch(/:root\[data-goal="rainbow"\] :is\(\.button-primary:not\(:disabled\), \.overview-cta > span\) \{[^}]*animation: support-goal-rainbow/)
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^\n]*:root\[data-goal="rainbow"\] :is\(\.button-primary, \.overview-cta > span\)[^\n]*animation: none/)
  expect(readFileSync('src/overview/overview.css', 'utf8')).toContain('.overview-cta > span {')
})
