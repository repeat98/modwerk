import type { ReactNode } from 'react'
import { MODULES } from '../catalog/modules'
import { staysOff, unitState, type Inventory, type UnitState } from '../config/inventory'
import { atLimit, canAdd, LIMIT_REACHED, overLimitMessage } from '../catalog/set-limit'
import { pausedNotice } from '../catalog/availability'
import { Icon } from './Icon'
import { ModulePreview } from './ModulePreview'
import { studioModules } from '../catalog/module-cautions'
import { SetCpuNotice } from './OctatrackCpu'


/** A lit LED means it is on the Octatrack right now; an outlined one means it is only in the module set. */
export const StateChip = ({ state, className = '', children }: { state: string; className?: string; children: ReactNode }) =>
  <span className={'module-tile-state is-' + state + (className && ' ' + className)}><i aria-hidden="true" />{children}</span>

/** A tile's module: its name and artwork, and a page to open instead of the module dialog. */
export type GridModule = { name: string; preview: ReactNode; href?: string }
const octatrackModule = (id: string): GridModule | undefined => { const module = MODULES.find(item => item.id === id); return module && { name: module.name, preview: <ModulePreview id={id} compact /> } }

/**
 * The selected module set as tiles, straight in a device page's pane: with the unit known, what stays on it, what
 * the next sync adds and what it removes (Keep adds it back); without, just the set. A tile opens the module dialog,
 * or the module's page when `module` gives one (the Zoom pedal's effects). An Octatrack set (`machine`) shows the
 * module limit (set-limit.ts): over it, its count and what to remove; full, Keep and Add say why they add nothing.
 * A paused module that stays listed (it has a pausedNotice) can leave but not be kept: its Keep says why.
 */
export function ModuleGrid({ ids, inventory, describe, onOpen, onRemove, onKeep, onSaveUnit, module: find = octatrackModule, add = { href: '#library', label: 'Add modules' }, machine = 'octatrack' }: { ids: string[]; inventory?: Inventory; describe: (id: string) => string; onOpen?: (id: string) => void; onRemove: (id: string) => void; onKeep: (id: string) => void; onSaveUnit?: () => void; module?: (id: string) => GridModule | undefined; add?: { href: string; label: string }; machine?: string }) {
  // On the unit and not in the set, running or switched off there (PROJECT > MODWERK > MODULES): the next sync removes them.
  const leaving = inventory ? [...new Set([...inventory.moduleIds, ...inventory.offIds ?? []])].filter(id => !ids.includes(id)) : []
  const tiles = [...ids, ...leaving].map(id => ({ id, state: unitState(id, ids, inventory) }))
  // The state leads the detail line; the one action sits beside the name, never on the artwork.
  if (!tiles.length) return <div className="module-grid-empty">
    <a className="button button-primary" href={add.href}><Icon name="plus" size={16} />{add.label}</a>
  </div>
  const changing = tiles.some(({ state }) => state && state !== 'on' && state !== 'off')
  const chip: Record<UnitState, string> = { on: changing ? 'Stays' : 'On it', load: 'Adds', leaving: 'Leaves', off: 'Off on it', update: 'Updates', refresh: 'Refreshes' }
  const tooMany = overLimitMessage(ids, 'sync', machine), full = atLimit(ids, machine)
  const effects = ids.filter(id => MODULES.find(item => item.id === id)?.category === 'effects')
  return <>
    {tooMany && <p className="service-note module-grid-limit" role="note">{tooMany}</p>}
    {machine === 'octatrack' && <SetCpuNotice ids={studioModules(ids)} off={staysOff(ids, inventory)} />}
    {machine === 'octatrack' && effects.length > 3 && <p className="service-note" role="note">Three or four different module effects usually fit on tracks 1-4, and about three on tracks 5-8. Stock effects count too. The same effect on several tracks takes its memory only once. If there’s no room, the Octatrack shows DSP MEMORY FULL.</p>}
    <ul className="module-tiles" aria-label="Modules">
      {tiles.map(({ id, state }) => { const module = find(id), name = module?.name ?? id
        const face = <>{module ? module.preview : <span className="compact-preview" />}<strong>{name}</strong><small>{state && <StateChip state={state}>{chip[state]}</StateChip>}{module ? describe(id) : 'Not in the library'}</small></>
        return <li key={id} className={'module-tile' + (state ? ' is-' + state : '')}>
          {module?.href ? <a className="module-tile-open" href={module.href}>{face}</a> : <button type="button" className="module-tile-open" aria-haspopup="dialog" disabled={!module} onClick={() => onOpen?.(id)}>{face}</button>}
          <div className="module-tile-controls">
            {state === 'leaving' ? module && (machine === 'octatrack' && pausedNotice(id) ? <button type="button" className="module-tile-action text-button" disabled aria-label={'Keep ' + name + ': ' + pausedNotice(id)!.detail} title={pausedNotice(id)!.detail}>Keep</button>
              : canAdd(ids, id, machine) ? <button type="button" className="module-tile-action text-button" aria-label={'Keep ' + name} onClick={() => onKeep(id)}>Keep</button>
              : <button type="button" className="module-tile-action text-button" disabled aria-label={'Keep ' + name + ': ' + LIMIT_REACHED} title={LIMIT_REACHED}>Keep</button>)
              : <button type="button" className="module-tile-action icon-button" aria-label={'Remove ' + name} onClick={() => onRemove(id)}><Icon name="close" size={15} /></button>}
          </div>
        </li> })}
      <li className="module-tile is-add"><a href={add.href}><Icon name="plus" size={20} /><strong>{add.label}</strong>{full && <small>{LIMIT_REACHED}</small>}</a></li>
    </ul>
    {/* Not for an empty set, which is filled from the unit instead; the page leaves onSaveUnit out when a set already matches the unit. */}
    {onSaveUnit && inventory && inventory.moduleIds.length > 0 && ids.length > 0 && <button type="button" className="text-button module-grid-save" onClick={onSaveUnit}>New set from your Octatrack <Icon name="plus" size={14} /></button>}
  </>
}
