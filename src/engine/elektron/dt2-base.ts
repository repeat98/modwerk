// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II base the site builds and offers (sdk/machines/digitakt-ii/elekloader/base/version.c): a unit on an
// older one is asked to update before a sync. dt2-base.test.ts keeps this in step with version.c.
import { DT2_BASE_VERSION } from '../../components/base-releases.ts'
import { dt2Preview } from './dt2-preview.ts'
import { localInstall, sameController } from './dt2-local-install.ts'

export { DT2_BASE_VERSION }

/** The first base that ships the insert effects' FX Setup (base/insert-fx.c, insert-fx-setup.c) and the send slots on
 * stock's send pages; the install guide's Done view explains them only from it on (Dt2FxGuide). Older releases can still sync the original controller modules. */
export const DT2_FX_BASE: string | null = '0.3.0'

/** Whether base `version` (dotted, as DT2_BASE_VERSION) has the insert and send effects (DT2_FX_BASE). */
export function dt2BaseHasFx(version = DT2_BASE_VERSION) {
  if (!DT2_FX_BASE) return false
  const have = version.split('.').map(Number), since = DT2_FX_BASE.split('.').map(Number)
  const i = since.findIndex((n, k) => (have[k] ?? 0) !== n)
  return i < 0 || (have[i] ?? 0) > since[i]
}

/** `digitakt-ii@0.1` and the like (dt2-unit-link.ts dt2BaseName): older than the base the site offers. */
export function dt2BaseOutdated(base?: string) {
  const version = base?.startsWith('digitakt-ii@') ? base.slice(12).split('.').map(Number) : null
  if (!version) return false
  const wanted = DT2_BASE_VERSION.split('.').map(Number), i = wanted.findIndex((n, k) => (version[k] ?? 0) !== n)
  return i >= 0 && (version[i] ?? 0) < wanted[i]
}

/** CRC32 and byte count of the linked .run block, including its tables. Pin these
 * with the release, since a development build can report the same version. */
export const DT2_RUN = { crc: 0x3d09c70b, bytes: 150328 }
export type Dt2Build = 'current' | 'replace' | 'newer' | 'preview' | 'compatible'

/** A compatible controller can sync effects without satisfying a specific installer target. */
export function dt2CanSyncFx(build?: Dt2Build) {
  return build === 'preview' || build === 'compatible' || (build === 'current' && dt2BaseHasFx())
}

// Machine previews are paired to one rehearsed release controller. Older
// FX previews, including local install experiments, cannot load their packages.
const machineBase = import.meta.env?.MODE === 'dt2-preview' && !localInstall ? dt2Preview?.machineBase : undefined
export function dt2CanSyncMachines(build?: Dt2Build) {
  if (localInstall) return false
  return machineBase ? build === 'preview' : build === 'current'
}

type Reading = { release: boolean; baseVersion: string | null; set: typeof DT2_RUN | null; fx?: { pending: number; failed: number } }
export function dt2Build(read: Reading): Dt2Build {
  if (machineBase && read.release && read.fx && read.baseVersion === machineBase.version &&
      read.set?.crc === machineBase.crc && read.set.bytes === machineBase.bytes) return 'preview'
  const version = read.baseVersion?.split('.').map(Number) ?? []
  // The two local development images predate 0.3.0 and both identify as 0.2.1.
  const offered = localInstall ? '0.2.1' : DT2_BASE_VERSION
  const wanted = offered.split('.').map(Number)
  const k = wanted.findIndex((n, i) => version[i] !== n)
  if (k >= 0 && version[k] > wanted[k]) return 'newer'
  // FX37 and FX38 have the same package interface as the effects release.
  // Match the exact controller even in a preview offering a different install.
  if (import.meta.env?.MODE === 'dt2-preview' && read.baseVersion === '0.2.1' &&
      (sameController(read, { crc: 0x7bd0720d, bytes: 150608 }) ||
       sameController(read, { crc: 0x1d59a69d, bytes: 150756 }))) return 'compatible'
  // The effects controllers can still sync their modules. Neither has a machine receiver.
  if (!localInstall && read.release && read.baseVersion === '0.3.1' && read.fx &&
      read.set?.crc === 0x94259076 && read.set.bytes === 147276) return 'compatible'
  if (!localInstall && read.release && read.baseVersion === '0.3.0' && read.fx && read.set) {
    if (read.set.crc === 0xe7c906c9 && read.set.bytes === 145548) return 'compatible'
    if (import.meta.env?.MODE === 'dt2-preview' && read.set.crc === 0x03e93525 && read.set.bytes === 144324) return 'compatible'
  }
  const previousPreview = import.meta.env?.MODE === 'dt2-preview' && !localInstall && !read.release && read.baseVersion === '0.2.1'
  if (machineBase) return 'replace'
  if (!read.set || (read.baseVersion !== offered && !previousPreview)) return 'replace'
  if (localInstall) return sameController(read, localInstall.target) ? 'preview' : 'replace'
  if (read.release && read.set.crc === DT2_RUN.crc && read.set.bytes === DT2_RUN.bytes) return 'current'
  if (import.meta.env?.MODE === 'dt2-preview' && !read.release && read.fx &&
      (((read.set.crc === 0x2c11b19c || read.set.crc === 0x3002b8c3) && read.set.bytes === 118644) ||
        (read.set.crc === 0xc6667539 && read.set.bytes === 120872) ||
        (read.set.crc === 0x14bb5c3c && read.set.bytes === 149760))) return 'preview'
  return 'replace'
}
