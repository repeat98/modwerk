// SPDX-License-Identifier: GPL-3.0-or-later
import { machineReady, machineSlots } from './dt2-machine-slots.ts'
import { assembleSharc } from './sharc-asm.ts'
import { FX_QVERB, FX_DEV_TAGS, FX_LAYOUT5_TAGS, FX_LAST_BYTES, FX_L1_END, FX_SCAT_OFFSET, FX_BYTES, FX_START, FX_TAGS, FX_WIDE, FX_WIDE_BYTES } from './dt2-fx-slots.ts'

// The SHARC+ programming reference (chapters 8, 9 and 32) requires L1 execution
// during cache maintenance and twelve unrelated 48-bit instructions after an MMR
// access. The type 20a range instructions act on just one cache index. Use the
// full data write-back/invalidate (DM and PM together), then instruction invalidate.
// Block 1 has a reserved gap above both delay lines and below the C stack.
export const FX_CACHE_ADDRESS = 0x28000000 + FX_L1_END
export const FX_CACHE_PC = FX_L1_END / 2

export function fxCacheBlock() {
  const wait = '  NOP\n'.repeat(12)
  // Straight-line code has no relocations. Only the loader address is in L1.
  const bytes = assembleSharc(`.code 0x20000000
  SYNC
  R5 = DM(0x3e000)
${wait}
  R4 = 0xff3f3fbf
  R5 = R5 AND R4
  R4 = 0x00c0c000
  R4 = R5 OR R4
  DM(0x3e000) = R4
${wait}
  SYNC
  R4 = 0x40
  R4 = R5 OR R4
  DM(0x3e000) = R4
${wait}
  SYNC
  RTS
`).blocks[0].bytes
  if (FX_L1_END % 64 || FX_L1_END + bytes.length > 0x2eb000) throw new Error('Digitakt II cache routine overlaps the stack')
  return { address: FX_CACHE_ADDRESS, bytes }
}

// One stop-and-wait transfer at a time. Word 1 identifies this upload,
// 2 is the offset within the arena, 3 is the byte count in this slot,
// 4..11 are eight little-endian words, 12 is an ordered checksum.
// A start packet (length zero) silences the slot before its first write.
// The last packet is acknowledged only after writeback and invalidation.
// Only the insert receiver's saved registers and the caller's free ones are used.
// R2 is relative to FX_START. Only an aligned block wholly inside an
// assigned slot is writable. Require a reset and the complete fixed image.
function machinePackets() {
  return machineSlots.map(({ start, end }, i) => `
  R4 = ${start - FX_START}
  COMP(R2, R4)
  IF LT JUMP nextmachine${i}
  R7 = ${end - FX_START}
  COMP(R2, R7)
  IF GE JUMP nextmachine${i}
  R5 = R2 - R4
  R7 = ${end - start}
  I2 = ${machineReady + 4 * i}
  R3 = PASS R3
  IF EQ JUMP fxreset
  COMP(R3, R7)
  IF NE JUMP done
  JUMP fxdata
nextmachine${i}:`).join('')
}

export function fxReceiver(base: number, reply: number[], reset: string, extended: boolean | 5 = false, usb = false) {
  const wide = extended === 5
  const extra = usb || wide
  const token = base + (wide ? FX_LAYOUT5_TAGS.length : extended ? FX_DEV_TAGS.length : FX_TAGS.length), cursor = token + 1, total = token + 2
  // Hash both incoming and stored words. The write acknowledgement includes
  // the checksum, position and token, so a lost reply only retries its packet.
  const hash = (label: string, count: number) => `
  R4 = ${count}
  M0 = 1
${label}:
  R5 = DM(I1, M0)
  R6 = 31
  R7 = LSHIFT R3 BY R6
  R6 = -1
  R3 = LSHIFT R3 BY R6
  R3 = R3 OR R7
  R3 = R3 XOR R5
  R4 = R4 - 1
  IF NE JUMP ${label}`
  return `
fxpacket:
  R0 = I0
  R1 = 4
  R0 = R0 + R1
  I1 = R0
  R3 = 0x44584631
${hash('fxhash', 11)}
  R4 = DM(I1, M0)
  COMP(R3, R4)
  IF NE JUMP done
  DM(${token + 3}) = R3
  M0 = 1
  R1 = DM(M0, I0)
  M0 = 2
  R2 = DM(M0, I0)
  M0 = 3
  R3 = DM(M0, I0)
  R4 = ${extra ? '0xfff0001f' : '0xfff8001f'}
  R4 = R2 AND R4
  IF NE JUMP done${usb ? machinePackets() : ''}${wide ? `
  R4 = ${FX_QVERB.code - FX_START}
  COMP(R2, R4)
  IF LT JUMP fxarena
  R7 = ${FX_QVERB.code + FX_QVERB.bytes - FX_START}
  COMP(R2, R7)
  IF GE JUMP done
  R5 = R2 - R4
  R7 = ${FX_QVERB.bytes}
  I2 = ${4 * (base + FX_DEV_TAGS.length)}
  JUMP fxreset
fxarena:` : ''}
  R4 = ${FX_SCAT_OFFSET + FX_BYTES + (extended ? FX_LAST_BYTES : 0)}
  COMP(R2, R4)
  IF GE JUMP done${extended ? `
  R4 = ${FX_SCAT_OFFSET + FX_BYTES}
  COMP(R2, R4)
  IF LT JUMP fxscat
  R7 = ${FX_LAST_BYTES}
  R4 = ${FX_TAGS.length}
  JUMP fxslot
fxscat:` : ''}
  R4 = ${FX_SCAT_OFFSET}
  COMP(R2, R4)
  IF LT JUMP fxoriginal
  R7 = ${FX_BYTES}
  R4 = ${FX_WIDE + 1}
  JUMP fxslot
fxoriginal:
  R4 = ${FX_WIDE * FX_BYTES}
  COMP(R2, R4)
  IF LT JUMP fxsmall
  R7 = ${FX_WIDE_BYTES}
  R4 = ${FX_WIDE}
  JUMP fxslot
fxsmall:
  R7 = ${FX_BYTES}
  R4 = -14
  R4 = LSHIFT R2 BY R4
fxslot:
  R5 = 2
  R4 = LSHIFT R4 BY R5        // I2 addresses bytes. Each readiness word occupies four.
  R5 = ${base * 4}
  R4 = R4 + R5
  I2 = R4                     // slot readiness word
  R4 = R7 - 1
  R5 = R2 AND R4
${extra ? 'fxreset:\n' : ''}  R3 = PASS R3
  IF NE JUMP fxdata
  R5 = PASS R5
  IF NE JUMP done
  R0 = 0
  M0 = 0
  DM(I2, M0) = R0
  DM(${token}) = R1
  DM(${token + 4}) = R2
  DM(${cursor}) = R2
  DM(${total}) = R0
${reset}
  JUMP fxack
fxdata:
  R4 = R2 ${extra ? '-' : 'XOR'} R5
  R6 = DM(${token + 4})
  COMP(R4, R6)
  IF NE JUMP done
  R1 = PASS R1
  IF EQ JUMP done
  R4 = DM(${token})
  COMP(R1, R4)
  IF NE JUMP done
  R4 = 0xfffe001f
  R4 = R3 AND R4
  IF NE JUMP done
  COMP(R3, R7)
  IF GT JUMP done
  COMP(R5, R3)
  IF GE JUMP done
  R4 = DM(${total})
  R4 = PASS R4
  IF EQ JUMP fxfirst
  COMP(R3, R4)
  IF NE JUMP done
  JUMP fxoffset
fxfirst:
  R5 = PASS R5
  IF NE JUMP done
  DM(${total}) = R3
fxoffset:
  R4 = DM(${cursor})
  COMP(R2, R4)
  IF EQ JUMP fxwrite
  R6 = 32
  R6 = R2 + R6
  COMP(R6, R4)
  IF NE JUMP done
  JUMP fxread                 // retransmission after a dropped acknowledgement
fxwrite:
  R6 = ${FX_START}
  R6 = R6 + R2
  I1 = R6
  R6 = I0
  R7 = 16
  R6 = R6 + R7
  I0 = R6
  R6 = 8
  M0 = 1
fxcopy:
  R7 = DM(I0, M0)
  DM(I1, M0) = R7
  R6 = R6 - 1
  IF NE JUMP fxcopy
fxread:
  R6 = ${FX_START}
  R6 = R6 + R2
  I1 = R6
  R0 = R3
  R3 = 0x44584631
  ${['R1', 'R2', 'R0'].map(reg => `R6 = 31
  R7 = LSHIFT R3 BY R6
  R6 = -1
  R3 = LSHIFT R3 BY R6
  R3 = R3 OR R7
  R3 = R3 XOR ${reg}`).join('\n  ')}
${hash('fxstored', 8)}
  // Compare the readback before acknowledging. A mismatch cannot mark the slot ready.
  R4 = DM(${token + 3})
  COMP(R3, R4)
  IF NE JUMP done
  R6 = 32
  R4 = R2 + R6
  DM(${cursor}) = R4
  R6 = DM(${token + 4})
  R5 = R4 - R6
  COMP(R5, R0)
  IF NE JUMP fxack
  CALL ${FX_CACHE_PC}
  M0 = 0
  R4 = 1
  DM(I2, M0) = R4
fxack:
  M0 = 1
  R0 = 0x46584131
  R3 = DM(${token + 3})
${reply.map(address => `  I0 = ${address}
  DM(I0, M0) = R0
  DM(I0, M0) = R1
  DM(I0, M0) = R2
  DM(I0, M0) = R3`).join('\n')}
  JUMP done`
}
