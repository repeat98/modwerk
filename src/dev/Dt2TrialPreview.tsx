import { useEffect, useState } from 'react'
import { DEVICES_BY_ID } from '../devices/registry'
import { DT2_UNIT, ElektronUnit } from '../components/ModelCyclesUnit'
import type { ConfirmedTrialReading, ElektronTrialClient, TrialReading } from '../engine/elektron/elektron-trial-client'
import { createMockDt2Client, TRIAL_MODULE, UNDO_SCENARIOS, type UndoScenario } from './dt2-trial-mock'
import '../devices/devices.css'
import './dt2-trial-preview.css'

type Phase = 'reading' | 'ready' | 'trying' | 'undoing' | 'undo-unknown' | 'reconnecting' | 'read-failed'
type Review = 'restored' | 'reread' | 'new-session'
type ReconnectSession = TrialReading['session']['continuity'] | 'unconfirmed'

const RECONNECT_MESSAGES: Record<ReconnectSession, string> = {
  'same-session': 'Reconnected to the same session.',
  'new-session': 'New session detected.',
  'first-read': 'Device session read.',
  unconfirmed: 'Reconnect reply unconfirmed.',
}
type Control = {
  phase: Phase
  confirmed: ConfirmedTrialReading | null
  observed?: TrialReading
  review?: Review
  undoPending?: boolean
  reconnectSession?: ReconnectSession
}

function showReading(reading: TrialReading, confirmed: Control['confirmed'], undoPending = false): Control {
  if (reading.status === 'unconfirmed') return { phase: 'read-failed', confirmed, observed: reading, undoPending }
  let review: Review | undefined
  if (reading.session.continuity === 'new-session') review = 'new-session'
  else if (undoPending && confirmed?.activeSet.phase === 'trial') {
    review = reading.activeSet.phase === 'normal' && reading.activeSet.digest === confirmed.activeSet.rollback?.digest
      ? 'restored' : 'reread'
  }
  return { phase: 'ready', confirmed: reading, review }
}

function trialMessage({ phase, confirmed, review, undoPending }: Control): [title: string, detail: string] {
  switch (phase) {
    case 'reading': return ['Reading the box…', 'Checking the build and active modules.']
    case 'trying': return ['Starting trial…', `Loading ${TRIAL_MODULE} into RAM.`]
    case 'undoing': return ['Undoing trial…', 'Restoring the previous set and checking what is running.']
    case 'undo-unknown': return ['Undo result unknown', 'USB disconnected during Undo. Reconnect to check what’s on the box.']
    case 'reconnecting': return [undoPending ? 'Undo result unknown' : 'Reading the box…', 'Reading the box again to check what’s running…']
    case 'read-failed': return [undoPending ? 'Undo result unknown' : 'Active set unconfirmed', 'The box’s active set could not be confirmed. Reconnect to read it again.']
    case 'ready': {
      const active = confirmed?.activeSet
      if (active?.phase === 'trial') {
        const names = active.modules.filter(module => module.source === 'trial-ram').map(module => module.name)
        const running = names.length ? `Trial in RAM: ${names.join(', ')}.` : 'A trial is running from RAM.'
        const previous = active.rollback ? `the previous set: ${active.rollback.names.join(', ') || 'no modules'}` : 'the previous set'
        const undo = confirmed?.capabilities.undo ? `Undo restores ${previous}.` : 'Undo is unavailable on this build.'
        return ['Trial active', `${review ? 'Box checked. ' : ''}${running} ${undo}`]
      }
      if (review === 'restored') return ['Previous set restored', 'The box confirmed that the previous set is running.']
      if (review === 'new-session') return ['Box checked', 'The active modules were read from the new session.']
      if (review === 'reread') return ['Box checked', 'The module list shows what the box reported after Undo.']
      if (!confirmed?.capabilities.try) return ['Try unavailable', 'This connection does not support starting a RAM trial.']
      return [`Try ${TRIAL_MODULE}`, `Load ${TRIAL_MODULE} into RAM. You can undo the trial to restore the current set.`]
    }
  }
}

function Dt2TrialPanel({ control, scenario, setScenario, onTry, onUndo, onReconnect }: {
  control: Control
  scenario: UndoScenario
  setScenario: (scenario: UndoScenario) => void
  onTry: () => void
  onUndo: () => void
  onReconnect: () => void
}) {
  const { phase, confirmed, observed, reconnectSession } = control
  const stale = phase === 'undo-unknown' || phase === 'reconnecting' || phase === 'read-failed'
  const pending = phase === 'trying' || phase === 'undoing'
  const build = observed?.build ?? confirmed?.build
  const modules = confirmed?.activeSet.modules
  const trial = confirmed?.activeSet.phase === 'trial'
  const [title, detail] = trialMessage(control)
  const linkLabel = phase === 'undo-unknown' ? 'USB disconnected'
    : phase === 'reconnecting' ? 'Reconnecting…'
    : phase === 'read-failed' ? 'Device state unconfirmed'
    : phase === 'reading' ? 'Reading over USB…' : 'Connected via USB'
  const led = phase === 'undo-unknown' || phase === 'read-failed' ? 'leaving'
    : phase === 'reading' || phase === 'reconnecting' ? 'load' : 'on'

  const details = build && <dl className="hub-facts">
    <div><dt>Unit</dt><dd>DT2-MOCK-01</dd></div>
    <div><dt>OS</dt><dd>{build.os}</dd></div>
    <div><dt>{stale ? 'Last read base' : 'Base'}</dt><dd><code title={build.digest}>{build.digest.slice(0, 8)}</code></dd></div>
  </dl>
  return <ElektronUnit device={DEVICES_BY_ID['digitakt-ii']} kind={DT2_UNIT} connection={{ line: linkLabel, led, details }}
    header={<header className="hub-page-heading"><div><h1>Your Digitakt II</h1><p>Mock preview with Digitone II loader replies on Reconnect</p></div></header>}>
    <div className="dt2-trial-panel">
      <section className="hub-cell" aria-labelledby="dt2-inventory-title" aria-busy={phase === 'reading' || phase === 'reconnecting'}>
        <div className="hub-cell-head"><h3 id="dt2-inventory-title">{stale || pending ? 'Last confirmed set' : 'On the box'}</h3></div>
        {modules?.length ? <ul className="hub-unit-modules">
          {modules.map(module => {
            const inTrial = module.source === 'trial-ram'
            return <li key={module.id}>
              <span className={`unit-led is-${stale ? 'off' : inTrial ? 'load' : 'on'}`} aria-hidden="true" />
              <strong>{module.name}</strong>
              <small className={inTrial ? 'dt2-trial-ram' : undefined}>{inTrial ? 'Trial in RAM' : module.source === 'saved' ? 'Saved' : 'Active'}</small>
            </li>
          })}
        </ul> : <p className="dt2-trial-detail">{confirmed ? (stale || pending ? 'No modules in the last confirmed set.' : 'No modules running.') : stale ? 'No confirmed inventory.' : 'Reading active modules…'}</p>}
      </section>
      <section className="hub-cell dt2-trial-review" aria-labelledby="dt2-trial-title">
        <div className="dt2-trial-message" role="status">
          <h3 id="dt2-trial-title" className={stale ? 'dt2-trial-warning' : undefined}>{title}</h3>
          <p className="dt2-trial-detail">{detail}</p>
          {reconnectSession && phase !== 'reconnecting' &&
            <p className="dt2-trial-detail">{RECONNECT_MESSAGES[reconnectSession]}</p>}
        </div>
        <div className="dt2-trial-actions">
          {!stale && !trial && <button type="button" className="button button-primary" disabled={phase !== 'ready' || !confirmed?.capabilities.try} onClick={onTry}>Try</button>}
          <button type="button" className="button button-quiet" aria-describedby="dt2-keep-note" disabled>Keep</button>
          {!stale && <button type="button" className={`button button-${trial ? 'primary' : 'quiet'}`} disabled={phase !== 'ready' || !trial || !confirmed?.capabilities.undo} onClick={onUndo}>Undo</button>}
          {stale && <button type="button" className="button button-primary" disabled={phase === 'reconnecting'} onClick={onReconnect}>Reconnect</button>}
        </div>
        <p className="dt2-trial-note" id="dt2-keep-note">Keep requires a base that supports saving the set.</p>
      </section>
    </div>
    <label className="dt2-trial-scenario">
      <span>Mock device</span>
      <select value={scenario} disabled={phase !== 'ready'} onChange={event => setScenario(event.currentTarget.value as UndoScenario)}>
        {UNDO_SCENARIOS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  </ElektronUnit>
}

export default function Dt2TrialPreview({ makeMock = createMockDt2Client }: {
  makeMock?: () => { client: ElektronTrialClient; setUndoScenario: (value: UndoScenario) => void }
}) {
  const [{ client, setUndoScenario }] = useState(makeMock)
  const [scenario, setScenario] = useState<UndoScenario>('standard')
  const [control, setControl] = useState<Control>({ phase: 'reading', confirmed: null })
  const { confirmed } = control

  useEffect(() => {
    let active = true
    void client.read().then(reading => {
      if (active) setControl(showReading(reading, null))
    }, () => {
      if (active) setControl({ phase: 'read-failed', confirmed: null })
    })
    return () => { active = false }
  }, [client])

  async function refresh(mode: 'read' | 'reconnect', undoPending = false) {
    try {
      const reading = await client[mode](confirmed?.session.id)
      const next = showReading(reading, confirmed, undoPending)
      if (mode === 'reconnect') {
        next.reconnectSession = reading.status === 'unconfirmed' && reading.reason === 'session-changed-during-read'
          ? 'unconfirmed' : reading.session.continuity
      }
      setControl(next)
    } catch {
      setControl({ phase: 'read-failed', confirmed, undoPending, reconnectSession: mode === 'reconnect' ? 'unconfirmed' : undefined })
    }
  }

  async function runAction(action: 'tryInRam' | 'undo') {
    const undoPending = action === 'undo'
    setControl({ phase: undoPending ? 'undoing' : 'trying', confirmed })
    try {
      const result = await client[action]()
      if (result === 'acknowledged') return await refresh('read', undoPending)
      setControl({ phase: result === 'disconnected' && undoPending ? 'undo-unknown' : 'read-failed', confirmed, undoPending })
    } catch {
      setControl({ phase: 'read-failed', confirmed, undoPending })
    }
  }

  async function reconnect() {
    setControl({ ...control, phase: 'reconnecting' })
    await refresh('reconnect', control.undoPending)
  }

  return <Dt2TrialPanel control={control} scenario={scenario} setScenario={value => { setUndoScenario(value); setScenario(value) }}
    onTry={() => void runAction('tryInRam')} onUndo={() => void runAction('undo')} onReconnect={() => void reconnect()} />
}
