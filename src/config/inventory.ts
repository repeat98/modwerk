import { sha } from '../engine/elektron/bytes.ts'
import { STOCK_EFFECTS } from '../catalog/stock-effects'
import { changeUsbAudioLayout, USB_AUDIO_MODULE, USB_AUDIO_PACKAGED, usbAudioFromInstallPreset, usbAudioInstallPreset, usbAudioPreset, type UsbAudioConfiguration, type UsbAudioSetPreset, type UsbAudioPackageKind } from './usb-audio'
import { lastSuccessfulSync } from './octatrack-progress'
import { runningLayout } from '../engine/elekloader/base-variants'

/** What an Octatrack running the Modwerk base has on it: its modules and the stock effects left out of the menus. */
export interface Inventory {
  moduleIds: string[]; removedStockFx: string[]
  /** Exact combined machine packages reported by the unit. Never inferred from the displayed member names. */
  runtimeGroups?: { id: string; layout: number }[]
  /** Modules switched off on the unit itself (PROJ > MODWERK > MODULES): installed and saved there, not running. A sync
   * leaves them as they are. Absent from a base before that page. */
  offIds?: string[]
  /** The layout of the USB Audio package on the unit, by the number it carries (engine/elekloader/module-set.ts), once
   * USB Audio is a module package; absent while it comes with the base, or for a number the site does not know. */
  usbAudioInstallPreset?: number
  usbAudioLayout?: UsbAudioPackageKind
  /** Running modules confirmed to have a different published package. */
  outdated?: string[]
  /** The Octatrack's running set differs, but we couldn't identify which individual packages changed.
   * Sync refreshes these without claiming there is a release for each one. */
  refresh?: string[]
  /** The names the unit gives the modules the site doesn't list (kept from a computer: a developer's own build or an open
   * pull request), by their runtime id. A sync from the site removes them (issue #2850). */
  localNames?: Record<string, string>
}
/** What a load makes the unit match: a module set, or the device page's edits. `usbAudio` holds the set's USB Audio
 * layout, which the base itself provides (engine/elekloader/base-variants.ts). */
export interface InventoryTarget { name: string; moduleIds: string[]; removedStockFx?: string[]; usbAudio?: UsbAudioSetPreset }
export interface InventoryChanges { add: string[]; remove: string[]; stockOff: string[]; stockOn: string[] }

/** The changes that make `current` match `target`: the unit matches the set exactly, stock effects included. A module
 * of the set that is switched off on the unit is already there, and stays off (owner, 16 November 2026); one that is
 * off and not in the set leaves the unit like any other. */
export function inventoryChanges(current: Inventory, target: InventoryTarget): InventoryChanges {
  const off = new Set(target.removedStockFx ?? [])
  return {
    add: target.moduleIds.filter(id => !current.moduleIds.includes(id) && !current.offIds?.includes(id)),
    remove: [...current.moduleIds, ...(current.offIds ?? []).filter(id => !current.moduleIds.includes(id))].filter(id => !target.moduleIds.includes(id)),
    stockOff: STOCK_EFFECTS.filter(key => off.has(key) && !current.removedStockFx.includes(key)),
    stockOn: STOCK_EFFECTS.filter(key => !off.has(key) && current.removedStockFx.includes(key)),
  }
}
export const changeCount = (changes: InventoryChanges) => changes.add.length + changes.remove.length + changes.stockOff.length + changes.stockOn.length

export type UnitState = 'on' | 'load' | 'leaving' | 'off' | 'update' | 'refresh'
export const UNIT_STATE: Record<UnitState, string> = {
  on: 'On your Octatrack', load: 'Not on your Octatrack yet', leaving: 'Leaves next sync', off: 'Switched off on your Octatrack',
  update: 'Update available', refresh: 'Refreshes next sync',
}
/** Only a running module kept in this set can get an update. A new addition gets the published package on sync. */
export function unitState(id: string, setIds: readonly string[], inventory?: Inventory): UnitState | undefined {
  if (!inventory) return
  const running = inventory.moduleIds.includes(id), off = inventory.offIds?.includes(id)
  if (!setIds.includes(id)) return running || off ? 'leaving' : undefined
  if (!running) return off ? 'off' : 'load'
  if (inventory.outdated?.includes(id)) return 'update'
  return inventory.refresh?.includes(id) ? 'refresh' : 'on'
}
/** The modules of a set that are switched off on the unit: a sync leaves them off. */
export const staysOff = (setIds: readonly string[], inventory?: Inventory) => setIds.filter(id => inventory?.offIds?.includes(id) && !inventory.moduleIds.includes(id))

/** What the unit's project needs that the unit lacks (its MISSING list): the catalogue ids it names, and the names
 * of modules the catalogue does not know. A module's id is the first four bytes of the SHA-256 of its catalogue id. */
export function missingFromProject(missing: { module: string; name: string }[], catalogIds: string[]) {
  if (!missing.length) return { ids: [], unknown: [] }
  const byModule = new Map(catalogIds.map(id => [sha(new TextEncoder().encode(id)).slice(0, 8), id]))
  return { ids: missing.flatMap(item => byModule.get(item.module) ?? []), unknown: missing.filter(item => !byModule.has(item.module)).map(item => item.name) }
}

/** Whether a module set has exactly the unit's modules, in any order. */
export const sameModules = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id))

/** Where the guided load stands: the review, sending, saving, or its result. */
export type LoadStep = 'review' | 'loading' | 'saving' | 'done'
export function loadStep(status: string, started: boolean, preparing: boolean): LoadStep {
  if (preparing || status === 'sending') return 'loading'
  if (status === 'finishing') return 'saving'
  return started ? 'done' : 'review'
}

/** What this browser last read from each unit, by its base, so the sidebar and the hub can show it while the unit is away. */
const LAST_SEEN = 'modwerk.octatrack.last-seen'
const DIGITAKT_SEEN = 'modwerk.digitakt-ii.last-seen'
/** `offIds`: those of `moduleIds` switched off on the unit then (PROJ > MODWERK > MODULES). A base update drops that
 * state, so a put-back brings them back on, and the sync says which (owner, 16 November 2026). */
export interface LastSeen { runtimeGroups?: Inventory['runtimeGroups']; usbAudioInstallPreset?: number; usbAudio?: UsbAudioConfiguration; base: string; moduleIds: string[]; removedStockFx: string[]; at: string; offIds?: string[] }
function allSeen(key = LAST_SEEN): Record<string, Omit<LastSeen, 'base'>> {
  try { const value = JSON.parse(localStorage.getItem(key) ?? '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {} } catch { return {} }
}
/** A linked base identifies its layout. Only the matching saved setup knows its destination and routing. */
export function inventoryUsbAudio(base: string | undefined, inventory: Pick<Inventory, 'usbAudioInstallPreset' | 'moduleIds'>): Pick<LastSeen, 'moduleIds' | 'usbAudio' | 'usbAudioInstallPreset'> {
  const { moduleIds } = inventory
  if (!USB_AUDIO_PACKAGED) return { moduleIds }
  const layout = runningLayout(base)
  if (!layout || layout === 'off') {
    const preset = inventory.usbAudioInstallPreset
    const usbAudio = usbAudioFromInstallPreset(preset)
    return usbAudio || preset === 0 ? { moduleIds, usbAudio, usbAudioInstallPreset: preset } : { moduleIds }
  }
  const ids = [...new Set([...inventory.moduleIds, USB_AUDIO_MODULE])]
  const sync = lastSuccessfulSync(base)
  if (sync && sameModules(ids, sync.moduleIds) && (sync.usbAudio?.layout ?? 'tracks-main-cue') === layout) {
    try {
      const preset = usbAudioInstallPreset(sync.usbAudio)
      return { moduleIds: ids, usbAudio: usbAudioFromInstallPreset(preset), usbAudioInstallPreset: preset }
    } catch { /* A damaged local record still leaves the layout known from the base. */ }
  }
  return { moduleIds: ids, usbAudio: changeUsbAudioLayout(usbAudioPreset('computer'), layout) }
}

/** The known initial preset distinguishes sets with the same modules and different Outbox assignments. */
export function matchesUsbAudio(configuration: UsbAudioSetPreset | undefined, seen: Pick<LastSeen, 'usbAudio' | 'usbAudioInstallPreset'>) {
  if (seen.usbAudioInstallPreset !== undefined) {
    try { return usbAudioInstallPreset(configuration) === seen.usbAudioInstallPreset }
    catch { return false } // older browser records are untrusted
  }
  return !seen.usbAudio || (configuration?.layout ?? 'tracks-main-cue') === seen.usbAudio.layout
}
export function rememberInventory(base: string, inventory: Inventory, at = new Date().toISOString()) {
  // With the ones switched off on the unit: they are installed there, and a put-back after a base update brings them along.
  const offIds = (inventory.offIds ?? []).filter(id => !inventory.moduleIds.includes(id))
  const key = base.startsWith('digitakt-ii@') ? DIGITAKT_SEEN : LAST_SEEN
  try { localStorage.setItem(key, JSON.stringify({ ...allSeen(key), [base]: { moduleIds: [...new Set([...inventory.moduleIds, ...offIds])], removedStockFx: inventory.removedStockFx, usbAudioInstallPreset: inventory.usbAudioInstallPreset, runtimeGroups: inventory.runtimeGroups, at, ...offIds.length ? { offIds } : {} } })) } catch { /* without storage it says Not connected */ }
}
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(id => typeof id === 'string')
/** The newest record (or one base's, or the newest of any other base); undefined when this browser never read one or the record is damaged. */
export function lastInventory(base?: string, except?: string, machine: 'octatrack' | 'digitakt-ii' = base?.startsWith('digitakt-ii@') ? 'digitakt-ii' : 'octatrack'): LastSeen | undefined {
  const [found] = Object.entries(allSeen(machine === 'digitakt-ii' ? DIGITAKT_SEEN : LAST_SEEN))
    .filter(([key, seen]) => (!base || key === base) && key !== except && strings(seen?.moduleIds) && typeof seen.at === 'string')
    .sort((a, b) => b[1].at.localeCompare(a[1].at))
  const offIds = found && strings(found[1].offIds) ? found[1].offIds.filter(id => found[1].moduleIds.includes(id)) : []
  if (!found) return undefined
  const audio = machine === 'digitakt-ii' ? { moduleIds: found[1].moduleIds } : inventoryUsbAudio(found[0], found[1])
  // Keep the installed layouts, but only a live read can establish which modules need updates.
  const groups = found[1].runtimeGroups, runtimeGroups = Array.isArray(groups) && groups.every(group => typeof group?.id === 'string' && Number.isInteger(group.layout)) ? groups : undefined
  return { base: found[0], ...audio, removedStockFx: strings(found[1].removedStockFx) ? found[1].removedStockFx : [], at: found[1].at, ...offIds.length ? { offIds } : {}, ...runtimeGroups ? { runtimeGroups } : {} }
}
/** The self-test record's `saved` when this boot loaded nothing because the card's set is another base's (modset.c FOREIGN):
 * after a base update, or a power cycle back to an older flashed base. The base can't load it itself, since some packages
 * are linked to the base that saved them (module_packages.py "base"). */
export const SAVED_BY_ANOTHER_BASE = 4
/** What to sync again when the unit came up empty on `base` because of that: the modules this browser last saw on it
 * under another base. Undefined when the card's set loaded, the unit has modules or this browser never saw any. */
export function modulesToPutBack(base: string, saved: number | undefined, inventory?: Inventory): LastSeen | undefined {
  if (saved !== SAVED_BY_ANOTHER_BASE || !inventory || inventory.moduleIds.length) return undefined
  const last = lastInventory(undefined, base)
  return last?.moduleIds.length ? last : undefined
}
/** What of it the site can sync, and the modules it leaves out: paused ones, and ones the site does not list. Undefined when
 * nothing else is left. */
export function availableToPutBack(last: LastSeen, available: (id: string) => boolean): LastSeen & { leftOut: string[] } | undefined {
  const moduleIds = last.moduleIds.filter(available), leftOut = last.moduleIds.filter(id => !available(id))
  if (!moduleIds.length) return undefined
  // A set can't hold a USB Audio setup without the module.
  return { ...last, moduleIds, leftOut, offIds: last.offIds?.filter(available), ...leftOut.includes(USB_AUDIO_MODULE) ? { usbAudio: undefined, usbAudioInstallPreset: undefined } : {} }
}

/** A listbox's keys: the option an arrow, Home or End moves to; undefined for any other key. */
export function listboxMove(key: string, index: number, count: number): number | undefined {
  if (!count) return undefined
  return key === 'ArrowDown' ? Math.min(count - 1, index + 1) : key === 'ArrowUp' ? Math.max(0, index - 1) : key === 'Home' ? 0 : key === 'End' ? count - 1 : undefined
}

/** The package SHA-256s (by module id, 8 hex digits) this browser last confirmed running on each base, against the unit's
 * own digest: they name which module is older once a release changes the published one. */
const CONFIRMED = 'modwerk.octatrack.confirmed-packages'
export function rememberPackages(base: string, sums: ReadonlyMap<string, string>) {
  try { const all = JSON.parse(localStorage.getItem(CONFIRMED) ?? '{}'); localStorage.setItem(CONFIRMED, JSON.stringify({ ...all && typeof all === 'object' ? all : {}, [base]: Object.fromEntries(sums) })) } catch { /* storage is optional */ }
}
/** The bases this browser confirmed packages on. */
export function rememberedBases(): string[] {
  try { return Object.keys(JSON.parse(localStorage.getItem(CONFIRMED) ?? '{}')) } catch { return [] }
}
export function rememberedPackages(base: string): Record<string, string> {
  try { const value = JSON.parse(localStorage.getItem(CONFIRMED) ?? '{}')?.[base]; return value && typeof value === 'object' && Object.values(value).every(sum => typeof sum === 'string' && /^[0-9a-f]{64}$/.test(sum)) ? value : {} } catch { return {} }
}
