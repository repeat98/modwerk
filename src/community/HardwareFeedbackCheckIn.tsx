import { useEffect, useRef, useState } from 'react'
import { FirmwareFeedbackDialog } from '../components/FirmwareFeedbackDialog'
import { useCommunity } from './context'
import { watchHardwareCheckIn } from './hardware-check-in'
import { confirmedFeedback, FEEDBACK_CHANGED, feedbackId, justDownloaded, pendingFeedback, readHardwareFeedback, updateHardwareFeedback, type DownloadedBuild, type HardwareFeedback } from './hardware-feedback'
import { Icon } from '../components/Icon'
import { ModuleIssueDialog } from './ModuleIssueDialog'
import { ConfigurationReportDialog } from './ConfigurationReport'
import { downloadedMachine, downloadedReportContext } from './build-follow-up'
import { MODULE_STATISTICS_CHANGED } from './module-statistics'
import { saveWorkingReports } from './module-works-report'
import { api } from './api'
import type { ModuleStatistics } from './module-statistics'


/** App-wide, so the download page can stay open while the member flashes their device. */
export function HardwareFeedbackCheckIn({ enabled }: { enabled: boolean }) {
  const { session, preview } = useCommunity(), memberId = session.user?.verified ? session.user.id : ''
  if (!memberId || import.meta.env.DEV && preview) return null
  return <MemberHardwareCheckIn key={memberId} memberId={memberId} enabled={enabled}/>
}

function MemberHardwareCheckIn({ memberId, enabled }: { memberId: string; enabled: boolean }) {
  const [active, setActive] = useState<HardwareFeedback | null>(null), [startWithInstall, setStartWithInstall] = useState(false)
  const showing = useRef(false)
  useEffect(() => {
    return watchHardwareCheckIn(memberId, record => {
      showing.current = true; setActive(record); setStartWithInstall(justDownloaded(record))
    }, () => enabled && !showing.current && document.visibilityState === 'visible'
      && !document.querySelector('dialog[open], .notification-panel, .mobile-menu-panel, .library-machine-menu, .signup-welcome, .selection-warning')
      && !document.activeElement?.matches('input, textarea, select, [contenteditable="true"]'))
  }, [enabled, memberId])
  if (!active) return null
  return <DownloadedBuildCheckIn key={feedbackId(active)} memberId={memberId} record={active} startWithInstall={startWithInstall} onClose={() => { showing.current = false; setActive(null) }}/>
}

export function DownloadedBuildCheckIn({ memberId, record, onClose, preview = false, startWithInstall = false }: { memberId: string; record: HardwareFeedback; onClose: () => void; preview?: boolean; startWithInstall?: boolean }) {
  const isPreview = import.meta.env.DEV && preview
  const [statistics, setStatistics] = useState<readonly ModuleStatistics[] | null>(() => isPreview ? previewStatistics(record) : null)
  // Live needs the module's issue figures (moduleStage); without them the overview shows Studio only.
  useEffect(() => { if (isPreview) return; let cancelled = false; void api<ModuleStatistics[]>('/community/summary').then(value => { if (!cancelled) setStatistics(value) }).catch(() => {}); return () => { cancelled = true } }, [isPreview])
  const [reporting, setReporting] = useState(''), [issueReports, setIssueReports] = useState<string[]>([]), [reportingSet, setReportingSet] = useState(false)
  const machine = downloadedMachine(record)
  // Capture the pending choices once. Successful actions stay visible as confirmations until closing.
  const [pendingIds] = useState(() => pendingFeedback(record).map(module => module.id))
  function finish(action: 'dismiss' | 'later') { updateHardwareFeedback(memberId, record, action); onClose() }
  async function confirm(ids: string[]) {
    if (!isPreview) await saveWorkingReports(ids, record)
    updateHardwareFeedback(memberId, record, { completed: ids })
    if (!isPreview) window.dispatchEvent(new Event(MODULE_STATISTICS_CHANGED))
  }
  return <>
    <FirmwareFeedbackDialog build={record} pendingIds={pendingIds} issueReportedIds={issueReports} onConfirm={confirm} onReport={setReporting} onReportSet={machine && !isPreview ? () => setReportingSet(true) : undefined} statistics={statistics} startWithInstall={startWithInstall} onLater={() => finish('later')} onStopReminders={() => finish('dismiss')}/>
    {reporting && <ModuleIssueDialog id={reporting} build={record} preview={isPreview} onReported={() => {
      updateHardwareFeedback(memberId, record, { completed: reporting })
      setIssueReports(current => [...new Set([...current, reporting])])
    }} onClose={() => setReporting('')}/>}
    {reportingSet && machine && <ConfigurationReportDialog machine={machine} configurationId="downloaded-build" workspaceContext={downloadedReportContext(record)} onClose={() => setReportingSet(false)}/>}
  </>
}

/** Reopen the same downloaded build's overview without changing the active configuration or navigating. */
export function DownloadedBuildOverview({ build, className = 'configuration-section', preview = false }: { build: DownloadedBuild; className?: string; preview?: boolean }) {
  const { session } = useCommunity(), memberId = session.user?.verified ? session.user.id : ''
  const [active, setActive] = useState<HardwareFeedback | null>(null)
  if (!memberId || !build.modules.length) return null
  function open() {
    const record = readHardwareFeedback(memberId).find(item => feedbackId(item) === feedbackId(build))
    setActive(record ?? { ...build, downloadedAt: Date.now(), remindAt: 0, completed: confirmedFeedback(memberId, build), dismissed: false })
  }
  const count = build.modules.length + ' ' + (build.modules.length === 1 ? 'module' : 'modules')
  return <section className={className + ' downloaded-module-overview'}>
    <div><h2>{build.machine === 'Octatrack' ? 'Your modules on the Octatrack' : 'Your downloaded modules'}</h2><p className="service-note">What the {count} you {build.machine === 'Octatrack' ? 'last put on it' : 'downloaded'} do, how to use them and which are ready for the stage.</p></div>
    <button type="button" className="button button-quiet" aria-haspopup="dialog" onClick={open}>Open overview<Icon name="arrow" size={16}/></button>
    {active && <DownloadedBuildCheckIn key={feedbackId(active)} memberId={memberId} record={active} preview={preview} onClose={() => setActive(null)}/>}
  </section>
}

/** The Octatrack's way back to the overview: the build last synced or written for the card in this browser. */
export function OctatrackModulesOverview() {
  const { session } = useCommunity(), memberId = session.user?.verified ? session.user.id : ''
  const [build, setBuild] = useState(() => latestOctatrack(memberId))
  useEffect(() => {
    const update = () => setBuild(latestOctatrack(memberId))
    update(); window.addEventListener(FEEDBACK_CHANGED, update)
    return () => window.removeEventListener(FEEDBACK_CHANGED, update)
  }, [memberId])
  return build ? <DownloadedBuildOverview key={feedbackId(build)} build={build} className="hub-section"/> : null
}
const latestOctatrack = (memberId: string) => readHardwareFeedback(memberId).filter(item => item.machine === 'Octatrack').sort((a, b) => b.downloadedAt - a.downloadedAt)[0]

/** DEV previews: every module free of confirmed issues, so the Live picks show as they do on the live site. */
function previewStatistics(build: DownloadedBuild): ModuleStatistics[] {
  return build.modules.map(module => ({ module_id: module.id, average: null, count: 0, likes: 0, downloads: 0, downloadsStarted: null, confirmedIssues: 0 }))
}
