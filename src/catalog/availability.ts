// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { MODULES, resolveSelection } from './modules.ts'

// POLY8 was paused on 15 October 2026 (testers' freezes, #646) and is offered again from 0.3.1-experimental (23 October 2026).
export const BETA_MODULE_IDS: readonly string[] = ['airwindows-chorus']
export const isBetaModule = (id: string) => BETA_MODULE_IDS.includes(id)

// Temporary frontend suspension. Keep the full source catalog and saved pins intact.
// Tuner, Stem Rec and Temp Save have no USB package yet: paused on 12 November 2026, when the card builder was retired
// (owner), until each has one.
// FM Synth was paused on 12 November 2026 (owner): installed on no track it made the owner's MKII sluggish in a busy
// project, and the same set without it was not (base 4d378d13, 19 of 20 modules). Until its idle cost is found and fixed.
export const PAUSED_MODULE_IDS: readonly string[] = ['airwindows-chorus', 'tuner', 'stem-rec', 'temp-save', 'synth']
export function isModulePaused(id: string) { return PAUSED_MODULE_IDS.includes(id) }
// Every module in sdk/catalog.json is offered unless it is paused; build support separately gates firmware.
export const AVAILABLE_MODULES = MODULES.filter(module => !isModulePaused(module.id))
export function availableModules(betaAccess = false) { return MODULES.filter(module => !isModulePaused(module.id) || betaAccess && isBetaModule(module.id)) }
export function isModuleAvailable(id: string, betaAccess = false) { return availableModules(betaAccess).some(module => module.id === id) }
export function moduleAvailabilityError(ids: readonly string[], betaAccess = false): string {
  const paused = resolveSelection(ids).filter(module => isModulePaused(module.id) && !(betaAccess && isBetaModule(module.id)))
  return paused.length ? 'Temporarily unavailable: ' + paused.map(module => module.name).join(', ') + '. Remove these modules from this configuration to continue.' : ''
}
