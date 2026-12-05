// SPDX-License-Identifier: GPL-3.0-or-later
// The Try / Keep / Undo panel's view of the shared client, independent of the transport.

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
  Readonly<{ status: 'unconfirmed'; reason: 'unknown-active-set' | 'inventory-unavailable' | 'set-changed-during-read' }>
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
