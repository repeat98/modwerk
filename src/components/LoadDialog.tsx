import { useEffect, useRef, useState } from 'react'
import { CardSetButton } from './UnitPanel'
import { loadStep, staysOff, type Inventory, type InventoryTarget } from '../config/inventory'
import { recordSync, rememberSuccessfulSync } from '../config/octatrack-progress'
import { LINK_BUSY, LinkBusyError } from '../engine/elekloader/octatrack-link'
import { Dt2DownloadError } from '../engine/elektron/dt2-module-set'
import type { UnitLink } from '../engine/unit-link'
import { OCTATRACK_SYNC, type SyncMachine } from './sync-machine'
import { BaseLayoutRequired, BaseUpdateRequired, ModuleSetError, setLayout, SetLimitError } from '../engine/elekloader/module-set'
import { baseLayout, layoutName, type BaseLayout } from '../engine/elekloader/base-variants'
import { comesWithBase, USB_AUDIO_MODULE, USB_AUDIO_PACKAGED } from '../config/usb-audio'
import { siteUpdated } from '../hooks/useBaseInstallPrompt'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { moduleCaution } from '../catalog/module-cautions'
import { isModuleAvailable } from '../catalog/availability'
import { usbLagNote } from '../catalog/usb-only'
import { limitedCount, overLimitMessage, SET_MODULE_LIMIT } from '../catalog/set-limit'
import { hasBetaAccess } from '../community/beta-access'
import { useCommunity } from '../community/context'
import { trackModuleDownloads } from '../community/usage'
import { noteSupportInstall } from '../community/support-prompt'
import { useDownloadFollows } from '../community/useDownloadFollows'
import { installedOnDigitaktII, installedOnOctatrack } from '../community/installed-follow-up'
import { StateChip } from './ModuleGrid'
import { ModulePreview } from './ModulePreview'
import { DIGI_MODS } from '../devices/digi-mods'
import { DigiModPreview } from '../devices/DigiModPreview'
import { Icon } from './Icon'
import { ProgressBar } from './BaseDialogFrame'
import { SupportActions, type TrailLink } from './SupportActions'
import type { PrepareUpdate } from './OctatrackUpdate'
import './link-hero.css'
import './octatrack-link.css'


function DigitaktArtwork({ id }: { id?: string }) {
  const mod = DIGI_MODS.find(item => item.device === 'digitakt-ii' && item.id === id)
  return mod ? <DigiModPreview mod={mod} compact /> : <span className="compact-preview sync-placeholder" aria-hidden="true"><Icon name="download" size={18} /></span>
}

/**
 * The one way to sync a module set to the Octatrack: review what changes, then sync (the base stops playback itself)
 * and keep it at once. No self-test and no Undo here (owner, 27 October 2026); the self-test runs on its own from Status.
 * Runtime package changes are reviewed even when the visible member IDs stay the same. A base upgrade or
 * unavailable package stops preparation here; the installer preserves this set. A failed sync offers `onReport`.
 */
export function LoadDialog({ link, machine = OCTATRACK_SYNC, set, installedOnly = false, putBack = false, comesBackOn = [], inventory, prepareUpdate, onClose, onInstallBase, onEdit, onReport }: {
  link: UnitLink; set: InventoryTarget; installedOnly?: boolean
  /** The machine it syncs (sync-machine.ts): the Octatrack's unless named. */
  machine?: SyncMachine; inventory?: Inventory; prepareUpdate?: PrepareUpdate; onClose: () => void
  /** Opened because the base changed and the unit started without these modules (PutBackModules). */
  putBack?: boolean
  /** With `putBack`: the modules that were switched off on the unit before the base changed. They come back on. */
  comesBackOn?: readonly string[]
  /** Opens the base installer: with a layout when the set needs the base in another USB Audio layout. */
  onInstallBase: (layout?: BaseLayout) => void; onEdit: () => void; onReport?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null)
  const name = machine.name, ot = machine.id === 'octatrack', moduleName = machine.moduleName
  const list = (ids: string[], type: 'conjunction' | 'disjunction' = 'conjunction', names: Record<string, string> = {}) => new Intl.ListFormat('en', { type }).format(ids.map(id => moduleName(id) ?? names[id] ?? id))
  const betaAccess = hasBetaAccess(useCommunity().session)
  const state = useOctatrackLink(link), { status, progress = 0, notice } = state
  const [started, setStarted] = useState(false), [preparing, setPreparing] = useState(false)
  const [error, setError] = useState('')
  const [preparationError, setPreparationError] = useState<{ review: string; error: ModuleSetError }>()
  // Whether the sync got as far as keeping, for this browser's sync history; written once when the dialog reaches its result.
  const keeping = useRef(false), logged = useRef(false)
  // The reviewed additions and updates receive download credit once Keep succeeds.
  const installing = useRef<string[]>([])
  const { followDownloads, followNotice } = useDownloadFollows()
  const step = loadStep(status, started, preparing)
  const transferring = !ot && (step === 'loading' || step === 'trial')
  // During a retry the link still reports the previous attempt until the downloads finish.
  const transferError = !preparing && notice?.tone === 'error' ? notice.text : undefined
  // A tab can keep its existing USB connection while the preview UI updates.
  // Earlier links report only the current module id, or the set name on the final save.
  const [order, setOrder] = useState<string[]>([])
  const index = state.module && !state.syncItem ? order.indexOf(state.module) : -1
  const position = index < 0 ? order.length : index + 1
  const item = state.syncItem ?? (transferring && !preparing && position
    ? { id: order[position - 1], position, total: order.length } : undefined)
  const batchProgress = item && !state.syncItem
    ? (item.position - (status === 'sending' ? 1 : 0.5)) / item.total : progress
  const connected = !!state.identity?.canSubmit && status === 'ready'
  const review = inventory && machine.review(set, inventory, state.identity)
  const reviewKey = JSON.stringify([set, inventory, state.identity?.base, state.identity?.capabilities])
  const downloads = useRef<AbortController | undefined>(undefined)
  const latestReview = useRef(reviewKey), mounted = useRef(false)
  useEffect(() => { latestReview.current = reviewKey }, [reviewKey])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; downloads.current?.abort() } }, [])
  const changes = review?.changes, updates = review?.updates ?? []
  const problem = preparationError?.review === reviewKey ? preparationError.error : machine.needsBase(state.identity) ? new BaseUpdateRequired() : review?.problem
  const needsBase = problem instanceof BaseUpdateRequired
  // USB Audio while it comes with the base: on when the connected base runs the set's layout, otherwise a base install
  // first. As a module package it is added, updated and removed like any module (module-set.ts).
  const audio = USB_AUDIO_PACKAGED || !ot ? undefined : setLayout(set), audioOn = audio !== undefined && baseLayout(state.identity?.base) === audio
  const stays = inventory ? set.moduleIds.filter(id => (comesWithBase(id) ? audioOn : inventory.moduleIds.includes(id)) && !updates.includes(id)) : []
  // A USB Audio package that comes, goes or changes layout makes the unit reconnect on USB once (the base's own
  // reconnect, usb_function.c): the computer then sees the new audio device.
  const reconnects = ot && USB_AUDIO_PACKAGED && !!changes && [changes.add, changes.remove, updates].some(ids => ids.includes(USB_AUDIO_MODULE))
  const off = staysOff(set.moduleIds, inventory) // switched off on the unit (PROJ > MODWERK > MODULES): a sync leaves them off
  // A paused module, or one with no USB package, can still be removed, never added; a beta module (Air Chorus) is added
  // only for a beta tester.
  const paused = changes ? changes.add.filter(id => (ot && !isModuleAvailable(id, betaAccess)) || !machine.hasPackage(id)) : []
  // A set over the module limit (set-limit.ts) still opens here; it only cannot be synced until trimmed.
  const updatesOnly = !ot && !!changes && !changes.add.length && !changes.remove.length
  const tooMany = updatesOnly || (review && !review.needsSync) ? '' : overLimitMessage(set.moduleIds, 'sync')
  // After a base change the unit starts empty: a set it held past the limit is put back only once trimmed.
  const tooManyToPutBack = putBack && tooMany ? `Your ${name} had ${limitedCount(set.moduleIds)} modules before the update; ${SET_MODULE_LIMIT} is the limit for now. Choose which to put back.` : ''
  useEffect(() => {
    const element = dialog.current, previousFocus = document.activeElement
    element?.showModal()
    return () => { element?.close(); if (previousFocus instanceof HTMLElement) previousFocus.focus() }
  }, [])
  // The heading takes focus on open and at each step, since the button that moved the step on is gone.
  const focusStep = transferring ? 'sync' : step
  useEffect(() => { title.current?.focus() }, [focusStep])
  useEffect(() => {
    if (step !== 'done' || !started || logged.current) return
    const failure = error || (notice?.tone === 'error' ? notice.text : '')
    if (!failure && !keeping.current) return
    logged.current = true
    if (!failure) {
      const build = ot ? installedOnOctatrack(installing.current, 'usb') : installedOnDigitaktII(installing.current)
      followDownloads(ot ? installing.current : build.modules.map(row => row.id), build)
    }
    if (ot) recordSync({ name: set.name, modules: set.moduleIds.length, outcome: failure ? 'failed' : 'kept', ...(failure ? { message: failure.slice(0, 300) } : {}) })
  }, [step, started, error, notice, set]) // eslint-disable-line react-hooks/exhaustive-deps -- followDownloads is a new function each render

  function cancel() {
    if (!preparing) { link.cancel(); return }
    downloads.current?.abort()
    downloads.current = undefined
    setPreparing(false)
  }
  async function load() {
    if (!prepareUpdate || !review?.needsSync || problem || tooMany || downloads.current) return
    const download = ot ? undefined : new AbortController()
    downloads.current = download
    const preparedFor = link.getState()
    // Fetching packages may outlive this dialog or the exact set and connection the user reviewed.
    const stale = () => {
      if (!mounted.current || download?.signal.aborted) return true
      if (latestReview.current === reviewKey && link.getState() === preparedFor) return false
      setPreparing(false)
      setError('Review the sync again; nothing was sent because the module set or ' + name + ' connection changed.')
      return true
    }
    setPreparing(true); setError(''); setPreparationError(undefined)
    installing.current = [...changes?.add ?? [], ...updates]
    let prepared
    try {
      prepared = await (download ? prepareUpdate(set, download.signal) : prepareUpdate(set))
      // A cached package can match this tab's hash yet roll back a newer module on the same base.
      if (download && updates.length && await siteUpdated(download.signal))
        throw new Dt2DownloadError('Modwerk has changed. Nothing was sent. Reload this page before updating modules.')
    } catch (failure) {
      const obsolete = stale()
      download?.abort()
      if (obsolete) return
      setPreparing(false)
      if (failure instanceof Dt2DownloadError) { setError(failure.message); return }
      console.error(failure)
      setPreparationError({ review: reviewKey, error: failure instanceof ModuleSetError ? failure : new ModuleSetError(failure instanceof LinkBusyError ? failure.message : 'This module set couldn’t be prepared, so nothing was sent.') })
      return
    } finally {
      // A late response from a cancelled request must leave a newer attempt alone.
      if (downloads.current === download) downloads.current = undefined
    }
    if (stale()) return
    if (!ot) setOrder(prepared.changes.map(change => change.module))
    setPreparing(false); setStarted(true)
    try {
      await link.update(prepared.name, prepared.changes)
      // A Digitakt II waiting for STOP keeps its current trial open for an explicit retry.
      if (!ot && link.getState().notice?.tone === 'error') return
      // A USB Audio change: the unit reconnects on USB once with the trial open; keep only when it is back.
      if (prepared.changes.some(change => change.reconnects) && !await link.reconnected()) return
      await keep()
    }
    catch (failure) { console.error(failure); setError(failure instanceof ModuleSetError || failure instanceof LinkBusyError ? failure.message : 'This module set couldn’t be synced.') }
  }
  async function keep() {
    if (link.getState().status !== 'trial') return
    keeping.current = true
    await link.keep()
    const kept = link.getState()
    if (kept.status === 'ready' && kept.notice?.tone === 'success') {
      trackModuleDownloads(ot ? installing.current : installedOnDigitaktII(installing.current).modules.map(row => row.id))
      noteSupportInstall()
      if (ot && kept.identity && kept.active) rememberSuccessfulSync({ ...set, moduleIds: [...set.moduleIds], base: kept.identity.base, active: kept.active, at: new Date().toISOString() })
    }
  }
  const closable = step === 'review' || step === 'done'
  // The modules this sync removes: the base refuses the whole sync while a track uses one (refusal 7), the most common
  // failed sync in November 2026, so it is said before, not after. An update no longer needs the track freed: from base
  // 0.8.7 the base parks an effect a track runs, swaps its code and gives it back (dsp.c), and a machine updates in place.
  const leaving = changes?.remove ?? []
  // Modules the site doesn't list, kept from a computer (a developer's own build, an open pull request): the site sends
  // its set as the whole set, so a sync removes them, said by the name the unit gives them (issue #2850).
  const names = inventory?.localNames ?? {}, local = (changes?.remove ?? []).filter(id => !moduleName(id))
  const failed = step === 'done' && !!(error || notice?.tone === 'error')
  const blocked = !!tooMany || !!problem || paused.length > 0
  // Modules flagged Studio for their CPU load (module-cautions.ts) and USB Audio (owner, 26 November 2026) are for the studio, not
  // for live: said after every sync that leaves one on the unit.
  const studioOnly = ot ? set.moduleIds.filter(id => id === USB_AUDIO_MODULE || moduleCaution(id)) : []
  /** After a failed sync, back to the review with the same set: the link has undone what it could and said what is left
   * (octatrack-link.ts failed), and the review reads the unit again. */
  function reviewAgain() { setStarted(false); setError(''); keeping.current = false; logged.current = false }

  return <dialog ref={dialog} className="base-install-dialog load-dialog" aria-labelledby="load-title" onCancel={event => { event.preventDefault(); if (closable) onClose() }}>
    {closable && <button type="button" className="icon-button base-install-close" aria-label="Close" onClick={onClose}><Icon name="close" size={18} /></button>}
    <header className="base-install-header"><div><span className="guide-eyebrow">Sync to {name}</span><h2 id="load-title" ref={title} tabIndex={-1}>{set.name}</h2></div></header>
    {transferring || (!ot && step === 'done' && !failed && notice?.tone === 'success')
      ? <ProgressBar value={transferring ? batchProgress : 1} label={transferring ? 'Syncing modules' : 'Sync complete'} busy={transferring} percent />
      : null}
    {step === 'review' ? <>
      {!connected ? <p className="base-install-intro">Connect your {name} with the Modwerk base first.</p>
        : !changes ? !problem && <p className="base-install-intro">Reading what’s on it…</p>
        : !review?.needsSync && !problem ? <p className="base-install-intro">{installedOnly ? 'Your active modules are up to date.' : 'Your ' + name + ' already has exactly these modules.'}</p>
        : <>
          {putBack && <p className="base-install-intro">The base on your {name} changed, so it started without your modules. Sync them to put them back.</p>}
          {putBack && comesBackOn.length > 0 && <p className="base-install-intro">{list([...comesBackOn])} {comesBackOn.length === 1 ? 'was' : 'were'} switched off on your {name} and {comesBackOn.length === 1 ? 'comes' : 'come'} back on. To switch {comesBackOn.length === 1 ? 'it' : 'them'} off again, use <code className="menu-path">{machine.menu}</code> after the sync.</p>}
          <p className="load-summary">Adds {changes.add.length} · Removes {changes.remove.length}{updates.length > 0 && <> · Updates {updates.length}</>}</p>
        </>}
      {/* Why Sync is greyed out comes first, right under the counts, before the list of modules. */}
      {tooMany && <div className="load-blocked" role="alert">
        <p>{tooManyToPutBack || tooMany}</p>
        <p><button type="button" className="text-button" onClick={onEdit}>Edit {set.name}</button></p>
      </div>}
      {paused.length > 0 && <div className="load-blocked" role="note">
        <p>{list(paused)} {paused.length === 1 ? 'is' : 'are'} paused for now. Take {paused.length === 1 ? 'it' : 'them'} out of {set.name} to sync the rest.</p>
        <p><button type="button" className="text-button" onClick={onEdit}>Edit {set.name}</button></p>
      </div>}
      {/* A base update is the next step, not a failure: a note, with its button in the footer. */}
      {problem && !(problem instanceof SetLimitError) && <p className={needsBase ? 'base-install-note' : 'file-error'} role="alert">{problem.message}</p>}
      {error && <p className="file-error" role="alert">{error}</p>}
      {connected && changes && (review?.needsSync || problem) && <>
          {local.length > 0 && <div className="module-caution load-local" role="note"><Icon name="warn" size={18} /><div><strong>This sync removes {list(local, 'conjunction', names)}, kept from a computer.</strong><p>The site doesn’t list {local.length === 1 ? 'it' : 'them'} (your own build, or one from an open pull request), and a sync leaves only the site’s modules. Keep {local.length === 1 ? 'it' : 'them'} again from that computer after the sync.</p></div></div>}
          {ot && leaving.length > 0 && !paused.length && <div className="module-caution load-in-use" role="note"><Icon name="warn" size={18} /><div><strong>Before you sync: a track can’t keep a module that leaves.</strong><p>If a track uses {list(leaving, 'disjunction', names)} as its effect or machine, pick another one on that track first (check the bank’s other Parts too).</p></div></div>}
          {!blocked && <p className="base-install-intro">{!ot && updates.length
            ? <>Leave your effects assigned. Updated modules keep their track and send settings.{installedOnly && updatesOnly && ' Nothing will be added or removed.'}</>
            : <>The modules stay on your {name}, also after a restart. Your project isn’t changed.</>}</p>}
          {reconnects && <p className="link-hint" role="note">Your Octatrack reconnects on USB once during this sync, so your computer sees its new audio setup. A recording that is running stops; start it again afterwards.</p>}
          <ul className="load-changes">{([['load', 'Base', audio !== undefined && !audioOn ? [USB_AUDIO_MODULE] : []], ['load', 'Adds', changes.add], ['load', 'Updates', updates], ['leaving', 'Removes', changes.remove]] as const).flatMap(([state, label, ids]) => ids.map(id => {
            const module = moduleName(id)
            return <li key={id} className={'load-change is-' + state}>
              {!ot ? <DigitaktArtwork id={id} /> : module ? <ModulePreview id={id} compact /> : <span className="compact-preview" />}
              <span className="load-change-name"><strong>{module ?? names[id] ?? id}</strong>{!module && label === 'Removes' && <small>Not on the site: kept from a computer.</small>}{label === 'Base' && audio && <small>{layoutName(audio)}: installed with the base, over USB.</small>}{(label === 'Adds' || label === 'Updates') && usbLagNote(id) && <small>{usbLagNote(id)}</small>}</span>
              <StateChip state={state}>{label}</StateChip>
            </li>
          }))}</ul>
          {!!stays.length && <details className="load-unchanged"><summary>Already on your {name} · {stays.length}</summary><ul>{stays.map(id => <li key={id}>{moduleName(id) ?? id}</li>)}</ul></details>}
          {!!off.length && <details className="load-unchanged"><summary>Switched off on your {name} · {off.length}</summary><p>These stay off. Switch one on in <code className="menu-path">{machine.menu}</code> on the {name}.</p><ul>{off.map(id => <li key={id}>{moduleName(id) ?? names[id] ?? id}</li>)}</ul></details>}
        </>}
    </> : transferring ? <div className="load-transfer">
      <div className="load-change" role="status" aria-atomic="true">
        <DigitaktArtwork key={item?.id} id={item?.id} />
        <span className="load-change-name">
          <strong>{item ? moduleName(item.id) ?? names[item.id] ?? item.id : set.name}</strong>
          <small>{transferError ? 'Sync paused' : item ? 'Syncing module' : 'Preparing modules…'}</small>
        </span>
        {item && <span className="load-position">{item.position} of {item.total}</span>}
      </div>
      {transferError && <p className="file-error" role="alert">{transferError}</p>}
    </div> : step === 'done' ? <>
      <p className={'base-install-intro ' + (failed ? 'file-error' : studioOnly.length ? '' : 'success-note')} role={error || notice?.tone === 'error' ? 'alert' : 'status'}>{state.dt2Undo === 'unconfirmed' && 'Undo result unknown. '}{error || notice?.text || (status === 'busy' ? LINK_BUSY + ' Nothing was sent.' : 'Done.')}</p>{ot && failed && !error && notice?.card && <p><CardSetButton set={set} onInstall={onInstallBase} /></p>}{failed && <SupportActions link={link as UnitLink & Partial<TrailLink>} what={'Sync to ' + name} error={error || notice?.text} />}{!failed && studioOnly.length > 0 && <div className="module-caution load-studio-only" role="note"><Icon name="warn" size={18} /><div><strong>Studio only, not for live</strong><ul>{studioOnly.map(id => <li key={id}>{moduleName(id) ?? id}</li>)}</ul><p>{studioOnly.length === 1 ? 'It puts' : 'They put'} a heavy load on the Octatrack and can drop out or crackle when a pattern gets busy. Before you play live, switch {studioOnly.length === 1 ? 'it' : 'them'} off on the Octatrack in <code className="menu-path">PROJECT › MODWERK › MODULES</code>, or sync a set without {studioOnly.length === 1 ? 'it' : 'them'}.</p></div></div>}{followNotice && <p className="link-hint" role="status">{followNotice}</p>}</>
    : <>
      {(step === 'loading' || step === 'trial') && <ProgressBar value={step === 'loading' && !preparing && progress < 1 ? progress : undefined} label="Syncing" percent />}
      <p className="base-install-intro" role="status">{state.reconnecting ? 'Your Octatrack is reconnecting on USB with its new audio setup…' : step === 'loading' ? (preparing ? 'Preparing your modules…' : progress < 1 ? 'Sending your modules to the ' + name + '…' : 'Starting them on the ' + name + '…')
        : 'Saving on your ' + name + '…'}</p>
      {/* Keeping waits for playback to stop; started meanwhile, the link says so and the set runs until it is kept. */}
      {step === 'trial' && notice?.tone === 'error' && <p className="file-error" role="alert">{notice.text}</p>}
    </>}
    <footer className="base-install-footer">
      {transferring ? <p className="link-hint">Keep your Digitakt II connected.</p>
        : step === 'review' && connected && review?.needsSync && !problem && !paused.length && !tooMany
        ? <p className="link-hint">{machine.syncNote}</p> : <span />}
      <div className="base-install-actions">
        {step === 'review' && <><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
          {needsBase ? <button type="button" className="button button-primary" onClick={() => onInstallBase(problem instanceof BaseLayoutRequired ? problem.layout : undefined)}><Icon name="download" size={16} />{problem instanceof BaseLayoutRequired ? 'Install base with this layout' : 'Install latest base'}</button>
            : <button type="button" className="button button-primary" disabled={!connected || !review?.needsSync || !!problem || paused.length > 0 || !!tooMany || !prepareUpdate} onClick={() => void load()}><Icon name="download" size={16} />{installedOnly ? 'Update modules' : 'Sync to ' + name}</button>}</>}
        {(transferring || (step === 'loading' && !preparing && progress < 1)) &&
          <button type="button" className="button button-quiet" disabled={transferring && !preparing && status !== 'sending'} onClick={cancel}>Cancel</button>}
        {status === 'trial' && notice?.tone === 'error' && <button type="button" className="button button-primary" onClick={() => void keep()}>Try again</button>}
        {failed && onReport && <button type="button" className="button button-quiet" aria-haspopup="dialog" onClick={onReport}><Icon name="message" size={16} />Report a problem</button>}
        {step === 'done' && state.dt2Undo === 'unconfirmed' && <button type="button" className="button button-quiet" onClick={() => void link.retry()}>Reconnect</button>}
        {failed && connected && state.dt2Undo !== 'trial' && <button type="button" className="button button-quiet" onClick={reviewAgain}>Try again</button>}
        {step === 'done' && <button type="button" className="button button-primary" onClick={onClose}>Done</button>}
      </div>
    </footer>
  </dialog>
}
