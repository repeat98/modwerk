// SPDX-License-Identifier: GPL-3.0-or-later
// Private loopback rehearsals. The normal preview only serves module packages.
// Keep the two development controllers distinct even though both report 0.2.1.
import type { Catalog } from './builder-catalog'

type Run = { crc: number; bytes: number }
export type LocalInstall = {
  catalog: Catalog
  version: string
  image: string
  target: Run
  previous?: Run
}

declare const __DT2_LOCAL_INSTALL__: LocalInstall | undefined
declare const __DT2_LOCAL_UPDATE__: LocalInstall | undefined

export const localInstall = import.meta.env?.DEV && import.meta.env?.MODE === 'dt2-preview'
  && typeof __DT2_LOCAL_INSTALL__ !== 'undefined' && globalThis.location?.hostname === '127.0.0.1'
  ? new URLSearchParams(globalThis.location.search).has('dt2-update') && typeof __DT2_LOCAL_UPDATE__ !== 'undefined'
    ? __DT2_LOCAL_UPDATE__ : __DT2_LOCAL_INSTALL__
  : undefined

type Reading = { release: boolean; set: Run | null; fx?: unknown }
export function sameController(read: Reading, expected: Run) {
  return !read.release && !!read.fx && read.set?.crc === expected.crc && read.set.bytes === expected.bytes
}

/** Check again on the newly opened MIDI connection. Both builds report the same version. */
export function localInstallProblem(plan: LocalInstall, update: boolean, stock: boolean, read?: Reading | null) {
  if (plan.previous) {
    if (!update || !read || !sameController(read, plan.previous))
      return 'Connect the Digitakt II running the first local test build before updating.'
  } else if (update || read || !stock) {
    return 'Start with Elektron OS 1.17 on your Digitakt II. Connect it before opening the first install.'
  }
}
