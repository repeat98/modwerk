// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { confirmUsbRollback, restoredUsbRollback } from './usb-rollback-confirmation.mjs'

// Fixed protocol observations: rollback of transaction4 advances generation7
// to8, retaining its83808-byte offer. No expected field is inferred from output.
const expected = { base: 'aa'.repeat(32), capacity: 1572864, previous: 'bb'.repeat(32),
  baseline: 'cc'.repeat(32), generation: 8, transaction: 4, received: 83808 }
const normal = () => ({ result: 'ok', phase: 'normal', base: 'aa'.repeat(32), capacity: 1572864,
  activeKnown: true, active: 'bb'.repeat(32), generation: 8, currentTransaction: 4, lastTransaction: 4, received: 83808 })
const peer = (status = normal()) => ({ session: { status, leaveUploadMode: vi.fn(async () => { status.phase = 'normal' }) },
  setIdentity: vi.fn(async () => 'cc'.repeat(32)), close: vi.fn() })

it('confirms an already completed rollback only from new acknowledged state and the exact baseline', async () => {
  const p = peer()
  expect(await confirmUsbRollback(expected, async () => p)).toEqual(normal())
  expect(p.session.leaveUploadMode).not.toHaveBeenCalled()
  expect(p.setIdentity).toHaveBeenCalledTimes(2)
  expect(p.close).toHaveBeenCalledOnce()
})

it('leaves a confirmed ready session normally without replaying rollback, staging or Keep', async () => {
  const p = peer({ ...normal(), phase: 'ready' })
  p.setIdentity.mockImplementation(async () => {
    if (p.session.status.phase !== 'normal') throw new Error('journal_digest requires !held')
    return expected.baseline
  })
  await confirmUsbRollback(expected, async () => p)
  expect(p.session.leaveUploadMode).toHaveBeenCalledOnce()
  expect(p.close).toHaveBeenCalledOnce()
})

it('resumes only the acknowledged owned recovery on a fresh SDK session, then verifies its original set', async () => {
  const p = peer({ ...normal(), phase: 'recovery', generation: 7, activeKnown: false, active: null })
  p.session.adopt = vi.fn(() => true)
  p.session.rollback = vi.fn(async () => { Object.assign(p.session.status, normal(), { phase: 'ready' }) })
  expect(await confirmUsbRollback(expected, async () => p)).toEqual(normal())
  expect(p.session.adopt).toHaveBeenCalledOnce()
  expect(p.session.rollback).toHaveBeenCalledOnce()
  expect(p.session.leaveUploadMode).toHaveBeenCalledOnce()
})

it('does not adopt another transaction or pretend an unconfirmed recovery succeeded', async () => {
  const p = peer({ ...normal(), phase: 'recovery', generation: 7, activeKnown: false, active: null, currentTransaction: 5 })
  p.session.adopt = vi.fn()
  await expect(confirmUsbRollback(expected, async () => p)).rejects.toThrow('exact restored transaction')
  expect(p.session.adopt).not.toHaveBeenCalled()
  const own = peer({ ...normal(), phase: 'recovery', generation: 7, activeKnown: false, active: null })
  own.session.adopt = vi.fn(() => true)
  own.session.rollback = vi.fn(async () => { throw new Error('unconfirmed') })
  await expect(confirmUsbRollback(expected, async () => own)).rejects.toThrow('unconfirmed')
  expect(own.session.leaveUploadMode).not.toHaveBeenCalled()
  expect(own.close).toHaveBeenCalledOnce()
})

it('continues acknowledged busy retirement only while its owned generation stays unchanged', async () => {
  const p = peer({ ...normal(), phase: 'recovery', generation: 7, activeKnown: false, active: null })
  p.session.adopt = () => true
  let calls = 0, time = 0
  p.session.rollback = vi.fn(async () => {
    if (++calls === 1) {
      p.session.status.result = 'needs-recovery'
      throw Object.assign(new Error('still retiring'), { status: p.session.status })
    }
    Object.assign(p.session.status, normal(), { phase: 'ready' })
  })
  await confirmUsbRollback(expected, async () => p, { now: () => time, wait: async ms => { time += ms } })
  expect(p.session.rollback).toHaveBeenCalledTimes(2)
  expect(time).toBe(200)
})

it.each([
  ['base', 'dd'.repeat(32)], ['capacity', 1048576], ['activeKnown', false], ['active', 'dd'.repeat(32)],
  ['generation', 7], ['generation', 9], ['currentTransaction', 3], ['lastTransaction', 5],
  ['received', 0], ['phase', 'recovery'], ['phase', 'trial'], ['result', 'needs-recovery'],
])('refuses mismatched or unfinished %s without sending cleanup commands', async (field, value) => {
  const p = peer({ ...normal(), [field]: value })
  await expect(confirmUsbRollback(expected, async () => p)).rejects.toThrow('exact restored transaction')
  expect(p.session.leaveUploadMode).not.toHaveBeenCalled()
  expect(p.close).toHaveBeenCalledOnce()
})

it('rejects another set even if the old active identity and generation happen to match', async () => {
  expect(restoredUsbRollback(normal(), 'dd'.repeat(32), expected)).toBe(false)
})

it('rejects a state or set that changes while leaving upload mode', async () => {
  const p = peer({ ...normal(), phase: 'ready' })
  p.setIdentity.mockResolvedValueOnce(expected.baseline).mockResolvedValueOnce('dd'.repeat(32))
  await expect(confirmUsbRollback(expected, async () => p)).rejects.toThrow('changed before its final confirmation')
  expect(p.close).toHaveBeenCalledOnce()
})

it('waits through an unavailable interface but never retries an answering mismatch', async () => {
  const p = peer(); let time = 0
  const open = vi.fn().mockRejectedValueOnce(new Error('unit away')).mockResolvedValue(p)
  await confirmUsbRollback(expected, open, { now: () => time, wait: async ms => { time += ms } })
  expect(open).toHaveBeenCalledTimes(2)
  const bad = peer({ ...normal(), generation: 9 }), other = vi.fn(async () => bad)
  await expect(confirmUsbRollback(expected, other)).rejects.toThrow('exact restored transaction')
  expect(other).toHaveBeenCalledOnce()
})

it('bounds reconnect attempts and rejects missing original ownership', async () => {
  let time = 0
  await expect(confirmUsbRollback(expected, async () => { throw new Error('unit away') },
    { timeoutMs: 200, now: () => time, wait: async ms => { time += ms } })).rejects.toThrow('unit away')
  const open = vi.fn()
  await expect(confirmUsbRollback({ ...expected, baseline: undefined }, open)).rejects.toThrow('exact transaction')
  expect(open).not.toHaveBeenCalled()
})
