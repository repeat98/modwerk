// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useEffect, useState } from 'react'
import { PAUSED_MODULE_IDS, PAUSED_MODULE_NOTICES } from '../catalog/availability'
import { MODULES } from '../catalog/modules'
import { useCommunity } from './context'
import { ForumTime } from './ForumTime'
import { defaultPauseNotice, listedModulePauses, loadModulePauses, pauseModule, resumeModule, useModulePauses } from './module-pauses'

const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

/** The reason and explanation a pause shows on the module's page, prefilled; Pause downloads sends them. */
function PauseForm({ id, name, onDone, onCancel }: { id: string; name: string; onDone?: () => void; onCancel?: () => void }) {
  const start = defaultPauseNotice(name)
  const [reason, setReason] = useState(start.reason), [detail, setDetail] = useState(start.detail), [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function submit() {
    setBusy(true); setError('')
    try { await pauseModule(id, reason, detail); onDone?.() } catch (failure) { setError(message(failure, 'The module could not be paused.')) } finally { setBusy(false) }
  }
  return <form className="community-form module-pause-form" onSubmit={event => { event.preventDefault(); void submit() }}>
    <label>Reason, shown on the locked add button<input value={reason} onChange={event => setReason(event.target.value)} required minLength={3} maxLength={80} disabled={busy}/></label>
    <label>Explanation for musicians<textarea value={detail} onChange={event => setDetail(event.target.value)} required minLength={10} maxLength={600} rows={3} disabled={busy}/></label>
    {error && <p className="file-error" role="alert">{error}</p>}
    <div className="forum-actions">
      <button className="button button-primary" disabled={busy}>{busy ? 'Pausing…' : 'Pause downloads'}</button>
      {onCancel && <button type="button" className="button button-quiet" disabled={busy} onClick={onCancel}>Cancel</button>}
    </div>
  </form>
}

function ResumeButton({ id, name }: { id: string; name: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function resume() {
    setBusy(true); setError('')
    try { await resumeModule(id) } catch (failure) { setError(message(failure, 'The module could not be resumed.')) } finally { setBusy(false) }
  }
  return <>
    <button type="button" className="button button-quiet" disabled={busy} aria-label={'Resume downloads of ' + name} onClick={() => void resume()}>{busy ? 'Resuming…' : 'Resume downloads'}</button>
    {error && <p className="file-error" role="alert">{error}</p>}
  </>
}

/** On an Octatrack module's page, for administrators only: pause its downloads, or resume them. */
export function ModulePauseAdmin({ id, name }: { id: string; name: string }) {
  const { session } = useCommunity(), pauses = useModulePauses()
  const [open, setOpen] = useState(false)
  if (!session.admin) return null
  const paused = pauses[id]
  return <div className="module-pause-admin" aria-label="Administrator">
    {PAUSED_MODULE_IDS.includes(id) ? <p className="service-note">Admin: paused in <code>src/catalog/availability.ts</code>. Resume it there.</p>
      : paused ? <><p className="service-note">Admin: downloads are paused. Musicians see “{paused.reason}”.</p><ResumeButton id={id} name={name}/></>
      : open ? <PauseForm id={id} name={name} onDone={() => setOpen(false)} onCancel={() => setOpen(false)}/>
      : <button type="button" className="button button-quiet" onClick={() => setOpen(true)}>Pause downloads</button>}
  </div>
}

/** Admin workspace → Paused modules: every paused Octatrack module, and a picker to pause another. */
export function ModulePausesPanel() {
  const pauses = useModulePauses()
  const [loadError, setLoadError] = useState(''), [loading, setLoading] = useState(true), [picked, setPicked] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void loadModulePauses(controller.signal).catch(error => { if (!controller.signal.aborted) setLoadError(message(error, 'Unable to load the paused modules.')) }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])
  const name = (id: string) => MODULES.find(module => module.id === id)?.name ?? id
  const site = listedModulePauses().filter(pause => pauses[pause.moduleId])
  const unpaused = MODULES.filter(module => !PAUSED_MODULE_IDS.includes(module.id) && !pauses[module.id]).sort((a, b) => a.name.localeCompare(b.name))
  const pickedModule = unpaused.find(module => module.id === picked)
  return <section className="configuration-section module-pauses-panel">
    <div className="section-title"><h2>Paused modules{!loading && <span className="subtle">{site.length + PAUSED_MODULE_IDS.length}</span>}</h2></div>
    <p className="service-note">A paused module stays in the library with its add button locked and your explanation beside it. Nobody can add, build, sync or download it until you resume it. Sets that already hold it must remove it first.</p>
    {loading && <p role="status">Loading paused modules…</p>}
    {loadError && <p className="file-error" role="alert">{loadError}</p>}
    <ul className="module-pauses-list">
      {site.map(pause => <li key={pause.moduleId}>
        <div><a href={'#module/' + pause.moduleId}><strong>{name(pause.moduleId)}</strong></a> <span className="subtle">paused <ForumTime value={pause.pausedAt} relative/></span><p>{pause.reason}</p></div>
        <ResumeButton id={pause.moduleId} name={name(pause.moduleId)}/>
      </li>)}
      {PAUSED_MODULE_IDS.map(id => <li key={id}>
        <div><a href={'#module/' + id}><strong>{name(id)}</strong></a> <span className="subtle">paused in code</span><p>{PAUSED_MODULE_NOTICES[id]?.reason ?? 'Hidden from the library'}</p></div>
        <span className="subtle">Resume in <code>src/catalog/availability.ts</code></span>
      </li>)}
    </ul>
    <h3>Pause a module</h3>
    <label className="module-pause-picker">Module
      <select value={picked} onChange={event => setPicked(event.target.value)}>
        <option value="">Choose a module…</option>
        {unpaused.map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
      </select>
    </label>
    {pickedModule && <PauseForm key={pickedModule.id} id={pickedModule.id} name={pickedModule.name} onDone={() => setPicked('')}/>}
  </section>
}
