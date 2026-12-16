import type { LinkState } from '../engine/elekloader/octatrack-link'
import { DEVICES_BY_ID, type DeviceProfile } from './registry'

/** A unit on a link's other end: answering, on its stock OS, or busy with a sync or a base update. */
export function unitConnected(state?: LinkState) {
  return !!state && (!!state.baseUpdate || ['ready', 'stock', 'sending', 'testing', 'trial', 'finishing'].includes(state.status))
}

export type SidebarMachineInput = {
  /** The overview, All machines, and machine-less pages after them. */
  allMachines: boolean
  /** The machine the page is about (App's currentDevice) and whether it takes sets. */
  current: DeviceProfile
  currentTakesSets: boolean
  /** The machine of the set this page edits, when there is one. */
  currentHasSet: boolean
  /** The last machine whose pages were open (registry lastMachine), and whether that machine takes sets. */
  last?: DeviceProfile
  lastTakesSets: boolean
  /** An Octatrack and a Digitakt II connected over their links (unitConnected). */
  octatrackConnected: boolean
  dt2Connected?: boolean
  /** The pedal of the Zoom pedal page that is open, and a Zoom pedal connected over its link. */
  pedalPage?: DeviceProfile
  pedalConnected?: DeviceProfile
  /** Your Octatrack and the Octatrack set page. */
  octatrackPage: boolean
}

/**
 * The machine the sidebar's instrument card shows, and whether it is shown as a pedal.
 * A machine's own pages show that machine. The overview and All machines show a connected unit (an Octatrack or a
 * Digitakt II; with both, the one whose pages were open last, else the Octatrack), else the last machine whose pages
 * were open, else the Octatrack: never the machine of whichever set was edited last.
 * A connected pedal takes the card on its own pages, and elsewhere only while no unit is connected.
 */
export function sidebarMachine(input: SidebarMachineInput): { device: DeviceProfile; pedal: boolean } {
  const { allMachines, current, pedalPage, pedalConnected, octatrackConnected, dt2Connected } = input
  if (pedalPage) return { device: pedalPage, pedal: true }
  const units = [octatrackConnected && DEVICES_BY_ID.octatrack, dt2Connected && DEVICES_BY_ID['digitakt-ii']].filter(unit => !!unit)
  const unit = units.find(device => device.id === input.last?.id) ?? units[0]
  const pedalsOwnPage = !allMachines && current.id === pedalConnected?.id
  if (pedalConnected && !input.octatrackPage && (pedalsOwnPage || !unit)) return { device: pedalConnected, pedal: true }
  if (!allMachines) return { device: input.currentHasSet || input.currentTakesSets ? current : unit ?? DEVICES_BY_ID.octatrack, pedal: false }
  const last = !unit && input.last && input.lastTakesSets ? input.last : undefined
  return { device: unit ?? last ?? DEVICES_BY_ID.octatrack, pedal: false }
}
