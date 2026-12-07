import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { DeviceProfile } from '../devices/registry'
import type { ConfirmedTrialReading, ElektronTrialClient, TrialReading } from '../engine/elektron/elektron-trial-client'
import { UnitFrame } from './ModelCyclesUnit'
import './elektron-trial-panel.css'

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

function trialMessage({ phase, confirmed, review, undoPending }: Control, trialModuleName: string): [title: string, detail: string] {
  switch (phase) {
    case 'reading': return ['Reading the box…', 'Checking the build and active modules.']
    case 'trying': return ['Starting trial…', `Loading ${trialModuleName} into RAM.`]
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
      return [`Try ${trialModuleName}`, `Load ${trialModuleName} into RAM. You can undo the trial to restore the current set.`]
    }
  }
}

const INITIAL_CONTROL: Control = { phase: 'reading', confirmed: null }

export function ElektronTrialPanel({ client, device, route, trialModuleName, unitLabel, header, renderControls }: {
  client: ElektronTrialClient
  device: DeviceProfile
  route: string
  trialModuleName: string
  unitLabel?: string
  header?: ReactNode
  renderControls?: (disabled: boolean) => ReactNode
}) {
  const [snapshot, setSnapshot] = useState({ client, control: INITIAL_CONTROL })
  const control = snapshot.client === client ? snapshot.control : INITIAL_CONTROL
  const { phase, confirmed, observed, reconnectSession } = control
  const requests = useRef({ generation: 0 })
  const inventoryTitle = useId(), trialTitle = useId(), keepNote = useId()

  useEffect(() => {
    const tracker = requests.current
    const request = ++tracker.generation
    function finish(control: Control) {
      if (tracker.generation === request) setSnapshot({ client, control })
    }
    void client.read().then(reading => finish(showReading(reading, null)),
      () => finish({ phase: 'read-failed', confirmed: null }))
    return () => { ++tracker.generation }
  }, [client])

  // A reply from an earlier client must never update the selected unit's panel.
  function publish(request: number, control: Control) {
    if (requests.current.generation === request) setSnapshot({ client, control })
  }

  async function refresh(request: number, mode: 'read' | 'reconnect', undoPending = false) {
    try {
      const reading = await client[mode](confirmed?.session.id)
      const next = showReading(reading, confirmed, undoPending)
      if (mode === 'reconnect') {
        next.reconnectSession = reading.status === 'unconfirmed' && reading.reason === 'session-changed-during-read'
          ? 'unconfirmed' : reading.session.continuity
      }
      publish(request, next)
    } catch {
      publish(request, { phase: 'read-failed', confirmed, undoPending, reconnectSession: mode === 'reconnect' ? 'unconfirmed' : undefined })
    }
  }

  async function runAction(action: 'tryInRam' | 'undo') {
    const request = ++requests.current.generation
    const undoPending = action === 'undo'
    publish(request, { phase: undoPending ? 'undoing' : 'trying', confirmed })
    try {
      const result = await client[action]()
      if (request !== requests.current.generation) return
      if (result === 'acknowledged') return await refresh(request, 'read', undoPending)
      publish(request, { phase: result === 'disconnected' && undoPending ? 'undo-unknown' : 'read-failed', confirmed, undoPending })
    } catch {
      publish(request, { phase: 'read-failed', confirmed, undoPending })
    }
  }

  async function reconnect() {
    const request = ++requests.current.generation
    publish(request, { ...control, phase: 'reconnecting' })
    await refresh(request, 'reconnect', control.undoPending)
  }

  const stale = phase === 'undo-unknown' || phase === 'reconnecting' || phase === 'read-failed'
  const pending = phase === 'trying' || phase === 'undoing'
  const build = observed?.build ?? confirmed?.build
  const modules = confirmed?.activeSet.modules
  const trial = confirmed?.activeSet.phase === 'trial'
  const [title, detail] = trialMessage(control, trialModuleName)
  const linkLabel = phase === 'undo-unknown' ? 'USB disconnected'
    : phase === 'reconnecting' ? 'Reconnecting…'
    : phase === 'read-failed' ? 'Device state unconfirmed'
    : phase === 'reading' ? 'Reading over USB…' : 'Connected via USB'
  const led = phase === 'undo-unknown' || phase === 'read-failed' ? 'leaving'
    : phase === 'reading' || phase === 'reconnecting' ? 'load' : 'on'

  const details = build && <dl className="hub-facts">
    {unitLabel && <div><dt>Unit</dt><dd>{unitLabel}</dd></div>}
    <div><dt>OS</dt><dd>{build.os}</dd></div>
    <div><dt>{stale ? 'Last read base' : 'Base'}</dt><dd><code title={build.digest}>{build.digest.slice(0, 8)}</code></dd></div>
  </dl>
  return <UnitFrame device={device} route={route} header={header} connection={{ line: linkLabel, led, details }}>
    <div className="elektron-trial-panel">
      <section className="hub-cell" aria-labelledby={inventoryTitle} aria-busy={phase === 'reading' || phase === 'reconnecting'}>
        <div className="hub-cell-head"><h3 id={inventoryTitle}>{stale || pending ? 'Last confirmed set' : 'On the box'}</h3></div>
        {modules?.length ? <ul className="hub-unit-modules">
          {modules.map(module => {
            const inTrial = module.source === 'trial-ram'
            return <li key={module.id}>
              <span className={`unit-led is-${stale ? 'off' : inTrial ? 'load' : 'on'}`} aria-hidden="true" />
              <strong>{module.name}</strong>
              <small className={inTrial ? 'elektron-trial-ram' : undefined}>{inTrial ? 'Trial in RAM' : module.source === 'saved' ? 'Saved' : 'Active'}</small>
            </li>
          })}
        </ul> : <p className="elektron-trial-detail">{confirmed ? (stale || pending ? 'No modules in the last confirmed set.' : 'No modules running.') : stale ? 'No confirmed inventory.' : 'Reading active modules…'}</p>}
      </section>
      <section className="hub-cell elektron-trial-review" aria-labelledby={trialTitle}>
        <div className="elektron-trial-message" role="status">
          <h3 id={trialTitle} className={stale ? 'elektron-trial-warning' : undefined}>{title}</h3>
          <p className="elektron-trial-detail">{detail}</p>
          {reconnectSession && phase !== 'reconnecting' &&
            <p className="elektron-trial-detail">{RECONNECT_MESSAGES[reconnectSession]}</p>}
        </div>
        <div className="elektron-trial-actions">
          {!stale && !trial && <button type="button" className="button button-primary" disabled={phase !== 'ready' || !confirmed?.capabilities.try} onClick={() => void runAction('tryInRam')}>Try</button>}
          <button type="button" className="button button-quiet" aria-describedby={keepNote} disabled>Keep</button>
          {!stale && <button type="button" className={`button button-${trial ? 'primary' : 'quiet'}`} disabled={phase !== 'ready' || !trial || !confirmed?.capabilities.undo} onClick={() => void runAction('undo')}>Undo</button>}
          {stale && <button type="button" className="button button-primary" disabled={phase === 'reconnecting'} onClick={() => void reconnect()}>Reconnect</button>}
        </div>
        <p className="elektron-trial-note" id={keepNote}>Keep requires a base that supports saving the set.</p>
      </section>
    </div>
    {renderControls?.(phase !== 'ready')}
  </UnitFrame>
}
