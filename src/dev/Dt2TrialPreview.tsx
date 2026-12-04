import { useEffect, useState } from 'react'
import { DeviceImage } from '../devices/DeviceImage'
import { DEVICES_BY_ID } from '../devices/registry'
import { createMockDt2Device, TRIAL_MODULE, UNDO_SCENARIOS, type Dt2Snapshot, type UndoScenario } from './dt2-trial-mock'
import '../devices/devices.css'
import '../components/octatrack-link.css'
import './dt2-trial-preview.css'

type Phase = 'reading' | 'ready' | 'trying' | 'undoing' | 'undo-unknown' | 'reconnecting'
type Review = 'restored' | 'reread'
type Control = {
  phase: Phase
  confirmed: Dt2Snapshot | null
  review?: Review
}

function trialMessage({ phase, confirmed, review }: Control): [title: string, detail: string] {
  switch (phase) {
    case 'reading': return ['Reading the box…', 'Checking the build and active modules.']
    case 'trying': return ['Starting trial…', `Loading ${TRIAL_MODULE} into RAM.`]
    case 'undoing': return ['Undoing trial…', 'Restoring the previous set and checking what is running.']
    case 'undo-unknown': return ['Undo result unknown', 'USB disconnected during Undo. Reconnect to check what’s on the box.']
    case 'reconnecting': return ['Undo result unknown', 'Reading the box again to check what’s running…']
    case 'ready': {
      const trial = confirmed?.trial
      if (trial) return ['Trial active', `${review === 'reread' ? 'Box checked. ' : ''}${trial.module} is running from RAM. Undo restores the previous set: ${trial.previous.join(', ') || 'no modules'}.`]
      if (review === 'restored') return ['Previous set restored', 'The box confirmed that the previous set is running.']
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
  const stale = phase === 'undo-unknown' || phase === 'reconnecting'
  const pending = phase === 'trying' || phase === 'undoing'
  const trial = confirmed?.trial
  const [title, detail] = trialMessage(control)
  const linkLabel = phase === 'undo-unknown' ? 'USB disconnected'
    : phase === 'reconnecting' ? 'Reconnecting…'
    : phase === 'reading' ? 'Reading over USB…' : 'Connected via USB'
  const led = phase === 'undo-unknown' ? 'leaving' : phase === 'reading' || phase === 'reconnecting' ? 'load' : 'on'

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
            <div><dt>{stale ? 'Last read base' : 'Base'}</dt><dd><code>{confirmed.build}</code></dd></div>
          </dl>}
        </div>
      </header>
      <section className="hub-cell" aria-labelledby="dt2-inventory-title" aria-busy={phase === 'reading' || phase === 'reconnecting'}>
        <div className="hub-cell-head"><h3 id="dt2-inventory-title">{stale || pending ? 'Last confirmed set' : 'On the box'}</h3></div>
        {confirmed?.modules.length ? <ul className="hub-unit-modules">
          {confirmed.modules.map(module => {
            const inTrial = module === trial?.module
            return <li key={module}>
              <span className={`unit-led is-${stale ? 'off' : inTrial ? 'load' : 'on'}`} aria-hidden="true" />
              <strong>{module}</strong>
              <small className={inTrial ? 'dt2-trial-ram' : undefined}>{inTrial ? 'Trial in RAM' : 'Saved'}</small>
            </li>
          })}
        </ul> : <p className="dt2-trial-detail">{confirmed ? 'No modules running.' : 'Reading active modules…'}</p>}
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
    void device.read().then(snapshot => {
      if (active) setControl({ phase: 'ready', confirmed: snapshot })
    })
    return () => { active = false }
  }, [device])

  async function startTrial() {
    setControl({ phase: 'trying', confirmed })
    await device.tryInRam()
    setControl({ phase: 'ready', confirmed: await device.read() })
  }

  async function undo() {
    setControl({ phase: 'undoing', confirmed })
    if (!await device.undo(scenario)) {
      setControl({ phase: 'undo-unknown', confirmed })
      return
    }
    setControl({ phase: 'ready', confirmed: await device.read(), review: 'restored' })
  }

  async function reconnect() {
    setControl({ phase: 'reconnecting', confirmed })
    device.reconnect()
    const snapshot = await device.read()
    setControl({ phase: 'ready', confirmed: snapshot, review: snapshot.trial ? 'reread' : 'restored' })
  }

  return <Dt2TrialPanel control={control} scenario={scenario} setScenario={setScenario}
    onTry={() => void startTrial()} onUndo={() => void undo()} onReconnect={() => void reconnect()} />
}
