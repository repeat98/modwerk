import { useEffect, useState } from 'react'
import { DeviceImage } from '../devices/DeviceImage'
import { DEVICES_BY_ID } from '../devices/registry'
import { createMockDt2Device, readDt2Snapshot, TRIAL_MODULE, UNDO_SCENARIOS, type Dt2Snapshot, type UndoScenario } from './dt2-trial-mock'
import '../devices/devices.css'
import '../components/octatrack-link.css'
import './dt2-trial-preview.css'

type Phase = 'reading' | 'ready' | 'trying' | 'undoing' | 'undo-unknown' | 'reconnecting' | 'read-failed'
type Review = 'restored' | 'reread' | 'restarted'
type Control = {
  phase: Phase
  confirmed: Dt2Snapshot | null
  review?: Review
  undoPending?: boolean
}

function reviewUndo(before: Dt2Snapshot, after: Dt2Snapshot): Review {
  if (after.hello.session !== before.hello.session) return 'restarted'
  return !after.trial && after.hello.active === before.trial?.previous?.digest ? 'restored' : 'reread'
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
      const trial = confirmed?.trial
      if (trial) {
        const running = trial.names.length ? `Trial in RAM: ${trial.names.join(', ')}.` : 'A trial is running from RAM.'
        const previous = trial.previous ? `the previous set: ${trial.previous.names.join(', ') || 'no modules'}` : 'the previous set'
        return ['Trial active', `${review ? 'Box checked. ' : ''}${running} Undo restores ${previous}.`]
      }
      if (review === 'restored') return ['Previous set restored', 'The box confirmed that the previous set is running.']
      if (review === 'restarted') return ['Box restarted', 'The active modules were read from the new session.']
      if (review === 'reread') return ['Box checked', 'The module list shows what the box reported after Undo.']
      return [`Try ${TRIAL_MODULE}`, `Load ${TRIAL_MODULE} into RAM. You can undo the trial to restore the current set.`]
    }
  }
}

export function Dt2TrialPanel({ control, scenario, setScenario, onTry, onUndo, onReconnect }: {
  control: Control
  scenario: UndoScenario
  setScenario: (scenario: UndoScenario) => void
  onTry: () => void
  onUndo: () => void
  onReconnect: () => void
}) {
  const { phase, confirmed } = control
  const stale = phase === 'undo-unknown' || phase === 'reconnecting' || phase === 'read-failed'
  const pending = phase === 'trying' || phase === 'undoing'
  const trial = confirmed?.trial
  const [title, detail] = trialMessage(control)
  const linkLabel = phase === 'undo-unknown' ? 'USB disconnected'
    : phase === 'reconnecting' ? 'Reconnecting…'
    : phase === 'read-failed' ? 'Device state unconfirmed'
    : phase === 'reading' ? 'Reading over USB…' : 'Connected via USB'
  const led = phase === 'undo-unknown' || phase === 'read-failed' ? 'leaving'
    : phase === 'reading' || phase === 'reconnecting' ? 'load' : 'on'

  return <main className="dt2-trial-preview">
    <div className="hub-page-heading"><div><h1>Try, Keep and Undo</h1><p>Digitakt II mock preview</p></div></div>
    <div className="hub-split dt2-trial-panel">
      <header className="hub-hero">
        <DeviceImage device={DEVICES_BY_ID['digitakt-ii']} eager />
        <div>
          <h2 className="hub-view-title">Digitakt II</h2>
          <p role="status"><span className={`unit-led is-${led}`} aria-hidden="true" />{linkLabel}</p>
          {confirmed && <dl className="hub-facts">
            <div><dt>Unit</dt><dd>{confirmed.unitId}</dd></div>
            <div><dt>OS</dt><dd>{confirmed.os}</dd></div>
            <div><dt>{stale ? 'Last read base' : 'Base'}</dt><dd><code>{confirmed.hello.base.slice(0, 8)}</code></dd></div>
          </dl>}
        </div>
      </header>
      <section className="hub-cell" aria-labelledby="dt2-inventory-title" aria-busy={phase === 'reading' || phase === 'reconnecting'}>
        <div className="hub-cell-head"><h3 id="dt2-inventory-title">{stale || pending ? 'Last confirmed set' : 'On the box'}</h3></div>
        {confirmed?.modules.length ? <ul className="hub-unit-modules">
          {confirmed.modules.map(module => {
            const inTrial = !!trial && !module.saved
            return <li key={module.module}>
              <span className={`unit-led is-${stale ? 'off' : inTrial ? 'load' : 'on'}`} aria-hidden="true" />
              <strong>{module.name || module.module}</strong>
              <small className={inTrial ? 'dt2-trial-ram' : undefined}>{inTrial ? 'Trial in RAM' : module.saved ? 'Saved' : 'Active'}</small>
            </li>
          })}
        </ul> : <p className="dt2-trial-detail">{confirmed ? 'No modules running.' : stale ? 'No confirmed inventory.' : 'Reading active modules…'}</p>}
      </section>
      <section className="hub-cell dt2-trial-review" aria-labelledby="dt2-trial-title">
        <div className="dt2-trial-message" role="status">
          <h3 id="dt2-trial-title" className={stale ? 'dt2-trial-warning' : undefined}>{title}</h3>
          <p className="dt2-trial-detail">{detail}</p>
        </div>
        <div className="dt2-trial-actions">
          {!stale && !trial && <button type="button" className="button button-primary" disabled={phase !== 'ready'} onClick={onTry}>Try</button>}
          <button type="button" className="button button-quiet" aria-describedby="dt2-keep-note" disabled>Keep</button>
          {!stale && <button type="button" className={`button button-${trial ? 'primary' : 'quiet'}`} disabled={!trial || pending} onClick={onUndo}>Undo</button>}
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
  </main>
}

export default function Dt2TrialPreview({ makeDevice = createMockDt2Device }: {
  makeDevice?: () => ReturnType<typeof createMockDt2Device>
}) {
  const [device] = useState(makeDevice)
  const [scenario, setScenario] = useState<UndoScenario>('standard')
  const [control, setControl] = useState<Control>({ phase: 'reading', confirmed: null })
  const { confirmed } = control

  useEffect(() => {
    let active = true
    void readDt2Snapshot(device).then(snapshot => {
      if (active) setControl({ phase: 'ready', confirmed: snapshot })
    }, () => {
      if (active) setControl({ phase: 'read-failed', confirmed: null })
    })
    return () => { active = false }
  }, [device])

  async function refresh(undoPending = false) {
    try {
      const snapshot = await readDt2Snapshot(device)
      setControl({ phase: 'ready', confirmed: snapshot, review: undoPending && confirmed ? reviewUndo(confirmed, snapshot) : undefined })
    } catch {
      setControl({ phase: 'read-failed', confirmed, undoPending })
    }
  }

  async function startTrial() {
    setControl({ phase: 'trying', confirmed })
    await device.tryInRam()
    await refresh()
  }

  async function undo() {
    setControl({ phase: 'undoing', confirmed })
    if (!await device.undo(scenario)) {
      setControl({ phase: 'undo-unknown', confirmed, undoPending: true })
      return
    }
    await refresh(true)
  }

  async function reconnect() {
    setControl({ phase: 'reconnecting', confirmed, undoPending: control.undoPending })
    device.reconnect()
    await refresh(control.undoPending)
  }

  return <Dt2TrialPanel control={control} scenario={scenario} setScenario={setScenario}
    onTry={() => void startTrial()} onUndo={() => void undo()} onReconnect={() => void reconnect()} />
}
