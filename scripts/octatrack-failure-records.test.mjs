// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { describeSaveFailure } from '../src/community/octatrack-diagnostics-contract.ts'
import { cardSetLine } from './octatrack-card-write.mjs'
import { monitor, readHealth } from './octatrack-soak.mjs'

it('decodes the large set and the first sector beyond the available 149 KiB (#2255)', () => {
  const set = { kind: 'set', tempo24: 0x104, screen: 298 << 16 | 3, cpu: 198144 / 16, dsp1to4: 2, dsp5to8: 0 }
  expect(describeSaveFailure(set)).toContain('MODWERK1.SET failed at writing a sector (sector 298); 194 KiB to write')
  expect(describeSaveFailure({ ...set, kind: 'hot' })).toBe('')
  expect(describeSaveFailure({ ...set, tempo24: 0x101 })).toBe('')
  // The slot and both lengths share one field once either length reaches 1 MiB.
  expect(describeSaveFailure({ ...set, screen: 0xff06, dsp1to4: 0x1101, cpu: 0, dsp5to8: 64 }))
    .toBe('save to MODWERK0.SET failed at reading a sector back (sector 0), stock gave -1; 1024 KiB to write, the file 1025 KiB before')
})

const read = (frames, ticks, job1 = -2, stalls = 0) => readHealth(JSON.stringify({
  health: { frames, ticks, stalls, errors: 0, stall: 0, crash: 0, dsp: { job0: -2, job1, manager: job1 === 0 ? 8 : 0 } }
}))

it('preserves the first stationary reading even if the manager queues a job several polls later (#2289)', () => {
  const judge = monitor()
  expect(judge(read(50, 0), 0)).toBeNull()
  expect(judge(read(100, 1), 50)).toBeNull()
  expect(judge(read(100, 2), 100)).toBeNull()
  for (let ms = 150; ms < 650; ms += 50) expect(judge(read(100, ms / 50, 0), ms)).toBeNull()
  const failure = judge(read(100, 13, 0), 650)
  expect(failure.reason).toBe('frames stopped')
  expect(failure.frameTrace.map(r => [r.msBeforeDetection, r.frames, r.dsp.job1])).toEqual([
    [650, 50, -2], [600, 100, -2], [550, 100, -2], [0, 100, 0],
  ])
})

it('forgets a recovered pause and includes a new loader stall only once', () => {
  const judge = monitor()
  judge(read(1, 0), 0)
  judge(read(1, 1), 40)
  judge(read(99, 2, 0), 80)
  const failure = judge(read(99, 3, 0, 1), 120)
  expect(failure.reason).toBe('stall')
  expect(failure.frameTrace.map(r => r.ticks)).toEqual([0, 2, 3])
})

it('never labels a live six-module count as saved after a failed or incomplete save', () => {
  const set = { saved: 8, savedCount: 6, live: 6 }
  for (const flags of [undefined, { saving: true, failed: true }, { saving: false, failed: false }]) {
    const line = cardSetLine(set, flags)
    expect(line).toContain('card set 8, 6 in set, 6 live')
    expect(line).toContain('card write failed')
    expect(line).not.toContain('modules saved')
  }
  const last = { ...set, saved: 7 }
  expect(cardSetLine(last, { saving: true, failed: false })).toContain('not on the card yet')
  expect(cardSetLine(last, undefined)).toContain('could not tell')
  expect(cardSetLine(last, { saving: false, failed: false })).toBe('card set 7, 6 in set, 6 live · saved to the card')
  expect(cardSetLine({ ...last, live: 5 }, { saving: false, failed: false })).toContain('could not tell')
  expect(cardSetLine({ ...last, saved: 1 }, { saving: false, failed: false })).toBe('card set 1, 6 in set, 6 live')
  expect(cardSetLine({ ...last, saved: 9 }, undefined)).toContain('too big')
})
