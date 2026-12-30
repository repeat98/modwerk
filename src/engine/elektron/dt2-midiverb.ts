// SPDX-License-Identifier: GPL-3.0-or-later
// Distribution permission covers the complete Digitakt II module. Keep the
// private bank out of Git, and pin the player-visible USB identity separately.
import { sha } from './bytes.ts'

export const MIDIVERB_USB = {
  id: 'midiverb', version: '0.1.0-experimental', module: 'e7e04dd9', bytes: 59552,
  sha256: '6f5b1be4c5c3af47d3e3ab120134380eba2dd992f9cce768986260240a27832e',
}

export function midiverbEngine(data: Uint8Array) {
  if (data.length !== MIDIVERB_USB.bytes || sha(data) !== MIDIVERB_USB.sha256)
    throw new Error('Unexpected Digitakt II Midiverb package.')
  // Exclude the whole bank section, from mv_pool through mv_tok_at.
  const engine = new Uint8Array(20576 + data.length - 57988)
  engine.set(data.subarray(0, 20576))
  engine.set([77, 87, 82, 69]) // MWRE. The device only accepts MWRM.
  engine.set(data.subarray(57988), 20576)
  return engine
}
