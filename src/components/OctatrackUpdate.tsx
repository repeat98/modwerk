import { useHiatus } from './hiatus-context'
import type { Inventory, InventoryTarget } from '../config/inventory'
import type { SetChange } from '../engine/elekloader/octatrack-link'
import './octatrack-link.css'

/** The builder: the target set as what the base loads, change by change. */
export type PrepareUpdate = (target: InventoryTarget, signal?: AbortSignal) => Promise<{ name: string; changes: SetChange[] }>
/** The base: what is on the unit. */
export type ReadInventory = () => Promise<Inventory>
/** What the unit's project names that the unit lacks: library names, names the library does not know, and how to add
 * the ones this set does not have yet (absent when it has them all), or why they can't all be added (`limit`). */
export interface ProjectNeeds { names: string[]; unknown: string[]; add?: () => void; limit?: string }
const list = (items: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(items)
export function MissingNote({ needs, onSync }: { needs?: ProjectNeeds; onSync?: () => void }) {
  const paused = useHiatus()
  if (!needs || !needs.names.length && !needs.unknown.length) return null
  const { names, unknown, add, limit } = needs, count = names.length + unknown.length
  const action = names.length > 0 && (limit ? <p className="file-error" role="note">{limit}</p> : add ? <button type="button" className="button button-quiet" onClick={add}>Add to set</button>
    : !paused && onSync && <button type="button" className="button button-quiet" onClick={onSync}>Sync to Octatrack</button>)
  return <section className="usb-missing" aria-label="Missing modules">
    <div role="status">
      <h3>Your project uses {count} {count === 1 ? 'module' : 'modules'} not on your Octatrack</h3>
      <ul aria-label="Modules your project needs">{[...names, ...unknown].map(name => <li key={name}>{name}</li>)}</ul>
      {unknown.length > 0 && <p>{list(unknown)} {unknown.length === 1 ? 'isn’t' : 'aren’t'} in the library yet.</p>}
    </div>
    {action && <div className="usb-missing-action">{action}</div>}
  </section>
}
