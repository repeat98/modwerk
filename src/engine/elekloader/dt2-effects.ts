// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II's insert and send effects on the sound chip, as a base package carries them (`build.dt2_inserts`):
// the effects' compiled code at fixed L2 addresses and, per core_fx entry, its C entries and where its state lives.
// scripts/dt2-effects.mjs compiles sdk/effects/ into such a part when the base is built; this file places what the
// part needs and composes the part into a render plan beside the machines' (composeDt2MachineBuild), so the website and
// scripts/link-image.mjs make the same image from the same base package.
import { DT2_L1_FREE, DT2_SEND_CHANNEL, DT2_SENDS, planDt2Inserts, type Dt2InsertEffect, type Dt2MemoryTest, type Dt2RenderPlan } from '../elektron/dt2-sharc.ts'
import { checkFxBufferLayout, type FxBufferLayout, type FxMemoryProfile, type FxPlacedBuffer } from './fx-buffers.ts'

/** Where the insert effects live on the sound chip (byte addresses). L2 from 0x20020000 to 0x200c0000 is free of stock's
 * load and stock never writes it (docs/verification/2026-12-10-digitakt-ii-insert-fx.md); the machine parts keep
 * 0x200c0100-0x200c3000 and module players the L2 above them. Each range is fixed, so an image's layout follows from
 * the effects alone:
 * - dispatcher, dispatcherData: planDt2Inserts' code (with the send slots) and its data;
 * - code, data: every effect's code and its initialised and zeroed statics, linked by seld at these ranges;
 * - l2State: the L2 pool of per-track state blocks too big for L1 (as the Flanger's 8 KB), shared by those effects,
 *   then each send-only effect's one block (placeDt2EffectState);
 * - stack: the C effects' stack, 4 KB at the top of L1 block 1's free tail, below it l1State: the L1 pool of small
 *   per-track state (at most l1Most bytes a block). Neither needs a loader block: an effect's init clears its state.
 * Code runs from L2 through the instruction cache stock turns on; L2 is cacheable except 0x200fa000-0x200fe000. */
export const DT2_INSERT_SHARC = {
  dispatcher: 0x20020000, dispatcherData: 0x20024000,
  code: 0x20025000, data: 0x20045000, l2State: 0x20055000, end: 0x200c0000,
  stack: { address: DT2_L1_FREE[1] - 4096, bytes: 4096 },
  l1State: DT2_L1_FREE[0], l1End: DT2_L1_FREE[1] - 4096, l1Most: 1024,
} as const

/** Tables an effect's state needs an entry in: the sixteen tracks, then the three sends (entry 16 + send). */
export const DT2_EFFECT_STATE_ENTRIES = DT2_SEND_CHANNEL + DT2_SENDS

/** Where the Digitakt II's effect buffers may go (fx-buffers.ts; byte addresses as the sound chip's C code sees them),
 * from the static read of OS 1.17's sound chip (docs/verification/2026-12-11-digitakt-ii-sound-chip-ddr.md):
 * - ddr: 27 MiB from 0x9d500000, above the sample pool's bound (0x9d42b9c8). Nothing in stock addresses it; it is
 *   cached with 64-byte lines like the rest of DDR. The 16 MiB above 0x9f000000 stay unused until a unit memory test
 *   covers them, and nothing goes at or above 0xa0000000, past the 512 MiB device.
 * - l1: L1 block 2 below its top 16 KiB (0x300000-0x31c000): no loader block and no reference in stock. Not cached
 *   (L1), so fast but small.
 * `stock` lists every range stock's sound chip uses there, and what the base keeps for itself in L1 (state, stack). */
export const DT2_FX_MEMORY: FxMemoryProfile = {
  arenas: { ddr: { start: 0x9d500000, end: 0x9f000000 }, l1: { start: 0x300000, end: 0x31c000 } },
  stock: [
    { start: 0x240000, end: 0x270000, what: 'L1 block 0 (stock\'s code, data and stack)' },
    { start: 0x2c0000, end: 0x2d7800, what: 'L1 block 1 as stock loads it' },
    { start: 0x2d7800, end: 0x2ec000, what: 'L1 block 1\'s free tail (the effects\' small state and stack)' },
    { start: 0x2ec000, end: 0x2f0000, what: 'the DM data cache (top of L1 block 1)' },
    { start: 0x31c000, end: 0x320000, what: 'the PM data cache (top of L1 block 2)' },
    { start: 0x380000, end: 0x3a0000, what: 'L1 block 3 (stock\'s code and the instruction cache)' },
    { start: 0x80000000, end: 0x8055e890, what: 'stock\'s send effects and their rings (loader blocks 94-101)' },
    { start: 0x80a00000, end: 0x82a001c4, what: 'stock\'s 32 MiB arena (loader block 102)' },
    { start: 0x82a001c4, end: 0x8422b9c8, what: 'stock\'s sampling buffer' },
    { start: 0x8422b9c8, end: 0x9d42b9c8, what: 'the sample pool, to the sound chip\'s bound' },
    { start: 0x9f000000, end: 0xa0000000, what: 'the top 16 MiB of DDR (unused until a unit memory test covers them)' },
    { start: 0xa0000000, end: 0x100000000, what: 'addresses past the 512 MiB DDR device' },
  ],
  tracks: DT2_SEND_CHANNEL, sends: DT2_SENDS, line: 64,
}

/** The unit memory test's ranges (a development base built with MODWERK_DT2_MEMORY_TEST=1; dt2-sharc.ts,
 * Dt2MemoryTest): the DDR arena above its first page, the top 16 MiB and L1 block 2 are filled and checked; stock's
 * sampling buffer is the control, read only; the arena's first page takes the cross-bus case; reads are timed in L2,
 * in the arena, and at two DDR windows whose low 24 bits match stock's non-cacheable ranges. */
export const DT2_MEMORY_TEST: Dt2MemoryTest = {
  ranges: [{ start: 0x9d501000, end: 0x9f000000 }, { start: 0x9f000000, end: 0xa0000000 }, { start: 0x300000, end: 0x31c000 }],
  control: { start: 0x82a01000, end: 0x8422b000 },
  selfTest: 0x9d501040,
  crossBus: 0x9d500000,
  timing: [DT2_INSERT_SHARC.dispatcherData, 0x9d600000, 0x9e0fa000, 0x9e240000],
}

/** An effect's state: `bytes` a block. A send-only effect has one block, which any send it runs on uses. */
export type Dt2EffectStateNeed = { bytes: number; sendOnly: boolean }
/** Where an effect's state blocks are: `address + stride * entry` (stride 0: one block for all), in a range of `bytes`
 * that `pool` names: 'l1' and 'l2' are shared by every effect placed there, 'send' is the effect's own block. */
export type Dt2EffectState = { address: number; stride: number; bytes: number; memory: 'l1' | 'l2'; pool: 'l1' | 'l2' | 'send' }

const align = (value: number, to: number) => Math.ceil(value / to) * to

/** The state of each effect in turn (null for one without code), in shared pools. A track or a send runs one effect at a
 * time, and the dispatcher calls the effect's init before its first block whenever the entry's effect changes (the
 * number it last ran there differs; planDt2Inserts), so effects can share an entry's block: the one running owns it.
 * - The L1 pool, in L1's free tail: every effect whose block is at most l1Most bytes, 19 blocks of the largest one's
 *   stride, all at the same address.
 * - The L2 pool, from l2State: every bigger effect, 19 blocks of the largest one's stride.
 * - A send-only effect's own block, after the L2 pool (any send it runs on uses it; the send page offers it on one send
 *   at a time).
 * Strides are 8-byte aligned, L2 ranges start on 64 bytes. Throws when a pool outgrows its range. */
export function placeDt2EffectState(needs: readonly (Dt2EffectStateNeed | null)[]): (Dt2EffectState | null)[] {
  const S = DT2_INSERT_SHARC
  for (const need of needs) if (need && (!Number.isInteger(need.bytes) || need.bytes <= 0)) throw new Error('Invalid effect state size')
  const stride = (inL1: boolean) => Math.max(0, ...needs.flatMap(need =>
    need && !need.sendOnly && (align(need.bytes, 8) <= S.l1Most) === inL1 ? [align(need.bytes, 8)] : []))
  const l1Stride = stride(true), l2Stride = stride(false)
  const l1Bytes = l1Stride * DT2_EFFECT_STATE_ENTRIES, l2Bytes = l2Stride * DT2_EFFECT_STATE_ENTRIES
  if (S.l1State + l1Bytes > S.l1End) throw new Error('The effects\' L1 state pool does not fit in L1 (' + l1Bytes + ' bytes)')
  let l2 = S.l2State + l2Bytes
  const fits = (address: number, bytes: number) => {
    if (address + bytes > S.end) throw new Error('The effects\' state does not fit in L2 (' + bytes + ' bytes from 0x' + address.toString(16) + ')')
  }
  fits(S.l2State, l2Bytes)
  return needs.map(need => {
    if (!need) return null
    if (need.sendOnly) {
      const address = align(l2, 64), bytes = align(need.bytes, 8)
      fits(address, bytes)
      l2 = address + bytes
      return { address, stride: 0, bytes, memory: 'l2' as const, pool: 'send' as const }
    }
    return align(need.bytes, 8) <= S.l1Most
      ? { address: S.l1State, stride: l1Stride, bytes: l1Bytes, memory: 'l1' as const, pool: 'l1' as const }
      : { address: S.l2State, stride: l2Stride, bytes: l2Bytes, memory: 'l2' as const, pool: 'l2' as const }
  })
}

/** One core_fx entry's sound-chip side: its tag (as its record's), the C entries (short-word program counters) and
 * its state. With buffers (version 2): `headerBytes` in front of each state block hold the buffers' addresses
 * (sdk/effects/include/fx_buffers.h), `state` is the first block's state after its header, and `buffers` where each
 * buffer is for every track and send (fx-buffers.ts). */
export type Dt2InsertPartEffect = {
  tag: string; c: number; init?: number; state: number; stateBytes: number; sendOnly?: boolean
  headerBytes?: number; buffers?: FxPlacedBuffer[]
}

/** A base package's `build.dt2_inserts`: `effects[k]` runs for choice k + 1 (core_fx's order); null where the entry
 * has no code yet (its tracks pass unchanged). `allocations` are the effects' code and statics, `state` the ranges
 * their state blocks take (not loaded: an init clears them). Version 2 adds the effects' large buffers (`buffers`:
 * the ranges they take and their guard lines; placeFxBuffers) or the unit memory test (`memoryTest`, development
 * bases only); a part without either stays version 1, byte for byte as before. */
export type Dt2InsertPart = {
  version: 1 | 2
  sends: boolean
  allocations: { address: number; bytes: Uint8Array; code: boolean }[]
  effects: (Dt2InsertPartEffect | null)[]
  state: { address: number; bytes: number }[]
  buffers?: Pick<FxBufferLayout, 'ranges' | 'guards'>
  memoryTest?: boolean
}

const base64 = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0))
const int = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 0xffffffff
const byteAddress = (pc: number) => 0x20000000 + (pc - 0xb80000) * 2

/** The bytes in front of a state block that hold `count` buffer addresses (8-byte aligned, as the blocks are). */
export const dt2BufferHeaderBytes = (count: number) => Math.ceil(4 * count / 8) * 8

function readBuffers(name: string, value: unknown): FxPlacedBuffer[] {
  const slots = (s: unknown) => {
    const { base, stride, ...rest } = (s ?? {}) as Record<string, unknown>
    if (!int(base) || !int(stride) || Object.keys(rest).length) throw new Error(name + ': malformed insert effect buffer')
    return { base, stride }
  }
  if (!Array.isArray(value) || !value.length) throw new Error(name + ': malformed insert effect buffer')
  return value.map(entry => {
    const { name: id, memory, bytes, tracks, sends, ...rest } = (entry ?? {}) as Record<string, unknown>
    if (typeof id !== 'string' || typeof memory !== 'string' || !int(bytes) || !bytes || Object.keys(rest).length) throw new Error(name + ': malformed insert effect buffer')
    return { name: id, memory, bytes, tracks: tracks === null ? null : slots(tracks), sends: slots(sends) }
  })
}

/** A base package's insert part, or null when it has none. Throws on a malformed one. */
export function readDt2InsertPart(name: string, document: unknown): Dt2InsertPart | null {
  const part = (document as { build?: { dt2_inserts?: unknown } } | null)?.build?.dt2_inserts as Record<string, unknown> | undefined
  if (part === undefined) return null
  if (!part || (part.version !== 1 && part.version !== 2) || typeof part.sends !== 'boolean' || !Array.isArray(part.allocations) || !Array.isArray(part.effects) ||
      !Array.isArray(part.state)) {
    throw new Error(name + ': unsupported insert effects part')
  }
  const allocations = part.allocations.map(entry => {
    const { address, data, code } = (entry ?? {}) as { address?: unknown; data?: unknown; code?: unknown }
    if (!int(address) || typeof data !== 'string' || typeof code !== 'boolean') throw new Error(name + ': malformed insert effects allocation')
    return { address, bytes: base64(data), code }
  })
  const effects = part.effects.map(entry => {
    if (entry === null) return null
    const { tag, c, init, state, stateBytes, sendOnly, headerBytes, buffers } = (entry ?? {}) as Record<string, unknown>
    if (typeof tag !== 'string' || !/^[\x20-\x7e]{4}$/.test(tag) || !int(c) || (init !== undefined && !int(init)) || !int(state) || !int(stateBytes) ||
        (sendOnly !== undefined && typeof sendOnly !== 'boolean') || (part.version === 1 && (headerBytes !== undefined || buffers !== undefined)) ||
        (buffers === undefined) !== (headerBytes === undefined)) {
      throw new Error(name + ': malformed insert effect')
    }
    const placed = buffers === undefined ? undefined : readBuffers(name, buffers)
    if (placed && headerBytes !== dt2BufferHeaderBytes(placed.length)) throw new Error(name + ': malformed insert effect')
    return { tag, c, ...(init === undefined ? {} : { init }), state, stateBytes, ...(sendOnly ? { sendOnly } : {}),
      ...(placed ? { headerBytes: headerBytes as number, buffers: placed } : {}) }
  })
  const state = part.state.map(entry => {
    const { address, bytes } = (entry ?? {}) as { address?: unknown; bytes?: unknown }
    if (!int(address) || !int(bytes)) throw new Error(name + ': malformed insert effect state range')
    return { address, bytes }
  })
  const read: Dt2InsertPart = { version: part.version as 1 | 2, sends: part.sends, allocations, effects, state }
  if (part.version === 2) {
    const { buffers, memoryTest } = part as { buffers?: unknown; memoryTest?: unknown }
    if (memoryTest !== undefined && memoryTest !== true) throw new Error(name + ': unsupported insert effects part')
    if (buffers !== undefined) {
      const { ranges, guards, ...rest } = (buffers ?? {}) as Record<string, unknown>
      if (!Array.isArray(ranges) || !Array.isArray(guards) || Object.keys(rest).length) throw new Error(name + ': malformed insert effect buffers')
      read.buffers = {
        ranges: ranges.map(r => {
          const { memory, start, end, what } = (r ?? {}) as Record<string, unknown>
          if (typeof memory !== 'string' || !int(start) || !Number.isInteger(end) || (end as number) > 2 ** 32 || typeof what !== 'string') {
            throw new Error(name + ': malformed insert effect buffers')
          }
          return { memory, start, end: end as number, what }
        }),
        guards: guards.map(g => {
          const { memory, address } = (g ?? {}) as Record<string, unknown>
          if (typeof memory !== 'string' || !int(address)) throw new Error(name + ': malformed insert effect buffers')
          return { memory, address }
        }),
      }
    }
    if (memoryTest) read.memoryTest = true
    // Version 2 says something version 1 cannot: buffers (with effects that use them) or the memory test.
    const used = effects.some(effect => effect?.buffers)
    if (!!read.buffers !== used || (!used && !read.memoryTest)) throw new Error(name + ': unsupported insert effects part')
  }
  return read
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end
const inside = (r: { start: number; end: number }, from: number, to: number) => r.start >= from && r.end <= to

/** The insert dispatcher (with the send slots when the part asks), the effects' code and statics, as one plan; its frame
 * receiver goes to the base's (planDt2MachineParts). Every range is checked against its place in DT2_INSERT_SHARC: the
 * dispatcher's code and data, the effects' code and statics, their state in L1's free tail or in L2's state range, and
 * no two overlapping. */
export async function planDt2InsertPart(sharc: Uint8Array, part: Dt2InsertPart): Promise<Dt2RenderPlan> {
  const S = DT2_INSERT_SHARC
  const range = (address: number, bytes: number) => ({ start: address, end: address + bytes })
  const ranges = part.allocations.map(({ address, bytes }) => range(address, bytes.length))
  for (const [index, r] of ranges.entries()) {
    if (!inside(r, S.code, S.l2State) || r.start === r.end) throw new Error('An insert effect allocation lies outside the effects\' code and data')
    if (ranges.some((other, k) => k !== index && overlaps(r, other))) throw new Error('Two insert effect allocations overlap')
  }
  const states = part.state.map(({ address, bytes }) => range(address, bytes))
  for (const [index, r] of states.entries()) {
    if (!(inside(r, S.l1State, S.l1End) || inside(r, S.l2State, S.end)) || r.start === r.end) throw new Error('An insert effect\'s state lies outside its ranges')
    if (states.some((other, k) => k !== index && overlaps(r, other))) throw new Error('Two insert effects\' state overlap')
  }
  // Effects whose state overlaps share blocks (placeDt2EffectState's pools): only an init before the first block makes
  // that safe, so every one of them must have one. A block with buffers starts at its header.
  const blocksOf = (effect: Dt2InsertPartEffect) => range(effect.state - (effect.headerBytes ?? 0),
    effect.sendOnly ? effect.stateBytes : effect.stateBytes * DT2_EFFECT_STATE_ENTRIES)
  for (const effect of part.effects) {
    if (effect && effect.init === undefined && part.effects.some(other => other && other !== effect && overlaps(blocksOf(effect), blocksOf(other)))) {
      throw new Error(effect.tag + ': it shares state blocks without an init')
    }
    // The dispatcher writes the buffers' addresses before an init: no init, no addresses.
    if (effect?.buffers && effect.init === undefined) throw new Error(effect.tag + ': it has buffers without an init')
  }
  // The buffers: inside the arenas, clear of stock's memory and of each other (fx-buffers.ts).
  if (part.buffers) checkFxBufferLayout(DT2_FX_MEMORY, { ...part.buffers, effects: part.effects.map(effect => effect?.buffers ?? null) })
  if (part.memoryTest && part.buffers) throw new Error('The memory test fills the arena: build it with effects that use no buffers')
  const code = (pc: number) => part.allocations.some(block => block.code && byteAddress(pc) >= block.address && byteAddress(pc) + 6 <= block.address + block.bytes.length)
  const effects: (Dt2InsertEffect | null)[] = part.effects.map(effect => {
    if (!effect) return null
    if (!code(effect.c) || (effect.init !== undefined && !code(effect.init))) throw new Error(effect.tag + ': its entry is not in the effects\' code')
    const state = blocksOf(effect)
    if (!effect.stateBytes || !states.some(r => inside(state, r.start, r.end))) throw new Error(effect.tag + ': its state is not in a declared state range')
    return { c: effect.c, ...(effect.init === undefined ? {} : { init: effect.init }), state: effect.state, stateBytes: effect.sendOnly ? 0 : effect.stateBytes,
      ...(effect.buffers ? { buffers: effect.buffers.map(({ tracks, sends }) => ({ tracks, sends: sends! })) } : {}) }
  })
  const plan = await planDt2Inserts(sharc, S.dispatcher, S.dispatcherData, effects, {
    stack: { ...S.stack }, sends: part.sends,
    ...(part.buffers ? { guards: part.buffers.guards.map(g => g.address) } : {}),
    ...(part.memoryTest ? { memoryTest: DT2_MEMORY_TEST } : {}),
  })
  const [dispatcher, data] = plan.allocations
  if (dispatcher.bytes.length > S.dispatcherData - S.dispatcher || data.bytes.length > S.code - S.dispatcherData) {
    throw new Error('The insert dispatcher outgrew its range')
  }
  return { ...plan, allocations: [...plan.allocations, ...part.allocations.map(({ address, bytes }) => ({ address, bytes }))] }
}
