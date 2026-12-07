import type { MissingModule } from '../engine/elekloader/upload-usb'
import { ident, readLoaderStatus, type LinkLine } from '../engine/elektron/dn2-link'
import { readTrialInventory, type ElektronTrialClient, type TrialCapabilities, type TrialHello, type TrialReading } from '../engine/elektron/elektron-trial-client'
import { mockDn2LoaderLine, type MockIdentReply } from './dn2-loader-mock'

export type UndoScenario = 'standard' | 'drop-before-restore' | 'drop-after-restore' | 'drop-new-session' | 'drop-no-reply' | 'drop-short-ident'

export const UNDO_SCENARIOS: ReadonlyArray<{ value: UndoScenario; label: string }> = [
  { value: 'standard', label: 'Standard trial' },
  { value: 'drop-before-restore', label: 'USB drops before restore' },
  { value: 'drop-after-restore', label: 'USB drops after restore' },
  { value: 'drop-new-session', label: 'USB drops and a new session starts' },
  { value: 'drop-no-reply', label: 'USB drops and the first reconnect gets no reply' },
  { value: 'drop-short-ident', label: 'USB drops and the first reconnect gets a short IDENT reply' },
]

const BASE = '7f31c2a0'.repeat(8)
const SESSION = '01234567'.repeat(8)
const SAVED_DIGEST = '8a2b4310'.repeat(8)
const TRIAL_DIGEST = 'f251c965'.repeat(8)
const SAVED = [{ handle: 0xff, layout: 0, module: '7d2f8b1f', name: 'Track Names' }]
const CHORD_ARP = { handle: 0xff, layout: 0x1234, module: 'eca8722f', name: 'Chord Arp' }
const TRIAL = [...SAVED, CHORD_ARP]
export const TRIAL_MODULE = CHORD_ARP.name
const PANEL_ACTIONS: TrialCapabilities = { try: true, undo: true, keep: false }

const INVENTORY_HEADER = 4
const ENTRY_BYTES = 24
const PART_BYTES = 16 // Deliberately crosses entry boundaries in this mock.

type MockDevice = ReturnType<typeof createMockDt2Device>

function encodeInventory(modules: MissingModule[]) {
  const bytes = new Uint8Array(INVENTORY_HEADER + ENTRY_BYTES * modules.length)
  const view = new DataView(bytes.buffer)
  bytes.set([0x4d, 0x57, 0x49, modules.length]) // MWI + entry count (2 during this trial).
  for (const [index, module] of modules.entries()) {
    const at = INVENTORY_HEADER + index * ENTRY_BYTES
    view.setUint8(at, module.handle)
    view.setUint16(at + 2, module.layout)
    view.setUint32(at + 4, Number.parseInt(module.module, 16))
    for (let i = 0; i < 16 && i < module.name.length; i++) view.setUint8(at + 8 + i, module.name.charCodeAt(i))
  }
  return bytes
}

async function readTrialState(device: MockDevice, previousSession?: string, readHello = device.hello): Promise<TrialReading> {
  const { model, os, actions } = device.profile
  const reading = await readTrialInventory({ hello: readHello, inventory: device.inventory })
  const { hello } = reading
  const knownBuild = hello.base === BASE
  const metadata: Pick<TrialReading, 'build' | 'session' | 'capabilities'> = {
    build: { machine: model, os, digest: hello.base },
    session: { id: hello.session, continuity: previousSession === undefined ? 'first-read'
      : previousSession === hello.session ? 'same-session' : 'new-session' },
    // These flags are fixture metadata, not new IDENT fields on the wire.
    capabilities: {
      try: knownBuild && PANEL_ACTIONS.try && actions.try,
      undo: knownBuild && PANEL_ACTIONS.undo && actions.undo,
      keep: PANEL_ACTIONS.keep && knownBuild && actions.keep,
    },
  }
  if (reading.status === 'unconfirmed') return { ...metadata, status: reading.status, reason: reading.reason }

  // The flashed set is a host-side build record. INVENTORY is the running set.
  const trial = hello.phase === 'trial'
  const saved = knownBuild ? SAVED : []
  return { ...metadata, status: 'confirmed', activeSet: {
    digest: reading.hello.active,
    generation: hello.generation,
    modules: reading.entries.map(entry => ({
      id: entry.module, layout: entry.layout, name: entry.name || entry.module,
      source: saved.some(module => module.module === entry.module && module.layout === entry.layout)
        ? 'saved' : trial ? 'trial-ram' : 'active',
    })),
    ...(trial ? { phase: 'trial', rollback: knownBuild ? { names: saved.map(entry => entry.name), digest: SAVED_DIGEST } : undefined }
      : { phase: 'normal' }),
  } }
}

export function createMockDt2Client(device = createMockDt2Device()) {
  let scenario: UndoScenario = 'standard'
  const client: ElektronTrialClient = {
    async read(previousSession) {
      await device.checkLink()
      return readTrialState(device, previousSession)
    },
    async reconnect(previousSession) {
      const line = device.reconnect()
      await ident(line)
      const signal = new AbortController().signal
      return readTrialState(device, previousSession, () => readLoaderStatus(line, signal))
    },
    async tryInRam() {
      await device.tryInRam()
      return 'acknowledged'
    },
    async undo() {
      return await device.undo(scenario) ? 'acknowledged' : 'disconnected'
    },
  }
  return { client, setUndoScenario: (value: UndoScenario) => { scenario = value } }
}

export function createMockDt2Device(wait: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 85)),
  actions: TrialCapabilities = PANEL_ACTIONS) {
  let connected = true
  let trial = false
  let session = SESSION
  let sessionNumber = 0
  let nextIdentReply: MockIdentReply = 'complete'

  async function request() {
    await wait()
    if (!connected) throw new Error('Mock USB disconnected')
  }

  const device = {
    profile: { model: 'digitakt-ii', os: '1.17', actions } as const,
    checkLink: request,
    async hello(): Promise<TrialHello> {
      await request()
      return { base: BASE, session, generation: trial ? 1 : 0,
        phase: trial ? 'trial' : 'normal', activeKnown: true, active: trial ? TRIAL_DIGEST : SAVED_DIGEST }
    },
    async inventory(offset: number) {
      await request()
      const bytes = encodeInventory(trial ? TRIAL : SAVED)
      if (!Number.isInteger(offset) || offset < 0 || offset >= bytes.length) throw new RangeError('Invalid INVENTORY offset')
      return { offset, data: bytes.slice(offset, offset + PART_BYTES) }
    },
    async tryInRam() {
      await request()
      trial = true
    },
    async undo(scenario: UndoScenario) {
      await request()
      if (scenario !== 'drop-before-restore') trial = false
      // The box may restore the set before the link loses the reply.
      connected = scenario === 'standard'
      if (scenario === 'drop-new-session') session = (++sessionNumber).toString(16).padStart(64, '0')
      nextIdentReply = scenario === 'drop-no-reply' ? 'missing' : scenario === 'drop-short-ident' ? 'short' : 'complete'
      return connected
    },
    reconnect(): LinkLine {
      connected = true
      const identReply = nextIdentReply
      nextIdentReply = 'complete'
      return mockDn2LoaderLine(device.checkLink, () => device.hello(), identReply)
    },
  }
  return device
}
