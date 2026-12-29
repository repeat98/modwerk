import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DEVICES_BY_ID } from '../devices/registry'
import { assetUrl } from '../hosting'
import { DT2_FX_SCREENS, type Dt2Screen } from './dt2-fx-screens'
import { dt2Matches, type Dt2Link } from '../engine/elektron/dt2-unit-link'
import { siteUpdated } from '../hooks/useBaseInstallPrompt'
import { DT2_HOSTED, dt2InstallImage } from '../engine/elektron/dt2-base-catalog'
import { localInstall } from '../engine/elektron/dt2-local-install'
import { sha } from '../engine/elektron/bytes'
import { DT2_BASE_VERSION, dt2BaseHasFx } from '../engine/elektron/dt2-base'
import { browserMidi, usbUpgradePort } from '../engine/elektron/usb-upgrade'
import type { MidiAccessLike } from '../engine/elektron/os-upgrade-midi'
import type { Dt2BaseGuideStep } from '../community/octatrack-diagnostics-contract'
import { useDigiBuild } from '../hooks/useDigiBuild'
import { useDigiFirmware } from '../hooks/useDigiFirmware'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { BaseDialogFrame, BaseIntro, ProgressBar, StagePlan, type BasePromise } from './BaseDialogFrame'
import { RiskCheckbox, RiskNotice } from './ConfigurationLayout'
import { Icon } from './Icon'
import { LinkHero } from './LinkHero'
import { DeviceText } from './DeviceText'
import { DigiFirmwarePanel } from './DigiFirmwarePanel'
import { useElektronSend } from './ElektronSendDialog'
import { BASE_HISTORY } from './base-releases'
import './dt2-fx-guide.css'

const NO_MODULES: readonly string[] = []
const NO_FILE = new ArrayBuffer(0)
/** What the first install brings, as the Octatrack's intro says it (BaseInstallDialog's ALSO_NEW). SETTINGS held at
 * power-on only skips restoring the kept modules (LINK.md); the way back to stock is Elektron's OS update. */
const DT2_NEW: BasePromise[] = [
  ['swap', 'Modules over USB', ', without a reflash'],
  ['check', 'Kept after a restart', ', on the +Drive'],
  ['sliders', 'SETTINGS > MODWERK', ' on the unit'],
  ['shield', 'Start without modules', ': hold SETTINGS while switching on'],
]
const STAGES = ['prepare', 'build', 'send', 'confirm'] as const
type Stage = typeof STAGES[number]
const USB_STAGES = [
  ['Build', 'Verify the prebuilt base or build it here from OS 1.17.'],
  ['Send', 'Send the base over USB and press YES on the unit to install it.'],
  ['Confirm', 'Wait for the restart and check the base and your installed modules.'],
] as const
const releaseNotes = BASE_HISTORY['digitakt-ii'].find(entry => entry.version === DT2_BASE_VERSION)
/** After the send, how long the unit may take to install and restart before the guide says it still runs what it ran. */
export const RESTART_MS = 90_000
/** Elektron's own way back, said where the guide warns. */
export const DT2_BACK_TO_STOCK = 'Back to Elektron’s OS: install its OS 1.17 update with Elektron Transfer. Your projects and samples stay.'
/** Recovery when the unit won't start: the startup menu takes an OS over MIDI DIN only (machine.json's recovery). */
const DT2_RECOVERY_STEPS = 'connect a MIDI interface to its MIDI DIN ports, hold FUNC while switching it on, choose OS UPGRADE (TRIG 4), then send Elektron’s OS 1.17 .syx with Elektron Transfer. The startup menu doesn’t use USB.'

/** The insert and send effects, as base/insert-fx-setup.c and docs/verification/2026-12-11-digitakt-ii-send-fx.md
 * describe them. */
const DT2_FX_PARTS = [
  { key: 'insert', title: 'Insert effects', text: 'Double-tap FX on a track, pick an effect, YES.' },
  { key: 'send', title: 'Send effects', text: 'FUNC + FX, pick a send with UP or DOWN, YES.' },
] as const

/** The Done view's "Effects", on a base that has them (dt2BaseHasFx): one line each on how to pick an insert and a send
 * effect, as the caption of a screen in the module page's gallery style (`screens`, DT2_FX_SCREENS unless a preview or a
 * test gives others); without a screen the line stands alone. One region; its parts are divs under their h4s. On a
 * phone each screen waits behind Show the screen, so the diagnostics ask after it starts near the top. */
export function Dt2FxGuide({ screens = DT2_FX_SCREENS }: { screens?: Record<'insert' | 'send', Dt2Screen> }) {
  const [phone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 600px)').matches)
  return <section className="dt2-fx-guide" aria-labelledby="dt2-fx-guide-title">
    <h3 id="dt2-fx-guide-title">Effects</h3>
    <div className="media-gallery">{DT2_FX_PARTS.map(part => {
      const screen = screens[part.key], url = screen.file && assetUrl('base/' + screen.file)
      const text = <DeviceText text={part.text} />
      const img = url && <a href={url} target="_blank" rel="noreferrer"><img className="ot-ui-capture" src={url} alt={screen.alt} loading="lazy" /></a>
      return <div key={part.key}>
        <h4>{part.title}</h4>
        {!img ? <p>{text}</p>
          : phone ? <><p>{text}</p><details className="dt2-fx-screen"><summary>Show the screen</summary><figure>{img}</figure></details></>
          : <figure>{img}<figcaption>{text}</figcaption></figure>}
      </div>
    })}</div>
  </section>
}

/**
 * Installs or updates the Digitakt II's base from its page, as a guide like the Octatrack's (BaseInstallDialog): a first
 * view, then Before you start (the backup, OS 1.17, the way back, and the risks ticked), Build (verified download or
 * built here from OS 1.17), Send (over USB as an OS update that YES on the unit
 * installs) and Confirm (the unit's identity names the base this page sent). It ends on Done: the insert and send
 * effects on a base that has them (Dt2FxGuide), then `diagnosticsStep`. Modules come after, by sync. The page's link
 * stops reading while the base is built and sent, so the send has the line, and reads again to confirm. `onStep` hears
 * each step a run reaches, at most once per run (DT2_BASE_GUIDE_STEPS). `request` is the MIDI seam for tests.
 */
export function Dt2BaseDialog({ link, update, hostedBase, diagnosticsStep, onStep, onClose, request = browserMidi() }: {
  hostedBase?: () => Promise<ArrayBuffer | undefined>
  link: Dt2Link
  update: boolean
  diagnosticsStep?: ReactNode
  onStep?: (step: Dt2BaseGuideStep) => void
  onClose: () => void
  request?: (() => Promise<MidiAccessLike>) | null
}) {
  // Local rehearsals must always use their own exact build, even on a signed-in browser.
  const [source, setSource] = useState<'host' | 'build' | ArrayBuffer>(hostedBase && !localInstall ? 'host' : 'build')
  const [downloadError, setDownloadError] = useState('')
  const device = DEVICES_BY_ID['digitakt-ii'], firmware = useDigiFirmware('digitakt-ii', source === 'build'), name = device.name
  const ready = firmware.state === 'ready' && !!firmware.file, release = ready ? firmware.firmware?.release : undefined
  // A first install starts with the intro; the build waits for Show me how.
  const [view, setView] = useState<'intro' | 'steps' | 'done'>(update ? 'steps' : 'intro')
  const [stage, setStage] = useState<Stage>('prepare'), [accepted, setAccepted] = useState(false)
  // What the unit ran when the guide opened: its base, the stock OS, or unknown.
  const [previous] = useState(() => { const now = link.getState(); return now.status === 'ready' ? now.identity?.base : now.status === 'stock' ? 'stock' : undefined })
  const expected = 'digitakt-ii@' + DT2_BASE_VERSION
  const { state: buildState, check, build } = useDigiBuild('digitakt-ii', ready ? firmware.file : undefined, release, NO_MODULES, undefined, true)
  const result = buildState.phase === 'built' ? buildState.result : undefined
  const image = source === 'build' ? dt2InstallImage(result?.files) : source === 'host' ? undefined : source
  useEffect(() => {
    if (source !== 'host' || stage !== 'build' || !accepted) return
    // Losing the verified session while waiting also returns to the local OS picker.
    let live = true
    void Promise.resolve().then(() => live ? hostedBase?.() : undefined).then(bytes => {
      if (live) setSource(bytes ?? 'build')
    }, error => {
      if (!live) return
      setDownloadError(error instanceof Error ? error.message : 'The prebuilt base did not download.')
      setSource('build')
    })
    return () => { live = false }
  }, [source, stage, hostedBase, accepted])
  const buildError = result && source === 'build' && !image ? 'Expected exactly one OS image from the builder. Nothing was sent.'
    : ready && (buildState.phase === 'blocked' || buildState.phase === 'failed') ? buildState.error : undefined
  const failed = buildError !== undefined
  const seen = useRef(new Set<Dt2BaseGuideStep>())
  const step = (reached: Dt2BaseGuideStep) => { if (!seen.current.has(reached)) { seen.current.add(reached); onStep?.(reached) } }
  const [previousModules] = useState(() => update ? link.kept?.()?.filter(module => module.sha) : undefined)
  const [previousBuild] = useState(() => link.getState().identity?.dt2Build)
  // Reinstalling the same version cannot change the image identity. A fresh boot resets
  // the unit's tick counter. A reconnect to the still-running base is not confirmation.
  const [previousTicks, setPreviousTicks] = useState(() => link.reading?.()?.identity.counts.ticks)
  const [sawRestart, setSawRestart] = useState(false)
  const checkedMidi = request && (async () => {
    if (!accepted) throw new Error('Read the install checklist before sending the base.')
    if (!image) throw new Error('Expected exactly one OS image from the builder. Nothing was sent.')
    if (source !== 'build' && (image.byteLength !== DT2_HOSTED.size || sha(new Uint8Array(image)) !== DT2_HOSTED.sha256))
      throw new Error('The prebuilt base differs from the verified image. Nothing was sent.')
    if (localInstall && sha(new Uint8Array(image)) !== localInstall.image)
      throw new Error('This OS image differs from the verified local build. Nothing was sent.')
    const access = await request()
    if (await siteUpdated()) throw new Error('Modwerk has changed. Reload this page before installing the base.')
    await link.checkInstall?.(access, update)
    // A final poll may have been underway when the guide took the MIDI line.
    if (previousModules && !dt2Matches(link.kept?.(), previousModules))
      throw new Error('The installed modules changed. Close this guide and check the module list before updating.')
    setSawRestart(false)
    setPreviousTicks(link.reading?.()?.identity.counts.ticks)
    return access
  })
  const send = useElektronSend(usbUpgradePort('digitakt-ii')!, { data: image ?? NO_FILE }, checkedMidi, sent => step(sent ? 'sent' : 'send-failed'))
  // The line is the send's until the guide confirms: the link reads again from Confirm on.
  const holding = view !== 'done' && stage !== 'confirm'
  useEffect(() => {
    if (!holding) return
    let release: (() => void) | undefined, gone = false
    void link.hold().then(free => { if (gone) free(); else release = free })
    return () => { gone = true; release?.() }
  }, [link, holding])
  // Hold before this view starts the link. Otherwise opening Setup can queue a full inventory read.
  const state = useOctatrackLink(link)
  // One check, then one build, as soon as there is a file: the base alone needs no choice.
  const started = useRef('')
  useEffect(() => {
    if (source !== 'build' || !release || view === 'intro') return
    if (buildState.phase === 'idle' && started.current !== release) { started.current = release; check() }
    else if (buildState.phase === 'ready') void build(localInstall?.version ?? buildState.device.default_version)
  }, [source, release, buildState.phase, view]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { step('opened') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (accepted) step('risk-accepted') }, [accepted]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (image) step('built') }, [image]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (failed) step('build-failed') }, [failed]) // eslint-disable-line react-hooks/exhaustive-deps

  // Confirm: the unit restarts after YES and comes back on the base. Until RESTART_MS has passed (or Check again), what
  // it ran before may be the restart still under way, so it isn't called a NO yet.
  const [late, setLate] = useState(false)
  const confirming = view === 'steps' && stage === 'confirm'
  useEffect(() => {
    if (!confirming) return
    const timer = setTimeout(() => setLate(true), RESTART_MS)
    return () => clearTimeout(timer)
  }, [confirming])
  const running = state.status === 'ready' ? state.identity?.base : state.status === 'stock' ? 'stock' : undefined
  const current = running === expected && (localInstall ? state.identity?.dt2Build === 'preview'
    : !state.identity?.dt2Build || state.identity.dt2Build === 'current')
  const ticks = link.reading?.()?.identity.counts.ticks
  const restarted = previousTicks !== undefined && ticks !== undefined && ticks < previousTicks
  const changed = running !== previous || previousBuild !== state.identity?.dt2Build || restarted || sawRestart
  const restore = state.identity?.dt2Restore
  const awaitingModules = current && changed && restore === 'waiting'
  const differentSet = current && changed && !restore && previousModules && !dt2Matches(link.kept?.(), previousModules)
  const found = confirming && current && changed && !restore && !differentSet
  const otherBase = confirming && !!running && running !== 'stock' && !current && changed
  const stillPrevious = confirming && late && !!running && !changed
  // A slow restore can outlast the previous uptime. Remember a reset seen
  // on the target build until this transfer is confirmed or sent again.
  if (confirming && current && restarted && !found && !sawRestart) setSawRestart(true)
  if (found) setView('done') // while rendering, as React adjusts state to what it shows; Done is reached only here
  useEffect(() => { if (view === 'done') step('confirmed') }, [view]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (otherBase) step('other-base') }, [otherBase]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (stillPrevious) step('still-previous') }, [stillPrevious]) // eslint-disable-line react-hooks/exhaustive-deps

  const finished = useRef(false)
  const close = () => { finished.current = true; onClose() }
  const busy = send.sending || buildState.phase === 'building'
  const at = STAGES.indexOf(stage)
  const version = (base: string) => base.replace('digitakt-ii@', '')

  if (view === 'intro') return <BaseDialogFrame intro canClose busy={false} focus="intro" finishedRef={finished} onClose={onClose}
    footer={<><p className="link-hint">You’ll find this guide again in Your Digitakt II → Setup.</p><div className="base-install-actions"><button type="button" className="button button-quiet" onClick={close}>Not now</button>
      <button type="button" className="button button-primary" onClick={() => setView('steps')}>Show me how<Icon name="arrow" size={16} /></button></div></>}>
    <BaseIntro hero={<LinkHero label="USB" machine="digitakt-ii" />} title="Install the Modwerk base" promises={DT2_NEW}
      intro={<>Base {DT2_BASE_VERSION} lets this page sync module sets to your Digitakt II. It installs over USB as an OS update, and nothing is written until you press YES on the unit.</>}
      needs={localInstall
        ? 'Have your original OS 1.17 .syx ready. Connect one Digitakt II over USB in Chrome or Edge. Recovery needs a MIDI interface with DIN ports.'
        : 'Needs a Digitakt II on OS 1.17, a USB cable, Chrome or Edge on a computer, and a MIDI interface with DIN ports in case it won’t start. Modwerk provides the OS file.'} />
  </BaseDialogFrame>

  if (view === 'done') return <BaseDialogFrame canClose busy={false} focus="done" finishedRef={finished} onClose={onClose}
    footer={<button type="button" className="button button-primary" onClick={close}>Done<Icon name="arrow" size={16} /></button>}>
    <header className="base-install-header"><h2 id="base-install-title" tabIndex={-1}>The Modwerk base is installed</h2></header>
    <StagePlan compact stages={USB_STAGES} progressLabel="Update stages" run={{ at: 2, done: true }} />
    <p id="base-install-intro" className="base-install-intro base-install-done"><Icon name="check" size={16} /><span>Your Digitakt II runs {localInstall ? 'local build ' + localInstall.version : 'Modwerk base ' + DT2_BASE_VERSION}. {!update && 'Sync a set from Your Digitakt II. The modules you keep come back after a power cycle.'}</span></p>
    {previousModules && previousModules.length > 0 && <p className="base-install-note" role="status">
      Your installed modules and their on/off settings are back.
    </p>}
    {(localInstall || dt2BaseHasFx()) && <Dt2FxGuide />}
    {diagnosticsStep && <section className="base-install-stage">{diagnosticsStep}</section>}
  </BaseDialogFrame>

  const checking = firmware.state === 'reading' || firmware.state === 'restoring'
  const buildMessage = !ready ? firmware.hostedLoading ? 'Getting Modwerk’s copy of the OS…' : checking ? 'Checking the OS file…'
      : 'Choose your Digitakt II OS 1.17 file to build the base in this browser. Your file stays on this device.'
    : buildError ?? (buildState.phase === 'building' ? buildState.log : result ? 'The base is built.' : 'Building the base in this browser…')
  const buildAction = source === 'host' ? 'Getting the base…' : ready ? 'Building the base…'
    : firmware.hostedLoading ? 'Getting the OS…' : checking ? 'Checking…' : 'Continue'
  const confirmLine = state.status === 'unsupported' ? 'This browser can’t use MIDI, so it can’t check the unit. Open this page in Chrome or Edge on a computer.'
    : awaitingModules ? 'The base is installed. Waiting for your saved modules and effects to finish loading…'
    : differentSet ? 'The base is running, but the installed modules differ from the saved list. Check the modules on the unit before syncing.'
    : current && changed && restore === 'incomplete' ? 'The new base is running. ' +
      (state.identity?.dt2RestoreMessage ?? 'The unit did not restore every module. Restart without holding SETTINGS, then check again.')
    : otherBase && localInstall ? <>The Digitakt II returned on a different build. Check the unit before trying {localInstall.version} again.</>
    : otherBase && running === expected ? 'Your Digitakt II restarted on a different build of the same version. Check Setup before trying again.'
    : otherBase ? <>Your Digitakt II runs Modwerk base {version(running!)}, not the {DT2_BASE_VERSION} this page sent. Reload the page and install again. If it still says this, report a problem.</>
    : stillPrevious && running === 'stock' ? <>Your Digitakt II still runs Elektron’s OS. If you pressed NO, or the install didn’t start, go back and send the base again.</>
    : stillPrevious && localInstall ? <>The unit still runs the first test build. Check the unit before sending {localInstall.version} again.</>
    : stillPrevious ? <>Your Digitakt II still runs base {version(running!)}. If you pressed NO, or the install didn’t start, go back and send the base again.</>
    : state.status === 'connecting' ? 'Connecting to your Digitakt II…'
    : state.status === 'busy' ? state.notice?.text ?? 'Your Digitakt II isn’t answering yet.'
    : 'Waiting for your Digitakt II to restart on the new base…'
  const connected = state.status === 'ready' || state.status === 'stock' || state.status === 'busy'
  const confirmError = !!(otherBase || stillPrevious || differentSet || (current && changed && restore === 'incomplete'))
  const waiting = confirming && !confirmError && !late && state.status !== 'unsupported'
  const stageFailed = stage === 'build' ? failed : stage === 'send' ? !!send.run?.error : confirmError

  return <BaseDialogFrame canClose={!busy} busy={busy} focus={stage + (send.run?.done ? 'sent' : '')} finishedRef={finished} onClose={onClose} footer={footer()}>
    <header className="base-install-header"><h2 id="base-install-title" tabIndex={-1}>{update ? 'Update the Modwerk base' : 'Install the Modwerk base'} <span className="module-beta-badge">{localInstall ? 'Local ' + localInstall.version : 'Beta'}</span></h2></header>
    {stage === 'prepare' && <>
      <p id="base-install-intro" className="base-install-intro">{update && previous && previous !== 'stock'
        ? <>{localInstall ? <>Update to local build {localInstall.version}.</> : previous === expected && previousBuild === 'compatible'
          ? <>Update to base {DT2_BASE_VERSION} to choose your startup animation.</>
          : previous === expected && previousBuild === 'replace' ? <>Update to a different build of base {DT2_BASE_VERSION}. The version number stays the same.</>
          : previous === expected ? <>Reinstall base {DT2_BASE_VERSION}.</> : <>Base {version(previous)} → {DT2_BASE_VERSION}.</>} Leave your effects assigned. After restart, Modwerk checks your installed modules and their on/off settings.</>
        : <>Base {DT2_BASE_VERSION} lets you sync modules over USB. Your projects and samples stay on your Digitakt II.</>}</p>
      {update && !localInstall && releaseNotes && <details className="base-install-recovery"><summary>What’s new in {DT2_BASE_VERSION}</summary>
        {releaseNotes.changes.map(change => <p key={change.area + change.detail}><strong>{change.area}</strong> {change.detail}</p>)}
      </details>}
    </>}
    <StagePlan compact stages={USB_STAGES} progressLabel="Update stages" run={at ? { at: at - 1, failed: stageFailed } : undefined} />
    <section className="base-install-stage" aria-labelledby="base-stage-title">
      {stage === 'prepare' && <>
        <h3 id="base-stage-title" data-stage-title tabIndex={-1}>Before you start</h3>
        <ul className="base-update-checklist" aria-label="Before you start">
          <li><Icon name="warn" size={16} /><span><strong>Back up your projects and samples</strong> with Elektron Transfer.</span></li>
          {!update && <li><Icon name="warn" size={16} /><span><strong>Your Digitakt II must run OS 1.17.</strong> If it runs another version, update it with Elektron Transfer first.</span></li>}
          <li><Icon name="warn" size={16} /><span><strong>Close Elektron Transfer and Overbridge,</strong> and connect one Digitakt II over USB.</span></li>
          <li><Icon name="file" size={16} /><span><strong>Keep Elektron’s OS 1.17 .syx</strong> on your computer. {DT2_BACK_TO_STOCK}</span></li>
        </ul>
        <div className="base-download-recovery" role="note" aria-labelledby="dt2-recovery-title">
          <Icon name="warn" size={18} />
          <div><RiskNotice id="dt2-recovery-title"><p>Recovery needs a MIDI interface with DIN ports. If your Digitakt II won’t start: {DT2_RECOVERY_STEPS} <a href="#faq/digi-recovery" target="_blank" rel="noreferrer">Recovery in the FAQ</a></p></RiskNotice></div>
        </div>
        <div className="risk-acceptance"><RiskCheckbox checked={accepted} onChange={setAccepted} /></div>
      </>}
      {stage === 'build' && source !== 'build' && <>
        <h3 id="base-stage-title" data-stage-title tabIndex={-1}>Get the Modwerk base</h3>
        <p role="status">{image ? <>Base {DT2_BASE_VERSION} for OS 1.17 is ready. SHA-256 verified.</> : 'Downloading and checking the prebuilt Digitakt II base…'}</p>
        <button type="button" className="button button-quiet" onClick={() => setSource('build')}>Build from an OS 1.17 file</button>
      </>}
      {stage === 'build' && source === 'build' && <>
        {downloadError && !ready && <p role="alert">{downloadError} You can still build from OS 1.17 below.</p>}
        {downloadError && hostedBase && !localInstall && firmware.state === 'empty' && !firmware.hostedLoading &&
          <button type="button" className="button button-quiet" onClick={() => { setDownloadError(''); setSource('host') }}>Retry download</button>}
        <h3 id="base-stage-title" data-stage-title tabIndex={-1}>{ready ? 'Build the base' : 'The OS it builds from'}</h3>
        <DigiFirmwarePanel name={name} releases={device.firmware?.releases ?? []} firmware={firmware} />
        <p role={failed ? 'alert' : 'status'}>{buildMessage}</p>
        {ready && buildState.phase === 'failed' && buildState.problems?.length ? <details className="build-report" open>
          <summary>What the preflight found</summary>
          <ul className="build-problems">{buildState.problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>
        </details> : null}
      </>}
      {stage === 'send' && <>
        <h3 id="base-stage-title" data-stage-title tabIndex={-1}>{send.run?.done ? 'Press YES on the unit' : 'Send it over USB'}</h3>
        {!request && <p className="file-error" role="alert">This browser can’t use MIDI. Open this page in Chrome or Edge on a computer.</p>}
        {!send.run && request && <p>Allow MIDI when the browser asks. The base goes to your Digitakt II over USB. You decide whether to install it on the unit.</p>}
        {send.sending && <div className="base-update-hands-off" role="alert"><Icon name="warn" size={22} />
          <div><strong>Keep your Digitakt II connected</strong><p>Leave this page open and keep the power on until the update finishes.</p></div></div>}
        {send.run && !send.run.error && <div className="base-update-overall">
          <ProgressBar value={send.run.done ? 1 : send.run.fraction} label="USB transfer" busy={send.sending} percent />
        </div>}
        {send.sending && <p className="base-update-step" role="status"><span className="status-dot is-updating" />
          {send.run?.at ? 'Sending the base over USB…' : 'Connecting to your Digitakt II…'}</p>}
        {send.run?.done && <p className="base-update-step is-done" role="status"><Icon name="check" size={16} />
          <span>Transfer complete. At the “UPGRADE OS NOW?” prompt, press YES to install it. NO keeps your current OS. Keep the power on until the unit restarts.</span></p>}
        {send.run?.error && <div className="file-error base-update-error" role="alert"><strong>Sending stopped.</strong><p>{send.run.error}</p></div>}
      </>}
      {stage === 'confirm' && <>
        <h3 id="base-stage-title" data-stage-title tabIndex={-1}>Confirm the base</h3>
        <ol className="base-instructions">
          <li>Wait until your Digitakt II has restarted and shows its normal screen.</li>
          <li>Keep it connected over USB. This page reads which base it runs.</li>
        </ol>
        {waiting && <div className="base-update-overall"><ProgressBar label={awaitingModules ? 'Restoring modules' : 'Checking the base'} busy /></div>}
        <p className={confirmError ? 'base-install-note file-error' : 'base-update-step'} role="status">
          {waiting && <span className="status-dot is-updating" />}<span>{confirmLine}</span>
        </p>
        <details className="base-install-recovery"><summary>If it doesn’t start</summary><p>If your Digitakt II doesn’t start after the install, {DT2_RECOVERY_STEPS} <a href="#faq/digi-recovery" target="_blank" rel="noreferrer">Recovery in the FAQ</a></p></details>
      </>}
    </section>
  </BaseDialogFrame>

  function footer() {
    return <>
      <button type="button" className="button button-quiet" disabled={busy} onClick={() => at ? setStage(STAGES[at - 1]) : close()}>{at ? 'Back' : 'Close'}</button>
      {stage === 'prepare' && <button type="button" className="button button-primary" disabled={!accepted} onClick={() => setStage('build')}>Continue<Icon name="arrow" size={16} /></button>}
      {stage === 'build' && (failed ? <button type="button" className="button button-primary" onClick={() => { started.current = ''; check() }}>Try again<Icon name="arrow" size={16} /></button>
        : <button type="button" className="button button-primary" disabled={!image} onClick={() => setStage('send')}>{image ? <>Continue<Icon name="arrow" size={16} /></> : buildAction}</button>)}
      {stage === 'send' && send.run?.done && <button type="button" className="button button-quiet" onClick={() => void send.send()}>Send again</button>}
      {stage === 'send' && (send.run?.done ? <button type="button" className="button button-primary" onClick={() => { setLate(false); setStage('confirm') }}>Pressed YES<Icon name="arrow" size={16} /></button>
        : <button type="button" className="button button-primary" disabled={send.sending || !request || !accepted || !image} onClick={() => void send.send()}><Icon name="arrow" size={16} />{send.run?.error ? 'Try again' : send.sending ? 'Sending…' : 'Send to your ' + name}</button>)}
      {stage === 'confirm' && (connected ? <button type="button" className="button button-primary" onClick={() => { setLate(true); void link.retry() }}>Check again</button>
        : state.status !== 'unsupported' && <button type="button" className="button button-primary" disabled={state.status === 'connecting'} onClick={() => void link.connect()}>{state.status === 'connecting' ? 'Connecting…' : 'Connect'}</button>)}
    </>
  }
}
