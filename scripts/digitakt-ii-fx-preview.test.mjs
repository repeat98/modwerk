// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { runtimeEffect } from './digitakt-ii-fx-packages.mjs'
import { previewDocument } from './digitakt-ii-fx-preview.mjs'

const page = id => previewDocument(runtimeEffect(id), { bytes: 1024, version: '0.1.0' })

it.each([
  ['tuned-comb', 'PTCH', 'C3'],
  ['tuned-comb', 'FB', 32],
  ['phaser', 'FB', 0],
  ['fet76', 'RATI', '20:1'],
  ['resonator', 'TYPE', 'STRNG'],
  ['scat-johnson', 'SIZE', '1/16'],
  ['midiverb', 'LEVL', 64],
])('shows the starting value on the Digitakt II for %s %s', (id, label, expected) => {
  const control = page(id).controls.find(item => item.name.endsWith('(' + label + ')'))
  expect(control.labels?.[control.default] ?? control.default).toBe(expected)
})

it('distinguishes the insert list from the send page after YES', () => {
  const [insert, send] = page('phaser').access.steps
  expect(insert).toContain('NO')
  expect(send).toContain('setup controls')
  expect(page('midiverb').access.steps.join(' ')).not.toContain('setup controls')
})
