import { expect, it } from 'vitest'
import { pickTimeout, trialDecision, trialProgress } from './octatrack-device-trial.mjs'

const clean = { accept: true, failed: false, aborted: false }
it('rolls back a missed pick even when --accept was requested and the log was clean', () => {
  expect(trialDecision({ ...clean, missed: 'PUSH PULL did not take' })).toMatchObject({ keep: false, failed: true })
  expect(trialDecision({ ...clean, missed: '' })).toMatchObject({ keep: true, failed: false })
  expect(trialDecision(clean).keep).toBe(true)
  expect(trialDecision({ ...clean, accept: false }).keep).toBe(false)
  expect(trialDecision({ ...clean, failed: true })).toMatchObject({ keep: false, failed: true })
  expect(trialDecision({ ...clean, aborted: true }).keep).toBe(false)
})

it('identifies an empty live slot and suggests leaving the same chooser row only when it was already selected', () => {
  const empty = pickTimeout('PUSH PULL', 3, 1, 0, true)
  expect(empty).toContain('T4 FX1 still runs NONE')
  expect(empty).toContain('stock effect first')
  expect(empty).not.toContain('refused')
  const moved = pickTimeout('Glitchbox', 0, 2, 0, false)
  expect(moved).toContain('T1 FX2 still runs NONE')
  expect(moved).not.toContain('stock effect first')
  expect(pickTimeout('Glitchbox', 0, 2, 8, true)).not.toContain('NONE')
})

it('names the USB counter and makes no claim that an FX slot is running', () => {
  const note = trialProgress(1, { ticks: 4, value: 16, active: true, refusals: 260 })
  expect(note).toContain('USB refusals 260')
  expect(note).not.toContain('slot running')
})
