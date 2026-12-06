// SPDX-License-Identifier: GPL-3.0-or-later
// The Try / Keep / Undo panel's view of the shared client, independent of the transport.

import { parseInventory, type MissingModule } from '../elekloader/upload-usb'
import type { UploadStatus } from '../elekloader/upload-wire'

export type TrialCapabilities = Readonly<{ try: boolean; keep: boolean; undo: boolean }>

type ActiveModule = Readonly<{
  id: string
  layout: number
  name: string
  source: 'saved' | 'trial-ram' | 'active'
}>

type ActiveSet = Readonly<{
  digest: string
  generation: number
  modules: readonly ActiveModule[]
} & (
  { phase: 'normal' } |
  { phase: 'trial'; rollback?: Readonly<{ digest: string; names: readonly string[] }> }
)>

type BuildAndSession = Readonly<{
  build: Readonly<{ machine: 'digitakt-ii' | 'digitone-ii'; os: string; digest: string }>
  session: Readonly<{
    id: string
    // Relative to the last confirmed session on the selected unit. No serial or unit identity is implied.
    continuity: 'first-read' | 'same-session' | 'new-session'
  }>
  // Client/profile and connected-build support. It does not say an action is safe in the current state.
  capabilities: TrialCapabilities
}>

export type TrialReading = BuildAndSession & (
  Readonly<{ status: 'confirmed'; activeSet: ActiveSet }> |
  Readonly<{ status: 'unconfirmed'; reason: 'unknown-active-set' | 'inventory-unavailable' | 'set-changed-during-read' | 'session-changed-during-read' }>
)

export type ConfirmedTrialReading = Extract<TrialReading, { status: 'confirmed' }>
export type TrialActionResult = 'acknowledged' | 'unconfirmed' | 'disconnected'

export interface ElektronTrialClient {
  // Confirmed means the active-set identity and the full INVENTORY were read from a consistent session.
  // A missing inventory may still yield build and session information. Link or identity failure may reject.
  read(previousSession?: string): Promise<TrialReading>
  // Open a fresh connection and read it. A reconnect never replays the prior write.
  reconnect(previousSession?: string): Promise<TrialReading>
  // The panel's client is bound to the current trial selection by its caller.
  // An acknowledgement still requires read-back. 'disconnected' and 'unconfirmed' leave the write outcome unknown.
  tryInRam(): Promise<TrialActionResult>
  undo(): Promise<TrialActionResult>
}

export type TrialHello = Pick<UploadStatus, 'base' | 'session' | 'generation' | 'phase' | 'activeKnown' | 'active'>
type TrialInventoryLink = {
  hello(): Promise<TrialHello>
  inventory(offset: number): Promise<{ offset: number; data: Uint8Array }>
}
type TrialInventoryReading =
  | { status: 'confirmed'; hello: TrialHello & { active: string }; entries: readonly MissingModule[] }
  | (Pick<Extract<TrialReading, { status: 'unconfirmed' }>, 'status' | 'reason'> & { hello: TrialHello })

const INVENTORY_HEADER = 4
const INVENTORY_ENTRY = 24

async function readInventory(link: TrialInventoryLink) {
  let part = await link.inventory(0)
  if (part.offset !== 0 || part.data.length < INVENTORY_HEADER ||
      part.data[0] !== 0x4d || part.data[1] !== 0x57 || part.data[2] !== 0x49)
    throw new Error('Invalid INVENTORY header')

  const bytes = new Uint8Array(INVENTORY_HEADER + INVENTORY_ENTRY * part.data[3])
  let offset = 0
  while (true) {
    if (part.offset !== offset || !part.data.length || offset + part.data.length > bytes.length)
      throw new Error('Invalid INVENTORY part')
    bytes.set(part.data, offset)
    offset += part.data.length
    if (offset === bytes.length) return parseInventory(new DataView(bytes.buffer))
    part = await link.inventory(offset)
  }
}

/** After IDENT, bracket the offset reads with HELLO. A rollback can change the active set between parts. */
export async function readTrialInventory(link: TrialInventoryLink): Promise<TrialInventoryReading> {
  const hello = { ...await link.hello() }
  const active = hello.active
  if (!hello.activeKnown || !active || !['normal', 'ready', 'trial'].includes(hello.phase))
    return { hello, status: 'unconfirmed', reason: 'unknown-active-set' }

  let entries: MissingModule[], end: TrialHello
  try {
    entries = await readInventory(link)
    end = await link.hello()
  } catch {
    return { hello, status: 'unconfirmed', reason: 'inventory-unavailable' }
  }
  if (end.session !== hello.session)
    return { hello, status: 'unconfirmed', reason: 'session-changed-during-read' }
  if (end.base !== hello.base || end.generation !== hello.generation ||
      end.phase !== hello.phase || !end.activeKnown || end.active !== active)
    return { hello, status: 'unconfirmed', reason: 'set-changed-during-read' }

  return { status: 'confirmed', hello: { ...hello, active }, entries }
}
