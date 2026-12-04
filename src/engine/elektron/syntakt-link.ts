// SPDX-License-Identifier: GPL-3.0-or-later
import { askLink } from './link-wire.ts'
import { findUnit, midiLine, type MidiAccessLike } from './os-upgrade-midi.ts'

/** Read the identity of the experimental Modwerk base over the shared SysEx link. */
export async function readSyntaktIdentity(access: MidiAccessLike, timeoutMs = 2000) {
  const unit = findUnit(access, 'Syntakt')
  if (!unit) throw new Error('Connect exactly one Syntakt USB MIDI input and output.')
  const line = midiLine(unit.input, unit.output)
  try {
    const reply = await askLink(line, 0x01, [], { timeoutMs, label: 'Syntakt identity' })
    const build = new TextDecoder().decode(reply.subarray(3))
    if (reply.length !== 7 || reply[0] !== 0x16 || reply[1] > 99 || reply[2] > 99 || !/^[A-Z0-9]{4}$/.test(build))
      throw new Error('The Syntakt link returned an invalid identity.')
    return { machine: 'syntakt', base: 'Modwerk', build, stock: `${reply[1]}.${String(reply[2]).padStart(2, '0')}` }
  } finally { line.close() }
}
