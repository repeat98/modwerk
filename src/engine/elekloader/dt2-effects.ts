// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II's insert and send effects on the sound chip, as a base package carries them (`build.dt2_inserts`):
// the effects' compiled code at fixed L2 addresses and, per core_fx entry, its C entries and where its state lives.
// scripts/dt2-effects.mjs compiles sdk/effects/ into such a part when the base is built; this file places what the
// part needs and composes the part into a render plan beside the machines' (composeDt2MachineBuild), so the website and
// scripts/link-image.mjs make the same image from the same base package.
import { FX_LAYOUT5_TAGS, FX_QVERB, FX_DEV_TAGS, FX_START, FX_END, FX_L1, FX_L1_END, FX_TAGS, FX_WIDE, fxSlot } from '../elektron/dt2-fx-slots.ts'
import { DT2_L1_FREE, DT2_SEND_CHANNEL, DT2_SENDS, planDt2Inserts, type Dt2InsertEffect, type Dt2RenderPlan } from '../elektron/dt2-sharc.ts'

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
 * its state. */
export type Dt2InsertPartEffect = { tag: string; c: number; init?: number; state: number; stateBytes: number; sendOnly?: boolean }

/** A base package's `build.dt2_inserts`: `effects[k]` runs for choice k + 1 (core_fx's order); null where the entry
 * has no code yet (its tracks pass unchanged). `allocations` are the effects' code and statics, `state` the ranges
 * their state blocks take (not loaded: an init clears them). `version` names the mailbox the package's ColdFire code
 * writes, so the receiver matches it: 1 the first ("FX", six pairs), 2 the one with the timing record ("FY", five
 * pairs, words 14 and 15; Dt2InsertOptions.timing). */
export type Dt2InsertPart = {
  version: 1 | 2 | 3 | 4 | 5
  sends: boolean
  allocations: { address: number; bytes: Uint8Array; code: boolean }[]
  effects: (Dt2InsertPartEffect | null)[]
  state: { address: number; bytes: number }[]
}

const base64 = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0))
const int = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 0xffffffff
const byteAddress = (pc: number) => 0x20000000 + (pc - 0xb80000) * 2

/** A base package's insert part, or null when it has none. Throws on a malformed one. */
export function readDt2InsertPart(name: string, document: unknown): Dt2InsertPart | null {
  const part = (document as { build?: { dt2_inserts?: unknown } } | null)?.build?.dt2_inserts as Record<string, unknown> | undefined
  if (part === undefined) return null
  if (part?.version === 3 || part?.version === 4 || part?.version === 5) {
    const tags = part.version === 5 ? FX_LAYOUT5_TAGS : part.version === 4 ? FX_DEV_TAGS : FX_TAGS
    if (part.sends !== true || JSON.stringify(part.slots) !== JSON.stringify(tags) ||
        Object.keys(part).some(key => !['version', 'slots', 'sends'].includes(key))) throw new Error(name + ': unsupported insert effects part (FX package layout)')
    // Reserve all slots, including absent effects. No engine bytes are in the base.
    return { version: part.version, sends: true, allocations: [], effects: [],
      state: [{ address: FX_START, bytes: FX_END - FX_START }, { address: FX_L1, bytes: FX_L1_END - FX_L1 },
        ...(part.version === 5 ? [{ address: FX_QVERB.code, bytes: FX_QVERB.bytes },
          { address: FX_QVERB.start, bytes: FX_QVERB.channels * FX_QVERB.stride }] : [])] }
  }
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
    const { tag, c, init, state, stateBytes, sendOnly } = (entry ?? {}) as Record<string, unknown>
    if (typeof tag !== 'string' || !/^[\x20-\x7e]{4}$/.test(tag) || !int(c) || (init !== undefined && !int(init)) || !int(state) || !int(stateBytes) ||
        (sendOnly !== undefined && typeof sendOnly !== 'boolean')) {
      throw new Error(name + ': malformed insert effect')
    }
    return { tag, c, ...(init === undefined ? {} : { init }), state, stateBytes, ...(sendOnly ? { sendOnly } : {}) }
  })
  const state = part.state.map(entry => {
    const { address, bytes } = (entry ?? {}) as { address?: unknown; bytes?: unknown }
    if (!int(address) || !int(bytes)) throw new Error(name + ': malformed insert effect state range')
    return { address, bytes }
  })
  return { version: part.version as 1 | 2, sends: part.sends, allocations, effects, state }
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end
const inside = (r: { start: number; end: number }, from: number, to: number) => r.start >= from && r.end <= to

/** The insert dispatcher (with the send slots when the part asks), the effects' code and statics, as one plan; its frame
 * receiver goes to the base's (planDt2MachineParts). Every range is checked against its place in DT2_INSERT_SHARC: the
 * dispatcher's code and data, the effects' code and statics, their state in L1's free tail or in L2's state range, and
 * no two overlapping. */
export async function planDt2InsertPart(sharc: Uint8Array, part: Dt2InsertPart, usbMachines = false): Promise<Dt2RenderPlan> {
  const S = DT2_INSERT_SHARC
  if (part.version === 3 || part.version === 4 || part.version === 5) {
    const extended = part.version === 5 ? 5 : part.version === 4
    const slots = (extended === 5 ? FX_LAYOUT5_TAGS : extended ? FX_DEV_TAGS : FX_TAGS).map((_, i) => {
      const { c, init, state, capacity, sendOnly } = fxSlot(i, extended)
      return { c, init, state, stateBytes: sendOnly || i === FX_WIDE ? 0 : capacity }
    })
    const plan = await planDt2Inserts(sharc, S.dispatcher, S.dispatcherData, slots,
      { stack: { ...S.stack }, sends: true, timing: true, packages: true, usbMachines })
    if (plan.allocations[0].bytes.length > S.dispatcherData - S.dispatcher || plan.allocations[1].bytes.length > FX_START - S.dispatcherData)
      throw new Error('The FX package receiver outgrew its reserved range')
    return plan
  }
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
  // that safe, so every one of them must have one.
  const blocksOf = (effect: Dt2InsertPartEffect) => range(effect.state, effect.sendOnly ? effect.stateBytes : effect.stateBytes * DT2_EFFECT_STATE_ENTRIES)
  for (const effect of part.effects) {
    if (effect && effect.init === undefined && part.effects.some(other => other && other !== effect && overlaps(blocksOf(effect), blocksOf(other)))) {
      throw new Error(effect.tag + ': it shares state blocks without an init')
    }
  }
  const code = (pc: number) => part.allocations.some(block => block.code && byteAddress(pc) >= block.address && byteAddress(pc) + 6 <= block.address + block.bytes.length)
  const effects: (Dt2InsertEffect | null)[] = part.effects.map(effect => {
    if (!effect) return null
    if (!code(effect.c) || (effect.init !== undefined && !code(effect.init))) throw new Error(effect.tag + ': its entry is not in the effects\' code')
    const state = blocksOf(effect)
    if (!effect.stateBytes || !states.some(r => inside(state, r.start, r.end))) throw new Error(effect.tag + ': its state is not in a declared state range')
    return { c: effect.c, ...(effect.init === undefined ? {} : { init: effect.init }), state: effect.state, stateBytes: effect.sendOnly ? 0 : effect.stateBytes }
  })
  const plan = await planDt2Inserts(sharc, S.dispatcher, S.dispatcherData, effects,
    { stack: { ...S.stack }, sends: part.sends, timing: part.version >= 2 })
  const [dispatcher, data] = plan.allocations
  if (dispatcher.bytes.length > S.dispatcherData - S.dispatcher || data.bytes.length > S.code - S.dispatcherData) {
    throw new Error('The insert dispatcher outgrew its range')
  }
  return { ...plan, allocations: [...plan.allocations, ...part.allocations.map(({ address, bytes }) => ({ address, bytes }))] }
}
