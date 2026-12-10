import type { ReactNode } from 'react'
import type { Configuration } from '../config/workspace'
import { DeviceImage } from '../devices/DeviceImage'
import type { DeviceProfile } from '../devices/registry'
import { HubSetList, type SetAction } from './HubSets'
import { Icon, type IconName } from './Icon'
import './octatrack-link.css'

const modules = (n: number) => n + (n === 1 ? ' module' : ' modules')
export type HubShellView = { view: string; title: string; href: string; icon: IconName }

/**
 * A machine's own page, as the Octatrack's (OctatrackHub.tsx) lays it out: the unit in the hero (its status line, one
 * hint, facts, one action), its own views and its module sets in the list on the leading side, the selected one on the
 * trailing side. Every panel stays mounted, so what a view holds survives moving around. The machine fills the parts.
 */
export function HubShell({ device, model, header, led, line, hint, below, facts, action, views, inNav = () => true, view, sets, selected, contents, setState, onSelect, onNew, onImport, onSetAction, panels }: {
  device: DeviceProfile; model: string; header: ReactNode
  led: 'on' | 'load' | 'off'; line: ReactNode; hint?: ReactNode
  /** Under the status line: support actions and the like. */
  below?: ReactNode
  /** The unit's facts (its base, the last sync), shown while connected. */
  facts?: ReactNode
  action?: ReactNode
  /** The machine's own views, in the list above the module sets; `view` is the one shown ('set' for the open set). */
  views: readonly HubShellView[]; view: string
  /** Views with a panel but nothing leading to it yet (the Octatrack's Samples). */
  inNav?: (view: HubShellView) => boolean
  sets: Configuration[]; selected?: Configuration; contents: (set: Configuration) => string; setState: (set: Configuration) => { on: boolean; label?: string }
  onSelect: (id: string) => void; onNew: () => void; onImport?: () => void; onSetAction: (id: string, action: SetAction) => void
  /** Every view's content by its name, 'set' included. */
  panels: Record<string, ReactNode>
}) {
  const nav = views.filter(inNav)
  return <div className="configuration-page octatrack-hub">
    {header}
    <div className="hub-split">
      <header className="hub-hero">
        <DeviceImage device={device} eager />
        <div><h2 className="hub-view-title">{model}</h2>
          <p role="status"><span className={'unit-led is-' + led} aria-hidden="true" />{line}{hint && <span className="hub-hint">{hint}</span>}</p>
          {below}
          {facts && <dl className="hub-facts">{facts}</dl>}
        </div>
        {action}
      </header>
      <nav className="hub-nav" aria-label={'Your ' + device.name}>
        <select className="hub-set-picker" aria-label="Show" value={view === 'set' && selected ? 'set:' + selected.id : view} onChange={event => { const value = event.target.value; if (value.startsWith('set:')) onSelect(value.slice(4)); else window.location.hash = views.find(item => item.view === value)!.href }}>
          <optgroup label={model}>{nav.map(item => <option key={item.view} value={item.view}>{item.title}</option>)}</optgroup>
          {sets.length > 0 && <optgroup label="Module sets">{sets.map(set => <option key={set.id} value={'set:' + set.id}>{set.name} · {modules(set.moduleIds.length)}</option>)}</optgroup>}
        </select>
        <div className="hub-nav-group">
          <h2 className="hub-nav-label">{device.name}</h2>
          <ul className="hub-nav-list">{nav.map(item => <li key={item.view}><a className="hub-nav-item" href={item.href} aria-current={view === item.view ? 'page' : undefined}><Icon name={item.icon} size={16} /><span>{item.title}</span></a></li>)}</ul>
        </div>
        <HubSetList sets={sets} selected={selected} open={view === 'set'} contents={contents} onSelect={onSelect} onNew={onNew} onImport={onImport} onSetAction={onSetAction} state={setState} />
      </nav>
      <div className="hub-pane">
        {Object.entries(panels).map(([name, content]) => <section key={name} className={'hub-view hub-view-' + name} hidden={view !== name} aria-label={name === 'set' ? selected?.name ?? 'Module set' : views.find(item => item.view === name)?.title ?? name}>{content}</section>)}
      </div>
    </div>
  </div>
}
