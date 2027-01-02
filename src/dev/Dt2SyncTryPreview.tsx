import { useEffect, useMemo, useState } from 'react'
import { CommunityContext } from '../community/context'
import { LoadDialog } from '../components/LoadDialog'
import { DT2_SYNC } from '../components/sync-machine'
import { useOctatrackLink } from '../hooks/useOctatrackLink'
import { dt2Inventory, prepareDt2Set } from '../engine/elektron/dt2-module-set'
import { dt2TrialTester, simulatedDt2Trial, trialIds, trialPackage } from '../engine/test-fixtures/dt2-module-trial'

const community = { session: dt2TrialTester, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {}, preview: true }
const target = { name: 'Live set', moduleIds: [...trialIds] }

export default function Dt2SyncTryPreview() {
  const [open, setOpen] = useState(true)
  const query = new URLSearchParams(location.search)
  const drop = query.get('drop'), hold = query.has('hold')
  const unit = useMemo(() => {
    const device = simulatedDt2Trial(drop === 'before' || drop === 'after' ? drop : undefined)
    if (drop) device.seed(trialPackage('track-names'))
    return device
  }, [drop])
  const { link } = unit
  useEffect(() => { void link.connect() }, [link])
  const state = useOctatrackLink(link)
  useEffect(() => {
    if (drop !== 'trial' || !state.dt2Trial) return
    const disconnect = setTimeout(() => unit.detach(), 600)
    return () => clearTimeout(disconnect)
  }, [drop, state.dt2Trial, unit])
  useEffect(() => {
    if (hold || state.status !== 'busy' || state.dt2Recovery !== 'unconfirmed') return
    const reconnect = setTimeout(() => unit.attach(), 1200)
    return () => clearTimeout(reconnect)
  }, [hold, state.dt2Recovery, state.status, unit])
  const recovering = state.dt2Recovery === 'unconfirmed' || state.dt2Recovery === 'unsaved'
  useEffect(() => {
    if (drop !== 'before' || hold || !recovering) return
    const settle = setTimeout(() => { unit.expire(); void link.retry() }, 10000)
    return () => clearTimeout(settle)
  }, [drop, hold, link, recovering, unit])
  const rows = link.kept(), inventory = rows ? dt2Inventory(rows) : undefined
  return <main className="workspace">
    <section style={{ padding: '4rem 2rem' }}><h1>Digitakt II</h1><p>Local preview · simulated USB MIDI</p>
      <button type="button" className="button button-primary" onClick={() => setOpen(true)}>Open Sync</button>
    </section>
    <CommunityContext.Provider value={community}>{open && <LoadDialog link={link} trialLink={link} machine={DT2_SYNC} set={target} inventory={inventory}
      prepareTrial={async id => trialPackage(id)}
      prepareUpdate={(next, signal) => prepareDt2Set(next, inventory ?? dt2Inventory([]), async row => trialPackage(row.id).data, signal)}
      onClose={() => setOpen(false)} onEdit={() => setOpen(false)} onInstallBase={() => setOpen(false)} />}</CommunityContext.Provider>
  </main>
}
