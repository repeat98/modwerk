import { useSyncExternalStore } from 'react'
import { lastInventory, sameModules, unitState, type Inventory } from '../config/inventory'
import { useHiatus } from './hiatus-context'
import type { Configuration } from '../config/workspace'
import { DeviceImage } from '../devices/DeviceImage'
import type { DeviceProfile } from '../devices/registry'
import type { LinkState } from '../engine/elekloader/octatrack-link'
import type { UnitLink } from '../engine/unit-link'
import type { ZoomLink, ZoomLinkState } from '../engine/zoom/zoom-link'
import { ZOOM_BASE, isUpdateMode } from '../engine/zoom/zoom-protocol'
import { Icon } from './Icon'

const noSubscription = () => () => {}
const LIVE: LinkState['status'][] = ['connecting', 'sending', 'testing', 'finishing']
const modules = (n: number) => n + (n === 1 ? ' module' : ' modules')
/** A Zoom pedal's dot and line, as 'dot|line': the base by name, Zoom's firmware, update mode, a flash under way. */
function zoomUnit(state?: ZoomLinkState) {
  if (!state || state.status === 'unsupported') return '|Not connected'
  if (state.status === 'writing' && state.progress?.label === 'Flashing') return 'updating|Flashing the base · don’t unplug'
  if (state.status !== 'ready' || !state.identity) return state.status === 'idle' ? 'off|Not connected' : 'busy|' + (state.status === 'connecting' ? 'Connecting…' : 'Working…')
  const { identity } = state
  return identity.firmware === ZOOM_BASE.tag ? 'connected|' + ZOOM_BASE.name : isUpdateMode(identity) ? 'stock|Update mode' : 'stock|Zoom firmware ' + identity.firmware + (identity.deviceId === 0x61 ? ': install the base' : '')
}

/**
 * The machine you work on, in the sidebar. With a USB link (the Octatrack on the base path) it is one card leading to the hub:
 * the unit (what is on it, or what this browser read when it was last connected) and the set you are editing, with
 * the Octatrack's own LED language: lit green is on the unit, outlined is waiting to load.
 * Without one (other machines, phones) it shows the module set you are editing and leads to its page. A Zoom pedal
 * (`zoom`, its Web MIDI link, null until it loads) shows what it runs, leading to its page.
 * `emptySet` names the Editing line while there is no set (the Digitakt II's, which has none until a module is added).
 */
export function InstrumentItem({ device, set, href, link, zoom, current, inventory, emptySet, remember = true }: { remember?: boolean; device: DeviceProfile; set?: Configuration; href: string; link?: UnitLink | null; zoom?: ZoomLink | null; current: boolean; inventory?: Inventory; emptySet?: string }) {
  const paused = useHiatus()
  const status = useSyncExternalStore(link?.subscribe ?? noSubscription, () => {
    const state = link?.getState()
    return !state ? '' : state.baseUpdate ? 'updating' : state.identity?.canSubmit && state.status === 'ready' ? 'connected' : state.status
  }, () => '')
  const pedal = useSyncExternalStore(zoom?.subscribe ?? noSubscription, () => zoomUnit(zoom?.getState()), () => '')
  if (zoom !== undefined) {
    const [dot, line] = pedal.split('|')
    return <a className="sidebar-device instrument-item is-unit" href={href} aria-current={current ? 'page' : undefined} aria-label={device.name + ', ' + line}>
      <span className="instrument-head">
        <span className="instrument-picture"><DeviceImage device={device} eager />{dot && <span className={'instrument-dot is-' + dot} />}</span>
        <span><strong>{device.name}</strong><small>{line}</small></span>
        <Icon name="arrow" size={14} />
      </span>
    </a>
  }
  const connection = !status || status === 'unsupported' ? '' : LIVE.includes(status as LinkState['status']) ? 'busy' : status === 'connected' || status === 'stock' || status === 'updating' ? status : 'off'
  const last = remember && (device.id === 'octatrack' || device.id === 'digitakt-ii') && (connection === 'off' || status === 'unsupported')
    ? lastInventory(undefined, undefined, device.id) : undefined
  const unit = status === 'updating' ? 'Updating the base · don’t unplug' : status === 'connecting' ? 'Connecting…' : connection === 'busy' ? 'Syncing…'
    : status === 'connected' ? inventory ? inventory.moduleIds.length ? modules(inventory.moduleIds.length) + ' on it' : 'No modules on it' : 'Connected'
    : status === 'stock' ? 'Original OS: install the base' : status === 'busy' ? 'Not answering or in use elsewhere' : 'Not connected'
  if (!link) return <a className="sidebar-device instrument-item" href={href} aria-current={current ? 'page' : undefined} aria-label={device.name + ', ' + (set ? set.name : 'No module set yet')}>
    <span className="instrument-picture"><DeviceImage device={device} eager /></span>
    <span><strong>{device.name}</strong><small>{set ? set.name : 'No module set yet'}</small></span>
    <Icon name="arrow" size={14} />
  </a>
  const known = status === 'connected' ? inventory?.moduleIds : last?.moduleIds
  const on = status === 'connected' && !!set?.moduleIds.length && !!known && sameModules(set.moduleIds, known)
  const count = !paused && status === 'connected' && set ? set.moduleIds.filter(id => unitState(id, set.moduleIds, inventory) === 'update').length : 0
  const updates = count === 1 ? '1 update' : count + ' updates'
  const editing = !set?.moduleIds.length ? '' : on ? 'On your ' + device.name : status === 'connected' && known ? 'Not on your ' + device.name + ' yet' : last ? 'Last seen with ' + modules(last.moduleIds.length) : ''
  return <a className="sidebar-device instrument-item is-unit" href={href} aria-current={current ? 'page' : undefined}
    aria-label={device.name + ', ' + unit + (set ? '. Editing ' + set.name + ', ' + modules(set.moduleIds.length) + (count ? ', ' + updates : '') + (editing ? ', ' + editing.toLowerCase() : '') : emptySet ? '. ' + emptySet : '')}>
    <span className="instrument-head">
      <span className="instrument-picture"><DeviceImage device={device} eager />{connection && <span className={'instrument-dot is-' + connection} />}</span>
      <span><strong>{device.name}</strong><small>{unit}</small></span>
      <Icon name="arrow" size={14} />
    </span>
    {set && <span className="instrument-editing">
      <em>Editing{count > 0 && <span className="instrument-updates"> · {updates}</span>}</em>
      <strong>{set.name}</strong><b>{modules(set.moduleIds.length)}</b>
      {editing && <small className={on ? 'is-on' : status === 'connected' ? 'is-load' : ''}><span className={'unit-led is-' + (on ? 'on' : status === 'connected' ? 'load' : 'off')} />{editing}</small>}
    </span>}
    {!set && emptySet && <span className="instrument-editing"><em>Editing</em><strong>{emptySet}</strong><b>{modules(0)}</b></span>}
  </a>
}
