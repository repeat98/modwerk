import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('keeps the goal rainbow on support indicators, away from primary buttons and overview calls to action', () => {
  const styles = readFileSync('src/styles.css', 'utf8')
  const overview = readFileSync('src/overview/overview.css', 'utf8')
  const support = readFileSync('src/components/support-page.css', 'utf8')
  const css = [styles, overview, support].join('\n')

  expect(css).not.toMatch(/\[data-goal=[^\]]+\][^{]*\.(?:button-primary|overview-cta)/)
  expect(css).not.toMatch(/\.(?:button-primary|overview-cta)[^{]*\{[^}]*support-goal-rainbow/)
  expect(styles).toMatch(/\.support-goal-chip\[data-state="rainbow"\] \{[^}]*animation: support-goal-rainbow/)
  expect(support).toMatch(/\.support-meter\[data-state="rainbow"\] \.support-meter-bar span \{[^}]*animation: support-goal-rainbow/)
})

it('respects reduced motion for the support chip and diamond', () => {
  const styles = readFileSync('src/styles.css', 'utf8')
  expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^\n]*\.support-goal-chip, \.support-goal-diamond[^\n]*animation: none/)
})
