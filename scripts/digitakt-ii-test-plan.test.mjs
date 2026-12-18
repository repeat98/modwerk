// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { recommend } from './digitakt-ii-test-plan.mjs'
import { plan, record, recordMarkdown, STEPS } from './test-procedure.mjs'

const before = {
  target: { syx_sha256: 'stock' }, builder: '0.7.0', toolchain: { gcc: '16.2.0' },
  sections: { 3: { sha256: 'main' }, 7: { destination: 0, sha256: 'sound' } },
  layout: { sends: true, version: 3, slots: Array.from({ length: 14 }, (_, i) => String(i)) },
  sources: { 'menu.c': 'menu', 'loader.c': 'loader', 'version.c': 'old', 'link.c': 'usb' },
  packages: { count: 18, files: 'downloads', identities: 'manifest', member: 'private' },
  shared: ['runtime', 'headers'], sites: [{ addr: 'old' }],
}
function update() {
  const next = structuredClone(before)
  next.sections[3].sha256 = 'new'
  next.sources['intro.c'] = 'intro'
  next.sources['version.c'] = 'new'
  next.sites.push({ addr: 'new', relocs: [[2, 'abs32', 'sym:mw_intro_resume', 0]] })
  return next
}

it('only recommends a focused review and gives no hardware credit for matching DSP', () => {
  expect(recommend(before, update())).toMatchObject({
    recommendation: 'focused', sections: ['3'], sources: ['intro.c', 'version.c'], hardware: 'not run',
  })
})

it.each([
  ['different OS', c => { c.target.syx_sha256 = 'other' }],
  ['different compiler', c => { c.toolchain.gcc = 'other' }],
  ['different builder', c => { c.builder = 'other' }],
  ['DSP bytes', c => { c.sections[7].sha256 = 'changed' }],
  ['moved DSP', c => { c.sections[7].destination = 1 }],
  ['missing DSP', c => { delete c.sections[7] }],
  ['missing MAIN', c => { delete c.sections[3] }],
  ['extra section', c => { c.sections[8] = {} }],
  ['slot order', c => { c.layout.slots.reverse() }],
  ['send contract', c => { c.layout.sends = false }],
  ['module download', c => { c.packages.files = 'other' }],
  ['USB identity', c => { c.packages.identities = 'other' }],
  ['member package', c => { c.packages.member = 'other' }],
  ['shared headers', c => { c.shared[1] = 'other' }],
  ['loader', c => { c.sources['loader.c'] = 'other' }],
  ['USB', c => { c.sources['link.c'] = 'other' }],
  ['removed file', c => { delete c.sources['menu.c'] }],
  ['unclassified change', c => { c.sources['another.c'] = 'new' }],
  ['removed hook', c => { c.sites.shift() }],
  ['new unknown hook', c => { c.sites[1].relocs[0][2] = 'sym:other' }],
])('requires full testing for %s', (_, change) => {
  const candidate = update()
  change(candidate)
  const result = recommend(before, candidate)
  expect(result.recommendation).toBe('full')
  expect(result.reasons.length).toBeGreaterThan(0)
})

it('keeps the DT2 hardware steps open in both records and leaves other bases on their own plan', () => {
  const ctx = { kind: 'base', machine: 'digitakt-ii', out: '/out', build: { revision: 'abc' }, unit: {} }
  for (const step of STEPS.filter(step => step.unit)) expect(plan(step, ctx).skip).toContain('RELEASE_TESTS.md')
  const hand = STEPS.find(step => step.id === 'by-hand')
  expect(plan(hand, ctx).todo.join(' ')).toContain('digitakt-ii-test-plan.mjs')
  expect(plan(hand, { ...ctx, machine: 'octatrack' }).todo.join(' ')).not.toContain('digitakt-ii')
  const result = record(ctx, [], { started: 0, finished: 1000, command: 'test' })
  expect(result.developer.status).toBe('to do')
  expect(result.developer.items.join(' ')).toContain('full plan')
  expect(recordMarkdown(result)).toContain('Not tested on a unit')
  expect(recordMarkdown(result)).toContain('RELEASE_TESTS.md')
})
