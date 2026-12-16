import { useHiatus } from './hiatus-context'
import { useState } from 'react'
import { LINK_BUSY, type LinkState, type OctatrackLink } from '../engine/elekloader/octatrack-link'
import type { UnitLink } from '../engine/unit-link'
import { OCTATRACK_SYNC, type SyncMachine } from './sync-machine'
import { lastInventory, type Inventory } from '../config/inventory'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { droppedText, DSP_STOPPED, useOctatrackLoad } from '../hooks/useOctatrackLoad'
import { percent } from '../config/octatrack-load'
import { Icon } from './Icon'
import './octatrack-link.css'

const ACTIVE: LinkState['status'][] = ['sending', 'testing', 'trial', 'finishing']
const activity = ({ status, progress = 0 }: LinkState) => status === 'sending' ? `Syncing ${Math.round(progress * 100)}%`
  : status === 'testing' ? 'Self-test' : 'Saving'

/** The sidebar machine card's next step (connect, install, retry, or update a base the site no longer syncs to), then
 * the modules on the unit (or, the Octatrack's, last seen on it) that have a newer package; nothing while syncing, which
 * the card shows. The Octatrack's by default; the Digitakt II's with its machine. `forceInstall` shows the first
 * install's step whatever the unit runs (the dev preview ?preview=dt2-first-install). With `href` the step is a link to
 * that page instead of acting on the link: the Digitakt II's card without its link (dt2-dormant.ts), whose Connect opens
 * its page, under the beta gate for people without beta access. */
export function OctatrackSidebarStatus({ link, onInstall, inventory, machine = OCTATRACK_SYNC, forceInstall = false, href }: { link: UnitLink; onInstall: () => void; inventory?: Inventory; machine?: SyncMachine; forceInstall?: boolean; href?: string }) {
  const { status, baseUpdate } = useOctatrackLink(link)
  const paused = useHiatus()
  if (baseUpdate || ACTIVE.includes(status)) return null
  if (paused && status !== 'idle' && status !== 'busy' && status !== 'connecting') return null
  const known = inventory ?? (!href ? lastInventory(undefined, undefined, machine.id) : undefined) ?? { moduleIds: [], removedStockFx: [] }
  const names = machine.updates(known).map(id => machine.moduleName(id) ?? id)
  return <><SidebarStep link={link} onInstall={onInstall} machine={machine} forceInstall={!paused && forceInstall} href={href} />{!paused && names.length > 0 && <a className="instrument-action is-update" href={machine.setHref} title={'Newer versions: ' + names.join(', ') + '. Sync your set to get them.'}>
    <span>{names.length === 1 ? names[0] + ' update' : names.length + ' module updates'}</span><Icon name="arrow" size={14} /></a>}</>
}

function SidebarStep({ link, onInstall, machine, forceInstall, href }: { link: UnitLink; onInstall: () => void; machine: SyncMachine; forceInstall: boolean; href?: string }) {
  const { status, identity } = useOctatrackLink(link), ot = machine.id === 'octatrack'
  if (identity?.dt2Build === 'newer') return <a className="instrument-action" href={machine.setHref}>Newer base on unit</a>
  if (forceInstall) return <button type="button" className="instrument-action is-update" title={'Install the Modwerk base on your ' + machine.name + ' over USB, from your OS file.'} onClick={onInstall}><span>Install the base</span><Icon name="arrow" size={14} /></button>
  if (status === 'ready' && identity?.canSubmit) return machine.needsBase(identity)
    ? <button type="button" className="instrument-action is-update" title="A new Modwerk base is out. Update it over USB to keep syncing module sets." onClick={onInstall}><span>Update the base</span><Icon name="arrow" size={14} /></button>
    : null
  const install = status === 'stock' || status === 'ready' || status === 'unsupported'
  const title = install ? (status === 'ready' && !ot ? 'Update the base' : 'Install the base') : status === 'connecting' ? 'Connecting…' : status === 'busy' ? 'Try connecting again' : 'Connect ' + machine.name
  const hint = !ot ? (install ? 'Install over USB from your OS file.' : status === 'busy' ? 'Close other MIDI apps, then try again.' : 'Plug in USB, then allow MIDI.')
    : status === 'stock' ? 'Original OS detected. Install once from the card.' : install ? 'Install from the card to get started.' : status === 'busy' ? LINK_BUSY : 'Plug in USB, then choose your Octatrack.'
  const cls = 'instrument-action' + (install && status === 'ready' ? ' is-update' : '')
  if (href) return <a className={cls} data-install={install || undefined} href={href} title={hint}><span>{title}</span><Icon name="arrow" size={14} /></a>
  return <button type="button" className={cls} data-install={install || undefined} title={hint} disabled={status === 'connecting'} onClick={() => { if (install) onInstall(); else void (status === 'busy' ? link.retry() : link.connect()) }}><span>{title}</span><Icon name="arrow" size={14} /></button>
}

/** The Octatrack's connection in the status bar; nothing while idle or without WebUSB. */
export function OctatrackStatus({ link }: { link: OctatrackLink }) {
  const state = useOctatrackLink(link), { status, identity } = state
  if (state.baseUpdate) return <span className="octatrack-status-bar"><span className="status-dot is-updating" />Updating the base · don’t unplug the Octatrack</span>
  if (status === 'unsupported' || status === 'idle' || status === 'connecting') return null
  const busy = ACTIVE.includes(status)
  return <span className="octatrack-status-bar"><span className={'status-dot' + (busy ? ' is-live' : identity?.canSubmit ? ' verified' : '')} />{busy ? (state.module ? 'Syncing to Octatrack · ' : 'Octatrack · ') + activity(state) : status === 'busy' ? 'Octatrack in use' : 'Octatrack connected'}</span>
}

/** A pill while an update runs, and for its result, on every page but the configuration page. */
export function OctatrackActivity({ link }: { link: OctatrackLink }) {
  const state = useOctatrackLink(link), { status, module, notice } = state
  // A result already there when the pill appears was shown where it happened (the sync dialog, the Octatrack page).
  const [dismissed, setDismissed] = useState<LinkState['notice']>(() => ACTIVE.includes(link.getState().status) ? undefined : link.getState().notice)
  const result = notice && notice !== dismissed && !ACTIVE.includes(status) ? notice : undefined
  if (!ACTIVE.includes(status) && !result) return null
  return <aside className={'octatrack-activity' + (result?.tone === 'error' ? ' is-error' : '')} aria-label="Octatrack update" role="status">
    {result ? <><span>{result.text}</span><button type="button" className="icon-button" aria-label="Dismiss" onClick={() => setDismissed(notice)}><Icon name="close" size={15} /></button></>
      : <><span className="status-dot is-live" /><span><strong>{module}</strong> · {activity(state)}</span>
        <a className="text-button" href="#octatrack/set">Open</a></>}
  </aside>
}

/** From this CPU load (tenths of a percent) the unit takes no further module machine or effect (the Status panel's note). */
export const CPU_NEAR_LIMIT = 850
/** `tracks`: the track mask (T1 = bit 0) of the DSP that plays them. */
const LOAD_ITEMS = [{ key: 'cpu', title: 'CPU', label: 'CPU', tracks: 0 }, { key: 'tracks1to4', title: 'T1–4', label: 'DSP tracks 1–4', tracks: 0x0f },
  { key: 'tracks5to8', title: 'T5–8', label: 'DSP tracks 5–8', tracks: 0xf0 }] as const

/** The unit's live load in the status bar beside its connection, while it is connected on a base that
 * reports it; a click opens Status. CPU turns amber from its limit, a track pair red while its sound drops. It shows what recordLoad already reads every two seconds, so it adds no USB transfer,
 * and it steps aside while a sync or base update has the unit. */
export function OctatrackLoadWidget({ link }: { link: OctatrackLink }) {
  const { baseUpdate } = useOctatrackLink(link)
  const { points, now, ready, unsupported, stopped, dropped } = useOctatrackLoad(link)
  if (!ready || unsupported || baseUpdate) return null
  if (stopped) return <a className="load-widget is-stopped" href="#octatrack" title={DSP_STOPPED} aria-label={`${DSP_STOPPED} Open Status.`}><Icon name="warn" size={14} /><span>DSP stopped</span></a>
  const last = points.at(-1), latest = last && now - last.at <= 6000 ? last.reading : null
  const cpuNear = (latest?.cpu ?? 0) >= CPU_NEAR_LIMIT, near = cpuNear || !!dropped
  const overTracks = dropped ? dropped.tracks || 0xff : 0 // a base that names no tracks marks both pairs
  const summary = LOAD_ITEMS.map(item => `${item.label} ${percent(latest?.[item.key])}`).join(', ')
  return <a className={'load-widget' + (near ? ' is-near' : '')} href="#octatrack" aria-label={`Octatrack load: ${summary}.${dropped ? ' Dropping sound.' : ''} Open Status.`}
    title={dropped ? droppedText(dropped) : near ? 'From 85 % CPU the Octatrack takes no further module machine or effect.' : 'Live load. Opens Status.'}>
    {LOAD_ITEMS.map(item => {
      const value = latest?.[item.key]
      return <span key={item.key} className={'load-widget-item' + (item.tracks & overTracks ? ' is-over' : item.key === 'cpu' && cpuNear ? ' is-near' : '')} aria-hidden="true">
        <span className="load-widget-label">{item.title}</span>
        <span className="load-widget-bar"><span style={{ width: value == null ? 0 : `${value / 10}%` }} /></span>
        <strong>{value == null ? '—' : `${Math.round(value / 10)}%`}</strong>
      </span>
    })}
  </a>
}
