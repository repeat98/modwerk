import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { BuiltModule } from '../community/build-follow-up'
import { downloadedModuleGuide, type DownloadedModuleGuide } from '../community/downloaded-module-guide'
import type { DownloadedBuild } from '../community/hardware-feedback'
import type { ModuleStatistics } from '../community/module-statistics'
import { moduleStage, type ModuleStage } from '../catalog/module-cautions'
import { CpuLabel } from './OctatrackCpu'
import { CARD_SET_FILE } from '../engine/elekloader/card-set'
import { assetUrl } from '../hosting'
import { Icon } from './Icon'
import { AudioPlayer } from './AudioPlayer'
import { ModulePreview } from './ModulePreview'
import { FirmwareScreenshotCarousel } from './FirmwareScreenshotCarousel'
import './firmware-feedback.css'

type Props = {
  build: DownloadedBuild
  onConfirm: (ids: string[]) => Promise<void>
  onReport: (id: string) => void
  /** Report the whole downloaded set, for when the member can't tell which module is at fault. */
  onReportSet?: () => void
  /** Close, X and Esc: the modules still waiting for feedback come back as a reminder tomorrow. */
  onLater: () => void
  /** The member asked never to be reminded about this build. */
  onStopReminders: () => void
  inline?: boolean
  pendingIds?: readonly string[]
  issueReportedIds?: readonly string[]
  /** Module statistics from the community summary: Live needs them (moduleStage), Studio does not. */
  statistics?: readonly ModuleStatistics[] | null
  /** Open on the install steps: the build was just downloaded and can't be on the instrument yet. */
  startWithInstall?: boolean
}

/** What each install path tells the member, so the steps match how the modules reach the instrument. */
function arrival(build: DownloadedBuild) {
  if (build.machine !== 'Octatrack') return { title: 'Inside your firmware', intro: 'What each module does, and which are ready for the stage. Flash the firmware first, then try them.', guide: 'Flashing steps', installed: false }
  if (build.install === 'card') return { title: 'Your module set', intro: 'What each module does, and which are ready for the stage. Put the file on your card first, then try them.', guide: 'Card steps', installed: false }
  // A kept USB sync (and records from before the install path was stored): already written to the card.
  return { title: 'On your Octatrack now', intro: 'Saved to your card. Here’s what each module does, and which are ready for the stage.', guide: 'Change modules', installed: true }
}

/** An overview of the modules in a downloaded or synced build: what each does, Live or Studio, how to try it. Feedback rides along. */
export function FirmwareFeedbackDialog({ build, onConfirm, onReport, onReportSet, onLater, onStopReminders, inline = false, pendingIds, issueReportedIds = [], statistics, startWithInstall = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null), guideTitle = useRef<HTMLHeadingElement>(null)
  const guidePane = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), choices = useRef<HTMLUListElement>(null)
  const heading = useId(), description = useId(), verdictLabel = useId(), submitting = useRef(false), focusGuide = useRef(false)
  const [selectedId, setSelectedId] = useState(build.modules[0]?.id ?? '')
  const [reported, setReported] = useState<string[]>([]), [savingId, setSavingId] = useState(''), [error, setError] = useState('')
  const [install, setInstall] = useState(startWithInstall), [enlarged, setEnlarged] = useState(false)
  const copy = arrival(build)
  const busy = !!savingId, selected = build.modules.find(module => module.id === selectedId) ?? build.modules[0]
  const next = build.modules[build.modules.findIndex(module => module.id === selected?.id) + 1]
  const stages = new Map(build.modules.map(module => [module.id, moduleStage(module.id, statistics?.find(item => item.module_id === module.id))]))
  const live = [...stages.values()].filter(stage => stage?.stage === 'live').length, studio = [...stages.values()].filter(stage => stage?.stage === 'studio').length
  const waiting = build.modules.some(module => !status(module.id))
  useEffect(() => {
    const button = [...(choices.current?.querySelectorAll<HTMLButtonElement>('button[data-module]') ?? [])].find(item => item.dataset.module === selectedId)
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (focusGuide.current) { guideTitle.current?.focus(); focusGuide.current = false }
  }, [selectedId, install])
  useEffect(() => {
    if (inline) return
    const element = dialog.current, previousFocus = document.activeElement
    element?.showModal(); title.current?.focus()
    return () => { element?.close(); if (previousFocus instanceof HTMLElement) previousFocus.focus() }
  }, [inline])
  function resetScroll() { guidePane.current?.scrollTo(0, 0); body.current?.scrollTo(0, 0) }
  function select(id: string, moveFocus = false) { focusGuide.current = moveFocus; setSelectedId(id); setInstall(false); setEnlarged(false); setError(''); resetScroll() }
  async function confirm(id: string) {
    if (submitting.current || status(id)) return
    submitting.current = true; setSavingId(id); setError('')
    try { await onConfirm([id]); setReported(current => [...current, id]) }
    catch (error) { setError(error instanceof Error && error.message ? error.message : 'Your confirmation wasn’t saved. Check your connection and try again.') }
    finally { submitting.current = false; setSavingId('') }
  }
  function status(id: string) {
    return reported.includes(id) ? 'Reported working' : issueReportedIds.includes(id) ? 'Issue reported' : pendingIds && !pendingIds.includes(id) ? 'Feedback saved' : ''
  }
  const saved = selected ? status(selected.id) : ''
  const content = <>
    <header className="firmware-feedback-header">
      <h2 id={heading} ref={title} tabIndex={-1}>{copy.title}</h2>
      <p id={description} className="sr-only">{copy.intro}</p>
      <p className="firmware-feedback-build">{build.machine !== 'Octatrack' && build.os && <>{build.machine} OS {build.os} · </>}{build.modules.length} {build.modules.length === 1 ? 'module' : 'modules'}{!!live && <> · <span className="module-stage-badge" data-stage="live">{live} Stable</span></>}{!!studio && <> · <span className="module-stage-badge" data-stage="studio">{studio} Studio</span></>}</p>
      <button type="button" className="icon-button firmware-feedback-close" aria-label={waiting ? 'Close, remind me tomorrow' : 'Close'} onClick={onLater}><Icon name="close" size={18}/></button>
    </header>
    <div ref={body} className="firmware-feedback-body">
      <nav className="firmware-feedback-library" aria-label="Modules in this build">
        <ul ref={choices}>{build.modules.map(module => {
          const guide = downloadedModuleGuide(module), result = status(module.id), stage = stages.get(module.id), current = selected?.id === module.id && !install
          return <li key={module.id}><button type="button" data-module={module.id} className={'firmware-feedback-choice' + (current ? ' is-active' : '')} aria-current={current ? 'true' : undefined} onClick={() => select(module.id)}>
            <GuideThumbnail module={module} guide={guide}/>
            <span className="firmware-feedback-choice-copy">
              <strong>{module.name}</strong>
              {stage && <span className="module-stage-badge" data-stage={stage.stage}>{stage.badge}</span>}
              {build.machine === 'Octatrack' && <CpuLabel id={module.id}/>}
              {result && <span className={'firmware-feedback-result' + (result === 'Reported working' ? ' is-working' : '')}><Icon name={result === 'Reported working' ? 'check' : 'message'} size={13}/>{result}</span>}
            </span>
          </button></li>
        })}</ul>
      </nav>
      <section ref={guidePane} className="firmware-feedback-guide" aria-labelledby={install ? undefined : verdictLabel + '-title'} aria-label={install ? copy.guide : undefined}>
        {install ? <FirmwareInstallGuide build={build} titleRef={guideTitle} onDone={() => { focusGuide.current = true; setInstall(false); resetScroll() }} startedHere={startWithInstall}/> : selected ? <>
          <ModuleGuide key={selected.id} module={selected} stage={stages.get(selected.id)} titleId={verdictLabel + '-title'} titleRef={guideTitle} enlarged={enlarged} onEnlarged={setEnlarged}/>
          {!enlarged && <div className="firmware-feedback-verdict" role="group" aria-labelledby={verdictLabel}>
            <p id={verdictLabel} className="sr-only">{saved ? `${saved}: ${selected.name}.` : `Tried ${selected.name} on your ${build.machine}?`}</p>
            <div className="firmware-feedback-module-actions">
              <button type="button" className={'button module-works-action ' + (saved === 'Reported working' ? 'module-works-reported' : 'button-quiet')} aria-disabled={busy || !!saved} aria-label={selected.name + (saved ? ': ' + saved.toLowerCase() : ': works for me')} onClick={() => void confirm(selected.id)}><Icon name={saved === 'Reported working' ? 'check' : 'plus'} size={16}/>{saved || (savingId === selected.id ? 'Saving…' : 'Works for me')}</button>
              <button type="button" className="button button-quiet module-issue-action" aria-haspopup="dialog" aria-label={'Report an issue with ' + selected.name} onClick={() => onReport(selected.id)}><Icon name="message" size={16}/>Report an issue</button>
            </div>
            {error && <p className="file-error" role="alert">{error}</p>}
            {onReportSet && build.modules.length > 1 && <button type="button" className="text-button firmware-feedback-report-set" aria-haspopup="dialog" aria-label="Not sure which module? Report the whole set" onClick={onReportSet}>Not sure which?</button>}
            {waiting && <button type="button" className="text-button firmware-feedback-report-set" aria-label="Don’t ask me again to test the modules in this build" onClick={onStopReminders}>Don’t ask again</button>}
          </div>}
        </> : <p>This build has no modules to show.</p>}
      </section>
    </div>
    <span className="sr-only" role="status">{reported.length ? `Working confirmations saved for ${reported.length} ${reported.length === 1 ? 'module' : 'modules'}.` : ''}</span>
    <footer className="firmware-feedback-footer">
      <button type="button" className="text-button firmware-feedback-flash-toggle" onClick={() => { focusGuide.current = true; setInstall(value => !value); setEnlarged(false); resetScroll() }}><Icon name={install ? 'back' : 'file'} size={17}/>{install ? 'Back to modules' : copy.guide}</button>
      {next && !install ? <button type="button" className="button button-quiet firmware-feedback-next" onClick={() => select(next.id, true)}>Next: {next.name}<Icon name="arrow" size={16}/></button>
        : !install && <button type="button" className="button button-primary firmware-feedback-next" onClick={onLater}>Done</button>}
    </footer>
  </>
  return inline ? <section className="app-dialog firmware-feedback-dialog firmware-feedback-inline" aria-labelledby={heading} aria-describedby={description}>{content}</section> : createPortal(<dialog ref={dialog} className="app-dialog firmware-feedback-dialog" aria-labelledby={heading} aria-describedby={description} onCancel={event => { event.preventDefault(); if (enlarged) setEnlarged(false); else onLater() }}>{content}</dialog>, document.body)
}

function GuideThumbnail({ module, guide }: { module: BuiltModule; guide?: DownloadedModuleGuide }) {
  if (!guide) return <span className="firmware-feedback-no-thumbnail"><Icon name="file" size={25}/></span>
  return <div className="firmware-feedback-thumbnail">{guide.thumbnail ? <img src={guide.thumbnail} alt=""/> : <ModulePreview id={module.id} compact/>}</div>
}

/** The first steps show; the rest fold under More, so the pane stays a glance. */
const SHOWN_STEPS = 3

type GuideProps = { module: BuiltModule; stage?: ModuleStage; titleId: string; titleRef: RefObject<HTMLHeadingElement | null>; enlarged: boolean; onEnlarged: (value: boolean) => void }

function ModuleGuide({ module, stage, titleId, titleRef, enlarged, onEnlarged }: GuideProps) {
  const guide = downloadedModuleGuide(module)
  const head = <div className="firmware-feedback-guide-head">
    <h3 id={titleId} ref={titleRef} tabIndex={-1}>{enlarged ? module.name + ' screenshots' : module.name}</h3>
    {!enlarged && <p className="firmware-feedback-guide-meta">{stage && <span className="module-stage-badge" data-stage={stage.stage} title={stage.detail}>{stage.badge}<span className="sr-only">. {stage.detail}</span></span>}<span>{module.version}</span></p>}
  </div>
  if (!guide) return <>{head}<p className="firmware-feedback-unavailable">The guide for version {module.version} isn’t here yet: the module page has the current instructions. Your feedback still names {module.version}.</p></>
  return <div className={'firmware-feedback-module-guide' + (enlarged ? ' is-enlarged' : '')}>
    {head}
    {!enlarged && <p className="firmware-feedback-summary">{guide.summary}</p>}
    <FirmwareScreenshotCarousel module={module} guide={guide} enlarged={enlarged} onEnlarged={onEnlarged}>
    {!enlarged && <>
      <div className="firmware-feedback-quick-test"><h4>Try it</h4><ol>{guide.steps.slice(0, SHOWN_STEPS).map((step, i) => <li key={i}><span className="firmware-feedback-step-number" aria-hidden="true">{i + 1}</span><div>{step.title && <strong>{step.title}</strong>}<p>{step.text}</p></div></li>)}</ol></div>
      {(guide.steps.length > SHOWN_STEPS || !!guide.access.length || guide.hasQuickTest) && <details className="firmware-feedback-details"><summary>More steps and controls</summary>
        {guide.steps.length > SHOWN_STEPS && <ol start={SHOWN_STEPS + 1}>{guide.steps.slice(SHOWN_STEPS).map((step, i) => <li key={i}>{step.title && <strong>{step.title}. </strong>}{step.text}</li>)}</ol>}
        {!!guide.access.length && <><p className="firmware-feedback-details-label">Setup</p><ol>{guide.access.map((step, i) => <li key={i}>{step}</li>)}</ol></>}
        {guide.hasQuickTest && <><p className="firmware-feedback-details-label">All controls</p><ol>{guide.usage.map((step, i) => <li key={i}>{step}</li>)}</ol></>}
      </details>}
      {!!guide.audio.length && <details className="firmware-feedback-details"><summary>Audio previews</summary>{guide.audio.map(item => <figure key={item.path}><AudioPlayer src={assetUrl('module-media/' + module.id + '/' + module.version + '/' + item.path)} label={item.caption || module.name + ' audio preview'}/><figcaption>{item.caption}</figcaption></figure>)}</details>}
    </>}
    </FirmwareScreenshotCarousel>
  </div>
}

function FirmwareInstallGuide({ build, titleRef, onDone, startedHere }: { build: DownloadedBuild; titleRef: RefObject<HTMLHeadingElement | null>; onDone: () => void; startedHere: boolean }) {
  const machine = build.machine, back = <p className="firmware-feedback-install-back"><strong>Back to stock, any time.</strong> {machine === 'Octatrack' ? 'Your original OS file is the way back: flash it from the CompactFlash card like any OS update.' : 'Only the main OS changes and the bootloader is never touched, so your stock OS file is the way back. Flash it like any OS update.'}</p>
  const done = (first: boolean) => <button type="button" className={'button ' + (first ? 'button-primary' : 'button-quiet') + ' firmware-feedback-install-done'} onClick={onDone}>{first ? 'It’s on my ' + machine + ': show my modules' : 'Back to modules'}<Icon name="arrow" size={16}/></button>
  if (machine === 'Octatrack' && build.install !== 'card') return <div className="firmware-feedback-install">
    <h3 ref={titleRef} tabIndex={-1}>Your set is on the card</h3><p>The Octatrack starts with these modules every time you switch it on.</p>
    <ol>
      <li><strong>Change the set</strong><span>Add or remove modules in your set on Modwerk and sync again over USB. The Octatrack saves the new set.</span></li>
      <li><strong>Switch a module off</strong><span>PROJECT → MODWERK → MODULES on the Octatrack turns single modules off and on.</span></li>
    </ol>
    {back}{done(false)}
  </div>
  return <div className="firmware-feedback-install">
    <h3 ref={titleRef} tabIndex={-1}>{machine === 'Octatrack' ? 'Put the set on your card' : 'Flash your ' + machine}</h3>
    {machine === 'Octatrack' ? <ol>
      <li><strong>Copy the file to the card</strong><span>Top folder, replacing the one there, named exactly {CARD_SET_FILE}. Card reader or USB DISK MODE.</span></li>
      <li><strong>Switch the Octatrack off and on</strong><span>It reads the file when it starts.</span></li>
      <li><strong>Play</strong><span>It starts with these modules. Pick one on the left to see how it works.</span></li>
    </ol> : <ol>
      <li><strong>Connect by USB</strong><span>Open Elektron Transfer and select your {machine} as its MIDI input and output, then connect.</span></li>
      <li><strong>Send the .syx</strong><span>Drop your downloaded firmware onto Transfer’s Drop files here area.</span></li>
      <li><strong>Confirm on the unit</strong><span>Press YES when prompted. Keep power connected until the upgrade and startup have finished, then open a fresh project.</span></li>
    </ol>}
    {back}{done(startedHere)}
  </div>
}
