// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { compare, profile } from './profile.mjs'

function report(pcs, value) {
  const frames = [1, 2, value, 2].map((n, i) => [i, 16 * i, 0, 0, 0, 0, 0, n, 2, 0])
  const data = { status: 'passed', phases: [{ name: 'play', trace: {
    pcs, hits: pcs.length, frames, samples: [[5, pcs[0], 10], [2, pcs[0], 90]]
  } }] }
  return { data, checksum: createHash('sha256').update(JSON.stringify(data)).digest('hex') }
}

test('Frame windows keep coverage and interrupt samples at their actual scope', () => {
  const a = 0x40000000, b = a + 2, c = b + 2
  const src = report([a, b], 20)
  const [row] = compare(profile(src), profile(report([a, c], 8)))
  assert.deepEqual(row.phaseAdded, [c])
  assert.deepEqual(row.phaseLost, [b])
  assert.equal(row.deltaPeak, -12)
  assert.deepEqual(row.hot, [[5, a, 10]])
  const [limited] = profile(src, { start: 0, end: 1 })
  assert.equal(limited.peak.isr, 4)
  assert.equal(limited.hot, null)
  assert.throws(() => profile(src, { start: 4 }))
  assert.throws(() => profile(src, { phase: 'stop' }))
  src.data.phases[0].trace.frames.pop()
  assert.throws(() => profile(src), /Damaged/)
})
