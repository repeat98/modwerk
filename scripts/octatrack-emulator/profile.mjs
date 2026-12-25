// SPDX-License-Identifier: GPL-3.0-or-later
// Compare private impact.mjs reports. PC coverage belongs to the whole phase.
// Only the original peak has PC samples. Never attach them to a cropped peak.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { validate } from './capture.mjs'

export function profile({ data, checksum }, { phase, start = 0, end = Number.MAX_SAFE_INTEGER } = {}) {
  assert.equal(createHash('sha256').update(JSON.stringify(data)).digest('hex'), checksum, 'Damaged report')
  assert.equal(data.status, 'passed')
  assert.ok(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start <= end)
  const phases = data.phases.filter(p => !phase || p.name === phase)
  assert.ok(phases.length, 'No matching phase')
  return phases.map(({ name, trace }) => {
    const { frames, pcs, samples } = validate(trace)
    const costs = frames.map(([frame, sample, ...masks]) => ({ frame, sample, masks, isr: masks[5] + masks[6] }))
    const ranked = costs.filter(r => r.frame >= start && r.frame <= end).sort((a, b) => b.isr - a.isr)
    assert.ok(ranked.length || !frames.length, 'No complete frames in window')
    const peak = ranked[0], n = ranked.length
    const original = costs.reduce((a, b) => !a || b.isr > a.isr ? b : a, null)
    const hot = peak && peak === original ? samples.filter(([mask]) => mask === 5 || mask === 6)
      .sort((a, b) => b[2] - a[2]).slice(0, 10) : null
    return { name, frames: n, median: ranked[Math.floor(n / 2)]?.isr, p95: ranked[Math.floor(n / 20)]?.isr,
      peak, hot, top: ranked.slice(0, 5).map(({ frame, isr }) => [frame, isr]), pcs }
  })
}

export function compare(before, after) {
  assert.deepEqual(before.map(p => p.name), after.map(p => p.name), 'Phase mismatch')
  return after.map(({ pcs, ...stats }, i) => {
    const a = before[i], old = new Set(a.pcs), now = new Set(pcs)
    return { ...stats, deltaPeak: stats.peak && a.peak ? stats.peak.isr - a.peak.isr : null,
      phaseAdded: pcs.filter(pc => !old.has(pc)), phaseLost: a.pcs.filter(pc => !now.has(pc)) }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    phase: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' }
  } })
  assert.ok(positionals.length === 1 || positionals.length === 2, 'Expected one report or a before/after pair')
  const reports = positionals.map(path => profile(JSON.parse(readFileSync(path, 'utf8')), {
    phase: values.phase, start: Number(values.start ?? 0), end: Number(values.end ?? Number.MAX_SAFE_INTEGER)
  }))
  const rows = reports.length === 2 ? compare(...reports) : reports[0].map(({ pcs, ...row }) => ({ ...row, phasePCs: pcs.length }))
  console.log(JSON.stringify(rows, null, 2))
}
