import { expect, it } from 'vitest'
import { pickTimeout, transferDecision, testProgress } from './octatrack-device-transfer.mjs'

const clean = { install: true, failed: false, aborted: false }
it('rolls back a missed pick even during an install and the log was clean', () => {
  expect(transferDecision({ ...clean, missed: 'PUSH PULL did not take' })).toMatchObject({ save: false, failed: true })
  expect(transferDecision({ ...clean, missed: '' })).toMatchObject({ save: true, failed: false })
  expect(transferDecision(clean).save).toBe(true)
  expect(transferDecision({ ...clean, install: false }).save).toBe(false)
  expect(transferDecision({ ...clean, failed: true })).toMatchObject({ save: false, failed: true })
  expect(transferDecision({ ...clean, aborted: true }).save).toBe(false)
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
  const note = testProgress(1, { ticks: 4, value: 16, active: true, refusals: 260 })
  expect(note).toContain('USB refusals 260')
  expect(note).not.toContain('slot running')
})
