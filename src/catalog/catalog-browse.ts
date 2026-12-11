import { listedModules } from './availability'
import { LIBRARY_CATEGORIES } from './modules'
import { DIGI_MODS, isDigiDevice } from '../devices/digi-mods'
import { DT2_BASE_EFFECTS, DT2_BASE_EFFECT_MACHINE } from '../devices/dt2-base-effects'
import { DEVICES_BY_ID, deviceHref } from '../devices/registry'
import { currentLibraryRoute, moduleHref } from '../routing'
import { MODULE_SORT_VALUES } from '../community/module-statistics'

/** Where a module page's back link returns to and what it pages through. `label` names a place that is not a list of
 *  results ("Back to Nathaniel’s picks"); `anchor` is the Picks row and card to bring back into view ("device:module"). */
export type CatalogBrowse = { route: string; query: string; family: string; sort: string; ids: readonly string[]; label?: string; anchor?: string }
const STORAGE_KEY = 'modwerk.catalog-browse'
const sorts = MODULE_SORT_VALUES

function validLibraryRoute(route: string) {
  if (route === 'library' || route === 'picks' || LIBRARY_CATEGORIES.some(category => route === 'octatrack/' + category) || LIBRARY_CATEGORIES.includes(route as typeof LIBRARY_CATEGORIES[number])) return true
  const [machine, category, extra] = route.split('/')
  return (machine === 'all' || isDigiDevice(machine)) && !extra && (!category || LIBRARY_CATEGORIES.includes(category as typeof LIBRARY_CATEGORIES[number]))
}

function target(id: string, betaAccess = false) {
  const module = listedModules(betaAccess).find(module => module.id === id)
  if (module) return { id, name: module.name, href: moduleHref(id) }
  const mod = DIGI_MODS.find(mod => mod.device + '-' + mod.id === id)
  if (mod) return { id, name: mod.title + ' · ' + DEVICES_BY_ID[mod.device].name, href: deviceHref(mod.device, 'module/' + mod.id) }
  const effect = DT2_BASE_EFFECTS.find(effect => effect.key === id)
  return effect ? { id, name: effect.title + ' · ' + DEVICES_BY_ID[DT2_BASE_EFFECT_MACHINE].name, href: deviceHref(DT2_BASE_EFFECT_MACHINE, 'module/' + effect.id) } : undefined
}

export function parseCatalogBrowse(json: string | null, betaAccess = false): CatalogBrowse | null {
  try {
    const value = JSON.parse(json ?? 'null')
    if (!value || typeof value.route !== 'string'
      || typeof value.query !== 'string' || typeof value.family !== 'string' || !sorts.includes(value.sort)
      || !Array.isArray(value.ids) || value.ids.length > 256 || !value.ids.every((id: unknown) => typeof id === 'string')) return null
    const route = currentLibraryRoute(value.route)
    if (!validLibraryRoute(route)) return null
    // A previously browsed module may have been removed or paused since this tab was opened.
    const ids = [...new Set<string>(value.ids)].filter(id => target(id, betaAccess))
    const label = typeof value.label === 'string' && value.label.length <= 80 ? value.label : undefined
    const anchor = typeof value.anchor === 'string' && /^[a-z0-9-]+:[a-z0-9-]+$/.test(value.anchor) ? value.anchor : undefined
    return { route, query: value.query, family: value.family, sort: value.sort, ids, ...(label ? { label } : {}), ...(anchor ? { anchor } : {}) }
  } catch { return null }
}

export function readCatalogBrowse(betaAccess = false): CatalogBrowse | null {
  try { return parseCatalogBrowse(sessionStorage.getItem(STORAGE_KEY), betaAccess) } catch { return null }
}

export function saveCatalogBrowse(browse: CatalogBrowse) {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(browse)) } catch { /* Paging still works for this visit without browser storage. */ }
}

export function catalogNeighbors(browse: CatalogBrowse | null | undefined, id: string, betaAccess = false) {
  if (!browse) return null
  const entries = browse.ids.flatMap(id => { const entry = target(id, betaAccess); return entry ? [entry] : [] })
  const index = entries.findIndex(entry => entry.id === id)
  if (index < 0) return null
  return { previous: entries[index - 1], next: entries[index + 1], position: index + 1, total: entries.length, backHref: '#' + browse.route, backLabel: browse.label ? 'Back to ' + browse.label : 'Back to results' }
}
