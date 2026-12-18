// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it, vi } from 'vitest'
import { DT2_PACKAGES, dt2InstalledTarget, dt2Inventory, dt2Review, prepareDt2Set } from './dt2-module-set'

const [active, off, leaving, added] = DT2_PACKAGES
const row = (id: string, on: boolean) => ({ id, on, live: on, sha: '00'.repeat(16) })

it('catches a switched-off removal before starting a partial sync and still offers active updates', async () => {
  const inventory = dt2Inventory([row(active.module, true), row(leaving.module, true), row(off.module, false)])
  const set = { name: 'Live', moduleIds: [active.id, added.id] }
  const load = vi.fn(async () => Uint8Array.of(42))
  const review = dt2Review(set, inventory)
  expect(review.problem?.message).toContain(off.name)
  expect(review.problem?.message).toContain('Status')
  await expect(prepareDt2Set(set, inventory, load)).rejects.toThrow('SETTINGS › MODWERK › MODULES')
  expect(load).not.toHaveBeenCalled()

  const update = await prepareDt2Set(dt2InstalledTarget(inventory), inventory, load)
  expect(update.changes.map(change => change.module)).toEqual([active.id, leaving.id])
  expect(dt2Review({ ...set, moduleIds: [...set.moduleIds, off.id] }, inventory).problem).toBeUndefined()
  const backOn = dt2Inventory([row(off.module, true)])
  const remove = await prepareDt2Set({ name: 'Empty', moduleIds: [] }, backOn, load)
  expect(remove.changes).toMatchObject([{ module: off.id, removes: true }])
})

it('identifies switched-off local packages and offers no update where none is due', () => {
  const inventory = dt2Inventory([row('01020304', false), row(off.module, false)])
  const problem = dt2Review({ name: 'Empty', moduleIds: [] }, inventory).problem
  expect(problem?.message).toContain('Module 01020304')
  expect(problem?.message).toContain(off.name)
  expect(problem?.message).not.toContain('Status')
})
