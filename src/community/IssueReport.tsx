import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { isBetaModule } from '../catalog/availability'
import recipes from '../catalog/module-sets.json'
import { Icon } from '../components/Icon'
import { post } from './api'
import { AuthorExpectations, BetaReportReminder, BugReportNotice, BugReportSuccess, ExistingIssues } from './BugReportNotice'
import { useCommunity } from './context'
import { DiscussionIssueDraft } from './DiscussionIssueDraft'
import { useDiscussionIssueDraft } from './discussion-issue-draft'
import { CONFIGURATION_REQUIRED } from './issue-context'
import type { IssueContext, OtModel } from './issue-context'
import { refreshModuleIssues, useIssueTracker, type BugReportResult } from './issue-tracker'
import { MemberPrompt } from './MemberPrompt'
import { describeOtLog, OT_LOG_MAX_BYTES, OT_LOG_NAME, OtLogError, parseOtLog } from './ot-log'
import type { OtLog } from './ot-log'
import { REPORT_OS, useWorkspaceReportContext } from './report-context'
import { defaultConfigurationChoice, resolveReportConfiguration, type ConfigurationChoice } from './report-configuration'
import { ReportConfiguration } from './ReportConfiguration'
import { ReportNotifications } from './ReportNotifications'
import { useOpenIssueReport } from './useOpenIssueReport'
import { DiagnosticsInvitation } from '../components/DiagnosticsInvitation'
import { diagnosticPreference, subscribeDiagnosticPreference } from './octatrack-diagnostics'
import type { WorkspaceReportContext } from './report-context'
import './report-form.css'

const MODELS: [OtModel, string][] = [['mk1', 'MKI'], ['mk2', 'MKII'], ['unknown', 'Not sure']]

/** The Octatrack model as one segmented choice; the configuration report uses it too. */
export function ModelChoice({ name, value, onChange }: { name: string; value: OtModel | ''; onChange: (value: OtModel) => void }) {
  return <fieldset className="report-form-fact">
    <legend>Octatrack</legend>
    <div className="report-form-segments">{MODELS.map(([key, label], index) =>
      <label key={key}><input type="radio" name={name} value={key} required={index === 0} checked={value === key} onChange={() => onChange(key)} /><span>{label}</span></label>)}
    </div>
  </fieldset>
}
type Extra = 'steps' | 'expected' | 'log'
const plural = (count: number) => count + (count === 1 ? ' module' : ' modules')

export type IssueReportProps = { id: string; author: string; openRequest?: number; embedded?: boolean; workspaceContext?: WorkspaceReportContext; baseOs?: string; preview?: boolean; onReported?: () => void }

/** One box for the title and what went wrong, the Octatrack model, the module list that goes with it, extras on demand.
 * It doesn't ask what the unit runs (the module list and log say it), so it sends the generic `flashed`. */
export function IssueReport({ id, author, openRequest = 0, embedded = false, workspaceContext, baseOs = REPORT_OS, preview = false, onReported }: IssueReportProps) {
  const { session, preview: contextPreview } = useCommunity(), isPreview = import.meta.env.DEV && (preview || contextPreview)
  const report = useRef<HTMLDetailsElement>(null), title = useRef<HTMLInputElement>(null), actual = useRef<HTMLTextAreaElement>(null), success = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null), readRequest = useRef(0), uid = useId()
  useOpenIssueReport(report, title, openRequest)
  const { draft, clearDraft } = useDiscussionIssueDraft(id, report)
  const savedWorkspace = useWorkspaceReportContext(), workspace = workspaceContext ?? savedWorkspace
  const [opened, setOpened] = useState(embedded), tracker = useIssueTracker(id, opened)
  const [model, setModel] = useState<OtModel | ''>('')
  const [log, setLog] = useState<OtLog | null>(null), [logError, setLogError] = useState('')
  const [reading, setReading] = useState(false), [logName, setLogName] = useState(''), [logNote, setLogNote] = useState('')
  const [sent, setSent] = useState<BugReportResult | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [formKey, setFormKey] = useState(0), [follow, setFollow] = useState(true)
  const [extras, setExtras] = useState<Extra[]>([]), [editing, setEditing] = useState(false), [inviting, setInviting] = useState(false)
  const diagnostics = useSyncExternalStore(subscribeDiagnosticPreference, diagnosticPreference, diagnosticPreference)
  // A module set has no module of its own to check for; its modules are ticked when the reporter names the configuration by hand.
  const reportedModule = id.startsWith('remix-') ? '' : id
  const [configuration, setConfiguration] = useState<ConfigurationChoice>(() => defaultConfigurationChoice(reportedModule ? [id] : recipes.find(recipe => 'remix-' + recipe.id === id)?.moduleIds ?? []))
  const resolved = resolveReportConfiguration(configuration, workspace, 'octatrack', log?.summary ?? null)
  const missing = !!reportedModule && resolved.source !== 'none' && !resolved.modules.some(item => item.id === reportedModule)
  const showConfiguration = editing || resolved.source === 'none'
  useEffect(() => { if (sent) { success.current?.focus(); report.current?.scrollIntoView({ block: 'start' }) } }, [sent])
  useEffect(() => { if (formKey) actual.current?.focus() }, [formKey])

  async function readLogs(files: File[]) {
    const request = ++readRequest.current
    setLog(null); setLogError(''); setLogNote(''); setReading(true)
    try {
      if (files.length > 2) throw new OtLogError('Choose OCTAMOD.LOG and, if present, OCTAMOD1.LOG. Two files are enough.')
      const valid: { file: File; log: OtLog }[] = [], rejected: string[] = []
      for (const file of files) {
        try {
          if (file.size > OT_LOG_MAX_BYTES) throw new OtLogError('This file is larger than 64 KB. Choose a log from the top folder of the card.')
          valid.push({ file, log: parseOtLog(new Uint8Array(await file.arrayBuffer())) })
        } catch (error) { rejected.push(file.name + ': ' + (error instanceof Error ? error.message : 'Could not read this file.')) }
      }
      if (request !== readRequest.current) return
      // Card file dates can be wrong if the device clock is unset: show the choice and allow either file on its own.
      valid.sort((a, b) => b.file.lastModified - a.file.lastModified)
      if (valid.length) {
        setLog(valid[0].log); setLogName(valid[0].file.name)
        setLogNote(rejected.length ? 'The other file could not be checked; using this complete log.' : valid.length > 1 ? 'Using the complete log with the newest file date. Choose either file on its own to change this.' : '')
      } else if (rejected.length) setLogError(rejected.join(' '))
    } catch (error) { if (request === readRequest.current) setLogError(error instanceof Error ? error.message : 'Unable to read the log.') }
    finally { if (request === readRequest.current) setReading(false) }
  }
  function removeLog() {
    ++readRequest.current; setReading(false); setLog(null); setLogError(''); setLogNote('')
    if (fileInput.current) fileInput.current.value = ''
  }
  /** A fresh form for the next bug; the Octatrack model and follow choice stay as answered. */
  function reportAnother() { removeLog(); setSent(null); setError(''); setExtras([]); setEditing(false); setFormKey(key => key + 1) }
  function reveal(extra: Extra) {
    setExtras(list => [...list, extra])
    // Focus the revealed field once it is shown.
    requestAnimationFrame(() => document.getElementById(uid + extra)?.focus())
  }
  async function send(form: HTMLFormElement) {
    if (!model || reading || busy) return
    setBusy(true); setError('')
    const fields = Object.fromEntries(new FormData(form)) as Record<string, string>
    if (isPreview) { setSent({ id: 'local-preview', author, github: 'none', githubUrl: null, forumThreadId: null }); setBusy(false); onReported?.(); return }
    if (fields.actual.length > 2000) { setError('Keep the description under 2,000 characters. Your complete discussion draft is available above for reference.'); setBusy(false); return }
    if (!log && !resolved.modules.length) { setError(CONFIGURATION_REQUIRED); setEditing(true); setBusy(false); return }
    // With a log the Worker reads the configuration from the log itself; this mirrors what the form showed.
    const context: IssueContext = { model, flash: 'flashed', os: log?.summary.os ?? baseOs, modules: resolved.modules, keepStockFx2: resolved.keepStockFx2, build: resolved.build }
    try {
      const result = await post<BugReportResult>('/modules/' + id + '/issues', { title: fields.title, steps: fields.steps, expected: fields.expected, actual: fields.actual, context, visibility: 'forum', notifyUpdates: fields.notifyUpdates === 'on', ...(log ? { log: log.text } : {}) })
      onReported?.()
      refreshModuleIssues(id)
      setSent(result)
      setFollow(fields.notifyUpdates === 'on')
      window.dispatchEvent(new Event('modwerk-module-updates'))
      clearDraft()
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to send issue.') }
    finally { setBusy(false) }
  }

  const os = log?.summary.os ?? baseOs
  const source = resolved.source === 'log' ? 'the build in ' + logName : resolved.source === 'saved' ? '“' + resolved.name + '”' : 'your module list'

  return <details ref={report} className="issue-report report-form" open={embedded || undefined} onToggle={event => { if (event.currentTarget.open) { setOpened(true); actual.current?.focus() } }}>
    <summary><span className="report-form-summary-title">Report an issue</span><span className="report-form-summary-for">to @{author}</span></summary>
    {sent ? <div ref={success} className="report-form-success" role="status" tabIndex={-1}>
      <BugReportSuccess report={sent} onReportAnother={reportAnother} />
    </div> : !session.user?.verified ? <MemberPrompt /> :
      <form key={formKey} className="report-form-body" aria-busy={busy} onSubmit={event => { event.preventDefault(); void send(event.currentTarget) }}>
        <BetaReportReminder beta={isBetaModule(id)} />
        {!embedded && <div className="report-form-existing"><ExistingIssues id={id} tracker={tracker} /></div>}
        {draft && <DiscussionIssueDraft body={draft.body} />}

        <div className="report-form-box">
          <label className="sr-only" htmlFor={uid + 'title'}>Title</label>
          <input ref={title} id={uid + 'title'} className="report-form-title" name="title" required maxLength={160} defaultValue={draft?.title ?? ''} placeholder="Short title" autoComplete="off" />
          <hr className="report-form-rule" />
          <label className="sr-only" htmlFor={uid + 'actual'}>What went wrong?</label>
          <textarea ref={actual} id={uid + 'actual'} className="report-form-actual" name="actual" required maxLength={2000} rows={5} defaultValue={draft?.body ?? ''} placeholder="What went wrong? Say what you did and what you heard or saw." />
        </div>

        <div className="report-form-facts">
          <ModelChoice name={uid + 'model'} value={model} onChange={setModel} />
        </div>

        <div className={'report-form-sends' + (missing || resolved.source === 'none' ? ' is-caution' : '')}>
          {missing || resolved.source === 'none' ? <Icon name="warn" size={14} /> : <span className="report-form-dot" aria-hidden="true" />}
          <p>{resolved.source === 'none' ? 'Pick the modules you’re running' : missing ? 'This module isn’t in ' + source : <>Sends {source}<span aria-hidden="true"> · </span>{plural(resolved.modules.length)}<span aria-hidden="true"> · </span>OS {os}</>}</p>
          {resolved.source !== 'none' && <button type="button" className="report-form-text-button" aria-expanded={editing} aria-controls={uid + 'configuration'} onClick={() => setEditing(open => !open)}>{editing ? 'Done' : 'Change'}</button>}
        </div>
        {showConfiguration && <div id={uid + 'configuration'} className="report-form-configuration">
          <ReportConfiguration machine="octatrack" moduleId={reportedModule} workspace={workspace} log={log?.summary ?? null} value={configuration} onChange={setConfiguration} disabled={busy} os={baseOs} />
        </div>}

        <label className="report-form-extra" hidden={!extras.includes('steps')}><span>Steps to reproduce</span>
          <textarea id={uid + 'steps'} name="steps" maxLength={3000} rows={3} placeholder={'1. Load a project with …\n2. Set FX1 to …\n3. Turn …'} /></label>
        <label className="report-form-extra" hidden={!extras.includes('expected')}><span>Expected result</span>
          <textarea id={uid + 'expected'} name="expected" maxLength={1000} rows={2} placeholder="What should have happened" /></label>
        {extras.includes('log') && <section className="report-form-log" aria-labelledby={uid + 'logtitle'}>
          <p className="report-form-log-title" id={uid + 'logtitle'}>Attach {OT_LOG_NAME} <span>Best after a crash or freeze</span></p>
          <ol className="report-form-steps" id={uid + 'loghelp'}>
            <li>Stop, wait 30 s and save. Then <kbd>PROJECT</kbd> › SYSTEM › USB DISK MODE.</li>
            <li>Pick <strong>OCTAMOD.LOG</strong> and <strong>OCTAMOD1.LOG</strong> from the card’s top folder.</li>
            <li>Eject the card before leaving USB disk mode.</li>
          </ol>
          {/* Stays visible with a log: the note may ask the reporter to choose one file on its own. */}
          <label className="report-form-file">
            <input ref={fileInput} id={uid + 'log'} className="sr-only" type="file" multiple accept=".log,.LOG,text/plain" disabled={busy} aria-describedby={uid + 'loghelp'} onChange={event => void readLogs(Array.from(event.target.files ?? []))} />
            <Icon name="file" size={16} /><span>{reading ? 'Checking…' : log ? 'Choose other files' : 'Choose log files'}</span>
          </label>
          {reading && <p className="sr-only" role="status">Checking your log on this device…</p>}
          {log && <div className="report-form-log-ready">
            <p role="status"><Icon name="check" size={14} /><span><strong>{logName}</strong> · {describeOtLog(log.summary)}</span></p>
            <button type="button" className="report-form-icon-button" aria-label={'Remove ' + logName} disabled={busy} onClick={removeLog}><Icon name="close" size={14} /></button>
            {logNote && <p className="report-form-quiet">{logNote}</p>}
            <details className="report-form-preview"><summary>Preview the log</summary><pre tabIndex={0}>{log.text.trimEnd()}</pre></details>
          </div>}
          {logError && <p className="report-form-error" role="alert">{logError} Try the other log, or post without one.</p>}
          <p className="report-form-quiet">Nothing is sent until you post.</p>
        </section>}

        {extras.length < 3 && <div className="report-form-extras">
          {!extras.includes('steps') && <button type="button" className="report-form-text-button" onClick={() => reveal('steps')}><Icon name="plus" size={14} />Steps to reproduce</button>}
          {!extras.includes('expected') && <button type="button" className="report-form-text-button" onClick={() => reveal('expected')}><Icon name="plus" size={14} />Expected result</button>}
          {!extras.includes('log') && <button type="button" className="report-form-text-button" onClick={() => reveal('log')}><Icon name="plus" size={14} />Attach {OT_LOG_NAME}</button>}
        </div>}

        {diagnostics.available && diagnostics.ready && !diagnostics.enabled && <p className="report-form-diagnostics">
          <span>Crashes reach the developers by themselves when you share diagnostics.</span>
          <button type="button" className="report-form-text-button" onClick={() => setInviting(true)}>Share diagnostics</button>
        </p>}
        {inviting && <DiagnosticsInvitation onClose={() => setInviting(false)} preview={isPreview} />}
        {error && <p className="report-form-error" role="alert">{error}</p>}
        <div className="report-form-footer">
          <ReportNotifications id={id} defaultChecked={follow} />
          <button className="button button-primary" disabled={busy || reading}>{busy ? 'Posting…' : 'Post report'}</button>
        </div>
        <div className="report-form-fine">
          {isPreview ? <p>Local preview — nothing is sent.</p> : <><BugReportNotice tracker={tracker} /><AuthorExpectations /></>}
        </div>
      </form>}
  </details>
}
