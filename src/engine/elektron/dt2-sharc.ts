// SPDX-License-Identifier: GPL-3.0-or-later
import { machineSlots, machineReady } from './dt2-machine-slots.ts'
import { unpackSection } from '../aplib.ts'
import { classifySection, packedStream } from './ele3.ts'
import { sha256Hex } from './hash.ts'
import { FX_CACHE_ADDRESS, fxCacheBlock, fxReceiver } from './dt2-fx-receiver.ts'
import { FX_LAYOUT5_TAGS, FX_DEV_TAGS, FX_TAGS, FX_VOICES, FX_WIDE } from './dt2-fx-slots.ts'
import { assembleSharc } from './sharc-asm.ts'

const STOCK_SECTION = '0f514a12a2255f5c081e292c47f1f29462003177658da4bbae0a22fd737fffa2'
const RENDER_ADDRESS = 0x2838314c
const RENDER_GUARD = 'aee4910e66f86ea483231f49e79a3a3c7bfbdecf34024052d36dd87fc34f4fe3'
const RECEIVE_ADDRESS = 0x2838ea02
const RECEIVE_GUARD = 'f49335b880bf628686785987b1e4af0428d9449df3643fd96695c68ae48ec66c'
const FIRST = 0x4000, FINAL = 0x8000, FILL = 0x100
const HEADER = 16
const DT2_SHARC_SECTION_LIMIT = 0xfffff
// Unoccupied loader byte range in the pinned OS 1.17 stream.
const L2_START = 0x2001ab7c, L2_END = 0x200fa000

type Block = { offset: number; flags: number; address: number; count: number; argument: number; end: number }
type Allocation = { address: number; bytes: Uint8Array }
/** A base-owned site: one whole 48-bit instruction at a loader byte address, replaced only over its stock guard. */
export type Dt2SharcSite = { address: number; guard: string; instruction: Uint8Array }
export type Dt2RenderPlan = {
  renderInstruction?: Uint8Array
  receiveInstruction?: Uint8Array
  /** Further base-owned sites, such as the machine selector table's base (`planDt2MachineSelectors`). */
  sites?: readonly Dt2SharcSite[]
  allocations: readonly Allocation[]
  /** Frame receivers (loader byte addresses inside this plan's allocations) for the base's frame receiver
   * (`planDt2FrameReceive`) to call: the base owns the receive site, so no plan takes it for itself. */
  frameReceivers?: readonly number[]
}

const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i])

function sites(plan: Dt2RenderPlan): Dt2SharcSite[] {
  const all = [
    ...(plan.renderInstruction ? [{ address: RENDER_ADDRESS, guard: RENDER_GUARD, instruction: plan.renderInstruction }] : []),
    ...(plan.receiveInstruction ? [{ address: RECEIVE_ADDRESS, guard: RECEIVE_GUARD, instruction: plan.receiveInstruction }] : []),
    ...(plan.sites ?? []),
  ]
  const starts = all.map(site => site.address).sort((a, b) => a - b)
  if (!all.length || starts.some((address, i) => !Number.isInteger(address) || address % 2 || (i > 0 && address < starts[i - 1] + 6))) {
    throw new Error('Invalid SHARC patch site')
  }
  return all
}

function siteOffset(original: readonly Block[], address: number, length = 6): number {
  const matches = original.filter(block => !(block.flags & (FIRST | FINAL | FILL)) &&
    address >= block.address && address + length <= block.address + block.count)
  if (matches.length !== 1) throw new Error('Invalid SHARC patch site')
  return matches[0].offset + HEADER + address - matches[0].address
}

export async function dt2DisplacedInstruction(stock: Uint8Array, site: 'render' | 'receive'): Promise<Uint8Array> {
  const address = site === 'render' ? RENDER_ADDRESS : RECEIVE_ADDRESS
  const guard = site === 'render' ? RENDER_GUARD : RECEIVE_GUARD
  const offset = siteOffset(blocks(stock), address)
  const instruction = stock.slice(offset, offset + 6)
  if (await sha256Hex(instruction) !== guard) throw new Error('SHARC instruction guard mismatch')
  return instruction
}

async function applySites(stock: Uint8Array, original: readonly Block[], output: Uint8Array, plan: Dt2RenderPlan) {
  for (const { address, guard, instruction } of sites(plan)) {
    if (instruction.length !== 6) throw new Error('Invalid SHARC patch site')
    const offset = siteOffset(original, address)
    if (await sha256Hex(stock.subarray(offset, offset + 6)) !== guard) throw new Error('SHARC instruction guard mismatch')
    output.set(instruction, offset)
  }
}

export function unpackDt2SharcSection(bytes: Uint8Array | undefined): Uint8Array {
  if (!bytes || bytes.length > DT2_SHARC_SECTION_LIMIT + 1 || classifySection(bytes) !== 'packed') {
    throw new Error('Invalid packed SHARC section')
  }
  return unpackSection(packedStream(bytes), DT2_SHARC_SECTION_LIMIT)
}

function checkAllocations(allocations: readonly Allocation[]): void {
  const ranges = allocations.map(({ address, bytes }) => ({
    start: address, end: address + bytes.length,
    cache: address === FX_CACHE_ADDRESS && equal(bytes, fxCacheBlock().bytes),
  }))
    .sort((a, b) => a.start - b.start)
  for (const [index, { start, end, cache }] of ranges.entries()) {
    if (!Number.isInteger(start) || start % 4 || end % 4 || start === end ||
        (!cache && (start < L2_START || end > L2_END)) || (index > 0 && start < ranges[index - 1].end)) {
      throw new Error('Invalid SHARC render allocation')
    }
  }
}

function blocks(bytes: Uint8Array): Block[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const result: Block[] = []
  for (let offset = 0; offset < bytes.length;) {
    const header = bytes.subarray(offset, offset + HEADER)
    if (header.length !== HEADER || header[3] !== 0xad || header.reduce((xor, byte) => xor ^ byte, 0)) {
      throw new Error('Invalid SHARC block header')
    }
    const flags = view.getUint16(offset, true)
    const address = view.getUint32(offset + 4, true)
    const count = view.getUint32(offset + 8, true)
    const argument = view.getUint32(offset + 12, true)
    const end = offset + HEADER + ((flags & FILL) ? 0 : count)
    if (count % 4 || end > bytes.length || ((flags & FINAL) && end !== bytes.length)) {
      throw new Error('Invalid SHARC block extent')
    }
    result.push({ offset, flags, address, count, argument, end })
    offset = end
  }
  if (!(result[0]?.flags & FIRST) || !((result.at(-1)?.flags ?? 0) & FINAL)) {
    throw new Error('Missing SHARC FIRST or FINAL block')
  }
  return result
}

/** Validate a depacked OS 1.17 section against a trusted base link plan. */
export async function verifyDt2RenderSection(stock: Uint8Array, built: Uint8Array, plan: Dt2RenderPlan): Promise<void> {
  if (await sha256Hex(stock) !== STOCK_SECTION) throw new Error('Unsupported Digitakt II SHARC image')
  if (built.length > DT2_SHARC_SECTION_LIMIT || !plan.allocations.length) {
    throw new Error('Invalid SHARC render plan size')
  }
  checkAllocations(plan.allocations)

  const original = blocks(stock), modified = blocks(built)
  const finalIndex = original.length - 1
  if (modified.length !== original.length + plan.allocations.length) throw new Error('Unexpected SHARC block count')
  const growth = built.length - stock.length
  const lastFirst = original.reduce((last, block, index) => block.flags & FIRST ? index : last, -1)
  const patched = Uint8Array.from(stock)
  await applySites(stock, original, patched, plan)
  for (const [index, before] of original.entries()) {
    const after = modified[index === finalIndex ? modified.length - 1 : index]
    const expected = patched.subarray(before.offset, before.end)
    if (index === lastFirst) {
      new DataView(expected.buffer, expected.byteOffset, expected.byteLength).setUint32(12, before.argument + growth, true)
      expected[2] = 0
      expected[2] = expected.subarray(0, HEADER).reduce((xor, byte) => xor ^ byte, 0)
    }
    if (!equal(expected, built.subarray(after.offset, after.end))) throw new Error('Undeclared SHARC stock block change')
  }

  for (const [index, allocation] of plan.allocations.entries()) {
    const block = modified[finalIndex + index]
    if (block.flags !== 1 || block.argument || block.address !== allocation.address ||
        !equal(allocation.bytes, built.subarray(block.offset + HEADER, block.end))) {
      throw new Error('Invalid SHARC render allocation')
    }
  }
}

/** Build section 7 from the owner's stock stream and a base-owned render link plan. */
export async function buildDt2RenderSection(stock: Uint8Array, plan: Dt2RenderPlan): Promise<Uint8Array> {
  if (await sha256Hex(stock) !== STOCK_SECTION) throw new Error('Unsupported Digitakt II SHARC image')
  const original = blocks(stock)
  const final = original[original.length - 1]
  const growth = plan.allocations.reduce((length, allocation) => length + HEADER + allocation.bytes.length, 0)
  if (stock.length + growth > DT2_SHARC_SECTION_LIMIT || !plan.allocations.length) {
    throw new Error('Invalid SHARC render plan size')
  }
  checkAllocations(plan.allocations)
  const output = new Uint8Array(stock.length + growth)
  output.set(stock.subarray(0, final.offset))
  output.set(stock.subarray(final.offset), final.offset + growth)
  const view = new DataView(output.buffer)
  const first = original.reduce((last, block) => block.flags & FIRST ? block : last)
  view.setUint32(first.offset + 12, first.argument + growth, true)
  const setChecksum = (offset: number) => {
    output[offset + 2] = 0
    output[offset + 2] = output.subarray(offset, offset + HEADER).reduce((sum, byte) => sum ^ byte, 0)
  }
  setChecksum(first.offset)
  await applySites(stock, original, output, plan)
  let offset = final.offset
  for (const allocation of plan.allocations) {
    view.setUint16(offset, 1, true)
    output[offset + 3] = 0xad
    view.setUint32(offset + 4, allocation.address, true)
    view.setUint32(offset + 8, allocation.bytes.length, true)
    setChecksum(offset)
    output.set(allocation.bytes, offset + HEADER)
    offset += HEADER + allocation.bytes.length
  }
  await verifyDt2RenderSection(stock, output, plan)
  return output
}
// Added machine types: 7 to 10, each a fixed number a module claims (kits save it).
export const DT2_FIRST_ADDED_TYPE = 7, DT2_ADDED_TYPES = 4
const STOCK_TYPES = 7

// The machine selector lookup (in the track setup, short-word PC 0x1c2731) loads the base of the OS's seven-word table
// that maps machine types 0-6 to a voice selector; a higher type reads past it. The base points the lookup at a longer
// table in its own L2. Its first seven words are read from the owner's verified stock section when a build is composed;
// only the stock table's address, length and SHA-256 are kept here.
const SELECTOR_SITE = 0x28000000 + 2 * 0x1c2731
const SELECTOR_GUARD = '6b6ef0ae1d21cc3860bb1fd860658c94652341826da44eeec9227d59be29c3af'
const SELECTOR_TABLE = 0x28000000 + 0x2567c0 // the stock table's loader byte address (normal word 0x2567c0)
const SELECTOR_TABLE_GUARD = '649a095a0c9914cce25113158448435698f18ee0c6b06db571574218d0f746b8' // its 28 bytes
const I3 = 0x13

function readStored(stock: Uint8Array, address: number, length: number): Uint8Array {
  const offset = siteOffset(blocks(stock), address, length)
  return stock.subarray(offset, offset + length)
}

/** A plan fragment giving each added machine type its voice selector: the stock table's seven words, then for types 7
 * to 10 in order the word of the stock type each stands for (`standsFor`, four stock types; an unregistered type
 * takes SAMPLE's, as kit load turns it into SAMPLE), placed at `tableAddress` in free L2, with the lookup pointed at it. */
export async function planDt2MachineSelectors(stock: Uint8Array, tableAddress: number, standsFor: readonly number[]): Promise<Dt2RenderPlan> {
  if (await sha256Hex(stock) !== STOCK_SECTION) throw new Error('Unsupported Digitakt II SHARC image')
  if (standsFor.length !== DT2_ADDED_TYPES || standsFor.some(type => !Number.isInteger(type) || type < 0 || type >= STOCK_TYPES)) {
    throw new Error('Invalid machine selector')
  }
  if (await sha256Hex(readStored(stock, SELECTOR_SITE, 6)) !== SELECTOR_GUARD) throw new Error('SHARC selector guard mismatch')
  const stored = readStored(stock, SELECTOR_TABLE, 4 * STOCK_TYPES)
  if (await sha256Hex(stored) !== SELECTOR_TABLE_GUARD) throw new Error('SHARC selector table guard mismatch')
  const table = new Uint8Array(4 * (STOCK_TYPES + DT2_ADDED_TYPES))
  table.set(stored)
  standsFor.forEach((type, k) => table.set(stored.subarray(4 * type, 4 * type + 4), 4 * (STOCK_TYPES + k)))
  const allocations = [{ address: tableAddress, bytes: table }]
  checkAllocations(allocations)
  // Type 17a, I3 = the table's normal-word address (L2 byte address / 4).
  return { sites: [{ address: SELECTOR_SITE, guard: SELECTOR_GUARD, instruction: instruction(0x0f00 | I3, tableAddress / 4) }], allocations }
}

// A registry slot is one 48-bit instruction at a fixed L2 address the base owns: the whole-image builder writes it
// today, and a runtime loader can write or clear it later, without changing the base's code around it.
const SLOT_BYTES = 6
const slotJump = (pc: number) => instruction(0x063e, pc)
const SLOT_RTS = Uint8Array.of(0xbe, 0x0a, 0, 0, 0, 0) // unconditional RTS
const L2_PROGRAM = [0xb80000, 0xc00000] as const

// The render pass calls the stock sample voice player once per voice (a type 25a CALL); R14 counts the 32 voices
// down, and voice v belongs to track v >> 1 (the setup loop at 0x1c2c94 sets up voices 2t and 2t + 1 from track t).
// A voice's machine type is its track's word in the types the base's wire brings from the kit (`typesAddress`, a
// byte address in L2). Not the sound chip's own word at 0x255970: that block is copied whole from each transfer
// (0x1c3069) and held the added type for track 1 only, so a dispatcher reading it reached the player on track 1 alone
// (a unit run with Mikrotakt on track 9 played SAMPLE).
const PLAYER_CALL = 0x28000000 + 2 * 0x1c6b00
const PLAYER_CALL_GUARD = '4e25f0a1e4197c2c190ef606f09623a9ecf94e7274608038c39d0f09514b6621'
const STOCK_PLAYER = 0x1c4ecf
// The pass's other call, which a per-voice flag picks instead (CALL 0x1c5576 at 0x1c6af1). The emulator's test samples
// never take it; on a unit a stereo sample's second voice played unchanged beside the grains, as through this call.
const ALT_PLAYER_CALL = 0x28000000 + 2 * 0x1c6af1
const ALT_PLAYER_CALL_GUARD = '483ccef5002c7c309b5c77787f3fa09dff0a741623b0b429201bb520d03a2e2f'
const ALT_STOCK_PLAYER = 0x1c5576
const SAVED = ['R0', 'R1', 'I0', 'M0', 'ASTATX', 'STKYX']

/** A machine's own voice player: the program counter (short word) of its entry in L2. */
export type Dt2MachinePlayer = { type: number; entry: number }

/** The player dispatcher's code, the same for every set of players: entry 0 and 1 replace the render pass's two stock
 * player calls. A voice whose track has an added type (7-10) goes through that type's registry slot (`slotsAddress`,
 * one 48-bit slot per type); every other voice, and a voice whose slot is empty, goes to the stock player the pass
 * chose, unchanged. The word at `dataAddress + 4 * 6` (DT2_MACHINE_STOCK_PLAYER) says which (0: 0x1c4ecf, 1: 0x1c5576),
 * so a player renders through the same one. */
function dispatcherSource(codeAddress: number, dataAddress: number, slotsAddress: number, usb: boolean): string {
  const guard = (k: number) => {
    const index = machineSlots.findIndex(slot => slot.type === DT2_FIRST_ADDED_TYPE + k)
    return !usb || index < 0 ? '' : `  R0 = DM(${machineReady / 4 + index})
  R0 = PASS R0
  IF EQ JUMP stock
`
  }
  const save = dataAddress / 4, table = save + 8, slot = (k: number) => programCounter(slotsAddress) + k * SLOT_BYTES / 2
  const keep = SAVED.map((reg, index) => `  DM(${save + index}) = ${reg}`).join('\n')
  const restore = SAVED.map((reg, index) => `  ${reg} = DM(${save + index})`).join('\n')
  const types = Array.from({ length: DT2_ADDED_TYPES }, (_, k) => k)
  return `
.code ${codeAddress}
entry0:
${keep}
  R0 = 0
  JUMP common
entry1:
${keep}
  R0 = 1
common:
  DM(${save + 6}) = R0
  R0 = 32
  R0 = R0 - R14            // the voice
  M0 = R0
  I0 = ${table}
  R1 = DM(M0, I0)          // the address of its track's type word
  I0 = R1
  M0 = 0
  R1 = DM(M0, I0)          // the track's machine type
  R0 = ${DT2_FIRST_ADDED_TYPE}
  R0 = R1 - R0
  IF LT JUMP stock
  R1 = ${DT2_ADDED_TYPES}
  COMP(R0, R1)
  IF GE JUMP stock
${types.slice(0, -1).map(k => `  R1 = ${k}\n  COMP(R0, R1)\n  IF EQ JUMP go${k}`).join('\n')}
  JUMP go${DT2_ADDED_TYPES - 1}
${types.map(k => `go${k}:\n${guard(k)}${restore}\n  JUMP ${slot(k)}`).join('\n')}
empty:                     // an empty slot; the save area still holds the voice's registers
stock:
  R0 = DM(${save + 6})
  R1 = 0
  COMP(R0, R1)
  IF NE JUMP stock1
${restore}
  JUMP ${STOCK_PLAYER}
stock1:
${restore}
  JUMP ${ALT_STOCK_PLAYER}
`
}

/** A plan fragment that installs the base's player dispatcher in place of the render pass's two player calls, its
 * save area and voice table at `dataAddress`, and fills the registry slots at `slotsAddress`: a registered player's
 * slot jumps to its entry, the others to the stock path. A player is entered and returns exactly as the stock player. */
export async function planDt2MachinePlayers(
  stock: Uint8Array, codeAddress: number, dataAddress: number, slotsAddress: number, players: readonly Dt2MachinePlayer[], typesAddress: number, usb = false,
): Promise<Dt2RenderPlan> {
  if (await sha256Hex(stock) !== STOCK_SECTION) throw new Error('Unsupported Digitakt II SHARC image')
  if (new Set(players.map(p => p.type)).size !== players.length ||
      players.some(p => !Number.isInteger(p.type) || p.type < DT2_FIRST_ADDED_TYPE || p.type >= DT2_FIRST_ADDED_TYPE + DT2_ADDED_TYPES ||
        !Number.isInteger(p.entry) || p.entry < L2_PROGRAM[0] || p.entry >= L2_PROGRAM[1])) {
    throw new Error('Invalid machine player')
  }
  if (await sha256Hex(readStored(stock, PLAYER_CALL, 6)) !== PLAYER_CALL_GUARD) throw new Error('SHARC player call guard mismatch')
  const altGuard = await sha256Hex(readStored(stock, ALT_PLAYER_CALL, 6))
  if (altGuard !== ALT_PLAYER_CALL_GUARD) throw new Error('SHARC second player call guard mismatch: ' + altGuard)
  const data = new Uint8Array(4 * (8 + 32))
  for (let voice = 0; voice < 32; voice++) new DataView(data.buffer).setUint32(4 * (8 + voice), typesAddress + 4 * (voice >> 1), true)
  const { blocks: code, symbols } = assembleSharc(dispatcherSource(codeAddress, dataAddress, slotsAddress, usb))
  if (code.length !== 1) throw new Error('Unexpected SHARC dispatcher layout')
  const slots = new Uint8Array(SLOT_BYTES * DT2_ADDED_TYPES)
  for (let k = 0; k < DT2_ADDED_TYPES; k++) {
    const player = players.find(p => p.type === DT2_FIRST_ADDED_TYPE + k)
    const machine = usb && machineSlots.find(s => s.type === DT2_FIRST_ADDED_TYPE + k)
    if (machine && player) throw new Error('A USB machine type cannot also have a linked player')
    slots.set(slotJump(machine ? programCounter(machine.start) : player ? player.entry : symbols.get('empty')!), SLOT_BYTES * k)
  }
  const allocations = [{ address: codeAddress, bytes: code[0].bytes }, { address: dataAddress, bytes: data }, { address: slotsAddress, bytes: slots }]
  if (usb) allocations.push({ address: machineReady, bytes: new Uint8Array(machineSlots.length * 4) })
  checkAllocations(allocations)
  return {
    sites: [
      { address: PLAYER_CALL, guard: PLAYER_CALL_GUARD, instruction: instruction(0x1804, symbols.get('entry0')!) },
      { address: ALT_PLAYER_CALL, guard: ALT_PLAYER_CALL_GUARD, instruction: instruction(0x1804, symbols.get('entry1')!) },
    ],
    allocations,
  }
}

// The receive site: the sound chip's handler of each transfer from the ColdFire, with I3 at the received frame; the
// ColdFire's frame-tail word w arrives at DM(Mw, I0) with I0 = I3 + 0x804 and Mw = w (I3 holds a byte address: the
// address generator scales the modifier, so the offset is never written in bytes). Resume after the six displaced bytes.
const RECEIVE_RESUME = (RECEIVE_ADDRESS - 0x28000000) / 2 + 3
const TAIL = 0x804
export const DT2_MACHINE_WIRE = 16, DT2_MACHINE_WIRE_MAGIC = 0x4d4b0001
const STEP_WORDS = 18 // the 1X step, tracks 1-16 at their speeds, then the view track (16: none)
const VIEW_NONE = 16
// The machine view: 32 words a machine player writes about the view track's voice (its own magic first, then the
// track it describes), copied every transfer into words DT2_MACHINE_VIEW.. of both reply records the transmit DMA
// alternates between. The stock OS changes only words 0, 5 and 679 of a record (emulator reply watch). The ColdFire
// receives a record as 16-bit units, each word low half first (machine-frame.c).
export const DT2_MACHINE_VIEW = 600
const VIEW_WORDS = 32, VIEW_AT = 26, VIEW_SAVE = VIEW_AT + VIEW_WORDS, L1_SAVE = VIEW_SAVE + 2
// Each track's machine type from the kit (tail words after the step words), where the player dispatcher reads them.
export const DT2_MACHINE_TYPES_AT = L1_SAVE + 1
const TYPE_WORDS = 16
// Each track's machine knobs C and E at full resolution (value << 8), one word a track (C | E << 16), after the
// types: a player reads them instead of the parameter record, which gets C as 0 or 1 only.
export const DT2_MACHINE_KNOBS_AT = DT2_MACHINE_TYPES_AT + TYPE_WORDS
const KNOB_WORDS = 16
const REPLY_RECORDS = [0x266220, 0x267220] // L1 byte addresses

/** Frame receivers the base calls at the receive site, through its frame slots: up to DT2_FRAME_RECEIVERS. */
export const DT2_FRAME_RECEIVERS = 4

/** A plan fragment for the base's frame receiver, which owns the receive site (the sound chip's handler of each
 * transfer from the ColdFire). At `codeAddress` (free L2) it keeps the registers it uses, then:
 *
 * - when the frame tail carries the machine wire's magic (the ColdFire base writes it only while a machine is
 *   registered), copies the step words after it (DT2_MACHINE_WIRE: the samples per sixteenth step at 1X, each track's
 *   at its speed, then the view track) to the words from `dataAddress + 0x20`, where machine players read them (6,000,
 *   120 BPM, and no view track until the first frame), each track's machine type to `dataAddress + 4 *
 *   DT2_MACHINE_TYPES_AT`, each track's knobs C and E to `dataAddress + 4 * DT2_MACHINE_KNOBS_AT`, and the
 *   machine view from `dataAddress + 4 * 26` into both reply records;
 * - calls each of the DT2_FRAME_RECEIVERS frame slots at `slotsAddress`, in order: a registered receiver's slot jumps
 *   to it (`receivers`, short-word program counters), an empty one returns at once. A receiver is called with I3 at the
 *   received frame and L0-L2 zero; it may change R0, R1, I0-I2, M0, L0-L2, ASTATX and STKYX, keeps every other
 *   register and returns with RTS;
 * - restores what it kept, replays the displaced instruction and resumes. */
export async function planDt2FrameReceive(
  stock: Uint8Array, codeAddress: number, dataAddress: number, slotsAddress: number, receivers: readonly number[],
): Promise<Dt2RenderPlan> {
  if (await sha256Hex(stock) !== STOCK_SECTION) throw new Error('Unsupported Digitakt II SHARC image')
  if (receivers.length > DT2_FRAME_RECEIVERS || receivers.some(pc => !Number.isInteger(pc) || pc < L2_PROGRAM[0] || pc >= L2_PROGRAM[1])) {
    throw new Error('Invalid SHARC frame receiver entry')
  }
  const displaced = await dt2DisplacedInstruction(stock, 'receive')
  const save = dataAddress / 4, slot = (k: number) => programCounter(slotsAddress) + k * SLOT_BYTES / 2
  const { blocks, symbols } = assembleSharc(`
.code ${codeAddress}
  DM(${save}) = R0
  DM(${save + 1}) = R1
  DM(${save + 2}) = I0
  DM(${save + 3}) = M0
  DM(${save + 4}) = ASTATX
  DM(${save + 5}) = STKYX
  DM(${save + 6}) = I1
  DM(${save + 7}) = L0
  DM(${save + L1_SAVE}) = L1
  DM(${save + VIEW_SAVE}) = I2
  DM(${save + VIEW_SAVE + 1}) = L2
  L0 = 0
  L1 = 0
  L2 = 0
  R0 = I3
  R1 = ${TAIL}
  R0 = R0 + R1
  I0 = R0
  M0 = ${DT2_MACHINE_WIRE}
  R0 = DM(M0, I0)
  R1 = ${DT2_MACHINE_WIRE_MAGIC}
  COMP(R0, R1)
  IF NE JUMP absent
  M0 = ${DT2_MACHINE_WIRE + 1}
  R0 = DM(I0, M0)
  I1 = ${dataAddress + 0x20}
  M0 = 1
  LCNTR = ${STEP_WORDS}, DO copied UNTIL LCE
  R0 = DM(I0, M0)
  NOP
copied: DM(I1, M0) = R0
  I1 = ${dataAddress + 4 * DT2_MACHINE_TYPES_AT}
  LCNTR = ${TYPE_WORDS}, DO typed UNTIL LCE
  R0 = DM(I0, M0)
  NOP
typed: DM(I1, M0) = R0
  I1 = ${dataAddress + 4 * DT2_MACHINE_KNOBS_AT}
  LCNTR = ${KNOB_WORDS}, DO knobbed UNTIL LCE
  R0 = DM(I0, M0)
  NOP
knobbed: DM(I1, M0) = R0
  I1 = ${dataAddress + 4 * VIEW_AT}
  I0 = ${REPLY_RECORDS[0] + 4 * DT2_MACHINE_VIEW}
  I2 = ${REPLY_RECORDS[1] + 4 * DT2_MACHINE_VIEW}
  M0 = 1
  LCNTR = ${VIEW_WORDS}, DO viewed UNTIL LCE
  R0 = DM(I1, M0)
  DM(I0, M0) = R0
viewed: DM(I2, M0) = R0
absent:
${Array.from({ length: DT2_FRAME_RECEIVERS }, (_, k) => `  CALL ${slot(k)}`).join('\n')}
  I2 = DM(${save + VIEW_SAVE})
  L2 = DM(${save + VIEW_SAVE + 1})
  R0 = DM(${save})
  R1 = DM(${save + 1})
  I0 = DM(${save + 2})
  M0 = DM(${save + 3})
  ASTATX = DM(${save + 4})
  STKYX = DM(${save + 5})
  I1 = DM(${save + 6})
  L0 = DM(${save + 7})
  L1 = DM(${save + L1_SAVE})
displaced: NOP
  JUMP ${RECEIVE_RESUME}
`)
  const code = blocks[0].bytes
  code.set(displaced, (symbols.get('displaced')! - programCounter(codeAddress)) * 2)
  const data = new Uint8Array(4 * (DT2_MACHINE_KNOBS_AT + KNOB_WORDS))
  for (let word = 0; word < STEP_WORDS - 1; word++) new DataView(data.buffer).setUint32(4 * (8 + word), 6000, true)
  new DataView(data.buffer).setUint32(4 * (8 + STEP_WORDS - 1), VIEW_NONE, true)
  // The view block until a player writes it: no player's magic, a recognisable pattern.
  for (let word = 0; word < VIEW_WORDS; word++) new DataView(data.buffer).setUint32(4 * (VIEW_AT + word), 0x4d4b5600 + word, true)
  const slots = new Uint8Array(SLOT_BYTES * DT2_FRAME_RECEIVERS)
  for (let k = 0; k < DT2_FRAME_RECEIVERS; k++) slots.set(k < receivers.length ? slotJump(receivers[k]) : SLOT_RTS, SLOT_BYTES * k)
  const allocations = [{ address: codeAddress, bytes: code }, { address: dataAddress, bytes: data }, { address: slotsAddress, bytes: slots }]
  checkAllocations(allocations)
  return { receiveInstruction: instruction(0x063e, programCounter(codeAddress)), allocations }
}

/** One plan from several fragments (a render plan and the machine selectors, say). */
export function combineDt2Plans(...plans: readonly (Dt2RenderPlan | null)[]): Dt2RenderPlan | null {
  const present = plans.filter((plan): plan is Dt2RenderPlan => plan !== null)
  if (!present.length) return null
  const pick = (key: 'renderInstruction' | 'receiveInstruction') => {
    const found = present.filter(plan => plan[key])
    if (found.length > 1) throw new Error('Two SHARC plans set the same site')
    return found[0]?.[key]
  }
  const frameReceivers = present.flatMap(plan => plan.frameReceivers ?? [])
  const renderInstruction = pick('renderInstruction'), receiveInstruction = pick('receiveInstruction')
  const allocations = present.flatMap(plan => plan.allocations)
  checkAllocations(allocations)
  return {
    renderInstruction,
    receiveInstruction,
    sites: present.flatMap(plan => plan.sites ?? []),
    allocations,
    ...(frameReceivers.length ? { frameReceivers } : {}),
  }
}

const RENDER_RESUME = 0x1c18a9
const RENDER_REGISTERS = [
  ...Array.from({ length: 16 }, (_, index) => index), // R0–R15
  0x10, 0x11, 0x12, // I0–I2
  0x24, 0x25, 0x26, // M4–M6
  0x30, 0x31, 0x32, // L0–L2
  0x78, 0x76, // STKYX, ASTATX
]
// Normal-word L2 byte addresses and short-word program counters use different aliases.
const programCounter = (address: number) => 0xb80000 + (address - 0x20000000) / 2

function instruction(opcode: number, operand: number): Uint8Array {
  return Uint8Array.of(opcode & 255, opcode >>> 8, (operand >>> 16) & 255, operand >>> 24,
    operand & 255, (operand >>> 8) & 255)
}

/** Place the dispatcher and its register save area together in L2.
 * Subscribers return to the dispatcher and may clobber only the saved registers.
 * Subscriber entry points are the starts of their respective allocations. A `bridge` receiver is not given the receive
 * site: it is listed in `frameReceivers` for the base's frame receiver (`planDt2FrameReceive`) to call, and keeps that
 * receiver's contract (returns with RTS). */
export async function planDt2Render(
  stock: Uint8Array,
  dispatcherAddress: number,
  input: readonly Allocation[],
  output: readonly Allocation[],
  bridge?: { receiverAddress: number; data: readonly Allocation[] },
): Promise<Dt2RenderPlan | null> {
  if (await sha256Hex(stock) !== STOCK_SECTION) throw new Error('Unsupported Digitakt II SHARC image')
  if (input.length > 4 || output.length > 4) throw new Error('SHARC render phase exceeds four subscribers')
  if (!input.length && !output.length) return null
  const subscribers = [...input, ...output].map(({ address, bytes }) => ({ address, bytes: Uint8Array.from(bytes) }))
  const codeSize = (6 * (2 * RENDER_REGISTERS.length + subscribers.length + 2) + 3) & ~3
  const dispatcher = new Uint8Array(codeSize + 4 * RENDER_REGISTERS.length)
  const allocations = [{ address: dispatcherAddress, bytes: dispatcher }, ...subscribers,
    ...(bridge?.data.map(({ address, bytes }) => ({ address, bytes: Uint8Array.from(bytes) })) ?? [])]
  checkAllocations(allocations)
  if (bridge && (!Number.isInteger(bridge.receiverAddress) || bridge.receiverAddress % 2 ||
    !allocations.some(({ address, bytes }) => bridge.receiverAddress >= address &&
      bridge.receiverAddress + 6 <= address + bytes.length))) {
    throw new Error('Invalid SHARC frame receiver entry')
  }
  const site = blocks(stock).find(block => !(block.flags & (FIRST | FINAL | FILL)) &&
    RENDER_ADDRESS >= block.address && RENDER_ADDRESS + 6 <= block.address + block.count)
  if (!site) throw new Error('Missing SHARC render site')
  const start = site.offset + HEADER + RENDER_ADDRESS - site.address
  const original = stock.subarray(start, start + 6)
  if (await sha256Hex(original) !== RENDER_GUARD) throw new Error('SHARC render guard mismatch')
  const saves = (dispatcherAddress + codeSize) / 4
  let offset = 0
  const emit = (bytes: Uint8Array) => {
    dispatcher.set(bytes, offset)
    offset += bytes.length
  }
  RENDER_REGISTERS.forEach((reg, index) => emit(instruction(0x1100 | reg, saves + index)))
  subscribers.forEach(subscriber => emit(instruction(0x06be, programCounter(subscriber.address))))
  RENDER_REGISTERS.forEach((reg, index) => emit(instruction(0x1000 | reg, saves + index)))
  emit(original)
  emit(instruction(0x063e, RENDER_RESUME))
  return {
    renderInstruction: instruction(0x063e, programCounter(dispatcherAddress)),
    allocations,
    ...(bridge ? { frameReceivers: [bridge.receiverAddress] } : {}),
  }
}

// Insert effects (docs/verification/2026-12-10-digitakt-ii-insert-fx.md), development bases only. The ColdFire
// (insert-fx.c) writes a mailbox into the frame tail's words 0-15 every frame, before the machine wire (16-66):
// - word 0: DT2_INSERT_MAILBOX << 16 | check, the check the 32-bit sum of words 1-15 folded to 16 bits ((sum + (sum >>
//   16)) & 0xffff);
// - word 1: seq (the frame count mod 256) << 24 | n (pairs used, 0-6) << 16 | cleared (bit t: the ColdFire cleared
//   track t + 1's six main values in the frame itself);
// - words 2 and 3: each track's insert number (0 Default, 1-15 an effect), four bits a track, track 1 lowest;
// - words 4-15: six pairs {channel << 8 | index, value}: channel 0-15 a track, index 0-15 its parameter slot, value as
//   stock's (the knob's value << 8). Channels 16-18 are the sends (DT2_SEND_CHANNEL), 19-31 kept for shared effects
//   and machine players; every channel has a row in the parameter table.
// The sound chip echoes what it holds in reply words DT2_INSERT_ECHO.. of both records: DT2_INSERT_ECHO_MAGIC, the held
// numbers of tracks 1-8 and 9-16, then (frames with a bad or stale mailbox) << 8 | the last seq it took.
// With the timing record (Dt2InsertOptions.timing, insert part version 2) the mailbox is DT2_INSERT_MAILBOX_TIMED ("FY")
// with five pairs in words 4-13, and two more words the check covers:
// - word 14 NOTE: bit t, a note-on reached track t + 1 since the last mailbox (the sequencer's, the trig keys' or MIDI's;
//   not a muted track's); bits 16-31 kept, 0;
// - word 15 CLOCK: bits 0-15 the tempo, BPM x 120; bit 16 playing; bits 17-23 the PLAY count mod 128; bits 24-31 kept, 0.
// The receiver then writes the timing record into rows 0-18 (sdk/effects/include/fx_time.h): slot 12 CLOCK as it came;
// slot 13 STEP, bits 0-23 the samples per 1/16 at the track's speed from the machine wire (its 1X step on a send; 0 when
// the frame carries no wire) and bits 24-31 a NOTE count, one more for every mailbox whose NOTE bit is set for the
// track (always 0 on a send). A bad or stale mailbox leaves the record as it was.
export const DT2_INSERT_MAILBOX = 0x4658 // "FX"
export const DT2_INSERT_ECHO = 632, DT2_INSERT_ECHO_MAGIC = 0x46585231 // "FXR1"
export const DT2_INSERT_PAIRS = 6
export const DT2_INSERT_MAILBOX_TIMED = 0x4659 // "FY"
export const DT2_INSERT_PAIRS_TIMED = 5
/** The timing record's slots in a track's or send's row (sdk/effects/include/fx_time.h). */
export const DT2_INSERT_CLOCK_SLOT = 12, DT2_INSERT_STEP_SLOT = 13
export const DT2_INSERT_EFFECTS = 15
const TRACK_BUSES = 0x252df8, TRACK_BUS_BYTES = 0x100, BUS_TRACKS = 16
// A track's six main values in its 24-word block of the frame (from frame word 55), in knob order A, B, C, E, F, G:
// [word, upper half] for halfwords 42, 45, 43, 44, 37 and 46.
const MAIN_HALVES: readonly (readonly [number, boolean])[] = [[21, false], [22, true], [21, true], [22, false], [18, true], [23, false]]
const FRAME_TRACKS_WORD = 55, FRAME_TRACK_WORDS = 24
/** Words a track's row has in the parameter table: 0-5 the main values, 6-11 the setup values, 12 and 13 the timing
 * record (with the timing option; else kept), 14 and 15 kept (a send's: below). */
export const DT2_INSERT_PARAM_WORDS = 16
/** Rows in the parameter table: one for each pair channel, 0-31. */
const PARAM_ROWS = 32
/** The sends' channels: DT2_SEND_CHANNEL + 0 the chorus, + 1 the delay, + 2 the reverb. A send's row holds its effect's
 * twelve values as a track's does, its effect number in slot DT2_SEND_NUMBER_SLOT (n << 8; 0 stock's own effect) and
 * the number it last ran in slot 14 (the sound chip's). */
export const DT2_SEND_CHANNEL = 16, DT2_SENDS = 3, DT2_SEND_NUMBER_SLOT = 15
// Stock's send driver calls each send effect from one place, as C calls (R4, R8 the effect's object, R12 its in/out
// record: the input pointer pair at +4, the output pair at +12, each pointer a 32-float buffer): [call PC, effect PC],
// chorus, delay, reverb (docs/verification/2026-12-10-digitakt-ii-insert-fx.md, confirmed on a unit).
const SEND_CALLS = [[0x1c1d3d, 0xb82680], [0x1c1db4, 0xb82150], [0x1c1e6d, 0xb80fe0]] as const
const CJUMP = 0x1804
const ROW_BYTES = 4 * DT2_INSERT_PARAM_WORDS
// The dispatcher's data, in words from its start: the held insert words (the receiver's); the two the dispatcher last
// unpacked; the receiver's last seq, its counts of good and bad mailboxes and its register save; each track's number
// as of the last block, with DT2_INSERT_INIT_DUE added while its effect's init is due; the parameter table; then the
// dispatcher's register save area.
const SEEN = 2, LAST_SEQ = 4, GOOD = 5, BAD = 6, RECEIVER_SAVE = 7
const RECEIVER_KEPT = ['R2', 'R3', 'R4', 'R5', 'R6', 'R7']
const TIME_KEPT = ['R8', 'R9', 'R10'] // the timing record's loop, saved after the dispatcher's data
const NUMBERS = RECEIVER_SAVE + RECEIVER_KEPT.length
/** The parameter table's place in the dispatcher's data, in words: a row of DT2_INSERT_PARAM_WORDS words a track. */
export const DT2_INSERT_PARAMS_AT = NUMBERS + BUS_TRACKS
const SAVE_AT = DT2_INSERT_PARAMS_AT + DT2_INSERT_PARAM_WORDS * PARAM_ROWS
/** Added to a track's number in the dispatcher's data while its effect's init is due (the number changed). */
export const DT2_INSERT_INIT_DUE = 0x100
// What the dispatcher keeps, saved in this order and restored in reverse. MODE1 comes first: the dispatcher then sets
// the mode C code expects (DT2_INSERT_MODE1_CLEAR, DT2_INSERT_MODE1_SET), so that every later save and restore moves
// one register, not a pair. MODE1, ASTATX, R0 and R1 are all a block with no insert now or in the last block costs
// (the quiet path). The rest is what the dispatcher or an effect may change and what stock may still need, the send
// driver whose entry this is or the compiled code that called it (registers a callee keeps under the convention stock
// was compiled with):
// - R0-R9, R12: the send driver's arguments (R4, R8, R12); the dispatcher's R0-R9 and R12 (R9 the track, which a C
//   effect keeps and no assembly effect changes); an assembly effect's R0, R1, R3, R12. Selache's convention, the one
//   our C effects are compiled with, treats R0-R7 as scratch (R2 the frame link) and keeps R8-R15, but the SHARC
//   convention stock follows keeps R3 and R5-R7 across a call, so the dispatcher keeps them for stock. No effect
//   changes R10, R11 or R13-R15.
// - S0-S15: the second processing element's registers. selcc's SIMD loops write them and its functions save none of
//   them, and a caller in stock may keep values there (S0 was 0.7071 in the emulator).
// - I0-I3, M4, M5, L0-L2: the dispatcher's and an assembly effect's address registers (the dispatcher sets L0-L2 to 0
//   for its own walk, M4 to 1, I3 walks the track numbers). I4, I12, M12: scratch address registers in both
//   conventions (I12 carries a C return). A C effect keeps every other I, M and B register (selcc saves those it sets)
//   and relies on M5-M7 and M13-M15 holding 0, 1 and -1 and L registers 0 but the stack's, as stock has them at the
//   site (read there in the coupled emulator on 10 December 2026: M5-M7 and M13-M15 0, 1, -1; every L register 0 but
//   L6 and L7, 994 words: stock's stack is a circular buffer of 3,976 bytes in L1 with 3,608 bytes free below I7).
// - ASTATX, ASTATY, STKYX, STKYY: both elements' flags, which any computation changes.
// - With a stack of the base's (Dt2InsertOptions.stack): I6, I7, L6 and L7, which the dispatcher points at it.
// Not kept: the loop and status stacks (every DO pops what it pushes), PX and the multiplier results (selcc writes MRF
// only for integer products wider than 32 bits; no float effect does).
// MODE1 at the site was 0x39011cf8: besides the interrupt and parity enables, NESTM, RND32 and CBUFEN, every alternate
// register bank selected (SRD1H, SRD1L, SRD2H, SRD2L, SRRFH, SRRFL). Stock's MMASK (0x00e0b4fb) clears those selects on
// an interrupt, so interrupt handlers run on the primary banks and their own I7, and the code at the site on the
// alternate ones. Compiled C names registers, not banks: the dispatcher leaves the selects as they are, since a switch
// would hand an effect the registers an interrupt handler uses unsaved.
const QUIET_REGISTERS = ['MODE1', 'ASTATX', 'R0', 'R1']
const INSERT_REGISTERS = [...QUIET_REGISTERS, 'ASTATY', 'STKYX', 'STKYY',
  ...Array.from({ length: 8 }, (_, n) => `R${n + 2}`), 'R12', ...Array.from({ length: 16 }, (_, n) => `S${n}`),
  'I0', 'I1', 'I2', 'I3', 'I4', 'I12', 'M4', 'M5', 'M12', 'L0', 'L1', 'L2']
const STACK_REGISTERS = ['I6', 'I7', 'L6', 'L7']
/** MODE1's PEYEN (SIMD), BDCST9 and BDCST1. */
export const DT2_INSERT_SIMD_BITS = 0xe00000
/** MODE1 bits clear while the dispatcher and its effects run: the SIMD bits, BR8 and BR0 (bit-reversed addressing),
 * ALUSAT, SSE and TRUNCATE. Selache's start-up code leaves them clear; flanger-style code relies on rounding to
 * nearest (TRUNCATE clear). Stock had them clear at the site. */
export const DT2_INSERT_MODE1_CLEAR = DT2_INSERT_SIMD_BITS | 0xe003
/** MODE1 bits set while they run: RND32 (floats rounded at 32 bits) and CBUFEN (circular buffers), as Selache's start-up
 * code sets them and stock had them at the site. */
export const DT2_INSERT_MODE1_SET = 0x1010000
/** The tail of the sound chip's L1 block 1 that stock neither loads nor writes (byte addresses; read in the emulator on
 * 10 December 2026, docs/verification/2026-12-10-digitakt-ii-insert-fx.md): a C stack or small per-track state may live
 * here. Nothing is loaded there, so it starts with whatever the boot left: an effect's init clears its state. */
export const DT2_L1_FREE = [0x2d7800, 0x2ec000] as const
const dt2InL1Free = (address: number) => address >= DT2_L1_FREE[0] && address < DT2_L1_FREE[1]
/** A C effect stack's size when Dt2InsertOptions.stack gives none. */
export const DT2_INSERT_STACK_BYTES = 2048

/** An insert effect (null in a list of them: a number with no code, whose tracks and sends pass unchanged): assembly at
 * a short-word program counter (number), or a C function (`c`, its program counter)
 * called as C code calls, `c(bus, state, params)`: the track's bus, its state (`state + stateBytes * track`, or 0) and
 * its parameters: without `params`, the track's row of the receiver's parameter table (DT2_INSERT_PARAM_WORDS words,
 * each a value as stock's, the knob's value << 8, with fractions under an LFO), else `params + paramBytes * track`
 * (the layout the effect's). `init`, if given, is called as
 * `init(state, params)` for a track whose number became this effect's since the last block (the first block it runs
 * on that track included), before the effect runs there, so that a switch away and back starts from fresh state. */
export type Dt2InsertEffect = number | {
  c: number
  init?: number
  state?: number
  stateBytes?: number
  params?: number
  paramBytes?: number
}

/** Placement for planDt2Inserts. `stack`: the C effects' stack, `bytes` (default DT2_INSERT_STACK_BYTES; a multiple of 8,
 * at least 64) at `address` (8-byte aligned): a new allocation in free L2, or wholly inside DT2_L1_FREE, where it takes
 * no allocation. Without it C effects run on stock's stack. */
export type Dt2InsertOptions = {
  /** The independently installed sound-chip packages, with initially empty slots. */
  packages?: boolean
  usbMachines?: boolean
  stack?: { address: number; bytes?: number }
  /** Send slots: stock's three send calls go through the base, which runs a send's chosen effect (its row's number) on
   * its input and writes its output, or calls stock's effect on (number 0). An effect's state and parameter tables then
   * need entries for channels 16-18 too: `state + stateBytes * (16 + send)`. */
  sends?: boolean
  /** The mailbox with the timing record ("FY", insert part version 2): the receiver writes every track's and send's
   * slot 12 CLOCK and slot 13 STEP (above). Without it the first mailbox ("FX", six pairs), as part version 1 writes. */
  timing?: boolean
}

/** A plan fragment for insert effects: a frame receiver (for planDt2FrameReceive's slots) and a dispatcher at the
 * render site that walks the sixteen track buses before the sends read them.
 *
 * The receiver reads the mailbox (above) of each render frame (command 3). It takes a mailbox whose header checks and
 * whose seq is newer than the last it took (any seq the first time): it holds the insert numbers, which the
 * dispatcher reads (until the first such mailbox every track is Default), and writes the pairs into the parameter
 * table (DT2_INSERT_PARAMS_AT). A bad or stale mailbox changes nothing it holds. Then for every track whose held
 * number is not Default it clears the six main values in the frame, before stock reads them, so stock's bit
 * reduction, overdrive, sample rate reduction and chorus never hear an insert's values; unless the ColdFire cleared
 * them itself (its mask, or any bad or stale mailbox), it first copies them into the track's row, slots 0-5. Last it
 * writes the echo. With `options.timing` a good mailbox also writes the timing record into rows 0-18 (slots 12 and 13).
 * The site is the entry of stock's send driver, which compiled code
 * calls, so the C calling convention holds there: the stack, and the modifier and length registers it fixes.
 *
 * A block in which no track has an insert, and none had one in the block before, costs a few instructions (the quiet
 * path). Otherwise the dispatcher saves what it and the effects may change (INSERT_REGISTERS above), sets MODE1 for C
 * (DT2_INSERT_MODE1_CLEAR and _SET), switches I6/I7 to `options.stack` if given (L6 and L7 0: a plain stack, growing
 * down from its last double word), unpacks the insert words into each track's number when they changed since the last
 * block (marking the tracks whose number changed: their effect's init is due), and walks the sixteen tracks in a loop.
 * For a track whose number is k it calls `effects[k - 1]` with the track's bus (32 left floats, then 32 right), first
 * its init if due. An assembly effect gets I0 at the bus and M4 = 1, may change R0, R1, R3, R12, I1, I2, M5 (the
 * dispatcher sets it back to 0), ASTATX and STKYX, keeps I0 and returns with RTS. A C effect is called as C calls
 * (R4 the bus, R8 its state, R12 its parameters) and returns as C returns. Then the dispatcher restores, replays the
 * displaced instruction and resumes. */
export async function planDt2Inserts(
  stock: Uint8Array, codeAddress: number, dataAddress: number, effects: readonly (Dt2InsertEffect | null)[], options: Dt2InsertOptions = {},
): Promise<Dt2RenderPlan> {
  if (await sha256Hex(stock) !== STOCK_SECTION) throw new Error('Unsupported Digitakt II SHARC image')
  checkInsertEffects(effects, !!options.packages && effects.length === FX_LAYOUT5_TAGS.length)
  const guards = options.sends ? await Promise.all(SEND_CALLS.map(async ([call, effect]) => {
    const found = readStored(stock, 0x28000000 + 2 * call, 6)
    if (!equal(found, instruction(CJUMP, effect))) throw new Error('SHARC send call guard mismatch')
    return sha256Hex(found)
  })) : []
  return dt2InsertDispatcher(await dt2DisplacedInstruction(stock, 'render'), codeAddress, dataAddress, effects, options, guards)
}

const word = (value: number) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff
// A per-track table: its base and stride give a word-sized address for every track.
const tableOk = (base: number | undefined, stride = 0, entries = BUS_TRACKS) =>
  base === undefined || (word(base) && word(stride) && word(base + stride * (entries - 1)))

function checkInsertEffects(effects: readonly (Dt2InsertEffect | null)[], wide: boolean): void {
  const inL2 = (pc: number) => Number.isInteger(pc) && pc >= L2_PROGRAM[0] && pc < L2_PROGRAM[1]
  if (effects.length > (wide ? FX_LAYOUT5_TAGS.length : DT2_INSERT_EFFECTS) || effects.some(effect => effect === null ? false : typeof effect === 'number' ? !inL2(effect)
    : !inL2(effect.c) || (effect.init !== undefined && !inL2(effect.init)) ||
      !tableOk(effect.state, effect.stateBytes) || !tableOk(effect.params, effect.paramBytes))) {
    throw new Error('Invalid SHARC insert entry')
  }
}

/** planDt2Inserts without the stock image: the dispatcher around `displaced`, the render site's six stock bytes. */
export function dt2InsertDispatcher(
  displaced: Uint8Array, codeAddress: number, dataAddress: number, effects: readonly (Dt2InsertEffect | null)[], options: Dt2InsertOptions = {},
  sendGuards: readonly string[] = [],
): Dt2RenderPlan {
  const wide = !!options.packages && effects.length === FX_LAYOUT5_TAGS.length
  checkInsertEffects(effects, wide)
  if (options.sends && effects.some(effect => effect !== null && typeof effect !== 'number' &&
      (!tableOk(effect.state, effect.stateBytes, DT2_SEND_CHANNEL + DT2_SENDS) || !tableOk(effect.params, effect.paramBytes, DT2_SEND_CHANNEL + DT2_SENDS)))) {
    throw new Error('Invalid SHARC insert entry')
  }
  if (displaced.length !== 6) throw new Error('Invalid SHARC displaced instruction')
  const stack = options.stack && { address: options.stack.address, bytes: options.stack.bytes ?? DT2_INSERT_STACK_BYTES }
  if (stack && (!Number.isInteger(stack.address) || stack.address % 8 || !Number.isInteger(stack.bytes) ||
      stack.bytes % 8 || stack.bytes < 64 || (dt2InL1Free(stack.address) !== dt2InL1Free(stack.address + stack.bytes - 1)))) {
    throw new Error('Invalid SHARC insert stack')
  }
  const words = dataAddress / 4, save = words + SAVE_AT, table = dataAddress + 4 * DT2_INSERT_PARAMS_AT
  const kept = [...INSERT_REGISTERS, ...(stack ? STACK_REGISTERS : [])]
  // After the register save: the send in progress's output pair, then its bus (32 left floats, 32 right; 8-byte aligned).
  const sendOut = SAVE_AT + kept.length, sendBus = (sendOut + 2) & ~1, sendScratch = sendBus + 64
  // With the timing record: where the receiver keeps the registers its record loop takes beyond RECEIVER_KEPT.
  const timeSave = options.sends ? sendScratch + 2 : sendOut
  const timing = !!options.timing
  const readyAt = timeSave + (timing ? TIME_KEPT.length : 0)
  const extended = wide ? 5 : effects.length === FX_DEV_TAGS.length
  const slots = wide ? FX_LAYOUT5_TAGS.length : extended ? FX_DEV_TAGS.length : FX_TAGS.length
  const owners = words + readyAt + slots + 5
  const dataWords = readyAt + (options.packages ? slots + 5 + FX_VOICES.length : 0)
  const ready = (e: number, skip: string) => options.packages ? `
  R1 = DM(${words + readyAt + e})
  R1 = PASS R1
  IF EQ JUMP ${skip}` : ''
  const packageReceiver = options.packages ? fxReceiver(words + readyAt, REPLY_RECORDS.map(a => a + 4 * DT2_INSERT_ECHO),
    [0, 1, SEEN, SEEN + 1, GOOD, owners - words, owners + 1 - words, ...Array.from({ length: BUS_TRACKS }, (_, i) => NUMBERS + i), ...Array.from({ length: DT2_SENDS }, (_, i) =>
      DT2_INSERT_PARAMS_AT + DT2_INSERT_PARAM_WORDS * (DT2_SEND_CHANNEL + i) + DT2_SEND_NUMBER_SLOT).flatMap(i => [i - 1, i])]
      .map(i => '  DM(' + (words + i) + ') = R0').join('\n'), extended, options.usbMachines) : ''
  const quiet = QUIET_REGISTERS.length
  const store = (index: number) => `  DM(${save + index}) = ${kept[index]}`
  const load = (index: number) => `  ${kept[index]} = DM(${save + index})`
  const range = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => from + k)
  // A track's entry in a per-track table, from R9 = track - 16 (R1 scratch): no table gives 0.
  const entry = (reg: string, base: number | undefined, stride = 0) => base === undefined ? `  ${reg} = 0`
    : !stride ? `  ${reg} = ${base}` : `  R1 = ${stride}
  ${reg} = R9 * R1 (SSI)
  R1 = ${base + stride * BUS_TRACKS}
  ${reg} = ${reg} + R1`
  const bus = (reg: string) => entry(reg, TRACK_BUSES, TRACK_BUS_BYTES)
  // Each large voice belongs to the address of a channel's choice word. A send's choice
  // can arrive later than a track's. Never steal an occupied ring or move a running tail.
  // Read only pointers written here. A new owner always gets init, even after a busy frame.
  const voices = (prefix: string, skip: string, start: string, params: string, init: number) => `
${prefix}init${FX_WIDE}:${ready(FX_WIDE, skip)}
  R3 = 1
  JUMP ${prefix}claim
${prefix}run${FX_WIDE}:${ready(FX_WIDE, skip)}
  R3 = 0
${prefix}claim:
${start}
${FX_VOICES.map((_, i) => `  R1 = DM(${owners + i})
  COMP(R0, R1)
  IF EQ JUMP ${prefix}voice${i}`).join('\n')}
  R3 = 1
${FX_VOICES.map((_, i) => `  R1 = DM(${owners + i})
  R1 = PASS R1
  IF EQ JUMP ${prefix}voice${i}
  I1 = R1
  R1 = DM(M5, I1)
  R2 = ${FX_WIDE + 1}
  COMP(R1, R2)
  IF EQ JUMP ${prefix}busy${i}
  R2 = ${(FX_WIDE + 1) << 8}
  COMP(R1, R2)
  IF NE JUMP ${prefix}voice${i}
${prefix}busy${i}:`).join('\n')}
  JUMP ${skip}
${FX_VOICES.map((state, i) => `${prefix}voice${i}:
  DM(${owners + i}) = R0
  R8 = ${state}
  JUMP ${prefix}claimed`).join('\n')}
${prefix}claimed:
  R3 = PASS R3
  IF EQ JUMP ${prefix}play
  R4 = R8
${params}
  R2 = I6
  CCALL ${init}
  JUMP ${prefix}run${FX_WIDE}
${prefix}play:`
  const run = (effect: Dt2InsertEffect | null, e: number) => effect === null ? '' : typeof effect === 'number' ? `run${e}:
${bus('R0')}
  I0 = R0
  CALL ${effect}
  M5 = 0                   // an assembly effect may change M5; C code relies on 0
  JUMP next` : options.packages && e === FX_WIDE ? `${voices('', 'next', '  R0 = I3\n  R1 = 4\n  R0 = R0 - R1', entry('R8', table, ROW_BYTES), effect.init!)}
${bus('R4')}
${entry('R12', table, ROW_BYTES)}
  R2 = I6
  CCALL ${effect.c}
  JUMP next` : `run${e}:${ready(e, 'next')}
${bus('R4')}
${entry('R8', effect.state, effect.stateBytes)}
${entry('R12', effect.params ?? table, effect.params === undefined ? ROW_BYTES : effect.paramBytes)}
  R2 = I6
  CCALL ${effect.c}
  JUMP next${effect.init === undefined ? '' : `
init${e}:${ready(e, 'next')}
${entry('R4', effect.state, effect.stateBytes)}
${entry('R8', effect.params ?? table, effect.params === undefined ? ROW_BYTES : effect.paramBytes)}
  R2 = I6
  CCALL ${effect.init}
  JUMP run${e}`}`
  const inits = effects.flatMap((effect, e) => effect !== null && typeof effect !== 'number' && effect.init !== undefined ? [e] : [])
  // Copy 32 words from I1 to I2 (R0, R5 scratch).
  const copy = (label: string) => `  R5 = 32
${label}:
  R0 = DM(I1, M4)
  DM(I2, M4) = R0
  R5 = R5 - 1
  IF NE JUMP ${label}`
  const busAt = dataAddress + 4 * sendBus
  // A send entry is called as stock's send driver called its effect. Number 0 jumps on to stock's effect with every
  // register as stock left it (R0 and the flags put back too). Otherwise it keeps what the dispatcher keeps, copies the input into its bus,
  // runs the effect there with R9 = the send (its tables' entry 16 + send), copies the bus to the output and returns.
  const sends = () => `${SEND_CALLS.map(([, effect], k) => `send${k}:
  DM(${words + sendScratch}) = R0
  DM(${words + sendScratch + 1}) = ASTATX
  R0 = DM(${words + DT2_INSERT_PARAMS_AT + DT2_INSERT_PARAM_WORDS * (DT2_SEND_CHANNEL + k) + DT2_SEND_NUMBER_SLOT})
  R0 = PASS R0
  IF NE JUMP full${k}
  DM(${words + DT2_INSERT_PARAMS_AT + DT2_INSERT_PARAM_WORDS * (DT2_SEND_CHANNEL + k) + DT2_SEND_NUMBER_SLOT - 1}) = R0
  ASTATX = DM(${words + sendScratch + 1})
  R0 = DM(${words + sendScratch})
  JUMP ${effect}
full${k}:
  ASTATX = DM(${words + sendScratch + 1})
  R0 = DM(${words + sendScratch})
${store(0)}
  BIT CLR MODE1 ${DT2_INSERT_MODE1_CLEAR}
  NOP
  BIT SET MODE1 ${DT2_INSERT_MODE1_SET}
  NOP
${range(1, kept.length).map(store).join('\n')}
  R9 = ${k}
  JUMP sendrun`).join('\n')}
sendrun:
  L0 = 0
  L1 = 0
  L2 = 0
  M4 = 1${stack ? `
  L6 = 0
  L7 = 0
  I7 = ${stack.address + stack.bytes - 8}
  I6 = ${stack.address + stack.bytes - 8}` : ''}
  R0 = DM(${save + kept.indexOf('R12')})   // stock's in/out record
  R1 = 4
  R0 = R0 + R1
  I4 = R0
  R0 = DM(I4, M4)
  I0 = R0                  // the input pair (+4)
  R0 = DM(I4, M4)
  R0 = DM(I4, M4)          // the output pair (+12)
  DM(${words + sendOut}) = R0
  I2 = ${busAt}
  R0 = DM(I0, M4)
  I1 = R0
${copy('inleft')}
  R0 = DM(I0, M4)
  I1 = R0
${copy('inright')}
${entry('R0', table + 4 * DT2_SEND_NUMBER_SLOT, ROW_BYTES)}
  I3 = R0
  R0 = DM(M5, I3)          // the number << 8
  R1 = -8
  R0 = LSHIFT R0 BY R1
  R1 = ${wide ? 31 : 15}
  R0 = R0 AND R1
  R1 = DM(M7, I3)          // the number it last ran (slot 14)
  DM(M7, I3) = R0
  COMP(R0, R1)
  IF EQ JUMP sendchoose
  R1 = ${DT2_INSERT_INIT_DUE}
  R0 = R0 OR R1            // its init is due
sendchoose:
${effects.map((effect, e) => typeof effect === 'number' || effect === null ? '' : `  R1 = ${e + 1}
  COMP(R0, R1)
  IF EQ JUMP srun${e}
  R1 = ${e + 1 + DT2_INSERT_INIT_DUE}
  COMP(R0, R1)
  IF EQ JUMP ${effect.init === undefined ? 'srun' : 'sinit'}${e}`).join('\n')}
  JUMP sent                // a number no effect has: the input goes on
${effects.map((effect, e) => typeof effect === 'number' || effect === null ? '' : options.packages && e === FX_WIDE ? `${voices('s', 'sent', '  R0 = I3', entry('R8', table, ROW_BYTES), effect.init!)}
  R4 = ${busAt}
${entry('R12', table, ROW_BYTES)}
  R2 = I6
  CCALL ${effect.c}
  JUMP sent` : `srun${e}:${ready(e, 'sent')}
  R4 = ${busAt}
${entry('R8', effect.state, effect.stateBytes)}
${entry('R12', effect.params ?? table, effect.params === undefined ? ROW_BYTES : effect.paramBytes)}
  R2 = I6
  CCALL ${effect.c}
  JUMP sent${effect.init === undefined ? '' : `
sinit${e}:${ready(e, 'sent')}
${entry('R4', effect.state, effect.stateBytes)}
${entry('R8', effect.params ?? table, effect.params === undefined ? ROW_BYTES : effect.paramBytes)}
  R2 = I6
  CCALL ${effect.init}
  JUMP srun${e}`}`).join('\n')}
sent:
  R0 = DM(${words + sendOut})
  I0 = R0                  // the output pair
  I1 = ${busAt}
  R0 = DM(I0, M4)
  I2 = R0
${copy('outleft')}
  R0 = DM(I0, M4)
  I2 = R0
${copy('outright')}
${range(1, kept.length).reverse().map(load).join('\n')}
${load(0)}
  NOP
  CRET`
  const { blocks: program, symbols } = assembleSharc(`
.code ${codeAddress}
dispatch:
${store(0)}
  BIT CLR MODE1 ${DT2_INSERT_MODE1_CLEAR}
  NOP
  BIT SET MODE1 ${DT2_INSERT_MODE1_SET}
  NOP                      // MODE1's write takes effect one instruction later
${range(1, quiet).map(store).join('\n')}
  R0 = DM(${words})        // the quiet path: no insert now, and none in the last block
  R1 = DM(${words + 1})
  R0 = R0 OR R1
  R1 = DM(${words + SEEN})
  R0 = R0 OR R1
  R1 = DM(${words + SEEN + 1})
  R0 = R0 OR R1
  IF EQ JUMP quiet
${range(quiet, kept.length).map(store).join('\n')}
  L0 = 0
  L1 = 0
  L2 = 0
  M4 = 1${stack ? `
  L6 = 0
  L7 = 0
  I7 = ${stack.address + stack.bytes - 8}
  I6 = ${stack.address + stack.bytes - 8}` : ''}
  R0 = DM(${words})
  R1 = DM(${words + SEEN})
  COMP(R0, R1)
  IF NE JUMP unpack
  R0 = DM(${words + 1})
  R1 = DM(${words + SEEN + 1})
  COMP(R0, R1)
  IF EQ JUMP tracks
unpack:                    // the words changed: each track's number, marked where it changed to an effect
  R5 = DM(${words})
  DM(${words + SEEN}) = R5
  R6 = DM(${words + 1})
  DM(${words + SEEN + 1}) = R6
  R7 = -4
  R8 = 15
  R12 = ${DT2_INSERT_INIT_DUE}
  I3 = ${dataAddress + 4 * NUMBERS}
  R3 = -16
unpacked:
  R0 = R5 AND R8${wide ? `
  R1 = 12                  // Air Chorus is send-only. Track nibble 12 means slot 16.
  COMP(R0, R1)
  IF NE JUMP decoded
  R0 = 16
decoded:` : ''}
  R5 = LSHIFT R5 BY R7
  R1 = DM(I3, M4)
  COMP(R0, R1)
  IF EQ JUMP same
  R1 = R0 OR R12
  R0 = PASS R0
  IF NE R0 = PASS R1
  DM(M7, I3) = R0
same:
  R3 = R3 + 1
  IF EQ JUMP tracks
  R1 = -8
  COMP(R3, R1)
  IF EQ R5 = PASS R6       // tracks 9-16 from the second word
  JUMP unpacked
tracks:                    // R9 = track - 16, which a C effect keeps and no assembly effect changes
  I3 = ${dataAddress + 4 * NUMBERS}
  R9 = -${BUS_TRACKS}
track:
  R0 = DM(I3, M4)
  R0 = PASS R0
  IF EQ JUMP next
choose:
${effects.map((effect, e) => effect === null ? '' : `  R1 = ${e + 1}
  COMP(R0, R1)
  IF EQ JUMP run${e}`).join('\n')}
  R1 = ${DT2_INSERT_INIT_DUE}
  R1 = R0 AND R1
  IF EQ JUMP next          // a number no effect has
  R0 = R0 XOR R1
  DM(M7, I3) = R0          // the init is done here
${inits.map(e => `  R1 = ${e + 1}
  COMP(R0, R1)
  IF EQ JUMP init${e}`).join('\n')}
  JUMP choose
next:
  R9 = R9 + 1
  IF NE JUMP track
${range(quiet, kept.length).reverse().map(load).join('\n')}
quiet:
${range(1, quiet).reverse().map(load).join('\n')}
${load(0)}
  NOP
displaced: NOP
  JUMP ${RENDER_RESUME}
${effects.map(run).join('\n')}
${options.sends ? sends() : ''}
receive:                   // the receiver (planDt2FrameReceive's contract: I3 the frame; R0, R1, I0-I2, M0 free)
${RECEIVER_KEPT.map((reg, k) => `  DM(${words + RECEIVER_SAVE + k}) = ${reg}`).join('\n')}
  M0 = 0
  R0 = DM(M0, I3)
  R6 = 0xffff
  R0 = R0 AND R6
  R1 = 3
  COMP(R0, R1)
  IF NE JUMP done          // not a render frame
  R7 = -16
  R0 = I3
  R1 = ${TAIL}
  R0 = R0 + R1
  I0 = R0                  // the mailbox
  R1 = DM(M0, I0)
  ${options.packages ? 'R2 = 0x44584631\n  COMP(R1, R2)\n  IF EQ JUMP fxpacket' : ''}
  R0 = LSHIFT R1 BY R7
  R2 = ${timing ? DT2_INSERT_MAILBOX_TIMED : DT2_INSERT_MAILBOX}
  COMP(R0, R2)
  IF NE JUMP bad
  R0 = I0
  R2 = 4
  R0 = R0 + R2
  I2 = R0
  M0 = 1
  R0 = 0
  R3 = 15
sum:
  R2 = DM(I2, M0)
  R0 = R0 + R2
  R3 = R3 - 1
  IF NE JUMP sum
  R2 = LSHIFT R0 BY R7
  R0 = R0 AND R6
  R0 = R0 + R2
  R0 = R0 AND R6
  R1 = R1 AND R6
  COMP(R0, R1)
  IF NE JUMP bad
  R5 = DM(M0, I0)          // word 1
  R2 = -24
  R2 = LSHIFT R5 BY R2     // its seq
  R0 = DM(${words + GOOD})
  R0 = PASS R0
  IF EQ JUMP good          // the first mailbox: any seq
  R3 = DM(${words + LAST_SEQ})
  R3 = R2 - R3
  R0 = 0xff
  R3 = R3 AND R0
  IF EQ JUMP bad           // the same seq: a tail nobody wrote this frame
  R0 = 128
  COMP(R3, R0)
  IF GE JUMP bad           // an older one
good:
  DM(${words + LAST_SEQ}) = R2
  R0 = DM(${words + GOOD})
  R0 = R0 + 1
  DM(${words + GOOD}) = R0
  M0 = 2
  R0 = DM(M0, I0)
  DM(${words}) = R0
  M0 = 3
  R0 = DM(M0, I0)
  DM(${words + 1}) = R0
  R3 = R5 AND R6           // the ColdFire's cleared mask
  R4 = LSHIFT R5 BY R7
  R0 = 7
  R4 = R4 AND R0
  IF EQ JUMP ${timing ? 'timing' : 'lanea'}
  R0 = ${timing ? DT2_INSERT_PAIRS_TIMED : DT2_INSERT_PAIRS}
  COMP(R4, R0)
  IF GT R4 = PASS R0
  R0 = I0
  R1 = 16
  R0 = R0 + R1
  I2 = R0                  // the first pair
  M0 = 1
pair:
  R0 = DM(I2, M0)          // channel << 8 | index
  R1 = DM(I2, M0)          // its value
  R2 = 0xffffe0f0
  R2 = R0 AND R2
  IF NE JUMP paired        // past the channels, or past a row
  R2 = -4
  R2 = LSHIFT R0 BY R2     // channel << 4
  R5 = 15
  R0 = R0 AND R5
  R0 = R0 OR R2
  R5 = 2
  R0 = LSHIFT R0 BY R5
  R5 = ${table}
  R0 = R0 + R5
  I1 = R0
  DM(I1, M0) = R1
paired:
  R4 = R4 - 1
  IF NE JUMP pair
${timing ? `timing:                    // the timing record: every row's slot 12 CLOCK and 13 STEP (fx_time.h)
${TIME_KEPT.map((reg, k) => `  DM(${words + timeSave + k}) = ${reg}`).join('\n')}
  M0 = 15
  R5 = DM(M0, I0)          // word 15: CLOCK
  M0 = 14
  R4 = DM(M0, I0)          // word 14: NOTE, bit t a note-on on track t + 1
  M0 = ${DT2_MACHINE_WIRE}
  R1 = DM(M0, I0)          // the machine wire's magic
  R0 = ${DT2_MACHINE_WIRE_MAGIC}
  R2 = 0xffffff
  COMP(R0, R1)
  IF NE R2 = R2 XOR R2     // no wire in this frame: STEP 0
  R8 = 0xff000000
  R9 = 0x1000000
  R10 = 1                  // track 1's NOTE bit
  R0 = I0
  R1 = ${4 * (DT2_MACHINE_WIRE + 2)}
  R0 = R0 + R1
  I2 = R0                  // track 1's step on the wire
  I1 = ${table + 4 * DT2_INSERT_CLOCK_SLOT}
timed:
  M0 = 1
  DM(I1, M0) = R5          // slot 12: CLOCK
  R0 = DM(I2, M0)          // the track's step on the wire
  R0 = R0 AND R2
  M0 = 0
  R1 = DM(M0, I1)          // slot 13 as it was
  R1 = R1 AND R8           // its NOTE count
  R1 = R1 OR R0
  R0 = R4 AND R10
  IF NE R1 = R1 + R9       // a note-on on the track: the count steps (mod 256)
  M0 = ${DT2_INSERT_PARAM_WORDS - 1}
  DM(I1, M0) = R1          // slot 13: STEP; on to the next row's slot 12
  R10 = R10 + R10
  R0 = R10 AND R6
  IF NE JUMP timed
  M0 = ${DT2_MACHINE_WIRE + 1}
  R0 = DM(M0, I0)
  R0 = R0 AND R2           // the sends: the 1X step, no NOTE count
${Array.from({ length: DT2_SENDS }, () => `  M0 = 1
  DM(I1, M0) = R5
  M0 = ${DT2_INSERT_PARAM_WORDS - 1}
  DM(I1, M0) = R0`).join('\n')}
${TIME_KEPT.map((reg, k) => `  ${reg} = DM(${words + timeSave + k})`).join('\n')}
` : ''}  JUMP lanea
bad:
  R0 = DM(${words + BAD})
  R0 = R0 + 1
  DM(${words + BAD}) = R0
  R3 = R6                  // keep every track's last values: the frame's may be the ColdFire's zeros
lanea:
  R0 = DM(${words})
  R1 = DM(${words + 1})
  R0 = R0 OR R1
  IF EQ JUMP echo          // every track on Default
  R0 = I3
  R1 = ${4 * FRAME_TRACKS_WORD}
  R0 = R0 + R1
  I0 = R0                  // track 1's block
  I1 = ${table}            // and its row
  R2 = DM(${words})
  R4 = -${BUS_TRACKS}
  R5 = -4
lane:
  R0 = 15
  R0 = R2 AND R0
  IF EQ JUMP laned         // Default
  R0 = 1
  R0 = R3 AND R0
  IF NE JUMP wipe
${MAIN_HALVES.map(([w, upper], slot) => `  M0 = ${w}
  R1 = DM(M0, I0)
  R0 = ${upper ? 'LSHIFT R1 BY R7' : 'R1 AND R6'}
  M0 = ${slot}
  DM(M0, I1) = R0`).join('\n')}
wipe:
  R0 = 0
  M0 = 21
  DM(M0, I0) = R0
  M0 = 22
  DM(M0, I0) = R0
  M0 = 23
  R1 = DM(M0, I0)
  R0 = 0xffff0000
  R1 = R1 AND R0
  DM(M0, I0) = R1
  M0 = 18
  R1 = DM(M0, I0)
  R1 = R1 AND R6
  DM(M0, I0) = R1
laned:
  R2 = LSHIFT R2 BY R5
  R0 = -1
  R3 = LSHIFT R3 BY R0
  R0 = I0
  R1 = ${4 * FRAME_TRACK_WORDS}
  R0 = R0 + R1
  I0 = R0
  R0 = I1
  R1 = ${ROW_BYTES}
  R0 = R0 + R1
  I1 = R0
  R4 = R4 + 1
  IF EQ JUMP echo
  R0 = -8
  COMP(R4, R0)
  IF NE JUMP lane
  R2 = DM(${words + 1})    // tracks 9-16
  JUMP lane
echo:
  I0 = ${REPLY_RECORDS[0] + 4 * DT2_INSERT_ECHO}
  I1 = ${REPLY_RECORDS[1] + 4 * DT2_INSERT_ECHO}
  M0 = 1
  R0 = ${DT2_INSERT_ECHO_MAGIC}
  DM(I0, M0) = R0
  DM(I1, M0) = R0
  R0 = DM(${words})
  DM(I0, M0) = R0
  DM(I1, M0) = R0
  R0 = DM(${words + 1})
  DM(I0, M0) = R0
  DM(I1, M0) = R0
  R0 = DM(${words + BAD})
  R1 = 8
  R0 = LSHIFT R0 BY R1
  R1 = DM(${words + LAST_SEQ})
  R0 = R0 OR R1
  DM(I0, M0) = R0
  DM(I1, M0) = R0
${packageReceiver ? '  JUMP done' + packageReceiver : ''}
done:
${RECEIVER_KEPT.map((reg, k) => `  ${reg} = DM(${words + RECEIVER_SAVE + k})`).join('\n')}
  RTS
`)
  if (program.length !== 1) throw new Error('Unexpected SHARC insert dispatcher layout')
  const code = program[0].bytes
  code.set(displaced, (symbols.get('displaced')! - programCounter(codeAddress)) * 2)
  const allocations = [
    { address: codeAddress, bytes: code },
    { address: dataAddress, bytes: new Uint8Array(4 * dataWords) },
    ...(options.packages ? [fxCacheBlock()] : []),
    ...(stack && !dt2InL1Free(stack.address) ? [{ address: stack.address, bytes: new Uint8Array(stack.bytes) }] : []),
  ]
  checkAllocations(allocations)
  const receiver = 0x20000000 + (symbols.get('receive')! - 0xb80000) * 2
  const sites = options.sends && sendGuards.length === DT2_SENDS ? SEND_CALLS.map(([call], k) => ({
    address: 0x28000000 + 2 * call, guard: sendGuards[k], instruction: instruction(CJUMP, symbols.get('send' + k)!),
  })) : undefined
  return { renderInstruction: instruction(0x063e, symbols.get('dispatch')!), allocations, frameReceivers: [receiver], ...(sites ? { sites } : {}) }
}

/** The development bases' test insert: halves the track's level. Returns its code and its entry. */
export function dt2TestInsert(codeAddress: number): { allocation: Allocation; entry: number } {
  const { blocks, symbols } = assembleSharc(`
.code ${codeAddress}
halve:
  R0 = I0
  I2 = R0
  M5 = 0
  F12 = 0.5
  R1 = ${2 * 32}
again: R3 = DM(M5, I2)
  F3 = F3 * F12
  DM(I2, M4) = R3
  R1 = R1 - 1
  IF NE JUMP again
  RTS
`)
  return { allocation: { address: codeAddress, bytes: blocks[0].bytes }, entry: symbols.get('halve')! }
}
