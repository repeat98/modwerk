import { useContext, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { OctatrackLinkContext } from '../hooks/useOctatrackLink'
import { SUPPORT_ATTACHED_EVENTS, supportBase, supportLines } from './support-report'
import { createPortal } from 'react-dom'
import { Icon } from '../components/Icon'
import { DEVICES_BY_ID } from '../devices/registry'
import { isBetaModule } from '../catalog/availability'
import { post } from './api'
import { AuthorExpectations, BetaReportReminder, BugReportSuccess } from './BugReportNotice'
import { catalogModules, configurationSummary } from './configuration-report'
import { useCommunity } from './context'
import type { IssueContext, OtModel } from './issue-context'
import { ModelChoice } from './IssueReport'
import { refreshModuleIssues, type BugReportResult } from './issue-tracker'
import { MemberPrompt } from './MemberPrompt'
import { describeOtLog, OT_LOG_NAME } from './ot-log'
import { defaultConfigurationChoice, resolveReportConfiguration, type ResolvedConfiguration } from './report-configuration'
import { REPORT_OS, useWorkspaceReportContext, type WorkspaceReportContext } from './report-context'
import { useOtLogFile } from './useOtLogFile'

/**
 * Report a problem with a whole saved configuration, for when no single module is known to be at fault. No author is
 * pinged until it is narrowed down; a problem with one module belongs on that module's own page.
 */
export function ConfigurationReportDialog({ machine, configurationId, workspaceContext, onClose }: { machine: string; configurationId: string; workspaceContext?: WorkspaceReportContext; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useId(), success = useRef<HTMLDivElement>(null), logHelp = useId()
  const { session } = useCommunity(), savedWorkspace = useWorkspaceReportContext(machine), workspace = workspaceContext ?? savedWorkspace, device = DEVICES_BY_ID[machine]
  const { file, input: logInput, read: readLog, remove: removeLog } = useOtLogFile(), digi = machine !== 'octatrack'
  // The USB link fills in what it knows, all of it editable: what the Octatrack runs, the last error the page showed,
  // and its recent USB events, which the reporter sees and can remove before posting (support-report.ts). IDENTIFY names
  // the stock OS, not MKI or MKII, so the model stays the reporter's choice.
  const link = useContext(OctatrackLinkContext), usbLink = digi ? null : link
  const [attachment] = useState(() => usbLink?.supportAttachment?.(SUPPORT_ATTACHED_EVENTS))
  const [attach, setAttach] = useState(() => !!attachment?.events.length), lastError = usbLink?.trail?.lastError?.text ?? ''
  // What the unit runs isn't asked: a live USB link says USB, anything else is a Modwerk build.
  const [model, setModel] = useState<OtModel | ''>(''), flash = usbLink?.getState().identity ? 'usb' : 'flashed', uid = useId()
  const [extras, setExtras] = useState<('steps' | 'log')[]>([])
  const [sent, setSent] = useState<BugReportResult | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current, previousFocus = document.activeElement
    element?.showModal()
    element?.querySelector<HTMLInputElement>('input[name="title"]')?.focus()
    return () => { element?.close(); if (previousFocus instanceof HTMLElement) previousFocus.focus() }
  }, [])
  useEffect(() => { if (sent) success.current?.focus() }, [sent])
  // The saved configuration is named, never typed in. An attached log replaces it with what the device actually ran.
  const saved = workspace.configurations.find(item => item.id === configurationId)
  const resolved: ResolvedConfiguration = file.log
    ? resolveReportConfiguration(defaultConfigurationChoice([]), workspace, machine, file.log.summary)
    : { source: 'saved', name: saved?.name ?? '', modules: saved?.modules ?? [], keepStockFx2: saved?.keepStockFx2 ?? null, build: saved && saved.id === workspace.activeId ? workspace.build : '' }
  const catalogued = catalogModules(machine, resolved.modules), modules = resolved.modules.length
  const cannotSend = !catalogued.length

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || file.reading || cannotSend || !digi && !model) return
    setBusy(true); setError('')
    const form = event.currentTarget, fields = Object.fromEntries(new FormData(form)) as Record<string, string>
    try {
      if (fields.actual.length > 2000) throw new Error('Keep the description under 2,000 characters.')
      const context: IssueContext = digi
        ? { machine: machine as 'digitakt' | 'digitone', model: fields.model, flash: 'flashed', os: fields.os, moduleVersion: resolved.modules[0]?.version ?? '', modules: resolved.modules, keepStockFx2: null, build: '' }
        : { model: model as OtModel, flash, os: file.log?.summary.os ?? REPORT_OS, modules: resolved.modules, keepStockFx2: resolved.keepStockFx2, build: resolved.build }
      const result = await post<BugReportResult>('/configuration-reports', { title: fields.title, steps: fields.steps, expected: fields.expected, actual: fields.actual, context, visibility: 'forum', notifyUpdates: fields.notifyUpdates === 'on', ...(file.log ? { log: file.log.text } : {}), ...(!digi && attach && attachment?.events.length ? { usbEvents: attachment } : {}) })
      setSent(result)
      for (const module of catalogued) refreshModuleIssues(module.id)
      window.dispatchEvent(new Event('modwerk-module-updates'))
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to send the report.') } finally { setBusy(false) }
  }

  const deviceFields = digi
    ? <div className="issue-report-row">
      <label>{device.name}<select name="model" required defaultValue=""><option value="" disabled>Choose…</option>{(device.variants ?? [device.name]).map(variant => <option key={variant}>{variant}</option>)}</select></label>
      <label>Base OS<select name="os" required defaultValue=""><option value="" disabled>Choose…</option>{device.firmware?.releases.map(release => <option key={release}>{release}</option>)}</select></label>
    </div>
    : <div className="report-form-facts"><ModelChoice name={uid + 'model'} value={model} onChange={setModel} /></div>

  const count = configurationSummary(catalogued.length)
  return createPortal(<dialog ref={dialog} className="app-dialog module-issue-dialog configuration-report-dialog" aria-labelledby={heading} onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="configuration-report-head">
      <h2 id={heading}>Report a problem with this configuration</h2>
      <button type="button" className="icon-button" aria-label="Close report" onClick={onClose}><Icon name="close" size={18} /></button>
    </header>
    {sent ? <>
      <div className="configuration-report-body"><div ref={success} className="issue-report-success configuration-report-success" role="status" tabIndex={-1}><span className="configuration-report-check"><Icon name="check" size={18} /></span><div><BugReportSuccess report={sent} /></div></div></div>
      <footer className="configuration-report-footer"><div className="dialog-actions"><button type="button" className="button button-primary" onClick={onClose}>Close</button></div></footer>
    </> : !session.user?.verified ? <div className="configuration-report-body"><MemberPrompt /></div> : <form className="community-form configuration-report-form report-form" aria-busy={busy} onSubmit={event => void send(event)}>
      <div className="configuration-report-body">
        <BetaReportReminder beta={resolved.modules.some(module => isBetaModule(module.id))} />
        <p className="configuration-report-intro">For when you don’t know which module is to blame. If one clearly is, report it on its page.</p>
        <section className="configuration-report-config" aria-label="Configuration">
          <div className="configuration-report-config-head"><span>Configuration</span><strong>{file.log ? 'Read from ' + OT_LOG_NAME : resolved.name || 'Not saved'}</strong><small>{count}</small></div>
          {catalogued.length > 0
            ? <ul className="issue-report-chips" aria-label="Modules in the configuration">{catalogued.map(module => <li key={module.id}>{module.name} <span>{module.version}</span></li>)}</ul>
            : <p className="file-error" role="alert">This configuration has no catalog modules to report on. Add a module first.</p>}
          {modules > catalogued.length && catalogued.length > 0 && <p className="service-note">{modules - catalogued.length} {modules - catalogued.length === 1 ? 'module is' : 'modules are'} no longer in the catalog and cannot be notified.</p>}
        </section>
        <div className="report-form-box">
          <label className="sr-only" htmlFor={uid + 'title'}>Title</label>
          <input id={uid + 'title'} className="report-form-title" name="title" required maxLength={160} placeholder="Short title" autoComplete="off" />
          <hr className="report-form-rule" />
          <label className="sr-only" htmlFor={uid + 'actual'}>What went wrong?</label>
          <textarea id={uid + 'actual'} className="report-form-actual" name="actual" required maxLength={2000} rows={5} defaultValue={lastError} placeholder="What went wrong? Say what you did and what you heard or saw." />
        </div>
        {deviceFields}
        {!digi && !!attachment?.events.length && <section className="issue-report-usb" aria-label="USB events">
          {attach ? <>
            <p className="service-note"><strong>Attached: the last {attachment.events.length} USB events from this page.</strong> {attachment.unit ? 'Base ' + supportBase(attachment.unit) + '. ' : ''}Numbers and codes only, no module, set or project names.</p>
            <details className="issue-report-more"><summary>Show what is attached</summary><pre className="diagnostic-json">{supportLines(attachment).join('\n')}</pre></details>
            <button type="button" className="button button-quiet" disabled={busy} onClick={() => setAttach(false)}>Remove USB events</button>
          </> : <p className="service-note">USB events not attached. <button type="button" className="text-button" disabled={busy} onClick={() => setAttach(true)}>Attach them</button></p>}
        </section>}
        <label className="report-form-extra" hidden={!extras.includes('steps')}><span>Steps to reproduce</span>
          <textarea id={uid + 'steps'} name="steps" maxLength={3000} rows={3} placeholder={'1. Load a project with …\n2. Play both effects …\n3. Turn …'} /></label>
        <label className="report-form-extra" hidden={!extras.includes('steps')}><span>Expected result</span>
          <textarea name="expected" maxLength={1000} rows={2} placeholder="What should have happened" /></label>
        {!digi && extras.includes('log') && <section className="report-form-log" aria-label={'Attach ' + OT_LOG_NAME}>
          <p className="report-form-log-title">Attach {OT_LOG_NAME} <span>Best after a crash or freeze</span></p>
          <ol className="report-form-steps" id={logHelp}>
            <li>Stop, wait 30 s and save. Then <kbd>PROJECT</kbd> › SYSTEM › USB DISK MODE.</li>
            <li>Pick <strong>OCTAMOD.LOG</strong> and <strong>OCTAMOD1.LOG</strong> from the card’s top folder.</li>
            <li>Eject the card before leaving USB disk mode.</li>
          </ol>
          <label className="report-form-file">
            <input ref={logInput} id={uid + 'log'} className="sr-only" type="file" multiple accept=".log,.LOG,text/plain" disabled={busy} aria-describedby={logHelp} onChange={event => void readLog(Array.from(event.target.files ?? []))} />
            <Icon name="file" size={16} /><span>{file.reading ? 'Checking…' : file.log ? 'Choose other files' : 'Choose log files'}</span>
          </label>
          {file.log && <div className="report-form-log-ready">
            <p role="status"><Icon name="check" size={14} /><span><strong>{file.name}</strong> · {describeOtLog(file.log.summary)}</span></p>
            <button type="button" className="report-form-icon-button" aria-label={'Remove ' + file.name} disabled={busy} onClick={removeLog}><Icon name="close" size={14} /></button>
            {file.note && <p className="report-form-quiet">{file.note}</p>}
          </div>}
          {file.error && <p className="report-form-error" role="alert">{file.error} Try the other log, or post without one.</p>}
          <p className="report-form-quiet">Nothing is sent until you post.</p>
        </section>}
        <div className="report-form-extras">
          {!extras.includes('steps') && <button type="button" className="report-form-text-button" onClick={() => { setExtras(list => [...list, 'steps']); requestAnimationFrame(() => document.getElementById(uid + 'steps')?.focus()) }}><Icon name="plus" size={14} />Steps to reproduce</button>}
          {!digi && !extras.includes('log') && <button type="button" className="report-form-text-button" onClick={() => setExtras(list => [...list, 'log'])}><Icon name="plus" size={14} />Attach {OT_LOG_NAME}</button>}
        </div>
      </div>
      <footer className="configuration-report-footer">
        <div className="report-form-fine"><p className="configuration-report-notice">Posts a public GitHub issue under your username, with the module list, log and USB events. No firmware or personal details.</p><AuthorExpectations /></div>
        {error && <p className="file-error" role="alert">{error}</p>}
        <div className="configuration-report-submit">
          <label className="risk-accept"><input type="checkbox" name="notifyUpdates" defaultChecked />Follow new releases of {catalogued.length === 1 ? 'this module' : 'these ' + count}</label>
          <div className="configuration-report-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || file.reading || cannotSend}>{busy ? 'Posting…' : 'Post report'}</button></div>
        </div>
      </footer>
    </form>}
    {sent && error && <p className="file-error" role="alert">{error}</p>}
  </dialog>, document.body)
}
