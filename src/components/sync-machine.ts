// SPDX-License-Identifier: GPL-3.0-or-later
// What the sync dialog (LoadDialog.tsx) needs to know about a machine: its name, where a musician switches modules on
// and off on it, how a set is reviewed against what it runs, whether its base must be updated first, and which of the
// Octatrack's own parts (USB Audio, the card file, Parts and FX slots, studio cautions) apply.
import { MODULES } from '../catalog/modules'
import { DIGI_MODS, digiModuleDocument } from '../devices/digi-mods'
import type { Inventory, InventoryChanges, InventoryTarget } from '../config/inventory'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import type { VendorIdentity } from '../engine/elekloader/upload-usb'
import { baseOutdated, moduleSetReview, USB_MODULE_IDS, type ModuleSetError } from '../engine/elekloader/module-set'
import { DT2_PACKAGES, dt2Inventory, dt2ModuleId, dt2Review } from '../engine/elektron/dt2-module-set'
import type { Dt2SetModule } from '../engine/elektron/dt2-link'
import { dt2Preview } from '../engine/elektron/dt2-preview'
import { dt2BaseOutdated, dt2CanSyncFx, dt2CanSyncMachines } from '../engine/elektron/dt2-base'

export type SyncReview = { changes?: InventoryChanges; updates?: string[]; refreshes?: string[]; needsSync: boolean; problem?: ModuleSetError | Error }

/** Reapplying a preset replaces the current USB Audio package too, but its version stays the same. */
export function syncReplacements(review?: SyncReview, inventory?: Inventory) {
  const updates = review?.updates ?? [], refreshes = review?.refreshes ?? []
  const routing = inventory?.usbAudioLayout === 'configurable' && updates.includes(USB_AUDIO_MODULE)
  return { updates: routing ? updates.filter(id => id !== USB_AUDIO_MODULE) : updates, refreshes, routing }
}

export type SyncMachine = {
  id: 'octatrack' | 'digitakt-ii'
  name: string
  /** The menu where modules are switched on and off on the unit. */
  menu: string
  review(set: InventoryTarget, inventory: Inventory, identity?: VendorIdentity): SyncReview
  needsBase(identity?: VendorIdentity): boolean
  /** A module the site can send to this machine over USB. */
  hasPackage(id: string): boolean
  moduleName(id: string): string | undefined
  /** Said under the review before a sync starts. */
  syncNote?: string
  /** The page of the set you edit, where a sync starts. */
  setHref: string
}

export const OCTATRACK_SYNC: SyncMachine = {
  id: 'octatrack', name: 'Octatrack', menu: 'PROJECT › MODWERK › MODULES',
  review: (set, inventory, identity) => moduleSetReview(set, inventory, identity?.capabilities, identity?.base),
  needsBase: identity => baseOutdated(identity?.base),
  hasPackage: id => USB_MODULE_IDS.includes(id),
  moduleName: id => MODULES.find(module => module.id === id)?.name,
  setHref: '#octatrack/set',
}

// Older local effect previews can supply packages without module documents.
// Only an explicit machine document selects the other receiver.
const dt2Machines = new Set(DIGI_MODS
  .filter(mod => mod.device === 'digitakt-ii' && digiModuleDocument(mod).category === 'machines')
  .map(mod => mod.id))
const dt2Effects = new Set([
  ...DIGI_MODS.filter(mod => mod.device === 'digitakt-ii' && mod.soundEffect).map(mod => mod.id),
  ...dt2Preview?.packages.map(row => row.id).filter(id => !dt2Machines.has(id)) ?? [],
])

export const DT2_SYNC: SyncMachine = {
  id: 'digitakt-ii', name: 'Digitakt II', menu: 'SETTINGS › MODWERK › MODULES',
  review: (set, inventory, identity) => identity?.dt2Build === 'newer'
    ? { needsSync: false, problem: new Error('Your Digitakt II runs a newer base. Reload Modwerk before syncing.') }
    : identity?.dt2Restore === 'waiting'
    ? { needsSync: false, problem: new Error('Waiting for the Digitakt II to load the installed modules…') }
    : identity?.dt2Restore === 'incomplete'
    ? { needsSync: false, problem: new Error(identity.dt2RestoreMessage ?? 'The Digitakt II couldn’t confirm its saved modules. Check the +Drive before syncing.') }
    : !dt2CanSyncMachines(identity?.dt2Build) && [...dt2Machines].some(id =>
      set.moduleIds.includes(id) || inventory.moduleIds.includes(id) || inventory.offIds?.includes(id))
    ? { needsSync: false, problem: new Error('Update your Digitakt II base in Setup to sync audio machines.') }
    : !dt2CanSyncFx(identity?.dt2Build) && set.moduleIds.some(id => dt2Effects.has(id))
    ? { needsSync: false, problem: new Error('Check Setup for a Digitakt II base that supports these effects.') }
    : dt2Review(set, inventory),
  needsBase: identity => !identity?.dt2Restore && identity?.dt2Build !== 'compatible' && (identity?.dt2Build === 'replace' || dt2BaseOutdated(identity?.base)),
  hasPackage: id => DT2_PACKAGES.some(row => row.id === id),
  moduleName: id => DIGI_MODS.find(mod => mod.device === 'digitakt-ii' && mod.id === id)?.title,
  syncNote: 'Stop playback on the Digitakt II before you sync. Each change is saved to the +Drive.',
  setHref: '#digitakt-ii/set',
}

/** This target is only for auditioning an addition. A site's set cannot name a package
 * kept outside its catalog, so explicitly retain those switched-off rows for this review.
 * The normal sync still reviews the original target, including explicit removals. */
export function dt2AdditionTrialTarget(set: InventoryTarget, kept: readonly Dt2SetModule[], identity?: VendorIdentity): InventoryTarget | undefined {
  if (!identity?.canSubmit || identity.dt2Restore ||
      !['current', 'compatible', 'preview'].some(build => build === identity.dt2Build) ||
      DT2_SYNC.needsBase(identity) || kept.some(row => !row.sha || row.on !== row.live)) return undefined
  const unlisted = kept.filter(row => !set.moduleIds.includes(dt2ModuleId(row)))
  if (!unlisted.length || unlisted.some(row => row.live || DT2_SYNC.hasPackage(dt2ModuleId(row)))) return undefined
  const target = { ...set, moduleIds: [...set.moduleIds, ...unlisted.map(dt2ModuleId)] }
  const review = DT2_SYNC.review(target, dt2Inventory(kept, identity.dt2Build), identity)
  if (review.problem || review.changes?.add.length !== 1 || review.changes.remove.length ||
      review.updates?.length || review.refreshes?.length) return undefined
  return target
}
