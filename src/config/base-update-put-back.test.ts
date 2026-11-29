// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { previewKit, type FakeUnit } from '../dev/octatrack-link-fake'
import { modulesBeforeUpdate, putModulesBack, type PutBackStep } from './base-update-put-back'
import { syncHistory } from './octatrack-progress'

// The USB link preview's pretend unit (published base, E-Verb, Air Chorus and POLY8 on it) stands in for one whose base
// was just updated: what it runs after the update is set on it before the put-back.
let kit: ReturnType<typeof previewKit>, stop: () => void, unit: FakeUnit
beforeEach(async () => {
  localStorage.clear()
  kit = previewKit(); stop = kit.link.start()
  unit = (window as unknown as { modwerkUsbPreview: FakeUnit }).modwerkUsbPreview
  await expect.poll(() => kit.link.getState().status).toBe('ready')
})
afterEach(() => { stop(); vi.restoreAllMocks() })
const modules = () => ({ readInventory: kit.readInventory!, prepareUpdate: kit.prepareUpdate! })
async function before() {
  const seen = await modulesBeforeUpdate(kit.link.getState().identity?.base, kit.readInventory)
  expect(seen?.moduleIds).toEqual(['everb', 'airwindows-chorus', 'poly8'])
  return seen!
}

it('puts every module back when the new base started without any (bases up to 0.8.3)', async () => {
  const seen = await before(), steps: PutBackStep[] = []
  unit.installed = { moduleIds: [], removedStockFx: [] }
  const result = await putModulesBack(kit.link, modules(), seen, 'After the base update', step => steps.push(step))
  expect(result).toEqual({ missing: [] })
  expect(steps).toEqual(['reading', 'sending', 'saving'])
  expect(unit.installed.moduleIds).toEqual(['everb', 'airwindows-chorus', 'poly8'])
  expect(syncHistory()[0]).toMatchObject({ outcome: 'kept', modules: 3 })
}, 20000)

it('installs only the modules linked to the old base when the new one kept the rest (0.8.4 on)', async () => {
  unit.installed = { moduleIds: ['everb', 'sidechain-compressor', 'poly8'], removedStockFx: [] }
  const seen = await modulesBeforeUpdate(kit.link.getState().identity?.base, kit.readInventory)
  unit.installed = { moduleIds: ['everb', 'poly8'], removedStockFx: [] }
  const update = vi.spyOn(kit.link, 'update')
  expect(await putModulesBack(kit.link, modules(), seen!, 'After the base update')).toEqual({ missing: [] })
  expect(update.mock.calls[0][1].map(change => change.module)).toEqual(['sidechain-compressor'])
  expect(unit.installed.moduleIds).toEqual(['everb', 'sidechain-compressor', 'poly8'])
}, 20000)

it('sends nothing when the new base kept every module', async () => {
  const seen = await before(), prepare = vi.fn(kit.prepareUpdate!)
  const steps: PutBackStep[] = []
  expect(await putModulesBack(kit.link, { readInventory: kit.readInventory!, prepareUpdate: prepare }, seen, 'After the base update', step => steps.push(step))).toEqual({ missing: [] })
  expect(prepare).not.toHaveBeenCalled()
  expect(steps).toEqual(['reading'])
})

it('names the modules that are not back when the sync is refused, and leaves the unit as the update left it', async () => {
  const seen = await before()
  unit.installed = { moduleIds: ['everb'], removedStockFx: [] }; unit.refusal = 7
  const result = await putModulesBack(kit.link, modules(), seen, 'After the base update')
  expect(result.missing).toEqual(['airwindows-chorus', 'poly8'])
  expect(result.error).toBeTruthy()
  expect(unit.installed.moduleIds).toEqual(['everb'])
  expect(syncHistory()[0]).toMatchObject({ outcome: 'failed', modules: 2 })
}, 20000)

it('has nothing to put back for a unit that had no modules', async () => {
  unit.installed = { moduleIds: [], removedStockFx: [] }
  expect(await modulesBeforeUpdate(kit.link.getState().identity?.base, kit.readInventory)).toBeUndefined()
})
