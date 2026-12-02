import { useMobileWorkspace } from '../hooks/useMobileWorkspace'
import { SafetyEmails } from '../community/SafetyEmails'
import { ConfigurationHandoff } from './ConfigurationHandoff'
import { useEffect, useState, type ReactNode } from 'react'
import { MODULES } from '../catalog/modules'
import { inventoryUsbAudio, lastInventory, matchesUsbAudio, sameModules, type Inventory } from '../config/inventory'
import { lastSuccessfulSync } from '../config/octatrack-progress'
import { BaseLayoutRequired, BaseUpdateRequired, baseOutdated, moduleSetReview, setLayout } from '../engine/elekloader/module-set'
import { baseLayout, baseVersion, type BaseLayout } from '../engine/elekloader/base-variants'
import { comesWithBase } from '../config/usb-audio'
import type { Configuration } from '../config/workspace'
import { DeviceImage } from '../devices/DeviceImage'
import { DEVICES_BY_ID } from '../devices/registry'
import { LINK_BUSY, type OctatrackLink } from '../engine/elekloader/octatrack-link'
import { useOctatrackHealth } from '../hooks/useOctatrackHealth'
import { useOctatrackLoad } from '../hooks/useOctatrackLoad'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { HubSetHead, HubSetList, SetMenu, type SetAction } from './HubSets'
import { Icon, type IconName } from './Icon'
import { OctatrackBackups } from './OctatrackBackups'
import { CardSetButton } from './UnitPanel'
import { OctatrackDiagnosticsSettings } from './OctatrackDiagnostics'
import { SupportActions } from './SupportActions'
import { OctatrackOverview } from './OctatrackOverview'
import { OctatrackScreen } from './OctatrackScreen'
import { RuntimeFeature } from '../engine/elekloader/upload-usb'
import { OctatrackSamples } from './OctatrackSamples'
import { MissingNote, type ProjectNeeds } from './OctatrackUpdate'
import { MODULE_SKIP_HINT, USB_BROWSERS } from '../firmware-notices'
import { offerDiagnostics } from '../community/diagnostics-reask'
import './octatrack-link.css'

const moduleName = (id: string) => MODULES.find(module => module.id === id)?.name ?? id
const modules = (n: number) => n + (n === 1 ? ' module' : ' modules')
const BUSY = ['sending', 'testing', 'trial', 'finishing']
const when = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export type HubView = 'status' | 'backups' | 'samples' | 'setup' | 'screen' | 'diagnostics' | 'set'
export type { SetAction }
/** The Octatrack's own pages, in the list above the module sets; `#octatrack/set` is the set you edit. */
const UNIT_VIEWS: { view: Exclude<HubView, 'set'>; title: string; href: string; icon: IconName }[] = [
  { view: 'status', title: 'Status', href: '#octatrack', icon: 'grid' },
  { view: 'backups', title: 'Backups', href: '#octatrack/backups', icon: 'download' },
  { view: 'samples', title: 'Samples', href: '#octatrack/samples', icon: 'wave' },
  { view: 'setup', title: 'Setup', href: '#octatrack/setup', icon: 'sliders' },
  { view: 'screen', title: 'Screen', href: '#octatrack/screen', icon: 'display' },
  { view: 'diagnostics', title: 'Diagnostics', href: '#octatrack/diagnostics', icon: 'shield' },
]
// Samples is unfinished: its panel stays (and keeps its tests), but nothing leads to it until it is ready.
const NAV_VIEWS = UNIT_VIEWS.filter(item => item.view !== 'samples')

/**
 * Your Octatrack: the Octatrack's configuration page on the base path (hasOctatrackBase). A list on the leading side holds the Octatrack's own pages
 * (Status, Backups, Samples, Setup, Diagnostics) and your module sets; the selected item fills the trailing side. Opening a set
 * makes it the set you edit (the library adds to it, Sync sends it). The page's header (`header`), the set's modules
 * (`grid`) and the module file for the card (`card`) are App's own parts. Every page stays mounted, so
 * local samples and the load history survive moving around. Nothing goes onto the unit without the guided sync.
 */
type OctatrackHubProps = {
  view: HubView; link: OctatrackLink | null; inventory?: Inventory; sets: Configuration[]; selectedId?: string; needs?: ProjectNeeds; username?: string | null
  onSelect: (id: string) => void; onSync: (id: string) => void
  /** Opens the base installer: with a layout when the set needs the base in another USB Audio layout. */
  onInstall: (layout?: BaseLayout) => void
  onNew: () => void; onImport: () => void; onSetAction: (id: string, action: SetAction) => void
  onFill: (ids: string[]) => void; onSaveUnit: () => void; onReport: (id?: string) => void
  /** Shows the welcome to modules over USB again (OctatrackWelcome), from Setup. */
  onWelcome?: () => void
  header: ReactNode; grid: ReactNode; card: ReactNode
}

export function OctatrackHub(props: OctatrackHubProps) {
  const mobile = useMobileWorkspace()
  return mobile ? <MobileModuleSets {...props} /> : <DesktopOctatrackHub {...props} />
}

function MobileModuleSets({ sets, selectedId, onSelect, onNew, onImport, onSetAction, header, grid }: OctatrackHubProps) {
  const selected = sets.find(set => set.id === selectedId) ?? sets[0]
  // Phone layout: the picker names the open set and carries its menu, so the modules follow it without a second heading.
  return <div className="configuration-page hub-mobile">
    {header}
    <section className="hub-mobile-sets" aria-label="Module sets">
      {selected ? <div className="hub-mobile-picker">
        <label><span>Module set</span><select value={selected.id} onChange={event => onSelect(event.target.value)}>{sets.map(set => <option key={set.id} value={set.id}>{set.name} · {modules(set.moduleIds.length)}</option>)}</select></label>
        <SetMenu set={selected} onAction={onSetAction} />
      </div> : <div className="hub-empty-set"><p>Start a module set, then add modules from the library.</p><button type="button" className="button button-primary" onClick={onNew}><Icon name="plus" size={16} />New module set</button></div>}
      <p className="hub-mobile-set-actions">{selected && <button type="button" className="text-button" onClick={onNew}><Icon name="plus" size={14} />New module set</button>}<button type="button" className="text-button" onClick={onImport}>Import JSON</button></p>
    </section>
    {selected && <>{grid}<ConfigurationHandoff onExport={() => onSetAction(selected.id, 'export')} exported={false} /></>}
  </div>
}

function DesktopOctatrackHub({ view, link, inventory, sets, selectedId, needs, username, onSelect, onSync, onInstall, onNew, onImport, onSetAction, onFill, onSaveUnit, onReport, onWelcome, header, grid, card }: OctatrackHubProps) {
  const state = useOctatrackLink(link), { status, identity } = state
  // 76 of 91 failed claims connected by themselves within 10 s (20-27 November 2026): "isn't answering" waits that long.
  const [unanswered, setUnanswered] = useState(false)
  useEffect(() => {
    if (status !== 'busy') return
    const timer = setTimeout(() => setUnanswered(true), 10000)
    return () => { clearTimeout(timer); setUnanswered(false) }
  }, [status])
  const looking = status === 'connecting' || status === 'busy' && !unanswered
  const connected = !!identity?.canSubmit && status === 'ready', busy = BUSY.includes(status), usb = !!link && status !== 'unsupported'
  const last = connected || busy ? undefined : lastInventory()
  const audio = connected && inventory ? inventoryUsbAudio(identity?.base, inventory) : last
  const unitIds = audio?.moduleIds
  const selected = sets.find(set => set.id === selectedId) ?? sets[0]
  // USB Audio is on the unit when its base runs the set's layout (base-variants.ts); the inventory lists packages only.
  const same = (set: Configuration) => set.moduleIds.length > 0 && !!unitIds && sameModules(set.moduleIds.filter(id => !comesWithBase(id)), unitIds) &&
    (!audio || matchesUsbAudio(set.usbAudio, audio)) && (setLayout(set) === undefined || connected && baseLayout(identity?.base) === setLayout(set))
  const review = connected && inventory && selected ? moduleSetReview({ ...selected, usbAudio: selected.usbAudio }, inventory, identity?.capabilities, identity?.base) : undefined
  const changes = review?.changes, updates = review?.updates ?? []
  const needsBase = review?.problem instanceof BaseUpdateRequired || connected && baseOutdated(identity?.base)
  const wantedLayout = review?.problem instanceof BaseLayoutRequired ? review.problem.layout : undefined
  const model = identity?.model ? identity.model.replace('OCTATRACK', 'Octatrack') : 'Octatrack'
  const { stopped } = useOctatrackLoad(link)
  // The audio stopped on a connected unit: a member who doesn't share diagnostics is asked once more, once for each
  // base and running set it happens on (diagnostics-reask.ts decides whether and when).
  const stall = connected && stopped && identity ? 'stall:' + identity.base + ':' + (state.active ?? '') : undefined
  useEffect(() => { if (stall) offerDiagnostics('stall', stall) }, [stall])
  const led = connected && !stopped ? 'on' : busy ? 'load' : 'off'
  const health = useOctatrackHealth(link)
  const onUnit = sets.find(same), lastSync = lastSuccessfulSync(identity?.base ?? last?.base)
  const lastName = onUnit?.name ?? (last && lastSync && sameModules(last.moduleIds, lastSync.moduleIds) && matchesUsbAudio(lastSync.usbAudio, last) ? lastSync.name : undefined)
  const screenView = view === 'screen'
  const connect = <button key="connect" className="button button-primary" onClick={() => void link?.connect()}>Connect</button>
  // Screen puts the relevant connection action beside the preview.
  const help = <a className="text-button" href="#octatrack/setup">Can’t connect?</a>
  // A short status, then at most one hint; Setup's "Can’t connect?" holds the rest.
  const [line, action, hint]: [ReactNode, ReactNode, ReactNode?] = !usb ? ['This browser can’t use USB', <CardSetButton key="card" set={selected && { name: selected.name, moduleIds: selected.moduleIds, removedStockFx: selected.removedStockFx, usbAudio: selected.usbAudio }} onInstall={onInstall} />, <>To sync over USB, open Modwerk in {USB_BROWSERS}.</>]
    : busy ? [state.module || status !== 'testing' ? 'Syncing…' : 'Self-test running…', null]
    : connected && stopped ? ['DSP stopped · no sound', null, 'Switch it off and on. It starts with the modules you kept.']
    : connected ? [<>Connected · {inventory ? modules(inventory.moduleIds.length) + ' on it' : 'reading what’s on it…'}{onUnit && <> · same as <b>{onUnit.name}</b></>}</>, null]
    : looking ? ['Connecting…', null]
    : status === 'busy' ? ['Octatrack isn’t answering', <button key="retry" className="button button-quiet" onClick={() => void link?.retry()}>Try again</button>, <>Wait if it is starting or saving. Otherwise close Modwerk in other tabs and any app using it. {help}</>]
    : status === 'stock' || status === 'ready' ? [status === 'stock' ? 'Connected · original OS' : 'Connected · base not supported', <button key="install" className="button button-primary" onClick={() => onInstall()}>Install the base</button>]
    : state.notice?.tone === 'error' ? ['Not connected', connect, state.notice.text]
    : state.noDevice ? ['No Octatrack chosen', connect, help]
    : [<>Not connected{last ? <> · Last seen: {lastName ? <b>{lastName}</b> : modules(last.moduleIds.length)} · {when(last.at)}</> : null}</>, connect]
  const screenLink = connected && ((identity.capabilities?.features ?? 0) & RuntimeFeature.screen) ? link : null
  const screenUnavailable = screenLink ? undefined
    : !usb ? { title: 'Screen preview needs USB', detail: <>Open Modwerk in {USB_BROWSERS} to mirror your Octatrack’s display.</> }
    : status === 'stock' || status === 'ready' ? {
      title: 'Set up screen capture',
      detail: 'Screen preview needs a Modwerk base with screen capture support.',
      action: <a className="button button-primary" href="#octatrack/setup">Open Setup<Icon name="arrow" size={16} /></a>,
    }
    : looking ? { title: 'Connecting to your Octatrack…' }
    : busy ? { title: 'Sync in progress', detail: 'Finish the sync before opening the screen preview.' }
    : status === 'busy' ? { title: 'Octatrack isn’t answering', detail: LINK_BUSY, action }
    : { title: 'Connect your Octatrack', detail: state.notice?.text ?? 'Use a USB data cable to mirror its display here.', action }
  const panel = (name: HubView, content: ReactNode) => <section key={name} className={'hub-view hub-view-' + name} hidden={view !== name} aria-label={name === 'set' ? selected?.name ?? 'Module set' : UNIT_VIEWS.find(item => item.view === name)!.title}>{content}</section>
  // Without USB here, the set still reaches an Octatrack on the base as the module file on the card (Setup).
  const syncLine: ReactNode = needsBase ? <span role="alert">{(review?.problem ?? new BaseUpdateRequired()).message}</span>
    : review?.problem ? <span role="alert">{review.problem.message}</span>
    : changes ? review?.needsSync ? [changes.add.length && 'Adds ' + changes.add.length, changes.remove.length && 'Removes ' + changes.remove.length, updates.length && 'Updates ' + updates.length, changes.stockOff.length + changes.stockOn.length && 'Stock effects change'].filter(Boolean).join(' · ') || 'Ready to sync.'
      : selected?.moduleIds.length ? <span className="hub-insync"><span className="unit-led is-on" aria-hidden="true" />On your Octatrack</span> : 'Nothing to sync.'
    : busy ? 'Syncing…' : status === 'stock' ? 'Install the base to sync.' : connected ? 'Reading the Octatrack…'
    : 'Connect to sync.'
  return <div className="configuration-page octatrack-hub">
    {header}
    <div className="hub-split">
      <header className="hub-hero">
        <DeviceImage device={DEVICES_BY_ID.octatrack} eager />
        <div><h2 className="hub-view-title">{model}</h2>
          {/* While not connected, Screen gives its own detail beside the preview, so the hint stays off it. */}
          <p role="status"><span className={'unit-led is-' + led} aria-hidden="true" />{line}{hint && (!screenView || connected) && <span className="hub-hint">{hint}</span>}</p>
          {state.notice?.tone === 'error' && hint === state.notice.text && <SupportActions link={link} what="USB link" error={state.notice.text} />}
          {connected && <dl className="hub-facts">
            <div><dt>Base</dt><dd title={identity!.base}>{baseVersion(identity!.base) ?? <code>{identity!.base.slice(0, 8)}</code>}</dd></div>
            {lastSync && <div><dt>Last sync here</dt><dd><b>{lastSync.name}</b> · <time dateTime={lastSync.at}>{when(lastSync.at)}</time></dd></div>}
          </dl>}
        </div>
        {!screenView && action}
      </header>
      <nav className="hub-nav" aria-label="Your Octatrack">
        <select className="hub-set-picker" aria-label="Show" value={view === 'set' && selected ? 'set:' + selected.id : view} onChange={event => { const value = event.target.value; if (value.startsWith('set:')) onSelect(value.slice(4)); else window.location.hash = UNIT_VIEWS.find(item => item.view === value)!.href }}>
          <optgroup label={model}>{NAV_VIEWS.map(item => <option key={item.view} value={item.view}>{item.title}</option>)}</optgroup>
          {sets.length > 0 && <optgroup label="Module sets">{sets.map(set => <option key={set.id} value={'set:' + set.id}>{set.name} · {modules(set.moduleIds.length)}</option>)}</optgroup>}
        </select>
        <div className="hub-nav-group">
          <h2 className="hub-nav-label">Octatrack</h2>
          <ul className="hub-nav-list">{NAV_VIEWS.map(item => <li key={item.view}><a className="hub-nav-item" href={item.href} aria-current={view === item.view ? 'page' : undefined}><Icon name={item.icon} size={16} /><span>{item.title}</span></a></li>)}</ul>
        </div>
        <HubSetList sets={sets} selected={selected} open={view === 'set'} contents={set => set.moduleIds.map(moduleName).join(' · ')} onSelect={onSelect} onNew={onNew} onImport={onImport} onSetAction={onSetAction}
          state={set => { const on = same(set); return { on: on && connected, label: on ? (connected ? 'On your Octatrack' : 'Last seen on your Octatrack') : undefined } }} />
      </nav>
      <div className="hub-pane">
        {panel('status', <OctatrackOverview link={link} inventory={inventory} sets={sets} needs={needs} health={health} active={view === 'status'} selected={selected} onOpen={onSelect} onSync={onSync} onSaveUnit={onSaveUnit} onReport={onReport} />)}
        {panel('backups', <OctatrackBackups link={link} />)}
        {panel('samples', <OctatrackSamples active={view === 'samples'} />)}
        {panel('screen', <OctatrackScreen key={identity?.base} active={screenView} link={screenLink} unavailable={screenUnavailable} />)}
        {panel('setup', <>
          <h2 className="hub-view-title">Setup</h2>
          <section className="hub-section hub-base" aria-labelledby="setup-base-title">
            <h3 id="setup-base-title">Modwerk base</h3>
            <p>{!usb ? 'This browser can’t use USB, so it can’t sync module sets. You can still install the base from here, once, through the card. Your modules then go onto the Octatrack as the card file below. To sync over USB, open this page in ' + USB_BROWSERS + '.'
              : connected ? <>Your {model} runs the Modwerk base {baseVersion(identity!.base) ?? <code>{identity!.base.slice(0, 8)}</code>}.{needsBase && (wantedLayout ? ' Your set needs it in another USB Audio layout.' : ' This site needs a newer one to sync your set.')}</>
              : status === 'stock' ? <>Your {model} runs the original OS. Install the base once from the card to sync module sets over USB. Later base updates go over USB.</>
              : status === 'ready' ? 'Your Octatrack runs a Modwerk base this site can’t talk to. Install the current one.'
              : 'Connect your Octatrack to see which base it runs. Installing the base for the first time? The guide takes you through it.'}</p>
            <button type="button" className={'button ' + (!usb || status === 'stock' || needsBase || status === 'ready' && !connected ? 'button-primary' : 'button-quiet')} onClick={() => onInstall(wantedLayout)}><Icon name="download" size={16} />{!usb ? 'Install the base' : wantedLayout ? 'Install base with this layout' : needsBase ? 'Install latest base' : status === 'stock' ? 'Install the base' : connected ? 'Install the base again' : 'Open the install guide'}</button>
            {usb && MODULE_SKIP_HINT && <p className="link-hint">{MODULE_SKIP_HINT}</p>}
            <p className="link-hint">Going back to the original OS works from the card: <a className="text-button" href="#faq/return-to-stock">how to go back</a>{onWelcome && <> · <button type="button" className="text-button" onClick={onWelcome}>What’s new: modules over USB</button></>}</p>
          </section>
          {usb && <details className="hub-section hub-help" open={state.notice?.tone === 'error' || state.noDevice || status === 'busy' && unanswered || undefined}>
            <summary>Can’t connect?</summary>
            <p><strong>Not in the list?</strong> Use the Octatrack’s USB port and a cable that carries data, plugged straight into the computer. If the Octatrack is in <b>USB DISK MODE</b>, leave it and wait for its normal screen.</p>
            <p><strong>Linux:</strong> Chrome needs permission to use the Octatrack. Add this rule, then unplug the Octatrack and plug it back in:</p>
            <pre className="hub-code">{'echo \'SUBSYSTEM=="usb", ATTR{idVendor}=="1935", TAG+="uaccess"\' | sudo tee /etc/udev/rules.d/70-octatrack.rules\nsudo udevadm control --reload-rules'}</pre>
            <p>Chromium from the Snap Store also needs <code>sudo snap connect chromium:raw-usb</code>.</p>
            <p><strong>Windows:</strong> Chrome can open the Octatrack only once it runs the Modwerk base. With the original OS, install the base from the card first. If it still isn’t answering with nothing else open, install the latest base from the card once.</p>
            <p><strong>In use by another window or app:</strong> Modwerk open in another browser, another Chrome profile or a private window holds the Octatrack, and so can another app that talks to it. Close it, and this page connects by itself. If it stays in use, quit the browser completely and open it again, or unplug the Octatrack and plug it back in.</p>
          </details>}
          {card}
        </>)}
        {panel('diagnostics', <><h2 className="hub-view-title">Diagnostics</h2><OctatrackDiagnosticsSettings username={username} /></>)}
        {panel('set', selected ? <>
          {/* Without USB the hero's Load from the card is the one way to send this set. */}
          <HubSetHead set={selected} kicker={modules(selected.moduleIds.length)} onSetAction={onSetAction} status={usb && syncLine}
            action={usb && <button type="button" className="button button-primary" disabled={!review || !needsBase && (!review.needsSync || !!review.problem)} onClick={() => { onSync(selected.id); if (needsBase) onInstall(wantedLayout) }}><Icon name="download" size={16} />{wantedLayout ? 'Install base with this layout' : needsBase ? 'Install latest base' : 'Sync to Octatrack'}</button>} />
          {connected && <MissingNote needs={needs} />}
          {connected && !selected.moduleIds.length && !!inventory?.moduleIds.length && <div className="hub-fill" role="note">
            <p>Syncing would remove the {modules(inventory.moduleIds.length)} on your Octatrack.</p>
            <button type="button" className="button button-quiet" onClick={() => onFill(inventory.moduleIds)}>Start from what’s on it</button>
          </div>}
          {grid}
          <SafetyEmails key={selected.id} moduleIds={selected.moduleIds} />
        </> : <div className="hub-empty-set"><Icon name="grid" size={24} /><h2 className="hub-view-title">No module sets yet</h2><p>Start one, then add modules from the library.</p><button type="button" className="button button-primary" onClick={onNew}><Icon name="plus" size={16} />New module set</button></div>)}
      </div>
    </div>
  </div>
}
