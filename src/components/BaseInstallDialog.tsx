import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BaseDialogFrame, BaseIntro, ProgressBar, StagePlan, StageProgress, type BasePromise } from './BaseDialogFrame'
import { saveFirmware } from '../config/firmware-filename'
import { rememberBaseDownload } from '../config/base-download'
import { BASE_INSTALL_NEEDS, MODULE_SKIP_HINT, REPORT_PROBLEMS, USB_BROWSERS } from '../firmware-notices'
import { finishBaseInstall, pendingBaseInstall, reopenBaseGuideAfterReload, waitForBaseInstall } from '../config/octatrack-progress'
import { BaseTooBigError, explainLinkError, LINK_BUSY, type BaseUpdateStep, type OctatrackLink } from '../engine/elekloader/octatrack-link'
import { UploadDeviceError, UploadUnconfirmedError } from '../engine/elekloader/upload-session'
import { siteUpdated, unitForPrompt } from '../hooks/useBaseInstallPrompt'
import { baseLayout, isPublishedBase, layoutName, MEMBER_LAYOUT, runningLayout, type BaseLayout } from '../engine/elekloader/base-variants'
import { USB_AUDIO_PACKAGED } from '../config/usb-audio'
import { setLayout } from '../engine/elekloader/module-set'
import type { InventoryTarget, LastSeen } from '../config/inventory'
import { modulesBeforeUpdate, putModulesBack, type PutBackKit, type PutBackResult, type PutBackStep } from '../config/base-update-put-back'
import { MODULES } from '../catalog/modules'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { accountHref } from '../community/member-access'
import { LoginPromptDialog } from '../community/LoginPromptDialog'
import { RiskAcceptance, RiskCheckbox, RiskNotice } from './ConfigurationLayout'
import { Icon } from './Icon'
import { LinkHero } from './LinkHero'
import { SupportActions } from './SupportActions'
import { noteSupportBase } from '../community/support-prompt'
import type { BaseGuideStep, BaseInstallFailure } from '../community/octatrack-diagnostics-contract'
import { offerDiagnostics } from '../community/diagnostics-reask'

export interface BaseImage { buffer: ArrayBuffer; sha256: string; base: string }
/** Where a guide run got to, for whoever listens (`onStage`): each at most once per run of the guide. */
export type BaseGuideStage = 'opened' | 'file-downloaded' | 'first-connection' | 'usb-update-done' | 'failed'
/** Why a guide run failed, as far as this page can tell (`onStage('failed', …)`, at most once per run):
 * - `no-webusb`: this browser has no WebUSB, so the guide can prepare the file but never connect;
 * - `site-outdated`: Modwerk was deployed since the page opened, so it asks for a reload instead of building a base;
 * - `build-failed`: the browser could not build the base from the OS file (card download or USB update);
 * - `hosted-download-failed`: Modwerk's hosted base (docs/HOSTED_BASES.md) did not download or failed its checks;
 * - `link-lost`: the Octatrack stopped answering during a USB update (UploadUnconfirmedError);
 * - `update-refused`: the Octatrack refused a USB update (UploadDeviceError);
 * - `update-failed`: a USB update stopped for another reason (a restart that didn't come back, the wrong base after it);
 * - `wrong-base`: after the card install, the unit connected on a base that is neither the downloaded one nor its old one.
 * The anonymous install counts take exactly these (BASE_INSTALL_FAILURES in octatrack-diagnostics-contract.ts). */
export type BaseGuideFailure = Exclude<BaseInstallFailure, 'other'>
/** The update over USB in three stages and one restart (owner, 25 October 2026), told before it starts and tracked
 * while it runs: the unit starts the new base from RAM, which saves itself and keeps the old one as the fallback, on
 * two slots as well (octatrack-link.ts updateBase). */
const USB_STAGES = [
  ['Send', 'The new base goes over USB.'],
  ['Restart', 'The Octatrack starts the new base. Nothing is saved yet.'],
  ['Save', 'It saves the new base and keeps your current one as a fallback.'],
] as const
/** The whole update as one bar, each step's share by how long it takes on a unit: the two sends are the long parts, the
 * restart and the save take seconds and report no figure, so the bar waits there (its sheen keeps moving). */
const OVERALL: Record<BaseUpdateStep, [from: number, to: number]> = {
  staging: [0, .38], starting: [.38, .38], started: [.5, .5], writing: [.5, .84], saving: [.84, .84], reconnecting: [0, 0], restarting: [.95, .95], done: [1, 1],
}
/** How far the update is, never going back (a repeated write after a USB dropout keeps what was reached). */
function updateProgress(step: BaseUpdateStep, fraction = 0, reached = 0) {
  const [from, to] = OVERALL[step]
  return Math.max(reached, from + (to - from) * Math.min(1, Math.max(0, fraction)))
}
/** Said before the update and for as long as it runs (owner, 13 November 2026): after its restart the Octatrack loads the
 * project and looks ready while the base is not saved yet. */
const HANDS_OFF = 'No keys, no power switch, no cable until this window says Done. It restarts once and can look ready before the base is saved. Keep this page open.'
/** Shown while an update runs as two (updateOverUsb): the base on the unit first needs a newer one. */
const TWO_UPDATES = 'Your Octatrack’s base is too old to take this one directly, so this runs as two updates, one after the other. It restarts more than once.'
/** After the card install the unit still reports the base it had: OS UPGRADE most likely took another .bin on the card. */
const STILL_PREVIOUS_BASE = 'Your Octatrack still runs the base it had before, so OS UPGRADE probably installed another .bin from the card. Remove every other .bin from the card’s top level, keep the downloaded one, then run OS UPGRADE again.'
/** Even the step base does not fit the unit's base: only the card is left. */
const TOO_OLD_FOR_USB = 'The base on your Octatrack is too old to take this update over USB. Update from the card.'
/** Before an update that installs USB Audio off over a base that had it, or may have had it: what to do, then the detail. */
const AUDIO_OFF_LEAD = 'Load your module set after the base update to restore USB Audio.'
const AUDIO_OFF_REST = <>It will use the layout and Outbox assignments saved in your set. You can change them on the Octatrack under <code className="menu-path">PROJ &gt; MODWERK &gt; SETTINGS &gt; USB AUDIO</code>.</>
/** Said before anything else in a browser without WebUSB (Safari, Firefox, any phone): the card is its way, not a failure. */
const CARD_ROUTE = <><strong>Use the card to install the base and load modules.</strong> USB needs {USB_BROWSERS}.</>
/** Folded away below the update: what to do when it goes wrong. */
/** Putting the modules back after an update over USB (putModulesBack), while it runs. */
const PUT_BACK_STEPS: Record<PutBackStep, string> = {
  reading: 'Checking which of your modules the new base started with',
  sending: 'Putting your modules back on your Octatrack',
  saving: 'Saving your modules on your Octatrack',
}
const moduleNames = (ids: string[]) => new Intl.ListFormat('en').format(ids.map(id => MODULES.find(item => item.id === id)?.name ?? id))
const USB_RECOVERY = 'If the Octatrack doesn’t start after the update, switch it off and on: after two starts that fail, it goes back to your current base by itself. A save cut off by a power cut or the cable leaves your current base in place. As a last resort, Elektron’s startup menu installs the original OS: hold FUNC while switching on, choose MIDI UPGRADE and send the original OS 1.40C .syx through a MIDI interface.'
/** Which of the stages a step the link reports (updateBase) belongs to; 3 once done. */
function stageOf(step: BaseUpdateStep): number {
  if (step === 'done') return 3
  return step === 'staging' ? 0 : step === 'starting' ? 1 : 2
}
/** What is happening, as the link reports it. */
const USB_STEPS: Record<BaseUpdateStep, string> = {
  staging: 'Sending the new base to your Octatrack',
  starting: 'The Octatrack restarts on the new base. Nothing is saved yet',
  started: 'The new base runs. Nothing is saved yet',
  writing: 'Sending the base once more, so it can save itself. Nothing is saved yet',
  saving: 'The Octatrack is saving the new base. Keep the power on',
  reconnecting: 'USB dropped out. Keep the Octatrack switched on: it finishes saving by itself. Reconnecting',
  restarting: 'Saved and checked. The Octatrack restarts on the new base',
  done: 'Done. The new base is saved, and you can use your Octatrack again.',
}
/** In place of HANDS_OFF once a restart is not back after POWER_CYCLE_MS: it may have lost USB, which only a power cycle
 * brings back. Safe at both restarts: before the save nothing is written, after it the saved base is checked. */
const NOT_BACK: Partial<Record<BaseUpdateStep, string>> = {
  starting: 'It hasn’t come back from its restart. Nothing is saved yet, so it starts your current base, and the update carries on from there.',
  restarting: 'It hasn’t come back from its restart. The new base is saved and checked, so it starts on the new base.',
}
// What the guide promises: only what the base does today. Cross-compatibility,
// automatic stress tests and bug reports are still to be built (docs/OCTATRACK_ELEKLOADER_MIGRATION.md).
const ALSO_NEW: BasePromise[] = [
  ['swap', 'Modules over USB', ': from this page, without the card or a restart'],
  ['wave', 'Better DSP memory use', ': effects load as needed and share their code'],
  ['check', 'Kept after a restart', ': your modules load again when it starts'],
  ['shield', 'A self-test on the Octatrack', ' for the modules it runs'],
  ['search', 'Missing modules named', ' when a project needs one'],
  ['sliders', 'Stock effects stay', ': none of them get replaced'],
]
/** Without WebUSB the card-route note names the browsers: the first promise and the needs line don't repeat them. */
const ALSO_NEW_CARD: BasePromise[] = [['swap', 'Modules over USB', ': in Chrome or Edge, without the card or a restart'], ...ALSO_NEW.slice(1)]
const NEEDS_CARD = BASE_INSTALL_NEEDS.replace(`, ${USB_BROWSERS}`, '')
/** The card steps after the download, kept for this tab so a reload comes back to the step it left (pendingBaseInstall
 * keeps the downloaded base the same way). */
const STAGE_KEY = 'modwerk.octatrack.base-guide-stage'
type CardStage = 'download' | 'copy' | 'install' | 'connect'
function resumedStage(): CardStage {
  try { const saved = sessionStorage.getItem(STAGE_KEY); return saved === 'copy' || saved === 'install' ? saved : 'connect' } catch { return 'connect' }
}
function keepStage(stage: CardStage | null) {
  try { if (stage && stage !== 'download') sessionStorage.setItem(STAGE_KEY, stage); else sessionStorage.removeItem(STAGE_KEY) } catch { /* the guide resumes at Connect */ }
}

/**
 * The one place to install the Modwerk base, as a guide: a first view (`launch`, for the standalone install preview), then the card stages Download, Copy, Install and Connect for a first install, or one update over USB for a
 * unit on an older base. The card is the only way onto the original OS; every later update goes over USB, with the card
 * as the fallback. The Connect stage completes by itself when the unit comes back with the downloaded base, and the
 * guide resumes there (or at the card step it left) after a reload. `buildBase` is the builder's seam, absent until the
 * browser can build the base. `account` leads a visitor or an unverified member to their account first, without
 * holding up the install. `gate` is the firmware build gate (MemberGate.tsx useBuildGate) for whoever has not passed
 * it: Download base .bin and Update over USB then open the card build's sign-in prompt first, which a guest may skip.
 */
export function BaseInstallDialog({ link, launch = false, layout, set, firmwareReady, hostedBase, firmwareError, onChooseFirmware, buildBase: ownBuild, returnSetId, account, gate, onAccount, diagnosticsStep, onStage, onStep, onClose, onReady, modules, onPutBack }: {
  link: OctatrackLink
  /** The link's inventory and sync (moduleSetKit): after an update over USB, the modules the unit ran before go back on. */
  modules?: PutBackKit
  /** Those that did not go back, to sync again through Sync to Octatrack (App's put-back). */
  onPutBack?: (before: LastSeen) => void
  launch?: boolean
  firmwareReady: boolean
  /** Present while the base comes from Modwerk's hosted image (docs/HOSTED_BASES.md), not the musician's own OS file. */
  hostedBase?: (layout?: BaseLayout, step?: boolean) => Promise<BaseImage>
  /** Why the chosen OS file was refused (not the original 1.40C). */
  firmwareError?: string
  onChooseFirmware: (file: File) => void
  /** Another USB Audio layout for the base the unit runs (base-variants.ts): the dialog switches the base to it. */
  layout?: BaseLayout
  /** The module set the base is installed or updated for: with the USB Audio module, its layout is installed (setLayout),
   * in one install or update; without it, USB Audio is off (MEMBER_LAYOUT). */
  set?: InventoryTarget
  /** `step`: the step base instead (base-step.ts), for a unit whose base can't take the current one in one update. */
  buildBase?: (layout?: BaseLayout, step?: boolean) => Promise<BaseImage>
  /** Return to this set after the exact downloaded base is confirmed, including after a page reload. */
  returnSetId?: string
  /** Not a verified member yet: the first view leads to signing in (`visitor`) or to the account (`unverified`). */
  account?: 'visitor' | 'unverified'
  /** Present until the build gate is passed: `next` is where signing in returns to, `skip` lets a guest pass it. */
  gate?: { next: string; skip: () => void }
  /** A link to the account was followed (the first view's, the sign-in prompt's): whoever shows the guide sets it aside
   * and brings it back afterwards. */
  onAccount?: () => void
  /** Shown as its own last step once the unit first connects on the downloaded base; skipped entirely when absent. While
   * it asks (DiagnosticsGuideStep's two buttons) Continue is hidden, so the question is answered either way first
   * (diagnostics.css); Close still leaves without an answer. */
  diagnosticsStep?: ReactNode
  /** Told where this run of the guide got to, each stage at most once per run (see BaseGuideStage, BaseGuideFailure). */
  onStage?: (stage: BaseGuideStage, detail?: BaseGuideFailure) => void
  /** Told each step a run of the guide reaches between opening and a first connection, at most once per run (BaseGuideStep). */
  onStep?: (step: BaseGuideStep) => void
  /** `done` is false when the browser closed it early (Escape before the page was clicked), which must not count as seen. */
  onClose: (done: boolean) => void
  onReady: () => void
}) {
  const hosted = !!hostedBase, buildBase = hostedBase ?? ownBuild
  const fileRef = useRef<HTMLInputElement>(null), finished = useRef(false), reported = useRef(new Set<BaseGuideStage>()), stepsSeen = useRef(new Set<BaseGuideStep>())
  const state = useOctatrackLink(link), noUsb = state.status === 'unsupported'
  const [accepted, setAccepted] = useState(false), [signIn, setSignIn] = useState(false)
  // A failed update keeps the stage it stopped in (`at`), so the window shows where, and whether anything was saved.
  const [usb, setUsb] = useState<{ step: BaseUpdateStep; overall: number; pass?: 1 | 2; slow?: boolean } | { error: string; at: number; stepped?: boolean } | null>(null)
  const [card, setCard] = useState(false), [outdated, setOutdated] = useState(false)
  const [pending, setPending] = useState(pendingBaseInstall)
  const [download, setDownload] = useState<'idle' | 'building' | 'done' | 'failed'>(pending ? 'done' : 'idle'), [failure, setFailure] = useState('')
  const [chosenView, setView] = useState<'intro' | 'steps'>(launch && !pending ? 'intro' : 'steps')
  const [stage, setStage] = useState<CardStage>(() => pending ? resumedStage() : 'download')
  const stages = ['download', 'copy', 'install', 'connect'] as const
  const stageIndex = stages.indexOf(stage)
  const found = !!pending && state.status === 'ready' && !!state.identity?.canSubmit && state.identity.base === pending.expectedBase
  // The unit came back on the downloaded base: the end of the guide, kept even if it disconnects again. With a
  // diagnostics step the guide shows it as its last view; without one it finishes at once.
  const [arrived, setArrived] = useState(false)
  if (found && !arrived) setArrived(true)
  const view = arrived && diagnosticsStep ? 'done' : chosenView
  const updating = !!usb && 'step' in usb && usb.step !== 'done'
  // After the update over USB: the modules it ran before, then where putting them back is, then how it ended.
  const [putBack, setPutBack] = useState<{ before: LastSeen; step: PutBackStep } & Partial<PutBackResult>>()
  const putting = !!putBack && !putBack.missing
  const canClose = !updating && !putting
  // A unit already on an older Modwerk base is updated, not installed (the hub and the update prompt send it here).
  // The current base in another USB Audio layout: the same update over USB, to the variant the module set needs.
  // Both are read from the unit until an update over USB starts, then kept: mid-update the unit runs the new base,
  // which would turn the dialog into the first install's.
  const live = { older: !pending && unitForPrompt(state) === 'older', switching: !pending && !USB_AUDIO_PACKAGED && layout !== undefined && isPublishedBase(state.identity?.base) && baseLayout(state.identity?.base) !== layout, from: state.identity?.base }
  const [began, setBegan] = useState(live)
  const { older, switching, from } = usb ? began : live, running = baseLayout(from), usbStages = USB_STAGES
  // What gets built: the layout asked for, else the set's own (an update keeps what the set asks for, in one go), else
  // USB Audio off. An update to off from a base that had USB Audio, or one the site can't tell, says so before it runs.
  const installLayout = USB_AUDIO_PACKAGED ? undefined : layout ?? (set ? setLayout(set) : undefined)
  const turnsAudioOff = older && (installLayout ?? MEMBER_LAYOUT) === 'off' && runningLayout(from) !== 'off'
  // Over USB from any older base (every base RAM-boots the new one, which writes itself: flash.c); the card stays for
  // the first install and as the fallback after an error.
  const overUsb = stage === 'download' && !card && (usb !== null || older || switching)
  const cardGuide = view === 'steps' && !overUsb && !outdated
  const cardDownload = cardGuide && stage === 'download'
  // The unit is the authority: a guide that opened by itself closes once the unit says it already runs the current base.
  const alreadyCurrent = launch && !pending && !usb && !older && !switching && view !== 'done' && unitForPrompt(state) === 'current'
  // A wrong base after the card install: neither the downloaded one nor the one it ran before.
  const wrongBase = !!pending && stage === 'connect' && state.status === 'ready' && !!state.identity && state.identity.base !== pending.expectedBase && state.identity.base !== pending.previousBase
  // Still the base it ran before: OS UPGRADE most likely took an older .bin left on the card (issue 1624).
  const stillPrevious = !!pending?.previousBase && stage === 'connect' && state.status === 'ready' && state.identity?.base === pending.previousBase
  function report(reached: BaseGuideStage, detail?: BaseGuideFailure) {
    if (reported.current.has(reached)) return
    reported.current.add(reached); onStage?.(reached, detail)
    if (reached === 'first-connection' || reached === 'usb-update-done') noteSupportBase()
  }
  function step(reached: BaseGuideStep) {
    if (stepsSeen.current.has(reached)) return
    stepsSeen.current.add(reached); onStep?.(reached)
  }
  useEffect(() => { report('opened') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Where this run got to, so the counts show where people stop before a first connection.
  useEffect(() => {
    if (view !== 'steps' || outdated) return
    step(overUsb ? 'usb-update-shown' : stage === 'download' ? 'card-download' : stage === 'connect' && noUsb ? 'card-load-from-card' : `card-${stage}`)
  }, [view, outdated, overUsb, stage, noUsb]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (firmwareReady && view === 'steps') step(hosted ? 'hosted-base-ready' : 'os-file-ready') }, [firmwareReady, hosted, view]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (firmwareError) step('os-file-refused') }, [firmwareError]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (accepted) step('risk-accepted') }, [accepted]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (signIn) step('sign-in-asked') }, [signIn]) // eslint-disable-line react-hooks/exhaustive-deps
  // The guide opens in such a browser only after someone chooses to install, so this counts as an attempt.
  useEffect(() => { if (state.status === 'unsupported') { report('failed', 'no-webusb'); link.noWebUsb() } }, [state.status]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (outdated) report('failed', 'site-outdated') }, [outdated]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wrongBase) report('failed', 'wrong-base') }, [wrongBase]) // eslint-disable-line react-hooks/exhaustive-deps
  // A page from before a deploy knows an older base: it would call the current one older, or send its own.
  useEffect(() => { if (older || switching) void siteUpdated().then(updated => { if (updated) setOutdated(true) }) }, [older, switching])
  useEffect(() => { if (pending && view === 'steps') keepStage(stage) }, [pending, stage, view])
  useEffect(() => {
    if (!arrived || finished.current) return
    finished.current = true; finishBaseInstall(); keepStage(null); report('first-connection')
    if (!diagnosticsStep) onReady()
  }, [arrived, onReady]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!alreadyCurrent || finished.current) return
    finished.current = true; onClose(true)
  }, [alreadyCurrent, onClose])
  function finish() { finished.current = true; onClose(true) }
  /** Leaving for the account is not an answer to the guide: nothing is reported as closed. */
  function leave() { finished.current = true; onAccount?.() }
  /** The build gate, as the card build has it: whoever has not passed it meets the sign-in prompt instead of `run`. */
  const gated = (run: () => void) => () => { if (gate) setSignIn(true); else run() }
  async function updateOverUsb() {
    if (await siteUpdated()) return setOutdated(true)
    setBegan(live); setUsb({ step: 'staging', overall: 0 }); setPutBack(undefined); step('usb-update-started')
    let at = 0, stepped = false, image: BaseImage
    // Read before anything is sent: a base update can leave the unit without some or all of its modules.
    const before = modules ? await modulesBeforeUpdate(live.from, modules.readInventory) : undefined
    try { image = await buildBase!(installLayout) }
    catch (error) {
      console.error(error); report('failed', hosted ? 'hosted-download-failed' : 'build-failed')
      return setUsb({ error: error instanceof Error ? error.message : 'The base could not be built.', at })
    }
    // One update, or two when the unit's base stages less than this base needs: the step base first, which every
    // base takes, then this one (BaseTooBigError is raised before anything is sent). Each of the two is half the bar.
    const run = (target: BaseImage, pass?: 1 | 2) => {
      let reached = 0
      return link.updateBase(new Uint8Array(target.buffer), target.base, (step, fraction, slow) => {
        if (pass === 1 && step === 'done') return // the second update follows: not done yet
        at = stageOf(step); reached = updateProgress(step, fraction, reached)
        setUsb({ step, overall: pass ? (pass - 1 + reached) / 2 : reached, ...(pass ? { pass } : {}), ...(slow ? { slow } : {}) })
      }, undefined, pass === 2)
    }
    try {
      try { await run(image) }
      catch (error) {
        if (!(error instanceof BaseTooBigError)) throw error
        const first = await buildBase!(installLayout, true)
        await run(first, 1); stepped = true; await run(image, 2)
      }
      setUsb({ step: 'done', overall: 1 }) // the user closes it with Continue, so the end of the update is seen
      report('usb-update-done')
    } catch (error) {
      console.error(error)
      report('failed', error instanceof UploadUnconfirmedError ? 'link-lost' : error instanceof UploadDeviceError ? 'update-refused' : 'update-failed')
      offerDiagnostics('base-update-failed') // DiagnosticsInvitationGate may ask about it once this window is closed
      // A transport error's own text is for developers ("hello was not confirmed; …"): say it in the link's words.
      const transport = error instanceof UploadUnconfirmedError || error instanceof UploadDeviceError
      setUsb({ error: error instanceof BaseTooBigError ? TOO_OLD_FOR_USB : transport ? explainLinkError(error) : error instanceof Error ? error.message : 'The update did not finish.', at, stepped })
      return
    }
    if (!before || !modules) return
    setPutBack({ before, step: 'reading' })
    const result = await putModulesBack(link, modules, before, 'After the base update', step => setPutBack({ before, step }))
    setPutBack(last => last && { ...last, ...result })
  }
  async function downloadBase() {
    if (await siteUpdated()) return setOutdated(true)
    setDownload('building')
    try {
      const image = await buildBase!(installLayout); saveFirmware(image.buffer, 'base', image.base); rememberBaseDownload(image.base)
      const previousBase = link.getState().identity?.base
      waitForBaseInstall(image.sha256, image.base, previousBase, returnSetId)
      setPending({ sha256: image.sha256, expectedBase: image.base, previousBase, returnSetId }); setDownload('done'); setStage('copy')
      report('file-downloaded')
    }
    catch (error) { console.error(error); report('failed', hosted ? 'hosted-download-failed' : 'build-failed'); setFailure(error instanceof Error ? error.message : ''); setDownload('failed') }
  }
  const skipHint = MODULE_SKIP_HINT ? ' ' + MODULE_SKIP_HINT : ''

  // Closing the page mid-update leaves a save that failed its check unrepeated, and the user unaware of it: `busy`.
  return <><BaseDialogFrame intro={view === 'intro'} className={cardGuide ? 'is-card-guide' : undefined} canClose={canClose} busy={updating || putting} focus={view + stage} finishedRef={finished} onClose={onClose} footer={footer()}>
    {view === 'intro' ? <><BaseIntro hero={<LinkHero label="USB" />} title="Install the Modwerk base" promises={noUsb ? ALSO_NEW_CARD : ALSO_NEW} beta={false}
      intro={<>The original OS has no USB link for Modwerk, so this first install goes through the card. Later base updates go over USB.</>}
      needs={noUsb ? NEEDS_CARD : BASE_INSTALL_NEEDS}
      route={noUsb ? CARD_ROUTE : undefined} />
      {account === 'visitor' ? <p className="base-install-note base-install-account">{gate ? 'Before the download you’re asked to sign in or create a free account; you can skip that. An account lets you' : 'Signing in is optional: it lets you'} report problems and have the site remember that your Octatrack has the base. Your module sets stay in this browser. <a className="text-button" href={accountHref('login', 'octatrack')} onClick={leave}>Sign in</a> · <a className="text-button" href={accountHref('register', 'octatrack')} onClick={leave}>Create account</a></p>
        : account === 'unverified' ? <p className="base-install-note base-install-account">{gate ? 'Before the download you’re asked to sign in with a verified account; you can skip that. Verifying your email lets you' : 'Verifying your email is optional: it lets you'} report problems and have the site remember that your Octatrack has the base. <a className="text-button" href="#account" onClick={leave}>Open account</a></p> : null}
      {!['unsupported', 'ready', 'stock'].includes(state.status) && <p className="link-hint">Already installed the base? Connect your Octatrack, and this guide closes by itself.</p>}
    </> : view === 'done' ? <>
      <header className="base-install-header"><h2 id="base-install-title" tabIndex={-1}>The Modwerk base is installed</h2></header>
      <p id="base-install-intro" className="base-install-intro base-install-done"><Icon name="check" size={16}/><span>From now on, modules and base updates go over USB from Your Octatrack.</span></p>
      <section className="base-install-stage">{diagnosticsStep}</section>
    </> : <>
    <header className="base-install-header"><h2 id="base-install-title" tabIndex={-1}>{switching ? 'Change USB Audio' : <>{older ? 'Update' : 'Install'} the Modwerk base</>}</h2></header>
    {/* Said once: not again on the card steps after the first, nor where the card-route note says it, nor while an
        update runs or says Done (its hands-off box says how long and that it restarts). */}
    {!(usb && 'step' in usb) && !(cardGuide && (stage !== 'download' || noUsb)) && <p id="base-install-intro" className="base-install-intro">{outdated ? 'Modwerk was updated since you opened this page. Reload it to check your Octatrack again.' : switching && running && layout ? <>Your Octatrack is set to {layoutName(running)}. USB Audio is part of the base, so switching to {layoutName(layout)} updates the base over USB. Your modules are synced again afterwards. After the Octatrack restarts, your computer sees the new audio channels. On Windows, open Sound settings → Recording → Octatrack → Properties → Advanced and pick the new channel count: Windows keeps the old one until you do.</> : older ? (overUsb ? <>A new Modwerk base is out. Updating takes a minute or two over USB{installLayout ? <>, with {layoutName(installLayout)}</> : ''}. Your Octatrack restarts once.</> : <>A new Modwerk base is out. Your Octatrack has an older one{from && <> (<code>{from.slice(0, 8)}</code>)</>}. Update it from the card, the same way as the first time.</>) : 'Install once from the CompactFlash card. Later base updates go over USB.'}</p>}
    {noUsb && cardDownload && <p className="base-install-route" role="note"><Icon name="help" size={16}/><span>{CARD_ROUTE}</span></p>}
    {cardGuide && <StageProgress labels={['Download', 'Copy', 'Install', noUsb ? 'Load modules' : 'Connect']} at={stageIndex} />}
    {!outdated && <section className={'base-install-stage' + (cardDownload ? ' base-install-download' : '')} aria-labelledby="base-stage-title">
    {overUsb && (() => {
      // One row of the three stages, the same before, during and after, so the window never changes its layout: what
      // will happen, then where it is, then where it stopped.
      const step = usb && 'step' in usb ? usb : undefined, failed = usb && 'error' in usb ? usb : undefined
      const at = step ? stageOf(step.step) : failed ? failed.at : -1
      const save = usbStages.findIndex(([title]) => title === 'Save')
      // Not back from a restart: the box asks for a power cycle, and the status line waits instead of saying it restarts.
      const notBack = step?.slow ? NOT_BACK[step.step] : undefined
      return <>
        {/* The window's title says what this is: the stage's own heading is for screen readers and focus only. */}
        <h3 id="base-stage-title" className="sr-only" data-stage-title tabIndex={-1}>{updating ? 'Updating your Octatrack' : step ? 'Update complete' : 'Update over USB'}</h3>
        <StagePlan compact stages={usbStages} progressLabel="Update stages" run={usb ? { at, done: step?.step === 'done', failed: !!failed } : undefined} />
        {updating && <div className="base-update-hands-off" role="alert"><Icon name="warn" size={22}/><div>{notBack ? <><strong>Switch your Octatrack off and on</strong><p>{notBack}</p></> : <><strong>Hands off your Octatrack</strong><p>{HANDS_OFF}</p></>}</div></div>}
        {step?.pass && updating && <p className="subtle" role="status">Update {step.pass} of 2. {TWO_UPDATES}</p>}
        {step && <div className="base-update-overall"><ProgressBar value={step.overall} label="Update progress" busy={updating} percent /></div>}
        {/* Mounted before the update starts so screen readers hear its first step; the bar carries the percentage. */}
        <p className={!step ? undefined : 'base-update-step' + (step.step === 'done' ? ' is-done' : '')} role="status">{step && <>{updating ? <span className="status-dot is-updating" /> : <Icon name="check" size={16}/>}<span>{notBack ? 'Waiting for your Octatrack to start' : USB_STEPS[step.step]}{step.step === 'done' ? '' : '…'}</span></>}</p>
        {putBack && (putting ? <p className="base-update-step" role="status"><span className="status-dot is-updating" /><span>{PUT_BACK_STEPS[putBack.step]}…</span></p>
          : putBack.missing?.length ? <div className="file-error base-update-error" role="alert">
            <strong>{moduleNames(putBack.missing)} {putBack.missing.length === 1 ? 'is' : 'are'} not back on your Octatrack yet.</strong>
            <p>{putBack.error} The base update is done, and nothing is lost: sync again to put {putBack.missing.length === 1 ? 'it' : 'them'} back.</p>
          </div>
          : <p className="base-update-step is-done" role="status"><Icon name="check" size={16}/><span>{putBack.step === 'saving' ? 'Your modules are back on your Octatrack.' : 'Your modules are all still on your Octatrack.'}</span></p>)}
        {failed && <div className="file-error base-update-error" role="alert">
          <strong>The update stopped.</strong>
          <p>{failed.error}{failed.stepped ? ' The first of the two updates is saved. Start the update again for the second.' : failed.at < save ? ' Nothing was saved: your Octatrack keeps its current base.' : ''}</p>
          {state.status !== 'ready' && <p>Connect the Octatrack again to try again.</p>}
          <SupportActions link={link} what={switching ? 'Change USB Audio' : 'Base update over USB'} error={failed.error} />
        </div>}
        {!usb && <>
          {/* Three short lines to read, not a paragraph (owner, 13 November 2026). */}
          <ul className="base-update-checklist" aria-label="Before you start">
            <li className={firmwareReady ? 'is-ready' : undefined}><Icon name={firmwareReady ? 'check' : 'file'} size={16}/><span>{hosted ? <>Modwerk’s prebuilt base is ready. No OS file needed. <button type="button" className="text-button" onClick={() => fileRef.current?.click()}>Use my own OS 1.40C file</button></> : firmwareReady ? 'Your OS 1.40C file is ready.' : <>Choose your original OS 1.40C file. <a className="text-button" href="#faq/base-firmware" target="_blank" rel="noreferrer">Where do I get it?</a></>}</span></li>
            <li><Icon name="warn" size={16}/><span><strong>Save your project and stop playback first.</strong></span></li>
            <li><Icon name="warn" size={16}/><span><strong>Then hands off</strong> until this window says Done: no keys, no power switch, no cable.</span></li>
            {turnsAudioOff && <li><Icon name="warn" size={16}/><span><strong>{AUDIO_OFF_LEAD}</strong> <span className="base-update-aside">{AUDIO_OFF_REST}</span></span></li>}
          </ul>
          {firmwareReady && <RiskAcceptance checked={accepted} onChange={setAccepted}/>}
          <details className="base-install-recovery"><summary>If something goes wrong</summary><p>{USB_RECOVERY}{skipHint} Keep the original OS 1.40C .bin and .syx on your computer. <a href="#faq/recover" target="_blank" rel="noreferrer">Recovery in the FAQ</a></p></details>
        </>}
        <input ref={fileRef} type="file" accept=".bin" hidden aria-label="Choose your original OS 1.40C file" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onChooseFirmware(file) }}/>
        {firmwareError && <p className="file-error" role="alert">{firmwareError}</p>}
      </>
    })()}
    {cardDownload && <>
      <h3 id="base-stage-title" data-stage-title tabIndex={-1}>Download the base</h3>
      <p>{hosted ? 'Modwerk downloads its prebuilt base for you. No OS file needed.' : 'Modwerk builds the base in your browser; your OS file never leaves this device.'}</p>
      <div className="base-download-file">
        <span className="base-download-file-icon"><Icon name="file" size={20}/></span>
        <div>
          <strong>{hosted ? 'Modwerk base' : 'Original OS 1.40C'}</strong>
          {hosted && <button type="button" className="text-button" onClick={() => fileRef.current?.click()}>Use my own OS 1.40C file</button>}
          {!firmwareReady && <a className="text-button" href="#faq/base-firmware" target="_blank" rel="noreferrer">Where do I get it?</a>}
        </div>
        <span className="base-download-file-status" role="status">{firmwareReady && <><Icon name="check" size={16}/>Verified</>}</span>
      </div>
      <input ref={fileRef} type="file" accept=".bin" hidden aria-label="Choose your original OS 1.40C file" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onChooseFirmware(file) }}/>
      {firmwareError && <p className="file-error" role="alert">{firmwareError}</p>}
      {/* One warning: the risks the checkbox under it accepts, then the way back. */}
      <div className="base-download-recovery" role="note" aria-labelledby="base-recovery-title">
        <Icon name="warn" size={18}/>
        <div>
          <RiskNotice id="base-recovery-title">
            <p>If the Octatrack’s USB stops working, you’ll need a CompactFlash card reader to restore from the card, or a MIDI interface to send the original .syx through the startup menu.</p>
            <p>Keep the original .bin and .syx files. <a href="#faq/recover" target="_blank" rel="noreferrer">Recovery in the FAQ</a></p>
          </RiskNotice>
        </div>
      </div>
      {firmwareReady && <div className="risk-acceptance"><RiskCheckbox checked={accepted} onChange={setAccepted}/></div>}
      {download === 'failed' && <p className="file-error" role="alert">The base could not be built. {failure || 'Check your OS file and try again.'}</p>}
      {/* A to-do for after the update, so after what this step needs. */}
      {turnsAudioOff && <p className="base-install-note" role="note"><strong>{AUDIO_OFF_LEAD}</strong> <span className="base-update-aside">{AUDIO_OFF_REST}</span></p>}
    </>}
    {stage === 'copy' && <>
      <h3 id="base-stage-title" data-stage-title tabIndex={-1}>Copy the file to your card</h3>
      <p>The base .bin is in your browser’s downloads.</p>
      <ol className="base-instructions">
        <li>Connect the USB cable to your computer.</li>
        <li>Open <code className="menu-path">PROJECT → SYSTEM → USB DISK MODE</code> and press <kbd>YES</kbd>.</li>
        <li>Copy the .bin to the card’s top level, and remove every other .bin there.</li>
        <li>Eject the drive on your computer, then exit <strong>USB DISK MODE</strong> on the Octatrack.</li>
      </ol>
      <details className="base-install-recovery"><summary>Details</summary><p>No cable at hand? Take the card out and put it in a card reader, then put it back in. Keep the .bin outside any folder: OS UPGRADE may install another .bin it finds there instead.</p></details>
    </>}
    {stage === 'install' && <>
      <h3 id="base-stage-title" data-stage-title tabIndex={-1}>Install it on your Octatrack</h3>
      <ol className="base-instructions">
        <li>Open <code className="menu-path">PROJECT → SYSTEM → OS UPGRADE</code>, press <kbd>YES</kbd> and confirm.</li>
        <li>Keep the power on and the USB cable in until startup finishes.</li>
        <li>Switch it off and on only if the Octatrack asks you to.</li>
      </ol>
      <details className="base-install-recovery"><summary>If the Octatrack doesn’t start or connect</summary><p>The original OS can be installed again: from the card with a CompactFlash card reader, or as the .syx through a MIDI interface and the startup menu. Follow <a href="#faq/recover" target="_blank" rel="noreferrer">recovery in the FAQ</a>. {REPORT_PROBLEMS}</p></details>
    </>}
    {stage === 'connect' && <>
      <h3 id="base-stage-title" data-stage-title tabIndex={-1}>{state.status === 'unsupported' ? 'Now load your modules from the card' : 'Waiting for your Octatrack'}</h3>
      {state.status === 'unsupported' ? <><p>Your modules go onto the Octatrack as one file on the card.</p>
        <ol className="base-instructions"><li>Add modules to your module set from the library.</li><li>In <strong>Setup</strong>, under <strong>Load from the card</strong>, download the module file.</li><li>Copy it to the card’s top folder, then switch the Octatrack off and on.</li></ol>
        <details className="base-install-recovery"><summary>Sync over USB instead</summary><p>This browser can’t connect to USB devices, so it can’t check the install or sync over the cable. To sync over USB, without the card and without a restart, open Modwerk in {USB_BROWSERS}.</p></details></> : <>
        <p>Press <strong>Connect Octatrack</strong> and choose your Octatrack in the browser’s list.</p>
        <p className="base-install-note" role="status">{found ? 'The downloaded base is confirmed. Opening your module set…' : state.status === 'connecting' ? 'Connecting to your Octatrack…' : state.status === 'busy' ? LINK_BUSY : stillPrevious ? STILL_PREVIOUS_BASE : state.status === 'stock' || state.status === 'ready' ? 'The downloaded base hasn’t been confirmed yet. Finish the installation, then connect again.' : 'Once the installed base is recognised, your module set opens automatically.'}</p>
        {state.notice && <p className="file-error" role="status">{state.notice.text}</p>}
        {state.notice?.tone === 'error' && <SupportActions link={link} what="Connecting after the base install" error={state.notice.text} />}
        {!found && <details className="base-install-recovery"><summary>Your Octatrack isn’t in the list?</summary><p>If it is still in <b>USB DISK MODE</b>, leave it first, and wait until the Octatrack shows its normal screen. Use the Octatrack’s USB port and a cable that carries data. On Linux, Chrome needs a permission rule first: Your Octatrack → Setup → Can’t connect has it. If the list shows your Octatrack but it stays in use, close Modwerk in other tabs and browsers.</p></details>}
      </>}
    </>}
    </section>}
    </>}
  </BaseDialogFrame>
  {/* The card build's own prompt, above the guide. Signing in sets the guide aside (onAccount); Skip for now passes the gate, and the button then does its work. */}
  {signIn && gate && <LoginPromptDialog next={gate.next} onClose={() => setSignIn(false)} onSkip={() => { gate.skip(); setSignIn(false) }} onAccount={leave} />}
  </>

  function footer() {
    return <>
      {view === 'intro' ? <><p className="link-hint">You’ll find this guide again in Your Octatrack → Setup.</p><div className="base-install-actions"><button type="button" className="button button-quiet" disabled={!canClose} onClick={finish}>Later</button><button type="button" className="button button-primary" onClick={() => setView('steps')}>Show me how<Icon name="arrow" size={16}/></button></div></>
      : view === 'done' ? <button type="button" className="button button-primary" onClick={() => onReady()}>Continue<Icon name="arrow" size={16}/></button>
      : outdated ? <>
        <button type="button" className="button button-quiet" disabled={!canClose} onClick={finish}>Close</button>
        <button type="button" className="button button-primary" onClick={() => { reopenBaseGuideAfterReload({ layout, returnSetId }); location.reload() }}>Reload page</button>
      </> : <>
        <button type="button" className="button button-quiet" disabled={stageIndex === 0 && !canClose || download === 'building'} onClick={() => stageIndex ? setStage(stages[stageIndex - 1]) : finish()}>{stageIndex ? 'Back' : 'Close'}</button>
        {overUsb && usb && 'error' in usb && <button type="button" className="button button-quiet" onClick={() => { setUsb(null); setCard(true) }}>Update from the card</button>}
        {overUsb && usb && 'step' in usb && usb.step === 'done' ? <>
          {!!putBack?.missing?.length && onPutBack && <button type="button" className="button button-primary" onClick={() => { finished.current = true; onPutBack(putBack.before) }}><Icon name="download" size={16}/>Sync again</button>}
          <button type="button" className={'button ' + (putBack?.missing?.length && onPutBack ? 'button-quiet' : 'button-primary')} disabled={putting} onClick={() => { finished.current = true; onReady() }}>Continue<Icon name="arrow" size={16}/></button>
        </>
        : overUsb && (firmwareReady ? <button type="button" className="button button-primary" disabled={!buildBase || !accepted || updating || state.status !== 'ready'} aria-haspopup={gate ? 'dialog' : undefined} onClick={gated(() => void updateOverUsb())}>{updating ? 'Updating…' : usb && 'error' in usb ? 'Try again' : 'Update over USB'}{!updating && <Icon name="arrow" size={16}/>}</button> : <button type="button" className="button button-primary" onClick={() => fileRef.current?.click()}><Icon name="file" size={16}/>Choose OS 1.40C file</button>)}
        {stage === 'download' && !overUsb && (firmwareReady ? <button type="button" className="button button-primary" disabled={!buildBase || !accepted || download === 'building'} aria-haspopup={gate ? 'dialog' : undefined} onClick={gated(() => void downloadBase())}><Icon name="download" size={16}/>{download === 'building' ? 'Building the base…' : 'Download base .bin'}</button> : <button type="button" className="button button-primary" onClick={() => fileRef.current?.click()}><Icon name="file" size={16}/>Choose OS 1.40C file</button>)}
        {stage === 'copy' && <button type="button" className="button button-primary" onClick={() => setStage('install')}>File copied<Icon name="arrow" size={16}/></button>}
        {stage === 'install' && <button type="button" className="button button-primary" onClick={() => setStage('connect')}>Octatrack has started<Icon name="arrow" size={16}/></button>}
        {stage === 'connect' && state.status !== 'unsupported' && <button type="button" className={'button ' + (pending ? 'button-primary' : 'button-quiet')} disabled={state.status === 'connecting' || found} onClick={() => { step('connect-pressed'); void link.retry() }}>{state.status === 'connecting' ? 'Connecting…' : 'Connect Octatrack'}</button>}
        {stage === 'connect' && state.status === 'unsupported' && <button type="button" className="button button-primary" disabled={!canClose} onClick={() => { finish(); window.location.hash = 'octatrack/setup' }}>Open Setup<Icon name="arrow" size={16}/></button>}
      </>}
    </>
  }
}
