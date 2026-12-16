// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// Picks (#picks) on the site: which picked modules a visitor can add today, the modules a maintainer can pick from, and
// what a row and a copied set are called. The picks themselves come from `/api/community/picks` (server/maintainer-picks.ts).
import { MODULES } from '../catalog/modules'
import { isModuleAvailable } from '../catalog/availability'
import { DIGI_MODS } from '../devices/digi-mods'
import { ZOOM_EFFECTS, isZoomSetDevice } from '../devices/zoom-effects'
import type { DevicePicks } from './picks'

/** Whether a picked module can be shown: in the catalogue and, on the Octatrack, addable by this visitor. */
export function pickShown(device: string, id: string, octatrackIds?: ReadonlySet<string>) {
  if (device === 'octatrack') return octatrackIds ? octatrackIds.has(id) : !!MODULES.find(item => item.id === id) && isModuleAvailable(id)
  if (isZoomSetDevice(device)) return ZOOM_EFFECTS.some(effect => effect.machine === device && effect.id === id)
  return DIGI_MODS.some(item => item.device === device && item.id === id)
}

/** The modules a maintainer can add to their picks, by name. */
export function pickOptions(device: string, octatrackIds?: ReadonlySet<string>) {
  const options = device === 'octatrack' ? MODULES.filter(module => pickShown(device, module.id, octatrackIds)).map(module => ({ id: module.id, name: module.name }))
    : isZoomSetDevice(device) ? ZOOM_EFFECTS.filter(effect => effect.machine === device).map(effect => ({ id: effect.id, name: effect.name }))
    : DIGI_MODS.filter(mod => mod.device === device).map(mod => ({ id: mod.id, name: mod.title }))
  return options.sort((a, b) => a.name.localeCompare(b.name))
}

/** The name the picks go by: the first word of the forum display name ("Nathaniel"), else the forum name, else the GitHub login. */
export const pickerName = (pick: Pick<DevicePicks, 'displayName' | 'username' | 'login'>) => pick.displayName?.trim().split(/\s+/)[0] || pick.username || pick.login

/** The row's heading and the set a copy makes: "Nathaniel's picks". */
/** One row per device and maintainer: the DOM id and the back link's anchor ("<row>:<module>"). */
export const pickRowId = (pick: Pick<DevicePicks, 'device' | 'login'>) => pick.device + '-' + pick.login.toLowerCase()
export const pickSetName = (pick: Pick<DevicePicks, 'displayName' | 'username' | 'login'>) => pickerName(pick) + '’s picks'
