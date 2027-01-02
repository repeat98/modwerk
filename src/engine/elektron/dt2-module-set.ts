// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II's module sets against what its base keeps (link.c CMD_SET), as module-set.ts does the Octatrack's:
// what is on the unit (dt2Inventory), what a sync changes (dt2Review), and the packages it sends (prepareDt2Set). The
// packages are the site's own builds of each module (scripts/digitakt-ii-module-packages.py), matched on the unit by
// their module id and the first half of their SHA-256.
import MANIFEST from '../assets/digitakt-ii-module-packages.json'
import type { Inventory, InventoryChanges, InventoryTarget } from '../../config/inventory'
import type { SetChange } from '../elekloader/octatrack-link'
import type { Dt2Build } from './dt2-base'
import type { Dt2SetModule } from './dt2-link'
import { dt2Preview } from './dt2-preview'
import { sha } from './bytes'
import { assetUrl } from '../../hosting'
import { apiFetch } from '../../community/api'
import { midiverbEngine, MIDIVERB_USB } from './dt2-midiverb'

export type Dt2Package = (typeof MANIFEST.packages)[number]
// A local build may replace a registered effect without changing its runtime ID.
const previewPackages = dt2Preview?.packages ?? []
const overridden = new Set(previewPackages.map(row => row.id))
const engine = MANIFEST.packages.find(row => row.id === MIDIVERB_USB.id && row.path?.endsWith('.mwre'))
function usbIdentity(row: Dt2Package) {
  if (row !== engine) return row
  if (row.module !== MIDIVERB_USB.module || row.version !== MIDIVERB_USB.version)
    throw new Error('Update the hosted Midiverb package for this release.')
  return { ...row, ...MIDIVERB_USB, path: '/digitakt-ii/midiverb/' + MIDIVERB_USB.sha256 }
}
export const DT2_PACKAGES: readonly Dt2Package[] = [
  ...MANIFEST.packages.filter(row => !overridden.has(row.id)).map(usbIdentity), ...previewPackages,
]
const byModule = (module: string) => DT2_PACKAGES.find(row => row.module === module)

/** A kept module's id on the site: its package's, or the unit's runtime id for one the site doesn't publish. */
export const dt2ModuleId = (module: Pick<Dt2SetModule, 'id'>) => byModule(module.id)?.id ?? module.id

/** Map the unit's runtime ids to site ids. Preserve unknown modules by id and switched-off packages in offIds. */
export function dt2Inventory(kept: readonly Dt2SetModule[], build?: Dt2Build): Inventory {
  const id = dt2ModuleId
  const on = kept.filter(module => module.on), local = kept.filter(module => !byModule(module.id))
  return {
    moduleIds: on.map(id), removedStockFx: [],
    offIds: kept.filter(module => !module.on).map(id),
    // Publishing a replacement activates it. Defer an off module until the musician turns it on.
    // Different hashes on a newer base may already be ahead of this tab.
    outdated: build === 'newer' ? [] : on.filter(module => module.sha && byModule(module.id) && !byModule(module.id)!.sha256.startsWith(module.sha)).map(id),
    ...local.length ? { localNames: Object.fromEntries(local.map(module => [module.id, 'Module ' + module.id])) } : {},
  }
}

// Status updates the instrument's actual selection, including local and switched-off packages.
// A different set in this browser must never turn a version update into a removal.
export function dt2InstalledTarget(current: Inventory): InventoryTarget {
  return { name: 'Update installed modules', moduleIds: [...current.moduleIds, ...current.offIds ?? []] }
}

export type Dt2Review = { changes: InventoryChanges; updates: string[]; needsSync: boolean; problem?: Error }
/** What a sync of `target` changes: adds, removes, and updates of kept modules whose package the site has replaced. A
 * module switched off on the unit stays off (SETTINGS > MODWERK > MODULES), as on the Octatrack. */
export function dt2Review(target: InventoryTarget, current: Inventory): Dt2Review {
  const changes: InventoryChanges = {
    add: target.moduleIds.filter(id => !current.moduleIds.includes(id) && !current.offIds?.includes(id)),
    remove: [...current.moduleIds, ...current.offIds ?? []].filter(id => !target.moduleIds.includes(id)),
    stockOff: [], stockOn: [],
  }
  const updates = (current.outdated ?? []).filter(id => current.moduleIds.includes(id) && target.moduleIds.includes(id))
  // The runtime removes a live module. The +Drive keeps a switched-off one through every
  // save, even a removal by id. Catch that before the first change of a multi-package sync.
  const off = changes.remove.filter(id => current.offIds?.includes(id))
  if (off.length) {
    const names = off.map(id => DT2_PACKAGES.find(row => row.id === id)?.name ?? current.localNames?.[id] ?? id)
    const update = current.outdated?.length ? ' You can update installed modules from Status without changing the set.' : ''
    return { changes, updates, needsSync: true, problem: new Error('To remove ' + names.join(', ') +
      ', switch ' + (off.length === 1 ? 'it' : 'them') + ' on first in SETTINGS › MODWERK › MODULES.' + update) }
  }
  const unknown = changes.add.filter(id => !DT2_PACKAGES.some(row => row.id === id))
  return { changes, updates, needsSync: changes.add.length + changes.remove.length + updates.length > 0,
    ...unknown.length ? { problem: new Error(unknown.join(', ') + (unknown.length === 1 ? ' has' : ' have') + ' no USB package yet, so it can’t be synced. Reload Modwerk to check for updates.') } : {} }
}

/** A package that removes the module with this runtime id (the loader's removal: ABI 4, no image, the id at 28): by
 * the site's id for its own modules, by the unit's for one kept from a computer. */
export function dt2RemovalPackage(id: string) {
  const out = new Uint8Array(32), view = new DataView(out.buffer)
  out.set([0x4d, 0x57, 0x52, 0x4d]); view.setUint16(4, 4)
  view.setUint32(28, parseInt(DT2_PACKAGES.find(row => row.id === id)?.module ?? id, 16))
  return out
}

/** A failed package download can be retried from the same review, before any USB changes. */
export class Dt2DownloadError extends Error {}

const fetchPackage = async (row: Dt2Package, signal?: AbortSignal) => {
  const image = dt2Preview?.images[row.id]
  if (image) {
    const data = Uint8Array.from(atob(image), ch => ch.charCodeAt(0))
    if (sha(data) !== row.sha256) throw new Error('Rebuild the development package for ' + row.name + '.')
    return data
  }
  const hosted = row.id === MIDIVERB_USB.id && engine
  const url = hosted ? row.path : assetUrl(row.path)
  // After a site update the browser may still have the previous bytes. Give
  // the server one fresh read before refusing the whole sync, still before USB.
  for (const refresh of [false, true]) {
    signal?.throwIfAborted()
    const options = signal && { signal }
    let data: Uint8Array
    try {
      const init: RequestInit = refresh ? { ...options, cache: 'reload' } : options ?? {}
      const response = hosted ? await apiFetch(url, init) : await fetch(url, init)
      if (hosted && (response.status === 401 || response.status === 403))
        throw new Dt2DownloadError('Sign in with a verified account to download Midiverb. Nothing was sent.')
      if (!response.ok) throw new Error()
      data = new Uint8Array(await response.arrayBuffer())
    } catch (error) {
      if (error instanceof Dt2DownloadError) throw error
      signal?.throwIfAborted()
      throw new Dt2DownloadError('Couldn’t download ' + row.name + '. Nothing was sent. Check your connection and try again.')
    }
    if (data.length === row.bytes && sha(data) === row.sha256) {
      if (hosted && sha(midiverbEngine(data)) !== hosted.sha256)
        throw new Dt2DownloadError('The Midiverb engine differs from this release. Nothing was sent. Reload Modwerk.')
      return data
    }
  }
  throw new Dt2DownloadError(row.name + ' arrived damaged. Nothing was sent. Reload Modwerk and try again.')
}

export async function prepareDt2Trial(id: string, signal?: AbortSignal): Promise<SetChange> {
  const row = DT2_PACKAGES.find(item => item.id === id)
  if (!row) throw new Dt2DownloadError('This module is unavailable. Nothing was sent.')
  return { module: id, data: await fetchPackage(row, signal) }
}

/** The packages a sync sends, removals first: the unit saves each change separately (dt2-unit-link.ts). */
export async function prepareDt2Set(target: InventoryTarget, current: Inventory, load = fetchPackage, signal?: AbortSignal): Promise<{ name: string; changes: SetChange[] }> {
  const { changes, updates, problem } = dt2Review(target, current)
  if (problem) throw problem
  const removals = changes.remove.map(id => ({ module: id, data: dt2RemovalPackage(id), removes: true }))
  const sends = await Promise.all([...changes.add, ...updates].map(async id => {
    const row = DT2_PACKAGES.find(item => item.id === id)!
    return { module: id, data: await load(row, signal) }
  }))
  return { name: target.name, changes: [...removals, ...sends] }
}
