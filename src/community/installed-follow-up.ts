// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { publishedPackages as packages } from '../engine/elekloader/octatrack-publication.ts'
import dt2 from '../engine/assets/digitakt-ii-module-packages.json' with { type: 'json' }
import { builtModules } from './build-follow-up'
import type { DownloadedBuild } from './hardware-feedback'

// A shared effect can have the same native id on two machines. Only published
// Digitakt II ids can receive follows, usage counts or feedback reminders.
export function installedOnDigitaktII(moduleIds: readonly string[]): DownloadedBuild {
  const versions = Object.fromEntries(dt2.packages.map(row => [row.id, row.version]))
  return { machine: 'Digitakt II', os: '1.17', install: 'usb', modules: builtModules(moduleIds.map(id => 'digitakt-ii-' + id), versions) }
}

const published = packages as { packages: readonly { id: string; version: string }[] }
/** What a kept USB sync or a module file for the card put on an Octatrack, for the follow-ups a downloaded build gets
 * (useDownloadFollows: update notifications and the hardware feedback reminder): these modules at the versions their
 * base packages hold, which for a declared lag is older than the catalogue's. */
export function installedOnOctatrack(moduleIds: readonly string[], install: 'usb' | 'card'): DownloadedBuild {
  return { machine: 'Octatrack', os: '1.40C', install, modules: builtModules(moduleIds, Object.fromEntries(published.packages.map(entry => [entry.id, entry.version]))) }
}
