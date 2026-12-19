// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { runtimeEffects } from './digitakt-ii-fx-packages.mjs'
import { previewDocument } from './digitakt-ii-fx-preview.mjs'

const examples = runtimeEffects().map(effect => {
  const { doc } = effect
  const page = previewDocument(effect, { bytes: 1024, version: '0.1.0' })
  return { doc, name: doc.name, steps: page.presentation.usage, limits: page.compatibility.limitations }
})

it.each(examples)('gives $name a first listen with the right controls and a way back', ({ doc, steps, limits }) => {
  const [select, play, stop] = steps
  expect(select).toContain(doc.name)
  expect(select).toContain(doc.sendOnly ? 'Chorus' : 'double-tap FX')
  expect(play).toContain('PLAY')
  const knobs = [...play.matchAll(/\b([A-H]) \(([A-Z0-9]+)\)/g)]
  expect(knobs.length).toBeGreaterThan(0)
  for (const [, knob, label] of knobs) {
    const index = (doc.sendOnly ? 'ABCEFD' : 'BCDFGH').indexOf(knob)
    expect(doc.main[index]?.label).toBe(label)
  }
  expect(stop).toContain('STOP')
  expect(stop).toContain(doc.sendOnly ? 'CHORUS' : 'Default')
  expect(steps.some(step => limits.includes(step))).toBe(false)
})

it('brings in the wet signal for a dry starting mix', () => {
  const dry = examples.filter(({ doc }) => doc.main.some(value => value?.label === 'MIX' && value.initial === 0))
  expect(dry.map(item => item.doc.tag)).toEqual(expect.arrayContaining(['TCMB', 'LOF2']))
  for (const { steps } of dry) expect(steps[1]).toMatch(/\(MIX\) from 0 to [1-9]/)
})
