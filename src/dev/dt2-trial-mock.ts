export type UndoScenario = 'standard' | 'drop-before-restore' | 'drop-after-restore'

export const UNDO_SCENARIOS: ReadonlyArray<{ value: UndoScenario; label: string }> = [
  { value: 'standard', label: 'Standard trial' },
  { value: 'drop-before-restore', label: 'USB drops before restore' },
  { value: 'drop-after-restore', label: 'USB drops after restore' },
]

const savedModule = 'Track Names'
export const TRIAL_MODULE = 'Chord Arp'

export type Dt2Snapshot = {
  unitId: string
  os: string
  build: string
  modules: readonly string[]
  trial?: { module: string; previous: readonly string[] }
}

export function createMockDt2Device(wait: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 400))) {
  let connected = true
  let snapshot: Dt2Snapshot = { unitId: 'DT2-MOCK-01', os: '1.17', build: '7f31c2a0', modules: [savedModule] }

  function restore() {
    if (!snapshot.trial) return
    const { trial, ...unit } = snapshot
    snapshot = { ...unit, modules: trial.previous }
  }

  return {
    async read() {
      await wait()
      if (!connected) throw new Error('Mock USB disconnected')
      return snapshot
    },
    async tryInRam() {
      await wait()
      snapshot = {
        ...snapshot,
        modules: [...snapshot.modules, TRIAL_MODULE],
        trial: { module: TRIAL_MODULE, previous: snapshot.modules },
      }
    },
    async undo(scenario: UndoScenario) {
      await wait()
      if (scenario !== 'drop-before-restore') restore()
      // The box may have restored its previous modules even though the browser lost the reply.
      connected = scenario === 'standard'
      return connected
    },
    reconnect() {
      connected = true
    },
  }
}
