import { useHiatus } from './hiatus-context'
import { InstallPause } from './Hiatus'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { observeDt2 } from '../community/dt2-status'
import { deviceLogWanted, reportDeviceLog, dt2Reporter } from '../community/octatrack-diagnostics'
import type { Inventory } from '../config/inventory'
import type { Configuration } from '../config/workspace'
import { DEVICES_BY_ID, DT2_SET_ROUTE, DT2_UNIT_ROUTE } from '../devices/registry'
import { dormantDt2Link, noMidiDt2Link } from './dt2-dormant'
import { BaseChangelog } from './BaseChangelog'
import { localInstall, localInstallProblem } from '../engine/elektron/dt2-local-install'
import { DT2_BASE_VERSION } from '../engine/elektron/dt2-base'
import { dt2InstalledTarget, dt2Inventory, dt2ModuleId, prepareDt2Set, prepareDt2Trial } from '../engine/elektron/dt2-module-set'
import { DIGI_MODS } from '../devices/digi-mods'
import { DigiModPreview } from '../devices/DigiModPreview'
import { deviceHref } from '../devices/registry'
import { DT2_BACK_TO_STOCK } from './Dt2BaseDialog'
import { LoadDialog } from './LoadDialog'
import { ModuleGrid } from './ModuleGrid'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { HubSetHead, type SetAction } from './HubSets'
import { HubShell, type HubShellView } from './HubShell'
import { Icon } from './Icon'
import { InstrumentItem } from './InstrumentItem'
import { OctatrackSidebarStatus } from './OctatrackStatus'
import { LoadChart, Meter } from './OctatrackLoad'
import { DT2_DSP_BLOCK_CYCLES, type McLoad } from '../engine/elektron/mc-link'
import { LoadWidget } from './LoadWidget'
import { hasBetaUi } from '../community/beta-access'
import { useCommunity } from '../community/context'
import { DT2_SYNC, dt2AdditionTrialTarget } from './sync-machine'
import './octatrack-load.css'

export type Dt2HubView = 'status' | 'setup' | 'set'
/** The Octatrack's routes on the Digitakt II: `#digitakt-ii/setup` and `#digitakt-ii/set` as `#octatrack/setup` and
 * `#octatrack/set`; Status is `#digitakt-ii/unit`, since `#digitakt-ii` is its module library. */
const DT2_HUB_VIEWS: readonly HubShellView[] = [
  { view: 'status', title: 'Status', href: '#' + DT2_UNIT_ROUTE, icon: 'grid' },
  { view: 'setup', title: 'Setup', href: '#digitakt-ii/setup', icon: 'sliders' },
]
const modules = (n: number) => n + (n === 1 ? ' module' : ' modules')
const tenths = (percent: number | null | undefined) => percent == null ? null : Math.round(percent * 10)
/** Cycles of one sound chip block as tenths of a percent of it. */
const dspTenths = (cycles: number | null | undefined) => cycles == null ? null : Math.round(cycles * 1000 / DT2_DSP_BLOCK_CYCLES)
const DSP_WINDOW = 750 // Blocks in the Digitakt II's half-second LOAD reply (base/load.c).
// A partial window still tells us about a busy block, but its average can hide missing replies.
function loadPoint({ at, load }: { at: number; load: McLoad | null }) {
  const dsp = load?.dsp
  return { at, reading: load && load.windowPercent !== null ? {
    audio: tenths(load.windowPercent)!,
    dsp: dsp?.measured === DSP_WINDOW ? dspTenths(dsp.windowCycles) : null,
    dspBlock: dsp && dsp.measured > 0 && dsp.measured <= DSP_WINDOW ? dspTenths(dsp.windowPeakCycles) : null,
  } : null }
}

/** Both views follow the link's existing poll. Time keeps moving even if a window freezes. */
function useLoadClock(link: Dt2Link) {
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => {
    const update = () => setClock(new Date())
    const stop = link.subscribeReadings?.(update)
    const timer = setInterval(update, 2000)
    return () => { stop?.(); clearInterval(timer) }
  }, [link])
  return { now: clock.getTime(), clear: () => { link.clearLoadHistory(); setClock(new Date()) } }
}

export function Dt2LoadWidget({ link }: { link: Dt2Link }) {
  const { status, identity } = useOctatrackLink(link)
  const { now } = useLoadClock(link)
  if (status !== 'ready' || !identity || !link.reading()?.load) return null
  const last = link.loadHistory().at(-1)
  const latest = last && now - last.at <= 6000 ? loadPoint(last).reading : null
  return <LoadWidget name="Digitakt II" href={'#' + DT2_UNIT_ROUTE} items={[
    { title: 'CPU', label: 'CPU audio', value: latest?.audio },
    { title: 'DSP', value: latest?.dsp },
    { title: 'DSP peak', label: 'DSP busiest measured block', value: latest?.dspBlock },
  ]} />
}
const kilocycles = (cycles: number) => Math.round(cycles / 1000).toLocaleString('en') + 'k'
const SERIES: { key: 'audio' | 'dsp' | 'dspBlock'; title: string; className: string }[] = [
  { key: 'audio', title: 'CPU', className: 'load-cpu' }, { key: 'dsp', title: 'DSP', className: 'load-core1' }, { key: 'dspBlock', title: 'DSP busiest block', className: 'load-core0' },
]
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id))
/** How often the base's own log is read for a member who shares diagnostics, as the other machines' pages do. */
export const DT2_LOG_MS = 600_000

function localStepProblem(unit: Dt2Link, { status, identity }: ReturnType<Dt2Link['getState']>) {
  if (!localInstall || identity?.dt2Build === 'preview' || identity?.dt2Build === 'compatible' || (status !== 'ready' && status !== 'stock')) return
  return localInstallProblem(localInstall, status === 'ready', status === 'stock', unit.reading()?.identity)
}

/**
 * Your Digitakt II: the Octatrack's page (OctatrackHub.tsx) on the Digitakt's own link (dt2-unit-link.ts, USB MIDI).
 * Status reads the unit; Setup installs or updates the base; a module set syncs to what the base keeps on its +Drive,
 * through the Octatrack's sync dialog (`onSync`). The page's header and the set's modules (`grid`) are App's.
 * Without a link (`null`: a phone or tablet) it reads as a browser without Web MIDI.
 */
export function Dt2Hub({ view, link: given, sets, selectedId, header, grid, onSelect, onSync, onInstall, onNew, onImport, onSetAction }: {
  view: Dt2HubView; link: Dt2Link | null; sets: Configuration[]; selectedId?: string; header: ReactNode; grid: ReactNode
  onSelect: (id: string) => void; onSync: (id?: string, trialOnly?: boolean) => void; onInstall: () => void
  onNew: () => void; onImport?: () => void; onSetAction: (id: string, action: SetAction) => void
}) {
  const paused = useHiatus()
  const link = given ?? noMidiDt2Link()
  const state = useOctatrackLink(link), { status, identity } = state
  const { now, clear } = useLoadClock(link)
  const reading = link.reading(), history = link.loadHistory().filter(point => now - point.at <= 300000)
  const connected = status === 'ready' && !!identity, canSync = connected && !!identity?.canSubmit
  // For a member who shares diagnostics, the base's own log at the first reading and every ten minutes, as the other
  // machines' pages send theirs (ModelCyclesUnit.tsx); nothing is read for it otherwise. A failed read waits its turn.
  useEffect(() => link.subscribeReadings?.(observeDt2(() => dt2Reporter())), [link])
  const logAt = useRef(0)
  useEffect(() => {
    if (!connected) return
    let live = true
    const share = async () => {
      if (!deviceLogWanted() || Date.now() - logAt.current < DT2_LOG_MS) return
      logAt.current = Date.now()
      try { const read = await link.readLog(); if (live && read?.log) await reportDeviceLog('digitakt-ii', read.log, link.reading()?.identity.set ?? null) } catch { /* the next round asks again */ }
    }
    void share()
    const timer = setInterval(() => void share(), 60_000)
    return () => { live = false; clearInterval(timer) }
  }, [connected, link])
  const syncing = ['sending', 'finishing'].includes(status)
  const busy = syncing || status === 'connecting'
  const kept = canSync ? link.kept() : undefined, inventory: Inventory | undefined = kept && dt2Inventory(kept, identity?.dt2Build)
  const unconfirmed = state.dt2Recovery === 'unconfirmed', unsaved = state.dt2Recovery === 'unsaved'
  const shownModules = unconfirmed ? link.lastConfirmedSet() : unsaved ? kept?.filter(module => module.live) : kept
  const restore = connected && identity.dt2Restore
  const preview = identity?.dt2Build === 'preview'
  const compatible = identity?.dt2Build === 'compatible'
  const newer = identity?.dt2Build === 'newer'
  const needsBase = connected && !restore && !newer && (DT2_SYNC.needsBase(identity) || !identity?.canSubmit)
  const localProblem = localStepProblem(link, state)
  const newerHint = 'This Digitakt II runs a newer base. Reload Modwerk before syncing.'
  const selected = sets.find(set => set.id === selectedId) ?? sets[0]
  const onUnit = (set: Configuration) => !restore && !!inventory && set.moduleIds.length > 0 && same(set.moduleIds, [...inventory.moduleIds, ...inventory.offIds ?? []])
  const version = identity?.base.replace('digitakt-ii@', '')
  const differentBuild = needsBase && version === DT2_BASE_VERSION && identity?.dt2Build === 'replace'
  const name = (id: string) => DT2_SYNC.moduleName(id) ?? (reading?.modules?.modules.find(module => module.id === id)?.name || 'Module ' + id)
  const outdated = inventory?.outdated ?? []

  const connect = <button key="connect" className="button button-primary" onClick={() => void link.connect()}>Connect</button>
  const [line, action, hint]: [ReactNode, ReactNode, ReactNode?] = status === 'unsupported' ? ['This browser can’t use MIDI', null, 'Open Modwerk in Chrome or Edge on a computer.']
    : busy ? [status === 'connecting' ? 'Connecting…' : 'Syncing…', null]
    : unconfirmed ? ['Save unconfirmed', <button key="reconnect" className="button button-quiet" onClick={() => void link.retry()}>Reconnect</button>, state.notice?.text]
    : unsaved ? [<>Connected · {state.notice?.text}</>, <button key="retry" className="button button-quiet" onClick={() => void link.retry()}>Check again</button>]
    : status === 'stock' ? ['Connected · original OS', paused || localProblem ? null : <button key="install" className="button button-primary" onClick={onInstall}>Install the base</button>]
    : status === 'busy' ? ['Digitakt II is busy', <button key="retry" className="button button-quiet" onClick={() => void link.retry()}>Try again</button>, state.notice?.text]
    : restore === 'waiting' ? ['Loading installed modules…', null]
    : restore === 'incomplete' ? ['Check your installed modules', <button key="retry" className="button button-quiet" onClick={() => void link.retry()}>Check again</button>, identity?.dt2RestoreMessage ?? 'The +Drive or sound chip did not confirm every module.']
    : newer ? ['Newer base on unit', null, newerHint]
    : connected ? [<>Connected · {inventory ? modules(inventory.moduleIds.length) + ' on it' : 'Modwerk base'}{selected && onUnit(selected) && <> · same as <b>{selected.name}</b></>}</>,
      !paused && needsBase && !localProblem ? <button key="update" className="button button-primary" onClick={onInstall}>Update the base</button> : null, state.dt2Recovery && state.notice?.text]
    : state.noDevice ? ['No Digitakt II over USB', connect, 'Plug it in with a data cable and switch it on.']
    : state.notice?.tone === 'error' ? ['Not connected', connect, state.notice.text]
    : ['Not connected', connect]
  const led = connected ? 'on' : busy ? 'load' : 'off'
  const points = history.map(loadPoint)
  const last = points.at(-1), latest = connected && last && now - last.at <= 6000 ? last.reading : null
  const load = reading?.load, dsp = latest ? history.at(-1)?.load?.dsp : undefined
  const coverage = !dsp?.measured || dsp.measured === DSP_WINDOW ? undefined
    : dsp.measured > DSP_WINDOW ? 'Invalid block count' : dsp.measured + ' of ' + DSP_WINDOW + ' blocks measured'
  const dspNote = (cycles: number | null | undefined, what: string) => !load ? undefined : !load.dsp ? 'Base ' + DT2_BASE_VERSION + ' measures the sound chip.'
    : cycles == null ? 'Waiting for the sound chip.' : kilocycles(cycles) + ' of ' + kilocycles(DT2_DSP_BLOCK_CYCLES) + ' cycles ' + what
  const offCell = <p className="hub-empty">{status === 'stock' ? 'It runs Elektron’s OS. Install the base to sync modules.' : 'Connect your Digitakt II to read it.'}</p>
  const review = canSync && inventory && selected ? DT2_SYNC.review(selected, inventory, identity) : undefined
  const trialTarget = hasBetaUi(useCommunity().session) && selected && kept && review?.problem && !needsBase && !unconfirmed && !unsaved
    ? dt2AdditionTrialTarget(selected, kept, identity) : undefined

  return <HubShell device={DEVICES_BY_ID['digitakt-ii']} model="Digitakt II" header={header} led={led} line={line} hint={hint} action={action}
    facts={(connected || syncing) && <div><dt>Base</dt><dd>{version}</dd></div>}
    views={DT2_HUB_VIEWS} view={view} sets={sets} selected={selected} contents={set => set.moduleIds.map(name).join(' · ')}
    setState={set => { const on = onUnit(set); return { on, label: on ? 'On your Digitakt II' : undefined } }}
    onSelect={onSelect} onNew={onNew} onImport={onImport} onSetAction={onSetAction}
    panels={{
      status: <div className="hub-console">
        <Meter area="hub-cell-cpu" title="CPU · audio now" value={latest?.audio} note="Preparing each block for the sound chip, last half second" />
        <Meter area="hub-cell-dsp1" title="DSP · working now" value={latest?.dsp} note={coverage ?? dspNote(dsp?.windowCycles, 'a block on average')} />
        <Meter area="hub-cell-dsp2" title={coverage && latest?.dspBlock != null ? 'DSP · busiest measured block' : 'DSP · busiest block'} value={latest?.dspBlock} note={dsp && dsp.peakCycles ? 'Peak since power-on ' + (dspTenths(dsp.peakCycles)! / 10).toFixed(1) + ' %' : dspNote(dsp?.windowPeakCycles, 'at most')} />
        <LoadChart points={points} now={now} series={SERIES} onClear={clear} off={!connected ? 'Connect your Digitakt II to see its load.' : !load ? 'This base doesn’t measure its load. A newer one does.' : undefined}
          note={latest ? 'Every two seconds while Modwerk is open. The DSP is the sound chip: the sixteen tracks’ voices, filters and FX, in blocks of 32 samples it must finish in time. The CPU prepares each block and runs the screen and the sequencer.' : 'Waiting for the next reading.'} />
        <section className="hub-cell hub-cell-health" aria-labelledby="dt2-base-cell">
          <h3 id="dt2-base-cell">Base</h3>
          {!connected ? offCell : <>
            <p className="hub-test"><span className={'unit-led is-' + (needsBase ? 'load' : 'on')} aria-hidden="true" />Modwerk base {version}</p>
            <p className="hub-empty">{preview ? 'Development base. Effect timing and sound checks are pending.' : newer ? newerHint
              : compatible ? 'You can sync your modules. Setup has the details for this build.'
              : differentBuild ? 'Setup offers a different build of this version. Update before syncing.'
              : needsBase ? <>Base {DT2_BASE_VERSION} is out. Update it in Setup to sync modules.</> : 'The newest base. Modules you keep stay on its +Drive and come back after a power cycle.'}</p>
          </>}
        </section>
        <section className="hub-cell hub-cell-unit" aria-labelledby="dt2-memory-cell">
          <h3 id="dt2-memory-cell">Module memory</h3>
          {!connected ? offCell : !reading?.modules ? <p className="hub-empty">This base loads no modules over USB.</p> : <>
            <p className="hub-test">{(reading.modules.free / 1024).toFixed(1)} KB free</p>
            <p className="hub-empty">Largest free block {(reading.modules.largest / 1024).toFixed(1)} KB.{reading.modules.refusal !== 'none' && <> Last refused: {reading.modules.refusal}.</>}</p>
          </>}
        </section>
        <section className="hub-cell hub-cell-history" aria-labelledby="dt2-modules-cell">
          <div className="hub-cell-head"><h3 id="dt2-modules-cell">{unconfirmed ? 'Last confirmed set' : restore && !unsaved ? 'Saved modules' : <>On your Digitakt II{shownModules && <> · {shownModules.length}</>}</>}</h3>
            {!paused && outdated.length > 0 && !newer && !identity?.dt2Restore && <button type="button" className="text-button" onClick={() => onSync()}>{outdated.length === 1 ? '1 module update' : outdated.length + ' module updates'}</button>}</div>
          {!connected && !unconfirmed ? offCell : restore === 'waiting' ? <p className="hub-empty">Reading your saved set…</p>
            : restore && !shownModules?.length && !unsaved ? <p className="hub-empty">The saved module list is unavailable.</p>
            : !shownModules ? <p className="hub-empty">Update the base to see your installed modules.</p>
            : !shownModules.length ? <p className="hub-empty">{unconfirmed ? 'No modules in the last confirmed set.' : 'No modules. Sync a module set to put some on it.'}</p>
            : <ul className="hub-history">{shownModules.map(module => { const id = dt2ModuleId(module)
              return <li key={module.id}><span className={'unit-led is-' + (module.live ? 'on' : 'off')} aria-hidden="true" /><span className="hub-history-name"><strong>{name(id)}</strong></span>
                <span className="hub-history-end"><small>{unconfirmed || unsaved || restore ? (module.live ? 'active' : 'inactive') : !module.sha ? 'unsaved' : outdated.includes(id) ? 'update available' : module.on ? 'installed' : 'switched off'}</small></span></li> })}</ul>}
        </section>
      </div>,
      setup: <>
        <h2 className="hub-view-title">Setup</h2>
        {paused ? <InstallPause machine="digitakt-ii" /> : <section className="hub-section hub-base" aria-labelledby="dt2-setup-base-title">
          <h3 id="dt2-setup-base-title">Modwerk base</h3>
          {localInstall && !compatible && <p className="link-hint">Local test · {localInstall.version} · {localInstall.previous ? 'Update' : 'First install'}</p>}
          <p>{restore ? 'Your Digitakt II runs the Modwerk base ' + version + '. Confirm the saved modules before updating.' : newer ? newerHint : localProblem ?? (localInstall && preview
            ? <>Your Digitakt II runs {localInstall.version}. You can sync effects from <a className="text-button" href="#digitakt-ii/set">your set</a>.
              {!localInstall.previous && <> After you sync the set, <a className="text-button" href="?dt2-update#digitakt-ii/setup">test the update</a>.</>}</>
            : compatible ? <>This base can sync effects from <a className="text-button" href="#digitakt-ii/set">your set</a>.
              {!localInstall && <> Update to base {DT2_BASE_VERSION} to choose your startup animation.</>}</>
            : localInstall?.previous && connected
            ? <>The first test build is installed. Leave your effects assigned. This update checks the saved modules after restart.</>
            : connected ? <>Your Digitakt II runs the Modwerk base {version}.{needsBase && <> {differentBuild ? 'Update to the matching build of this version to sync your sets.' : `Update to base ${DT2_BASE_VERSION} to sync your sets.`} Your installed modules stay on the +Drive.</>}</>
            : status === 'stock' ? 'Your Digitakt II runs Elektron’s OS. Install the base once over USB to sync module sets. Later base updates come the same way.'
            : 'Connect your Digitakt II to see which base it runs. Installing the base for the first time? The guide takes you through it.')}</p>
          {/* Until the page knows what the unit runs, Connect leads; the guide is there for a first install. */}
          {restore || newer || preview || (compatible && localInstall) || localProblem ? null : connected || status === 'stock'
            ? <button type="button" className={'button ' + (status === 'stock' || needsBase ? 'button-primary' : 'button-quiet')} onClick={onInstall}><Icon name="download" size={16} />{status === 'stock' ? 'Install the base' : needsBase || compatible ? 'Update the base' : 'Install the base again'}</button>
            : <div className="hub-base-actions">{busy ? <button type="button" className="button button-primary" disabled>Connecting…</button> : status !== 'unsupported' && <button type="button" className="button button-primary" onClick={() => void (status === 'busy' ? link.retry() : link.connect())}>{status === 'busy' ? 'Try again' : 'Connect'}</button>}
              {!busy && !unconfirmed && status !== 'busy' && !localInstall && <button type="button" className="button button-quiet" onClick={onInstall}><Icon name="download" size={16} />Install the base</button>}</div>}
          <p className="link-hint">{DT2_BACK_TO_STOCK} To start once without modules, hold SETTINGS while switching it on. <a className="text-button" href="#faq/digi-recovery">If it won’t start</a></p>
        </section>}
        <BaseChangelog machine="digitakt-ii" />
        <details className="hub-section hub-help" open={state.noDevice || undefined}>
          <summary>Can’t connect?</summary>
          <p>Use Chrome or Edge on a computer, and allow MIDI with SysEx when the browser asks.</p>
          <p><strong>Not found?</strong> Use a USB cable that carries data, straight into the computer. Set <b>SETTINGS › SYSTEM › USB CONFIG</b> to a mode with MIDI.</p>
          <p><strong>In use by another app:</strong> close Elektron Transfer, Overbridge and other editors, then connect again.</p>
        </details>
      </>,
      set: selected ? <>
        <HubSetHead set={selected} kicker={modules(selected.moduleIds.length)} onSetAction={onSetAction}
          status={paused ? 'USB sync is paused.' : localProblem ?? (syncing ? 'Syncing…' : !connected ? 'Connect to check for updates and sync.' : needsBase ? <span role="alert">Update the base to sync this set.</span> : !review ? 'Reading the Digitakt II…'
            : review.problem ? <span role="alert">{review.problem.message}</span>
            : review.needsSync ? [review.changes?.add.length && 'Adds ' + review.changes.add.length, review.changes?.remove.length && 'Removes ' + review.changes.remove.length, review.updates?.length && 'Updates ' + review.updates.length].filter(Boolean).join(' · ')
            : selected.moduleIds.length ? <span className="hub-insync"><span className="unit-led is-on" aria-hidden="true" />On your Digitakt II</span> : 'Nothing to sync.')}
          action={paused ? null : localProblem ? <a className="button button-quiet" href="#digitakt-ii/setup">Setup</a> : <>
            {trialTarget && <button type="button" className="button button-quiet" onClick={() => onSync(selected.id, true)}>Try a module</button>}
            <button type="button" className="button button-primary" disabled={!needsBase && (!review || !review.needsSync || !!review.problem)} onClick={() => needsBase ? onInstall() : onSync(selected.id)}><Icon name="download" size={16} />{needsBase ? 'Update the base' : 'Sync to Digitakt II'}</button>
          </>} />
        {grid}
      </> : <div className="hub-empty-set"><Icon name="grid" size={24} /><h2 className="hub-view-title">No module sets yet</h2><p>Start one, then add modules from the library.</p><button type="button" className="button button-primary" onClick={onNew}><Icon name="plus" size={16} />New module set</button></div>,
    }} />
}

/** The open set's modules as the Octatrack's grid shows them, against what the Digitakt II keeps. */
export function Dt2SetGrid({ set, link, onToggle }: { set: Configuration; link: Dt2Link | null; onToggle: (id: string) => void }) {
  const { status, identity } = useOctatrackLink(link)
  const kept = status === 'ready' && identity?.canSubmit && !identity.dt2Restore ? link?.kept() : undefined
  const inventory = kept && dt2Inventory(kept, identity?.dt2Build)
  return <ModuleGrid ids={set.moduleIds} inventory={inventory} machine="digitakt-ii" describe={id => DIGI_MODS.find(mod => mod.device === 'digitakt-ii' && mod.id === id)?.summary ?? ''}
    module={id => { const mod = DIGI_MODS.find(item => item.device === 'digitakt-ii' && item.id === id); return mod && { name: mod.title, preview: <DigiModPreview mod={mod} compact />, href: deviceHref('digitakt-ii', 'module/' + id) } }}
    onRemove={onToggle} onKeep={onToggle} add={{ href: deviceHref('digitakt-ii'), label: 'Add modules' }} />
}

/** The Octatrack's sync dialog for a Digitakt II set: what the unit keeps, and the site's packages for the rest. */
export function Dt2Sync({ link, set, trialOnly = false, onClose, onEdit, onInstallBase, onReport }: { link: Dt2Link; set?: Configuration; trialOnly?: boolean; onClose: () => void; onEdit: () => void; onInstallBase: () => void; onReport?: () => void }) {
  const { identity } = useOctatrackLink(link)
  const kept = link.kept(), inventory = kept && dt2Inventory(kept, identity?.dt2Build)
  const target = set ? { name: set.name, moduleIds: set.moduleIds } : dt2InstalledTarget(inventory ?? dt2Inventory([]))
  const trialAvailable = hasBetaUi(useCommunity().session)
  const trialTarget = trialAvailable && trialOnly && kept && dt2AdditionTrialTarget(target, kept, identity)
  return <LoadDialog link={link} machine={DT2_SYNC} trialLink={link} prepareTrial={trialAvailable && (!trialOnly || trialTarget) ? prepareDt2Trial : undefined}
    set={trialTarget || target} trialOnly={trialOnly} installedOnly={!set} inventory={inventory}
    prepareUpdate={trialOnly ? undefined : (target, signal) => prepareDt2Set(target, inventory ?? dt2Inventory([]), undefined, signal)}
    onClose={onClose} onEdit={onEdit} onInstallBase={onInstallBase} onReport={onReport} />
}

/** The Digitakt II in the sidebar, as the Octatrack's card (the same InstrumentItem and OctatrackSidebarStatus): the
 * unit, the set you edit, then the next step; the card opens the set page, as the Octatrack's does. Without its link
 * (`null`: no beta access, or a beta tester's link still loading) it reads Not connected, and Connect opens Status, under
 * the beta gate for people without beta access; nothing asks for MIDI. */
export function Dt2SidebarItem({ link, set, current, onInstall, forceInstall }: { link: Dt2Link | null; set?: Configuration; current: boolean; onInstall: () => void; forceInstall?: boolean }) {
  const unit = link ?? dormantDt2Link()
  const state = useOctatrackLink(unit), { status, identity } = state
  const wrongStep = localStepProblem(unit, state)
  const restore = status === 'ready' && identity?.dt2Restore
  const kept = status === 'ready' && !restore && identity?.canSubmit ? unit.kept() : undefined, inventory = kept && dt2Inventory(kept, identity?.dt2Build)
  return <><InstrumentItem remember={!!link} device={DEVICES_BY_ID['digitakt-ii']} set={set} emptySet="No module set yet" href={'#' + DT2_SET_ROUTE} link={unit} inventory={inventory} current={current} />
    {restore ? <a className="instrument-action" href={'#' + DT2_UNIT_ROUTE}>{restore === 'waiting' ? 'Loading modules…' : 'Check installed modules'}</a>
      : wrongStep ? <a className="instrument-action" href="#digitakt-ii/setup">Check local setup</a>
      : <OctatrackSidebarStatus link={unit} machine={DT2_SYNC} onInstall={onInstall} forceInstall={!!link && forceInstall} href={link ? undefined : '#' + DT2_UNIT_ROUTE} />}</>
}
