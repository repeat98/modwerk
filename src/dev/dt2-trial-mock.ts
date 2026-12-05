import { parseInventory, type MissingModule } from '../engine/elekloader/upload-usb'
import type { UploadStatus } from '../engine/elekloader/upload-wire'

export type UndoScenario = 'standard' | 'drop-before-restore' | 'drop-after-restore'

export const UNDO_SCENARIOS: ReadonlyArray<{ value: UndoScenario; label: string }> = [
  { value: 'standard', label: 'Standard trial' },
  { value: 'drop-before-restore', label: 'USB drops before restore' },
  { value: 'drop-after-restore', label: 'USB drops after restore' },
]

const BASE = '7f31c2a0'.repeat(8)
const SESSION = '01234567'.repeat(8)
const SAVED_DIGEST = '8a2b4310'.repeat(8)
const TRIAL_DIGEST = 'f251c965'.repeat(8)
const SAVED = [{ handle: 0xff, layout: 0, module: '7d2f8b1f', name: 'Track Names' }]
const CHORD_ARP = { handle: 0xff, layout: 0x1234, module: 'eca8722f', name: 'Chord Arp' }
const TRIAL = [...SAVED, CHORD_ARP]
export const TRIAL_MODULE = CHORD_ARP.name

const INVENTORY_HEADER = 4
const ENTRY_BYTES = 24
const PART_BYTES = 16 // Deliberately crosses entry boundaries in this mock.

type Hello = Pick<UploadStatus, 'base' | 'session' | 'generation' | 'phase' | 'activeKnown' | 'active'>
type InventoryPart = { offset: number; data: Uint8Array }
type Reads = Pick<ReturnType<typeof createMockDt2Device>, 'ident' | 'hello' | 'inventory'>

export type Dt2Snapshot = {
  unitId: string
  os: string
  hello: Hello
  modules: Array<MissingModule & { saved: boolean }>
  trial?: { names: string[]; previous?: { names: string[]; digest: string } }
}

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

async function readInventory(device: Reads) {
  const first = await device.inventory(0)
  if (first.offset !== 0 || first.data.length < INVENTORY_HEADER ||
      first.data[0] !== 0x4d || first.data[1] !== 0x57 || first.data[2] !== 0x49)
    throw new Error('Invalid INVENTORY header')
  const bytes = new Uint8Array(INVENTORY_HEADER + ENTRY_BYTES * first.data[3])
  let part = first
  for (let offset = 0; ; part = await device.inventory(offset)) {
    if (part.offset !== offset || !part.data.length || offset + part.data.length > bytes.length)
      throw new Error('Invalid INVENTORY part')
    bytes.set(part.data, offset)
    offset += part.data.length
    if (offset === bytes.length) return parseInventory(new DataView(bytes.buffer))
  }
}

export async function readDt2Snapshot(device: Reads): Promise<Dt2Snapshot> {
  const ident = await device.ident()
  if (ident.model !== 'digitakt-ii' || !ident.link) throw new Error('Digitakt II link unavailable')
  const hello = await device.hello()
  if (!hello.activeKnown || !hello.active || !['normal', 'ready', 'trial'].includes(hello.phase))
    throw new Error('The active set is unknown')

  // The flashed set is a host-side build record. INVENTORY is the running set.
  const saved = hello.base === BASE ? SAVED : []
  const modules = (await readInventory(device)).map(entry => ({
    ...entry, saved: saved.some(module => module.module === entry.module && module.layout === entry.layout),
  }))
  const trial = hello.phase === 'trial' ? {
    names: modules.filter(entry => !entry.saved).map(entry => entry.name || entry.module),
    previous: hello.base === BASE ? { names: saved.map(entry => entry.name), digest: SAVED_DIGEST } : undefined,
  } : undefined
  return { unitId: 'DT2-MOCK-01', os: ident.os, hello, modules, trial }
}

export function createMockDt2Device(wait: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 85))) {
  let connected = true
  let trial = false

  async function request() {
    await wait()
    if (!connected) throw new Error('Mock USB disconnected')
  }

  return {
    async ident() {
      await request()
      return { model: 'digitakt-ii', os: '1.17', link: true }
    },
    async hello(): Promise<Hello> {
      await request()
      return { base: BASE, session: SESSION, generation: trial ? 1 : 0,
        phase: trial ? 'trial' : 'normal', activeKnown: true, active: trial ? TRIAL_DIGEST : SAVED_DIGEST }
    },
    async inventory(offset: number): Promise<InventoryPart> {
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
      return connected
    },
    reconnect() {
      connected = true
    },
  }
}
