// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { MODULES, resolveSelection } from './modules.ts'
import type { AddBlock } from './add-blocks.ts'

// POLY8 was paused on 15 October 2026 (testers' freezes, #646), offered again from 0.3.1-experimental (23 October 2026)
// and paused again on 26 November 2026 (owner) until it is optimised further: see PAUSED_MODULE_NOTICES.
// Air Chorus left the beta for everyone with 0.1.3-experimental (17 November 2026). The beta tier is empty until a module needs it again.
export const BETA_MODULE_IDS: readonly string[] = []
export const isBetaModule = (id: string) => BETA_MODULE_IDS.includes(id)

// The Digitakt II library is visible to everyone, but only beta members can
// install. Match the community ID even if the Worker predates this module.
export function isBetaRelease(id: string) {
  return id.startsWith('digitakt-ii-') || isBetaModule(id)
}

// Temporary frontend suspension. Keep the full source catalog and saved pins intact.
// Tuner and Stem Rec have no USB package yet: paused on 12 November 2026, when the card builder was retired
// (owner), until each has one. Temp Save came back with its 0.1.1 package.
export const PAUSED_MODULE_IDS: readonly string[] = ['stem-rec', 'poly8']
export type PauseNotice = { reason: string; detail: string }
export type ModulePauses = Readonly<Record<string, PauseNotice>>
// A paused module with a notice stays in the library and keeps its page, with its add button locked and the notice
// beside it. Builds, downloads and installs still refuse it like any other paused module. Without a notice it is hidden.
export const PAUSED_MODULE_NOTICES: ModulePauses = {
  poly8: {
    reason: 'Paused while we optimise it',
    detail: 'POLY8 is paused while we make it lighter on the Octatrack’s CPU. You can’t add or download it until the optimised version is out. If it is already in one of your sets, remove it to build or sync that set.',
  },
}

// Pauses an administrator set on the site (Pause downloads on a module page, or Admin → Paused modules), kept in the
// Worker's module_pauses table and loaded by src/community/module-pauses.ts. Each carries its notice, so it acts like
// POLY8 above. The Worker passes its own copy as `pauses`; the site reads this one, which starts empty.
let runtimePauses: ModulePauses = {}
const pauseListeners = new Set<() => void>()
export function getRuntimePauses() { return runtimePauses }
export function setRuntimePauses(next: ModulePauses) {
  runtimePauses = next
  for (const listener of pauseListeners) listener()
}
export function subscribeRuntimePauses(listener: () => void) { pauseListeners.add(listener); return () => { pauseListeners.delete(listener) } }

export function isModulePaused(id: string, pauses = runtimePauses) { return PAUSED_MODULE_IDS.includes(id) || !!pauses[id] }
/** The notice shown for a paused module: the site's pause first, then the one written here. */
export function pausedNotice(id: string, pauses = runtimePauses): PauseNotice | undefined { return pauses[id] ?? PAUSED_MODULE_NOTICES[id] }
// Every module in sdk/catalog.json is offered unless it is paused; build support separately gates firmware.
// AVAILABLE_MODULES leaves out only the pauses written here; pages call availableModules() to leave out the site's too.
export const AVAILABLE_MODULES = MODULES.filter(module => !PAUSED_MODULE_IDS.includes(module.id))
export function availableModules(betaAccess = false, pauses = runtimePauses) { return MODULES.filter(module => !isModulePaused(module.id, pauses) || betaAccess && isBetaModule(module.id)) }
export function isModuleAvailable(id: string, betaAccess = false, pauses = runtimePauses) { return availableModules(betaAccess, pauses).some(module => module.id === id) }
/** The modules the library lists: the available ones and the paused ones that carry a notice. */
export function listedModules(betaAccess = false) { return MODULES.filter(module => isModuleAvailable(module.id, betaAccess) || isModuleListedPaused(module.id, betaAccess)) }
export function isModuleListedPaused(id: string, betaAccess = false) { return !!pausedNotice(id) && !isModuleAvailable(id, betaAccess) }
/** The locked add button's note for a listed paused module, or undefined when the module can be added. */
export function pausedBlock(id: string, betaAccess = false): AddBlock | undefined {
  const notice = isModuleListedPaused(id, betaAccess) ? pausedNotice(id) : undefined
  return notice && { kind: 'paused', withIds: [], reason: notice.reason, detail: notice.detail, key: 'paused:' + id }
}
/** The add notes with every listed paused module's lock on top, which outranks a conflict or the set limit. */
export function withPausedBlocks(blocks: Record<string, AddBlock>, betaAccess = false): Record<string, AddBlock> {
  const ids = new Set([...Object.keys(PAUSED_MODULE_NOTICES), ...Object.keys(runtimePauses)])
  const paused = [...ids].flatMap(id => { const block = pausedBlock(id, betaAccess); return block ? [[id, block] as const] : [] })
  return paused.length ? { ...blocks, ...Object.fromEntries(paused) } : blocks
}
export function moduleAvailabilityError(ids: readonly string[], betaAccess = false, pauses = runtimePauses): string {
  const paused = resolveSelection(ids).filter(module => isModulePaused(module.id, pauses) && !(betaAccess && isBetaModule(module.id)))
  return paused.length ? 'Temporarily unavailable: ' + paused.map(module => module.name).join(', ') + '. Remove these modules from this configuration to continue.' : ''
}
