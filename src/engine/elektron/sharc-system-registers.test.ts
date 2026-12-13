// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { assembleSharc } from './sharc-asm.ts'

// Universal register operands use all eight bits. Testing only BIT SET or
// the immediate DO form cannot catch a save that writes PX instead of LCNTR.
it.each([
  ['LCNTR', 0x68, 0x76be003f, 0x703e343f],
  ['USTAT1', 0x70, 0x773e003f, 0x703e383f],
  ['USTAT2', 0x71, 0x773e803f, 0x703e38bf],
] as const)('saves and restores %s in register and memory instructions', (name, code, read, write) => {
  const { blocks } = assembleSharc([
    '.code 0x200d0000', name + ' = 17', 'R0 = ' + name, name + ' = R0',
    'DM(0x8000008) = ' + name, name + ' = DM(0x8000008)',
  ].join('\n'))
  const view = new DataView(blocks[0].bytes.buffer, blocks[0].bytes.byteOffset)
  const parcel = (at: number) => view.getUint16(at, true)
  const move = (at: number) => parcel(at) * 65536 + parcel(at + 2)
  expect(parcel(0)).toBe(0x0f00 | code)
  expect(move(6)).toBe(read)
  expect(move(10)).toBe(write)
  expect(parcel(14)).toBe(0x1100 | code)
  expect(parcel(20)).toBe(0x1000 | code)
})
