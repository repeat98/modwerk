// SPDX-License-Identifier: GPL-3.0-or-later
import type { ModwerkModule } from '../../catalog/module-contract-v3.ts'
import type manifest from '../assets/digitakt-ii-module-packages.json'

declare const __DT2_PREVIEW__: null | {
  modules: (ModwerkModule & { patchSites: Record<string, never> })[]
  packages: typeof manifest.packages
  images: Record<string, string>
  machineBase?: { crc: number; bytes: number; version: string }
}
// Outside Vite the release catalogue is always the only one available.
export const dt2Preview = typeof __DT2_PREVIEW__ === 'undefined' ? null : __DT2_PREVIEW__
