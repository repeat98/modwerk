import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CardSetButton } from './UnitPanel'
import { loadStep, staysOff, type Inventory, type InventoryTarget } from '../config/inventory'
import { recordSync, rememberSuccessfulSync } from '../config/octatrack-progress'
import { LINK_BUSY, LinkBusyError } from '../engine/elekloader/octatrack-link'
import { Dt2DownloadError, dt2ModuleId } from '../engine/elektron/dt2-module-set'
import type { Dt2Link } from '../engine/elektron/dt2-unit-link'
import type { SetChange } from '../engine/elekloader/octatrack-link'
import type { UnitLink } from '../engine/unit-link'
import { OCTATRACK_SYNC, syncReplacements, type SyncMachine } from './sync-machine'
import { BaseLayoutRequired, BaseUpdateRequired, ModuleSetError, setLayout, SetLimitError } from '../engine/elekloader/module-set'
import { baseLayout, layoutName, type BaseLayout } from '../engine/elekloader/base-variants'
import { comesWithBase, USB_AUDIO_MODULE, USB_AUDIO_PACKAGED } from '../config/usb-audio'
import { siteUpdated } from '../hooks/useBaseInstallPrompt'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { studioModules } from '../catalog/module-cautions'
import { SetCpuNotice } from './OctatrackCpu'
import { isModuleAvailable } from '../catalog/availability'
import { usbLagNote } from '../catalog/usb-only'
import { limitedCount, overLimitMessage, SET_MODULE_LIMIT } from '../catalog/set-limit'
import { hasBetaAccess, hasBetaUi } from '../community/beta-access'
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
 * Review the changes, then sync and verify the save. The self-test runs separately from Status.
 * Runtime package changes are reviewed even when the visible member IDs stay the same. A base upgrade or
 * unavailable package stops preparation here; the installer preserves this set. A failed sync offers `onReport`.
 */
export function LoadDialog({ link, machine = OCTATRACK_SYNC, set, installedOnly = false, putBack = false, comesBackOn = [], leftOut = [], inventory, prepareUpdate, trialLink, prepareTrial, trialOnly = false, onClose, onInstallBase, onEdit, onReport }: {
  link: UnitLink; set: InventoryTarget; installedOnly?: boolean; trialOnly?: boolean
  /** The machine it syncs (sync-machine.ts): the Octatrack's unless named. */
  machine?: SyncMachine; inventory?: Inventory; prepareUpdate?: PrepareUpdate; onClose: () => void
  trialLink?: Dt2Link; prepareTrial?: (id: string, signal: AbortSignal) => Promise<SetChange>
  /** Opened because the base changed and the unit started without these modules (PutBackModules). */
  putBack?: boolean
  /** With `putBack`: the modules that were switched off on the unit before the base changed. They come back on. */
  comesBackOn?: readonly string[]
  /** With `putBack`: the modules this sync can't put back, paused or not on the site. */
  leftOut?: readonly string[]
  /** Opens the base installer: with a layout when the set needs the base in another USB Audio layout. */
  onInstallBase: (layout?: BaseLayout) => void; onEdit: () => void; onReport?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null)
  const name = machine.name, ot = machine.id === 'octatrack', moduleName = machine.moduleName
  const list = (ids: string[], type: 'conjunction' | 'disjunction' = 'conjunction', names: Record<string, string> = {}) => new Intl.ListFormat('en', { type }).format(ids.map(id => moduleName(id) ?? names[id] ?? id))
  const { session, preview } = useCommunity()
  const betaAccess = hasBetaAccess(session)
  const trialAvailable = hasBetaUi(session)
  const trialAccess = useRef(trialAvailable)
  useLayoutEffect(() => { trialAccess.current = trialAvailable }, [trialAvailable])
  const state = useOctatrackLink(link), { status, progress = 0 } = state
  // Unplugging after a confirmed save clears the link notice. Keep the advice until the player acknowledges it.
  const [savedStudio, setSavedStudio] = useState<{ ids: string[]; off: string[]; notice: typeof state.notice }>()
  const notice = savedStudio?.notice ?? state.notice
  const [started, setStarted] = useState(false), [preparing, setPreparing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [trialModule, setTrialModule] = useState<string>()
  const [undoRequested, setUndoRequested] = useState(false)
  const trialIntent = useRef(false)
  const [error, setError] = useState('')
  const [preparationError, setPreparationError] = useState<{ review: string; error: ModuleSetError }>()
  const logged = useRef(false)
  // Credit confirmed installs only. Record failures separately in sync history.
  const installing = useRef<string[]>([])
  const { followDownloads, followNotice } = useDownloadFollows()
  // The link may still show the last sync's result while this one waits for the device lock.
  const step = loadStep(status, started, preparing || (submitting && status !== 'finishing'))
  const transferring = !ot && (step === 'loading' || step === 'saving')
  const item = state.syncItem
  const connected = !!state.identity?.canSubmit && status === 'ready'
  const review = inventory && machine.review(set, inventory, state.identity)
  const reviewKey = JSON.stringify([set, inventory, state.identity?.base, state.identity?.capabilities])
  const downloads = useRef<AbortController | undefined>(undefined)
  const latestReview = useRef(reviewKey), mounted = useRef(false)
  useEffect(() => { latestReview.current = reviewKey }, [reviewKey])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; downloads.current?.abort() } }, [])
  useEffect(() => () => {
    if (!trialIntent.current) return
    if (trialLink?.getState().status === 'sending') trialLink.cancel()
    void trialLink?.abandonModuleTrial()
  }, [trialLink])
  const changes = review?.changes, { updates, refreshes, routing } = syncReplacements(review, inventory)
  const replacements = [...review?.updates ?? [], ...refreshes]
  const problem = preparationError?.review === reviewKey ? preparationError.error : machine.needsBase(state.identity) ? new BaseUpdateRequired() : review?.problem
  const needsBase = problem instanceof BaseUpdateRequired
  // USB Audio while it comes with the base: on when the connected base runs the set's layout, otherwise a base install
  // first. As a module package it is added, updated and removed like any module (module-set.ts).
  const audio = USB_AUDIO_PACKAGED || !ot ? undefined : setLayout(set), audioOn = audio !== undefined && baseLayout(state.identity?.base) === audio
  const stays = inventory ? set.moduleIds.filter(id => (comesWithBase(id) ? audioOn : inventory.moduleIds.includes(id)) && !replacements.includes(id)) : []
  // A USB Audio package that comes, goes or changes layout makes the unit reconnect on USB once (the base's own
  // reconnect, usb_function.c): the computer then sees the new audio device.
  const reconnects = ot && USB_AUDIO_PACKAGED && !!changes && [changes.add, changes.remove, replacements].some(ids => ids.includes(USB_AUDIO_MODULE))
  const off = staysOff(set.moduleIds, inventory) // switched off on the unit (PROJ > MODWERK > MODULES): a sync leaves them off
  const studio = ot ? studioModules(set.moduleIds) : []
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
    if (preview || step !== 'done' || !started || logged.current) return
    const failure = error || (notice?.tone === 'error' ? notice.text : '')
    if (!failure && notice?.tone !== 'success') return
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
    if (trialOnly || !prepareUpdate || !review?.needsSync || problem || tooMany || downloads.current) return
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
    installing.current = [...changes?.add ?? [], ...replacements]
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
    setPreparing(false); setStarted(true); setSubmitting(true)
    try {
      await link.installModules(prepared.name, prepared.changes)
      const result = link.getState()
      if (result.status !== 'ready' || result.notice?.tone !== 'success' || result.notice === preparedFor.notice) {
        if (result.notice?.tone !== 'error') setError(result.status === 'busy' ? LINK_BUSY + ' Nothing was sent.' : 'Couldn’t confirm the save. Reconnect and check the installed modules.')
        return
      }
      if (studio.length) setSavedStudio({ ids: studio, off, notice: result.notice })
      if (!preview) {
        trackModuleDownloads(ot ? installing.current : installedOnDigitaktII(installing.current).modules.map(row => row.id))
        noteSupportInstall()
      }
      if (ot && result.identity && result.active) rememberSuccessfulSync({ ...set, moduleIds: [...set.moduleIds], base: result.identity.base, active: result.active, at: new Date().toISOString() })
    }
    catch (failure) { console.error(failure); setError(failure instanceof ModuleSetError || failure instanceof LinkBusyError ? failure.message : 'This module set couldn’t be synced.') }
    finally { setSubmitting(false) }
  }
  async function tryModule(id: string) {
    if (!trialAccess.current || !trialLink || !prepareTrial || !connected || blocked || downloads.current || trialIntent.current ||
        (trialOnly && !changes?.add.includes(id))) return
    const download = new AbortController(), preparedFor = link.getState()
    downloads.current = download
    trialIntent.current = true
    setTrialModule(id); setUndoRequested(false); setError(''); setPreparing(true)
    try {
      const change = await prepareTrial(id, download.signal)
      if (!preview && updates.includes(id) && await siteUpdated(download.signal))
        throw new Dt2DownloadError('Modwerk has changed. Reload this page before updating modules.')
      if (!mounted.current || download.signal.aborted) return
      if (!trialAccess.current) throw new Error('Trying a module requires beta access.')
      if (latestReview.current !== reviewKey || link.getState() !== preparedFor)
        throw new Error('The set or connection changed. Review again.')
      setPreparing(false)
      await trialLink.tryModule(change, () => trialAccess.current && mounted.current)
      if (link.getState() === preparedFor) setError('Couldn’t start the trial. Check the Digitakt II.')
    } catch (failure) {
      if (!download.signal.aborted) setError(failure instanceof Error ? failure.message : 'Couldn’t start the trial.')
    } finally {
      if (downloads.current === download) downloads.current = undefined
      setPreparing(false)
    }
  }

  function backFromTrial() {
    trialIntent.current = false
    setTrialModule(undefined); setUndoRequested(false); setError('')
  }

  // The modules this sync removes: the base refuses the whole sync while a track uses one (refusal 7), the most common
  // failed sync in November 2026, so it is said before, not after. An update no longer needs the track freed: from base
  // 0.8.7 the base parks an effect a track runs, swaps its code and gives it back (dsp.c), and a machine updates in place.
  const leaving = changes?.remove ?? []
  // Modules the site doesn't list, installed from a computer (a developer's own build, an open pull request): the site sends
  // its set as the whole set, so a sync removes them, said by the name the unit gives them (issue #2850).
  const names = inventory?.localNames ?? {}, local = (changes?.remove ?? []).filter(id => !moduleName(id))
  const resting = leftOut.filter(id => moduleName(id)), unlisted = leftOut.length - resting.length
  const failed = step === 'done' && !!(error || notice?.tone === 'error')
  const blocked = !!tooMany || !!problem || paused.length > 0
  const warnBefore = !!(studio.length && connected && review?.needsSync && !blocked)
  const acknowledge = step === 'done' && !failed && savedStudio
  const trialBusy = !!trialModule && (preparing || status === 'sending' || status === 'finishing' && !state.dt2Trial)
  const trialRecovering = state.dt2Recovery === 'unconfirmed' || state.dt2Recovery === 'unsaved'
  const lastConfirmed = trialRecovering && trialLink?.lastConfirmedSet()
  const running = state.dt2Recovery === 'unsaved' && trialLink?.kept()
  const trialName = trialModule && (moduleName(trialModule) ?? trialModule)
  const close = () => { backFromTrial(); onClose() }
  const closable = trialModule ? !trialBusy && !state.dt2Trial : step === 'review' || (step === 'done' && !acknowledge)
  /** After a failed sync, back to the review with the same set: the link has reported what changed
   * (octatrack-link.ts failed), and the review reads the unit again. */
  function reviewAgain() { setStarted(false); setError(''); logged.current = false }

  return <dialog ref={dialog} className={'base-install-dialog load-dialog' + (acknowledge ? ' load-acknowledge' : '')} data-machine={machine.id} aria-labelledby="load-title" onCancel={event => { event.preventDefault(); if (closable) close() }}>
    {closable && <button type="button" className="icon-button base-install-close" aria-label="Close" onClick={close}><Icon name="close" size={18} /></button>}
    <header className="base-install-header"><div>
      <span className="guide-eyebrow">{trialOnly ? 'Try on ' : acknowledge ? 'Synced to ' : 'Sync to '}{name}</span>
      <h2 id="load-title" ref={title} tabIndex={-1} aria-describedby={acknowledge ? 'load-cpu-advice' : undefined}>{acknowledge ? 'Some sounds may cut out' : set.name}</h2>
    </div></header>
    {!trialModule && (transferring || (!ot && step === 'done' && !failed && notice?.tone === 'success'))
      ? <ProgressBar value={transferring ? progress : 1} label={transferring ? 'Syncing modules' : 'Sync complete'} busy={transferring} percent />
      : null}
    {trialModule ? <div className="load-transfer">
      <div className="load-change">
        <DigitaktArtwork id={trialModule} />
        <span className="load-change-name"><strong>{trialName}</strong>
          <small>{state.dt2TrialChecking ? 'Checking trial…' : state.dt2Trial ? 'On trial' : trialBusy ? undoRequested ? 'Restoring…' : 'Starting trial…' : 'Trial'}</small></span>
      </div>
      {state.dt2Trial && <p className="link-hint">The Digitakt II may end the trial if your browser pauses this tab.</p>}
      {trialBusy && <ProgressBar value={undoRequested ? undefined : progress} label={undoRequested ? 'Undo' : 'Starting trial'} busy />}
      {!trialBusy && (error || notice || trialRecovering) && <p className={error || trialRecovering || notice?.tone === 'error' ? 'file-error' : 'base-install-intro'} role="status">
        {error || (trialRecovering ? (undoRequested ? 'Undo' : 'Try') + ' result unknown. ' : '')}{!error && notice?.text}
      </p>}
      {running && <p className="link-hint">Running now: {list(running.filter(row => row.live).map(dt2ModuleId)) || 'No modules'}</p>}
      {lastConfirmed && <p className="link-hint">Last confirmed set: {list(lastConfirmed.filter(row => row.live).map(dt2ModuleId)) || 'No modules'}</p>}
      {trialOnly && lastConfirmed && lastConfirmed.some(row => !row.on && !row.live) &&
        <p className="link-hint">Switched off in that set: {list(lastConfirmed.filter(row => !row.on && !row.live).map(dt2ModuleId), 'conjunction', names)}</p>}
    </div> : step === 'review' ? <>
      {trialOnly && !prepareTrial && connected && <p className="file-error" role="alert">Check the installed set before trying a module.</p>}
      {!connected ? <p className="base-install-intro">Connect your {name} with the Modwerk base first.</p>
        : !changes ? !problem && <p className="base-install-intro">Reading what’s on it…</p>
        : !review?.needsSync && !problem ? <p className="base-install-intro">{installedOnly ? 'Your active modules are up to date.' : 'Your ' + name + ' already has exactly these modules.'}</p>
        : <>
          {putBack && <p className="base-install-intro">The base on your {name} changed, so it started without your modules. Sync them to put them back.</p>}
          {putBack && comesBackOn.length > 0 && <p className="base-install-intro">{list([...comesBackOn])} {comesBackOn.length === 1 ? 'was' : 'were'} switched off on your {name} and {comesBackOn.length === 1 ? 'comes' : 'come'} back on. To switch {comesBackOn.length === 1 ? 'it' : 'them'} off again, use <code className="menu-path">{machine.menu}</code> after the sync.</p>}
          {putBack && resting.length > 0 && <p className="base-install-intro">{list(resting)} {resting.length === 1 ? 'is' : 'are'} paused for now, so this sync leaves {resting.length === 1 ? 'it' : 'them'} out.</p>}
          {putBack && unlisted > 0 && <p className="base-install-intro">{unlisted === 1 ? 'One module isn’t' : unlisted + ' modules aren’t'} on the site. Install {unlisted === 1 ? 'it' : 'them'} again from your computer after the sync.</p>}
          <p className="load-summary">Adds {changes.add.length} · Removes {changes.remove.length}{updates.length > 0 && <> · Updates {updates.length}</>}{refreshes.length > 0 && <> · Refreshes {refreshes.length}</>}{routing && ' · Changes USB Audio routing'}</p>
          {refreshes.length > 0 && <p className="link-hint">We couldn’t verify individual versions on your Octatrack. Sync reinstalls the current versions of the modules marked “Refreshes”.</p>}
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
          {warnBefore && <SetCpuNotice ids={studio} off={off} onEdit={onEdit} />}
          {local.length > 0 && <div className="module-caution load-local" role="note"><Icon name="warn" size={18} /><div><strong>This sync removes {list(local, 'conjunction', names)}, installed from a computer.</strong><p>The site doesn’t list {local.length === 1 ? 'it' : 'them'} (your own build, or one from an open pull request), and a sync leaves only the site’s modules. Install {local.length === 1 ? 'it' : 'them'} again from that computer after the sync.</p></div></div>}
          {ot && leaving.length > 0 && !paused.length && <div className="module-caution load-in-use" role="note"><Icon name="warn" size={18} /><div><strong>Before you sync: a track can’t keep a module that leaves.</strong><p>If a track uses {list(leaving, 'disjunction', names)} as its effect or machine, pick another one on that track first (check the bank’s other Parts too).</p></div></div>}
          {!blocked && !warnBefore && <p className="base-install-intro">{!updates.length
            ? <>Your {name} saves these modules and loads them at startup. Your project isn’t changed.</>
            : ot ? <>Syncing stops playback on the Octatrack. Your project isn’t changed.</>
              : <>Leave your effects assigned. Updated modules keep their track and send settings.{installedOnly && updatesOnly && ' Nothing will be added or removed.'}</>}</p>}
          {reconnects && !warnBefore && <p className="link-hint" role="note">Your Octatrack reconnects on USB once during this sync, so your computer sees its new audio setup. A recording that is running stops; start it again afterwards.</p>}
          <ul className="load-changes">{([
            ['load', 'Base', audio !== undefined && !audioOn ? [USB_AUDIO_MODULE] : []], ['load', 'Adds', changes.add],
            ['update', 'Updates', updates], ['refresh', 'Refreshes', refreshes], ['load', 'Routing', routing ? [USB_AUDIO_MODULE] : []],
            ['leaving', 'Removes', changes.remove],
          ] as const).flatMap(([state, label, ids]) => ids.map(id => {
            const module = moduleName(id)
            return <li key={id} className={'load-change is-' + state}>
              {!ot ? <DigitaktArtwork id={id} /> : module ? <ModulePreview id={id} compact /> : <span className="compact-preview" />}
              <span className="load-change-name"><strong>{module ?? names[id] ?? id}</strong>
                {!module && label === 'Removes' && <small>Not on the site: installed from a computer.</small>}
                {label === 'Base' && audio && <small>{layoutName(audio)}: installed with the base, over USB.</small>}
                {label === 'Routing' && warnBefore && <small>Octatrack reconnects on USB.</small>}
                {label !== 'Removes' && label !== 'Base' && usbLagNote(id) && <small>{usbLagNote(id)}</small>}
              </span>
              <StateChip state={state}>{label}</StateChip>
              {trialAvailable && trialLink && prepareTrial && (label === 'Adds' || !trialOnly && label === 'Updates') && !blocked &&
                <button type="button" className="button button-quiet load-try" aria-label={'Try ' + (module ?? id)} onClick={() => void tryModule(id)}>Try</button>}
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
          <small>{item ? 'Syncing module' : 'Preparing modules…'}</small>
        </span>
        {item && <span className="load-position">{item.position} of {item.total}</span>}
      </div>
    </div> : step === 'done' ? <>
      {acknowledge && <div id="load-cpu-advice"><SetCpuNotice ids={acknowledge.ids} off={acknowledge.off} synced /></div>}
      <p className={'base-install-intro ' + (failed ? 'file-error' : acknowledge ? '' : 'success-note')} role={failed ? 'alert' : 'status'}>{error || notice?.text || (status === 'busy' ? LINK_BUSY + ' Nothing was sent.' : 'Done.')}</p>
      {ot && failed && !error && notice?.card && <p><CardSetButton set={set} onInstall={onInstallBase} /></p>}
      {failed && <SupportActions link={link as UnitLink & Partial<TrailLink>} what={'Sync to ' + name} error={error || notice?.text} />}
      {followNotice && <p className="link-hint" role="status">{followNotice}</p>}
    </>
    : <>
      {(step === 'loading' || step === 'saving') && <ProgressBar value={status === 'sending' && progress < 1 ? progress : undefined} label="Syncing" percent />}
      <p className="base-install-intro" role="status">{state.offerPairing ? 'Still waiting for USB Audio. Select your Octatrack again to continue this sync.'
        : state.reconnecting ? 'Your Octatrack is reconnecting on USB with its new audio setup…' : step === 'loading' ? (preparing ? 'Preparing your modules…' : progress < 1 ? 'Sending your modules to the ' + name + '…' : 'Starting them on the ' + name + '…')
        : 'Saving on your ' + name + '…'}</p>
    </>}
    <footer className="base-install-footer">
      {!trialModule && (transferring ? <p className="link-hint">Keep your Digitakt II connected.</p>
        : !trialOnly && machine.syncNote && step === 'review' && connected && review?.needsSync && !blocked
        ? <p className="link-hint">{machine.syncNote}</p> : null)}
      <div className={state.dt2Trial ? "base-install-actions load-trial-actions" : "base-install-actions"}>
        {trialModule ? state.dt2Trial ? <>
          <button type="button" className="button button-quiet" disabled={state.dt2TrialChecking} onClick={() => { setUndoRequested(true); void trialLink?.undoModuleTrial() }}>Undo</button>
        </> : trialBusy ? (!undoRequested && <button type="button" className="button button-quiet" onClick={cancel}>Cancel</button>)
          : trialRecovering ? <button type="button" className="button button-quiet" onClick={() => void link.retry()}>Reconnect</button>
          : <button type="button" className="button button-primary" onClick={backFromTrial}>{trialOnly ? 'Back to review' : 'Back to sync'}</button> : <>
        {ot && state.reconnecting && state.offerPairing && <button type="button" className="button button-primary" onClick={() => void link.connect()}>Select Octatrack</button>}
        {step === 'review' && <><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
          {trialOnly ? null : needsBase ? <button type="button" className="button button-primary" onClick={() => onInstallBase(problem instanceof BaseLayoutRequired ? problem.layout : undefined)}><Icon name="download" size={16} />{problem instanceof BaseLayoutRequired ? 'Install base with this layout' : 'Install latest base'}</button>
            : <button type="button" className="button button-primary" disabled={!connected || !review?.needsSync || !!problem || paused.length > 0 || !!tooMany || !prepareUpdate} onClick={() => void load()}><Icon name="download" size={16} />{installedOnly ? 'Update modules' : warnBefore && studio.includes(USB_AUDIO_MODULE) && studio.length > 1 ? 'Sync anyway' : 'Sync to ' + name}</button>}</>}
        {(transferring || (status === 'sending' && progress < 1)) &&
          <button type="button" className="button button-quiet" disabled={transferring && !preparing && status !== 'sending'} onClick={cancel}>Cancel</button>}
        {failed && onReport && <button type="button" className="button button-quiet" aria-haspopup="dialog" onClick={onReport}><Icon name="message" size={16} />Report a problem</button>}
        {step === 'done' && state.dt2Recovery === 'unconfirmed' && <button type="button" className="button button-quiet" onClick={() => void link.retry()}>Reconnect</button>}
        {failed && connected && state.dt2Recovery !== 'unsaved' && <button type="button" className="button button-quiet" onClick={reviewAgain}>Try again</button>}
        {step === 'done' && <button type="button" className="button button-primary" onClick={onClose}>{acknowledge ? 'I understand' : 'Done'}</button>}
        </>}
      </div>
    </footer>
  </dialog>
}
