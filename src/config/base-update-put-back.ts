import { lastInventory, rememberInventory, type LastSeen } from './inventory'
import { recordSync, rememberSuccessfulSync } from './octatrack-progress'
import { LINK_BUSY, LinkBusyError, type OctatrackLink } from '../engine/elekloader/octatrack-link'
import { ModuleSetError } from '../engine/elekloader/module-set'
import type { PrepareUpdate, ReadInventory } from '../components/OctatrackUpdate'

export interface PutBackKit { readInventory: ReadInventory; prepareUpdate: PrepareUpdate }
export type PutBackStep = 'reading' | 'sending' | 'saving'
/** `missing`: the modules from before that are not on the unit now; empty once they are all back. */
export interface PutBackResult { missing: string[]; error?: string }

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** What the unit runs before a base update, read from it (its record kept for later, like useInventory's), else what
 * this browser last read on that base. Undefined when neither has a module. */
export async function modulesBeforeUpdate(base: string | undefined, readInventory?: ReadInventory): Promise<LastSeen | undefined> {
  if (!base) return undefined
  const read = await readInventory?.().catch(() => undefined)
  if (read) rememberInventory(base, read)
  const last = lastInventory(base)
  return last?.moduleIds.length ? last : undefined
}

/** After a base update over USB: the modules the unit ran before (`before`) go back on, through the same prepare, sync
 * and Keep as Sync to Octatrack (LoadDialog), and only those missing: a base that kept its card set (0.8.4 on) restarts
 * with all but the ones linked to one exact base, an older one with none. Never throws: a sync that fails leaves the
 * base update done and says which modules are not back. */
export async function putModulesBack(link: OctatrackLink, kit: PutBackKit, before: LastSeen, name: string, onStep: (step: PutBackStep) => void = () => {}): Promise<PutBackResult> {
  const target = { name, moduleIds: before.moduleIds, removedStockFx: before.removedStockFx, usbAudio: before.usbAudio }
  let missing = before.moduleIds
  try {
    onStep('reading')
    // The new base may still be starting, or another tab may hold the unit for a moment.
    for (let tries = 0; !(link.getState().status === 'ready' && link.getState().identity?.canSubmit); tries++) {
      if (tries >= 20) throw new LinkBusyError(LINK_BUSY)
      await wait(500)
    }
    let now
    for (let tries = 0; ; tries++) {
      try { now = await kit.readInventory(); break }
      catch (error) { if (!(error instanceof LinkBusyError) || tries >= 4) throw error; await wait(1000) }
    }
    missing = before.moduleIds.filter(id => !now.moduleIds.includes(id) && !now.offIds?.includes(id))
    if (!missing.length) return { missing }
    onStep('sending')
    const prepared = await kit.prepareUpdate(target)
    await link.update(prepared.name, prepared.changes)
    // A USB Audio package reconnects the unit once: keep only once it is back (as LoadDialog does).
    if (prepared.changes.some(change => change.reconnects) && !await link.reconnected()) return failed(name, missing, link)
    if (link.getState().status !== 'trial') return failed(name, missing, link)
    onStep('saving')
    await link.keep()
    const kept = link.getState()
    if (kept.status !== 'ready' || kept.notice?.tone !== 'success') return failed(name, missing, link)
    if (kept.identity && kept.active) rememberSuccessfulSync({ ...target, moduleIds: [...target.moduleIds], base: kept.identity.base, active: kept.active, at: new Date().toISOString() })
    recordSync({ name, modules: target.moduleIds.length, outcome: 'kept' })
    return { missing: [] }
  } catch (error) {
    console.error(error)
    return failed(name, missing, link, error instanceof ModuleSetError || error instanceof LinkBusyError ? error.message : 'Your modules couldn’t be synced.')
  }
}
function failed(name: string, missing: string[], link: OctatrackLink, message?: string): PutBackResult {
  const error = message ?? link.getState().notice?.text ?? 'Your modules couldn’t be synced.'
  recordSync({ name, modules: missing.length, outcome: 'failed', message: error.slice(0, 300) })
  return { missing, error }
}
