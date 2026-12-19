import { useState, type ReactNode } from 'react'
import App from '../App'
import { BuildFollowUp } from '../community/BuildFollowUp'
import { builtModules, downloadedReportContext } from '../community/build-follow-up'
import { DigiIssueReport } from '../community/DigiIssueReport'
import { IssueReport } from '../community/IssueReport'
import { ModuleFeedbackPanel } from '../community/ModuleFeedbackPanel'
import { ModuleIssueDialog } from '../community/ModuleIssueDialog'
import { ModuleWorksReportButton } from '../community/ModuleWorksReportButton'
import { FirmwareFeedbackDialog } from './FirmwareFeedbackDialog'
import { Icon } from './Icon'
import { ReportingPreviewContext } from './ReportingPreviewContext'
import '../community/forum.css'
import './reporting-preview.css'

const build = { machine: 'Octatrack', os: '1.40C', modules: builtModules(['miniverb', 'tapehead']) }
const digi = { machine: 'Digitakt', os: '1.54', modules: builtModules(['digitakt-digistring']) }
const digiReminder = { machine: 'Digitakt', os: '1.54', modules: builtModules(['digitakt-euclidean', 'digitakt-digiperform'], { euclidean: '1.1.5', digiperform: '0.1.3-experimental' }) }

export default function ReportingPreview({ modulePage = false }: { modulePage?: boolean }) {
  const reminder = new URLSearchParams(window.location.search).get('reminder')
  return <ReportingPreviewContext>{modulePage ? <App/> : reminder ? <main className="reporting-reminder-preview"><ReminderPreview machine={reminder}/></main> : <ReportingComparison/>}</ReportingPreviewContext>
}

function ReminderPreview({ machine = 'digitakt', pendingIds }: { machine?: string; pendingIds?: string[] }) {
  const [notice, setNotice] = useState('')
  const reminder = machine === 'octatrack' ? build : digiReminder
  return <>
    <section className="configuration-section hardware-feedback-reminder">
      <div className="section-title"><h2>Tried your {reminder.machine} modules?</h2><button type="button" className="icon-button" aria-label="Dismiss reminder preview" onClick={() => setNotice('Preview reminder dismissed.')}><Icon name="close" size={16}/></button></div>
      <BuildFollowUp {...reminder} pendingIds={pendingIds} embedded preview/>
      <button type="button" className="text-button hardware-feedback-later" onClick={() => setNotice('Preview snoozed until tomorrow. Nothing was scheduled.')}>Not yet — remind me tomorrow</button>
    </section>
    {notice && <p className="reporting-preview-notice" role="status">{notice}</p>}
  </>
}

function ReportingComparison() {
  const [reporting, setReporting] = useState(''), [revision, setRevision] = useState(0), [notice, setNotice] = useState('')
  return <main className="reporting-preview-page">
    <header className="reporting-preview-heading"><div><h1>One reporting flow, everywhere.</h1><p>Same wording, colors and short forms. Try every action below — nothing is sent or saved.</p></div><div><button type="button" className="button button-quiet" onClick={() => { setRevision(value => value + 1); setNotice('') }}>Reset previews</button><a className="button button-primary" href="/?preview=firmware-feedback" onClick={event => { event.preventDefault(); window.location.assign(event.currentTarget.href) }}>Try the delayed modal<Icon name="arrow" size={15}/></a><a className="text-button" href="/?preview=reporting-module#module/fm-synth" onClick={event => { event.preventDefault(); window.location.assign(event.currentTarget.href) }}>Open full module page<Icon name="arrow" size={15}/></a></div></header>
    {notice && <p className="reporting-preview-notice" role="status">{notice}</p>}
    <div className="reporting-preview-grid" key={revision}>
      <PreviewPanel number="01" title="Module page" description="One-click feedback beside the working count.">
        <ModuleFeedbackPanel workingCount={2} workingAction={<ModuleWorksReportButton id="miniverb"/>} onReportIssue={() => setReporting('miniverb')}/>
      </PreviewPanel>
      <PreviewPanel number="02" title="After a download" description="Confirm or report each module directly.">
        <BuildFollowUp {...build} preview/>
      </PreviewPanel>
      <PreviewPanel number="03" title="On a return visit" description="Only modules still waiting for feedback.">
        <ReminderPreview machine="octatrack" pendingIds={['tapehead']}/>
      </PreviewPanel>
      <PreviewPanel number="04" title="Delayed check-in modal" description="What each module does, Live or Studio, with feedback beside it.">
        <FirmwareFeedbackDialog build={build} inline onConfirm={async () => { setNotice('Preview working confirmation. Nothing was sent.') }} onReport={setReporting} onLater={() => setNotice('Preview closed: a reminder would come tomorrow. Nothing was scheduled.')} onStopReminders={() => setNotice('Preview reminders stopped for this build.')}/>
      </PreviewPanel>
      <PreviewPanel number="05" title="Octatrack issue form" description="Title, what happened and your model. Build attached.">
        <div className="module-issue-dialog reporting-preview-form"><div className="section-title"><h2>Report an issue · Mini Verb</h2></div><p className="service-note">Your downloaded modules and versions are already attached.</p><IssueReport id="miniverb" author="repeat98" embedded workspaceContext={downloadedReportContext(build)} preview/></div>
      </PreviewPanel>
      <PreviewPanel number="06" title="Digitakt / Digitone issue form" description="Same form, with the matching device and OS.">
        <div className="module-issue-dialog reporting-preview-form"><div className="section-title"><h2>Report an issue · STRING</h2></div><p className="service-note">Your downloaded modules and versions are already attached.</p><DigiIssueReport id="digitakt-digistring" embedded workspaceContext={downloadedReportContext(digi)} baseOs={digi.os} preview/></div>
      </PreviewPanel>
    </div>
    {reporting && <ModuleIssueDialog id={reporting} build={build} preview onClose={() => setReporting('')}/>}
  </main>
}

function PreviewPanel({ number, title, description, children }: { number: string; title: string; description: string; children: ReactNode }) {
  return <section className="reporting-preview-panel"><header><span>{number}</span><div><h2>{title}</h2><p>{description}</p></div></header><div className="reporting-preview-panel-body">{children}</div></section>
}
