import { useHiatus } from './hiatus-context'
import { useMobileWorkspace } from '../hooks/useMobileWorkspace'
import { AVAILABLE_MODULES } from '../catalog/availability'
import { LIBRARY_CATEGORY_LABELS, type ModuleCategory } from '../catalog/modules'
import { DIGI_MODS } from '../devices/digi-mods'
import { ZOOM_EFFECTS } from '../devices/zoom-effects'
import type { ReactNode } from 'react'
import { useActionsMenu } from '../hooks/useActionsMenu'
import { Icon } from './Icon'
import { DOWNLOAD_PERIODS, downloadPeriod, MODULE_SORTS, sortOption } from '../community/module-statistics'
import { useOctatrackBase } from '../hooks/useOctatrackLink'
import { MODULE_COMPARE_ENABLED } from './module-compare'

export type LibraryToolsProps = {
  family: string
  families: string[]
  onFamilyChange: (value: string) => void
  liveOnly?: boolean
  onLiveOnlyChange?: (value: boolean) => void
  sort: string
  onSortChange: (value: string) => void
  comparisonCount: number
  onCompare: () => void
  buildHref?: string | null
  buildLabel?: string
  machine?: ReactNode
  categoryNav?: ReactNode
  categoryLabel?: string
  disabled?: boolean
  // false on machines with nowhere to take a set yet (Zoom pedals without the zdl platform).
  build?: boolean
  // The button's text where it opens the machine's own page (a Zoom pedal's: Your MS-70CDR).
  buildText?: string
  // The button invites into the beta instead (community/beta-join.ts): its words and label stay on phones.
  buildJoin?: boolean
}

// A long Type menu lists its types under the library category they belong to, so it can be scanned.
const TYPE_CATEGORY = new Map<string, ModuleCategory>([
  ...ZOOM_EFFECTS.map(effect => [effect.type, effect.category] as const),
  ...DIGI_MODS.map(mod => [mod.category, mod.libraryCategory] as const),
  ...AVAILABLE_MODULES.map(module => [module.type, module.category] as const),
])

// The library's way to the set: the firmware build, the Octatrack page on the base path, or the phone's configuration.
// On the Octatrack base path, loading happens from the Octatrack hub's guided load, not a .bin; #octatrack/set opens it.
// A beta join (join) is no build: it keeps its words and its label, which says how many places are open, on phones too.
export function BuildButton({ href = '#octatrack/set', label, text, join = false }: { href?: string | null; label?: string; text?: string; join?: boolean }) {
  const paused = useHiatus()
  const usb = useOctatrackBase() && href === '#octatrack/set', mobile = useMobileWorkspace(), plain = !join && (mobile || usb || paused)
  return <a className="button button-primary" href={href ?? undefined} aria-disabled={!href || undefined} tabIndex={href ? undefined : -1} aria-label={plain ? undefined : label} title={plain ? undefined : label}><Icon name="sliders" size={16}/>{paused && !join ? 'Open module set' : text ?? (mobile ? 'Open configuration' : usb ? 'Your Octatrack' : 'Build firmware')}</a>
}

export function LibraryTools({ family, families, onFamilyChange, liveOnly = false, onLiveOnlyChange, sort, onSortChange, comparisonCount, onCompare, buildHref = '#octatrack/set', buildLabel, machine, categoryNav, categoryLabel, disabled = false, build = true, buildText, buildJoin = false }: LibraryToolsProps) {
  // On the Octatrack base path, loading happens from the Octatrack hub's guided load, not a .bin;
  // #octatrack/set opens it on the set you edit.
  const days = downloadPeriod(sort)
  const { open, setOpen, buttonRef, panelRef, panelId, moveFocus } = useActionsMenu()
  const sorted = [...families].sort((a, b) => a.localeCompare(b))
  const grouped = new Map<string, string[]>()
  if (sorted.length > 12) for (const value of sorted) { const category = TYPE_CATEGORY.get(value), label = category ? LIBRARY_CATEGORY_LABELS[category] : 'Other'; grouped.set(label, [...grouped.get(label) ?? [], value]) }
  const typeGroups = grouped.size > 1 ? [...grouped] : undefined
  return <div className="discovery-tools">
    {machine}
    <div className="catalog-commands">
      {categoryNav && <div className="catalog-filter" onBlur={event => {
        // Safari does not focus a clicked link or button, so focus drops to nothing on mousedown: close only when focus moves to another element (useActionsMenu closes on a click outside).
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}>
        <button type="button" ref={buttonRef} className="catalog-command" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)}>
          <Icon name="filter" size={16} /><span>{categoryLabel || 'Category'}</span>
        </button>
        <div className="catalog-filter-panel" hidden={!open} ref={panelRef} id={open ? panelId : undefined} onKeyDown={moveFocus}
          onClick={event => { if (event.target instanceof Element && event.target.closest('a')) { setOpen(false); buttonRef.current?.focus() } }}>
          {categoryNav}
        </div>
      </div>}
      <div className="catalog-sort-group">
        {onLiveOnlyChange && <button type="button" className="live-filter" aria-pressed={liveOnly} disabled={disabled} title="Show only modules marked Stable" onClick={() => onLiveOnlyChange(!liveOnly)}>Stable</button>}
        <label><span className="sr-only">Type</span><select value={family} disabled={disabled} onChange={event => onFamilyChange(event.target.value)}>
          <option value="all">All types</option>
          {typeGroups ? typeGroups.map(([label, values]) => <optgroup key={label} label={label}>{values.map(value => <option key={value}>{value}</option>)}</optgroup>) : sorted.map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label className="catalog-sort"><Icon name="sort" size={16} /><span className="sr-only">Sort</span><select value={sortOption(sort).value} disabled={disabled} onChange={event => onSortChange(event.target.value)}>{MODULE_SORTS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        {days !== undefined && <label className="discovery-period"><span className="sr-only">Period</span><select value={sort} disabled={disabled} onChange={event => onSortChange(event.target.value)}>{DOWNLOAD_PERIODS.map(period => <option key={period.value} value={period.value}>{period.label}</option>)}</select></label>}
      </div>
      <div className="discovery-actions">
        {MODULE_COMPARE_ENABLED && <button className="button button-quiet" disabled={comparisonCount<2} onClick={onCompare}>Compare{comparisonCount?' ('+comparisonCount+')':''}</button>}
        {build && <BuildButton href={buildHref} label={buildLabel} text={buildText} join={buildJoin} />}
      </div>
    </div>
  </div>
}
