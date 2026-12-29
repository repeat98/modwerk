// SPDX-License-Identifier: GPL-3.0-or-later
// Private USB machine builds. The base owns the destination and entry, never the incoming file.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { assembleSharc, sharcProgramCounter } from '../src/engine/elektron/sharc-asm.ts'
import { sharedMachineSlots } from '../src/engine/elektron/dt2-machine-slots.ts'

export function machineImage(source, type, entry) {
  const slot = sharedMachineSlots.find(s => s.type === type)
  if (!slot) throw new Error('Unassigned USB machine slot')
  const { start, end } = slot
  const { blocks, symbols } = assembleSharc(source)
  if (symbols.get(entry) !== sharcProgramCounter(start) ||
      !blocks.some(b => b.code && b.address === start && b.bytes.length >= 6))
    throw new Error('The USB player must start at the slot entry')
  // Transfer all initial data, including zero gaps. No state survives a replacement.
  const bytes = Buffer.alloc(end - start)
  let next = start
  for (const { address, bytes: data } of blocks.toSorted((a, b) => a.address - b.address)) {
    if (!data.length || address < next || address + data.length > end) throw new Error('Overlapping or out-of-slot machine allocation')
    bytes.set(data, address - start)
    next = address + data.length
  }
  return bytes
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, type, entry] = process.argv
  process.stdout.write(machineImage(readFileSync(file, 'utf8'), Number(type), entry))
}
