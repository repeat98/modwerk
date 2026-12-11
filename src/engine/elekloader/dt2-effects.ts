// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II's insert and send effects on the sound chip, as a base package carries them (`build.dt2_inserts`):
// the effects' compiled code at fixed L2 addresses and, per core_fx entry, its C entries and where its state lives.
// scripts/dt2-effects.mjs compiles sdk/effects/ into such a part when the base is built; this file places what the
// part needs and composes the part into a render plan beside the machines' (composeDt2MachineBuild), so the website and
// scripts/link-image.mjs make the same image from the same base package.
import { DT2_L1_FREE, DT2_SEND_CHANNEL, DT2_SENDS, planDt2Inserts, type Dt2InsertEffect, type Dt2RenderPlan } from '../elektron/dt2-sharc.ts'

/** Where the insert effects live on the sound chip (byte addresses). L2 from 0x20020000 to 0x200c0000 is free of stock's
 * load and stock never writes it (docs/verification/2026-12-10-digitakt-ii-insert-fx.md); the machine parts keep
 * 0x200c0100-0x200c3000 and module players the L2 above them. Each range is fixed, so an image's layout follows from
 * the effects alone:
 * - dispatcher, dispatcherData: planDt2Inserts' code (with the send slots) and its data;
 * - code, data: every effect's code and its initialised and zeroed statics, linked by seld at these ranges;
 * - l2State: per-track state blocks too big for L1 (as the Flanger's 8 KB), and a send-only effect's one block;
 * - stack: the C effects' stack, 4 KB at the top of L1 block 1's free tail, below it l1State: small per-track state
 *   (at most l1Most bytes a block). L1 needs no loader block: an effect's init clears its own state.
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
/** Where an effect's state blocks are: `address + stride * entry` (stride 0: one block for all). */
export type Dt2EffectState = { address: number; stride: number; bytes: number; memory: 'l1' | 'l2' }

const align = (value: number, to: number) => Math.ceil(value / to) * to

/** The state of each effect in turn (null for one without code): blocks of 8-byte-aligned stride, small ones in L1's
 * tail while it has room, the rest from l2State up. Throws when L2's state range is full. */
export function placeDt2EffectState(needs: readonly (Dt2EffectStateNeed | null)[]): (Dt2EffectState | null)[] {
  let l1 = DT2_INSERT_SHARC.l1State, l2 = DT2_INSERT_SHARC.l2State
  return needs.map(need => {
    if (!need) return null
    if (!Number.isInteger(need.bytes) || need.bytes <= 0) throw new Error('Invalid effect state size')
    const stride = need.sendOnly ? 0 : align(need.bytes, 8)
    const total = need.sendOnly ? align(need.bytes, 8) : stride * DT2_EFFECT_STATE_ENTRIES
    if (!need.sendOnly && stride <= DT2_INSERT_SHARC.l1Most && l1 + total <= DT2_INSERT_SHARC.l1End) {
      const state = { address: l1, stride, bytes: total, memory: 'l1' as const }
      l1 += total
      return state
    }
    const address = align(l2, 64)
    if (address + total > DT2_INSERT_SHARC.end) throw new Error('The effects\' state does not fit in L2 (' + total + ' bytes from 0x' + address.toString(16) + ')')
    l2 = address + total
    return { address, stride, bytes: total, memory: 'l2' as const }
  })
}

/** One core_fx entry's sound-chip side: its tag (as its record's), the C entries (short-word program counters) and
 * its state. */
export type Dt2InsertPartEffect = { tag: string; c: number; init?: number; state: number; stateBytes: number; sendOnly?: boolean }

/** A base package's `build.dt2_inserts`: `effects[k]` runs for choice k + 1 (core_fx's order); null where the entry
 * has no code yet (its tracks pass unchanged). `allocations` are the effects' code and statics, `state` the ranges
 * their state blocks take (not loaded: an init clears them). */
export type Dt2InsertPart = {
  version: 1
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
  if (!part || part.version !== 1 || typeof part.sends !== 'boolean' || !Array.isArray(part.allocations) || !Array.isArray(part.effects) ||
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
  return { version: 1, sends: part.sends, allocations, effects, state }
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
  const code = (pc: number) => part.allocations.some(block => block.code && byteAddress(pc) >= block.address && byteAddress(pc) + 6 <= block.address + block.bytes.length)
  const effects: (Dt2InsertEffect | null)[] = part.effects.map(effect => {
    if (!effect) return null
    if (!code(effect.c) || (effect.init !== undefined && !code(effect.init))) throw new Error(effect.tag + ': its entry is not in the effects\' code')
    const blocks = effect.sendOnly ? 1 : DT2_EFFECT_STATE_ENTRIES
    const state = range(effect.state, effect.sendOnly ? effect.stateBytes : effect.stateBytes * blocks)
    if (!effect.stateBytes || !states.some(r => inside(state, r.start, r.end))) throw new Error(effect.tag + ': its state is not in a declared state range')
    return { c: effect.c, ...(effect.init === undefined ? {} : { init: effect.init }), state: effect.state, stateBytes: effect.sendOnly ? 0 : effect.stateBytes }
  })
  const plan = await planDt2Inserts(sharc, S.dispatcher, S.dispatcherData, effects, { stack: { ...S.stack }, sends: part.sends })
  const [dispatcher, data] = plan.allocations
  if (dispatcher.bytes.length > S.dispatcherData - S.dispatcher || data.bytes.length > S.code - S.dispatcherData) {
    throw new Error('The insert dispatcher outgrew its range')
  }
  return { ...plan, allocations: [...plan.allocations, ...part.allocations.map(({ address, bytes }) => ({ address, bytes }))] }
}
