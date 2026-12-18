// SPDX-License-Identifier: GPL-3.0-or-later
import { readSyntaktIdentity } from '../src/engine/elektron/syntakt-link.ts'
import { readSynfactStatus } from './machine-synfact-status.ts'
import { nodeMidiAccess } from './zoom-device.ts'

/** The two read-only Syntakt USB protocols share the Node MIDI adapter. */
export async function readSyntaktUsbStatus(firmware: 'modwerk' | 'synfact', openMidi = nodeMidiAccess) {
  if (firmware === 'synfact') return readSynfactStatus(openMidi)
  const access = await openMidi()
  try { return await readSyntaktIdentity(access) }
  finally { access.close() }
}
