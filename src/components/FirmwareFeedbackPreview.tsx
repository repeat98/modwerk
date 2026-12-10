import { useEffect, useRef, useState } from 'react'
import { builtModules } from '../community/build-follow-up'
import { DownloadedBuildCheckIn } from '../community/HardwareFeedbackCheckIn'
import { watchHardwareCheckIn } from '../community/hardware-check-in'
import { CHECK_IN_DELAY, forgetHardwareFeedback, needsInstall, updateHardwareFeedback, rememberHardwareFeedback, type DownloadedBuild, type HardwareFeedback } from '../community/hardware-feedback'
import { Icon } from './Icon'
import { ReportingPreviewContext } from './ReportingPreviewContext'

const params = new URLSearchParams(window.location.search)
const previewMachine = params.get('guide-machine')
// view=change opens a USB sync on Change or undo; state=feedback shows a build with feedback already given;
// frame=1 hides these controls for the overview gallery (ModulesOverviewGallery).
const view = params.get('view'), state = params.get('state'), framed = params.get('frame') === '1'
const octatrack = builtModules(['miniverb', 'tapehead', 'euclid', 'poly8', 'repitch', 'synth'])
// ?guide-machine=card shows a module file for the card, digitakt a .syx; the default is a kept USB sync.
const build: DownloadedBuild = previewMachine === 'digitakt'
  ? { machine: 'Digitakt', os: '1.54', modules: builtModules(['digitakt-digistring', 'digitakt-ram-machines', 'digitakt-digiperform']) }
  : { machine: 'Octatrack', os: '1.40C', install: previewMachine === 'card' ? 'card' : 'usb', modules: octatrack }
// One fixture member per state, so gallery frames sharing this origin's storage never claim each other's check-in.
const memberId = ['local-post-download-check-in-preview', previewMachine, view, state].filter(Boolean).join('-')

/** DEV-only fixture: same scheduler and dialog as production, with no firmware or report requests. */
export default function FirmwareFeedbackPreview() {
  // In a gallery frame the dialog opens straight away: the scheduler's checks are covered by the page's own preview.
  const [active, setActive] = useState<HardwareFeedback | null>(() => framed ? { ...build, downloadedAt: Date.now(), remindAt: 0, completed: state === 'feedback' ? build.modules.slice(0, 2).map(module => module.id) : [], dismissed: false } : null), [waiting, setWaiting] = useState(false), [notice, setNotice] = useState('')
  const showing = useRef(false)
  function schedule(delay: number) {
    showing.current = false; setActive(null); setWaiting(delay > 0)
    setNotice(delay ? 'Simulated download started. The guide opens in two seconds.' : '')
    if (!delay) forgetHardwareFeedback(memberId)
    // Exercise the production deadline without downloading firmware.
    rememberHardwareFeedback(memberId, build, Date.now() - CHECK_IN_DELAY + delay)
  }
  useEffect(() => {
    if (framed) return
    forgetHardwareFeedback(memberId)
    rememberHardwareFeedback(memberId, build, Date.now() - CHECK_IN_DELAY)
    if (state === 'feedback') updateHardwareFeedback(memberId, build, { completed: build.modules.slice(0, 2).map(module => module.id) })
    const stop = watchHardwareCheckIn(memberId, record => {
      showing.current = true; setActive(record); setWaiting(false)
    }, () => !showing.current && document.visibilityState === 'visible' && !document.querySelector('dialog[open]'))
    return () => { stop(); forgetHardwareFeedback(memberId) }
  }, [])
  return <ReportingPreviewContext>
    {!framed && <><aside className="firmware-feedback-preview" aria-label="Firmware feedback preview controls">
      <div><strong>Post-download module guide · local preview</strong><p>The overview opens 2 seconds after every download, when the tab is visible. This preview uses the same scheduler with a disposable local fixture. No firmware or reports are sent.</p></div>
      <button type="button" className="button button-quiet" disabled={waiting} onClick={() => schedule(CHECK_IN_DELAY)}><Icon name="download" size={15}/>{waiting ? 'Guide in 2 seconds…' : 'Simulate download · 2 s'}</button>
      <button type="button" className="button button-primary" onClick={() => schedule(0)}>Open check-in<Icon name="arrow" size={15}/></button>
      {notice && <p className="firmware-feedback-preview-notice" role="status">{notice}</p>}
    </aside></>}
    {active && <DownloadedBuildCheckIn key={active.downloadedAt} memberId={memberId} record={active} preview startWithInstall={view === 'change' || needsInstall(active)} onClose={() => { showing.current = false; setActive(null) }}/>}
    {!framed && <><nav className="firmware-feedback-preview-paths" aria-label="Install paths">{[['', 'Octatrack USB sync'], ['card', 'Octatrack card file'], ['digitakt', 'Digitakt .syx']].map(([value, label]) => <a key={value} className="text-button" aria-current={(previewMachine ?? '') === value ? 'page' : undefined} href={'/?preview=firmware-feedback' + (value ? '&guide-machine=' + value : '')}>{label}</a>)}</nav>
    <a className="text-button" href="/?preview=reporting" onClick={event => { event.preventDefault(); window.location.assign(event.currentTarget.href) }}>Compare every reporting flow side by side →</a></>}
  </ReportingPreviewContext>
}
