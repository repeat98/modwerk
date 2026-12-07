import { useState } from 'react'
import { DEVICES_BY_ID, DT2_UNIT_ROUTE } from '../devices/registry'
import { ElektronTrialPanel } from '../components/ElektronTrialPanel'
import type { ElektronTrialClient } from '../engine/elektron/elektron-trial-client'
import { createMockDt2Client, TRIAL_MODULE, UNDO_SCENARIOS, type UndoScenario } from './dt2-trial-mock'
import '../devices/devices.css'
import './dt2-trial-preview.css'

export default function Dt2TrialPreview({ makeMock = createMockDt2Client }: {
  makeMock?: () => { client: ElektronTrialClient; setUndoScenario: (value: UndoScenario) => void }
}) {
  const [{ client, setUndoScenario }] = useState(makeMock)
  const [scenario, setScenario] = useState<UndoScenario>('standard')

  return <ElektronTrialPanel client={client} device={DEVICES_BY_ID['digitakt-ii']} route={DT2_UNIT_ROUTE}
    trialModuleName={TRIAL_MODULE} unitLabel="DT2-MOCK-01"
    header={<header className="hub-page-heading"><div><h1>Your Digitakt II</h1><p>Mock preview with Digitone II loader replies on Reconnect</p></div></header>}
    renderControls={disabled => <label className="dt2-trial-scenario">
      <span>Mock device</span>
      <select value={scenario} disabled={disabled} onChange={event => {
        const next = event.currentTarget.value as UndoScenario
        setUndoScenario(next)
        setScenario(next)
      }}>
        {UNDO_SCENARIOS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>} />
}
