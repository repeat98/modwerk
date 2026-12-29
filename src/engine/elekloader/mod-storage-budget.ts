// SPDX-License-Identifier: GPL-3.0-or-later
// Mod storage before a build, on the machines whose core keeps it (Analog Rytm MKII, Analog Four MKII): the sound, kit
// and global bits a set needs, its base's own fields included, against what the core keeps (elektron/store.ts). The
// builder's allocate() refuses exactly these sets, since its check is the bits a scope's fields need against its room;
// this says so while the set is chosen and names who takes what. Track, pattern and project room follow the lockfile's
// split, so the build decides those.
import type { Pin, Plan } from '../elektron/builder-catalog.ts'
import { capacity, supports } from '../elektron/store.ts'
import { devices } from '../elektron/devices.ts'

export const FIXED_SCOPES = ['sound', 'kit', 'global'] as const
export type FixedScope = typeof FIXED_SCOPES[number]
export type StorageScope = { scope: FixedScope; used: number; room: number; users: { title: string; bits: number }[] }
/** Each fixed scope a package of the plan uses; `unknown` names packages whose bits the catalog does not know. */
export type StorageBudget = { scopes: StorageScope[]; unknown: string[] }

// The split decides only the track, pattern and project room, which this leaves to the build.
const ANY_SPLIT = { track: 2, pattern: 4 }
const PER: Record<FixedScope, string> = { sound: 'sound', kit: 'kit', global: 'global slot' }

const coreTitle = (core: Pin) => core.file.startsWith('modwerk-base-') ? 'the base' : 'core ' + core.version

/** The plan's fixed-scope storage on `device` (a builder device key), or undefined on a machine without mod storage or
 * without a core for the OS. */
export function storageBudget(device: string, plan: Plan): StorageBudget | undefined {
  if (!supports(device) || !plan.core) return undefined
  const room = capacity(device, ANY_SPLIT, plan.core.version)
  const packages = [{ title: coreTitle(plan.core), pin: plan.core as Pin }, ...plan.mods.map(mod => ({ title: mod.title, pin: mod as Pin }))]
  const unknown = packages.filter(({ pin }) => !pin.storageBits).map(({ title }) => title)
  const scopes = FIXED_SCOPES.map(scope => {
    const users = packages.flatMap(({ title, pin }) => pin.storageBits?.[scope] ? [{ title, bits: pin.storageBits[scope] }] : [])
    return { scope, used: users.reduce((total, user) => total + user.bits, 0), room: room[scope], users }
  }).filter(scope => scope.users.length)
  return { scopes, unknown }
}

/** Why the set cannot build on `device` (a builder device key), one sentence per full scope, or undefined when every
 * scope fits. */
export function storageProblem(budget: StorageBudget | undefined, device: string): string | undefined {
  const over = budget?.scopes.filter(scope => scope.used > scope.room) ?? []
  if (!over.length) return undefined
  const machineName = devices().find(entry => entry.key === device)?.name ?? device
  return over.map(({ scope, used, room, users }) => {
    const who = users.map(user => user.title + ' ' + user.bits).join(', ')
    return `${capital(scope)} storage is full: this set needs ${used} bits per ${PER[scope]} (${who}) and the ${machineName} keeps ${room}.`
  }).join(' ') + ' Remove a module to build.'
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
