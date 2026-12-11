// SPDX-License-Identifier: GPL-3.0-or-later
// Large effect buffers (sdk/effects/README.md, "Large buffers"): an effect declares what it needs in effect.json
// (`sound.buffers`), and the base build lays every effect's buffers out in a machine's memory from one profile. This
// file knows no machine: a profile names the arenas buffers may live in (by memory kind), the ranges the stock OS
// uses, how many tracks and sends there are and the cache line. The Digitakt II's profile is DT2_FX_MEMORY
// (dt2-effects.ts); another machine adds its own and reuses everything here.

/** How many of a buffer an effect gets: `track` one on each track and each send it runs on (an effect that is not
 * send-only also runs on sends), `send` one on each send (a send-only effect), `single` one for the effect wherever it
 * runs (scratch: undefined at every call when the effect runs on several tracks). */
export type FxBufferPer = 'track' | 'send' | 'single'
export const FX_BUFFER_PER: readonly FxBufferPer[] = ['track', 'send', 'single']

/** One buffer an effect declares: `bytes` (a multiple of 4), `per`, and the memory kind its profile places it in. */
export type FxBufferNeed = { name: string; bytes: number; per: FxBufferPer; memory: string }
/** An effect's buffers, in its declaration order (null: an entry with no code). */
export type FxBufferEffect = { sendOnly: boolean; buffers: readonly FxBufferNeed[] } | null

export type FxRange = { start: number; end: number }
/** Where a machine's effect buffers may go. `arenas`: one range per memory kind, used from its bottom up. `stock`: every
 * range the stock OS (or anything else of the base's) uses, which no buffer may touch. `line`: the data cache's line,
 * the unit of alignment and of a guard. */
export type FxMemoryProfile = {
  arenas: Readonly<Record<string, FxRange>>
  stock: readonly (FxRange & { what: string })[]
  tracks: number
  sends: number
  line: number
}

/** A placed buffer: the address of track t's is `tracks.base + tracks.stride * t` (null: the effect has none on
 * tracks), send k's `sends.base + sends.stride * k`; stride 0 for a single buffer. */
export type FxPlacedBuffer = {
  name: string; memory: string; bytes: number
  tracks: { base: number; stride: number } | null
  sends: { base: number; stride: number } | null
}
/** The layout: each effect's buffers (null for an effect without any), the ranges they take (track slots, send slots,
 * single buffers, each with its guard lines inside), and the guard lines: one at the bottom of each arena used, one at
 * the end of every slot and after every single buffer. A guard line holds a pattern the dispatcher checks. */
export type FxBufferLayout = {
  effects: (FxPlacedBuffer[] | null)[]
  ranges: (FxRange & { memory: string; what: string })[]
  guards: { memory: string; address: number }[]
}

const align = (value: number, to: number) => Math.ceil(value / to) * to
const overlaps = (a: FxRange, b: FxRange) => a.start < b.end && b.start < a.end
const hex = (n: number) => '0x' + n.toString(16)

/** Refuse a malformed buffer list for an effect (`who` names it in the message). */
export function checkFxBufferNeeds(profile: FxMemoryProfile, who: string, sendOnly: boolean, buffers: readonly FxBufferNeed[]): void {
  const names = new Set<string>()
  for (const b of buffers) {
    if (typeof b.name !== 'string' || !/^[a-z][a-z0-9_]{0,23}$/.test(b.name)) throw new Error(who + ': a buffer\'s name is a lower-case C name of at most 24 characters')
    if (names.has(b.name)) throw new Error(who + ': two buffers are called ' + b.name)
    names.add(b.name)
    if (!Number.isInteger(b.bytes) || b.bytes <= 0 || b.bytes % 4) throw new Error(who + ': buffer ' + b.name + '\'s bytes are a positive multiple of 4')
    if (!FX_BUFFER_PER.includes(b.per)) throw new Error(who + ': buffer ' + b.name + '\'s per is track, send or single')
    if (b.per === 'track' && sendOnly) throw new Error(who + ': a send-only effect has no track buffers: per send')
    if (b.per === 'send' && !sendOnly) throw new Error(who + ': per send is for a send-only effect; per track covers the sends too')
    if (!(b.memory in profile.arenas)) throw new Error(who + ': buffer ' + b.name + '\'s memory is one of ' + Object.keys(profile.arenas).join(', '))
  }
}

/** The bytes one slot of `kind` takes for an effect: its per-instance buffers there, each on whole lines. */
function slotNeed(profile: FxMemoryProfile, effect: FxBufferEffect, kind: string, sends: boolean): number {
  if (!effect) return 0
  return effect.buffers.filter(b => b.memory === kind && b.per !== 'single' && (sends || b.per === 'track'))
    .reduce((sum, b) => sum + align(b.bytes, profile.line), 0)
}

/** A slot's stride: the need, a guard line, and an odd number of lines in all, so that the slots' starts fall in
 * different sets of a data cache with a power-of-two number of sets rather than all in one. */
function slotStride(profile: FxMemoryProfile, need: number): number {
  let lines = need / profile.line + 1
  if (lines % 2 === 0) lines++ // odd, so coprime with a power-of-two set count: slot k starts in set k * lines mod sets
  return lines * profile.line
}

/** Lay out every effect's buffers in the profile's arenas. Each memory kind is filled from its arena's bottom:
 * - a guard line;
 * - the track slots: one a track, each as large as the largest effect's per-track buffers there plus a guard line (a
 *   track runs one effect at a time, so effects share the slots: the one running owns its slot);
 * - the send slots: one a send, as large as the largest effect's per-track or per-send buffers plus a guard line;
 * - every single buffer of every effect, each followed by a guard line (effects run side by side, so these are not
 *   shared).
 * Within a slot an effect's buffers follow one another in declaration order, each on whole lines. Nothing is placed
 * for a kind no buffer uses. Throws when an arena cannot hold its buffers. Deterministic: the same effects give the
 * same layout. */
export function placeFxBuffers(profile: FxMemoryProfile, effects: readonly FxBufferEffect[]): FxBufferLayout {
  effects.forEach((effect, k) => effect && checkFxBufferNeeds(profile, 'effect ' + (k + 1), effect.sendOnly, effect.buffers))
  const placed: (FxPlacedBuffer[] | null)[] = effects.map(effect => effect && effect.buffers.length ? [] : null)
  const ranges: FxBufferLayout['ranges'] = [], guards: FxBufferLayout['guards'] = []
  const { line } = profile
  for (const [kind, arena] of Object.entries(profile.arenas)) {
    if (!effects.some(effect => effect?.buffers.some(b => b.memory === kind))) continue
    let cursor = align(arena.start, line)
    const take = (bytes: number, what: string) => {
      const range = { memory: kind, start: cursor, end: cursor + bytes, what }
      if (range.end > arena.end) {
        throw new Error('The effects\' ' + kind + ' buffers do not fit: ' + what + ' would end at ' + hex(range.end) + ', past ' + hex(arena.end))
      }
      cursor = range.end
      return range
    }
    const bottom = take(line, 'guard')
    ranges.push(bottom)
    guards.push({ memory: kind, address: bottom.start })
    const slots = (count: number, sends: boolean) => {
      const need = Math.max(0, ...effects.map(effect => effect && (sends || !effect.sendOnly) ? slotNeed(profile, effect, kind, sends) : 0))
      if (!need) return null
      const stride = slotStride(profile, need)
      const range = take(stride * count, sends ? 'send slots' : 'track slots')
      ranges.push(range)
      for (let k = 0; k < count; k++) guards.push({ memory: kind, address: range.start + stride * (k + 1) - line })
      return { base: range.start, stride }
    }
    const trackSlots = slots(profile.tracks, false), sendSlots = slots(profile.sends, true)
    for (const [e, effect] of effects.entries()) {
      if (!effect) continue
      let offset = 0
      for (const b of effect.buffers) {
        if (b.memory !== kind) continue
        if (b.per === 'single') {
          const range = take(align(b.bytes, line) + line, 'effect ' + (e + 1) + ' ' + b.name)
          ranges.push(range)
          guards.push({ memory: kind, address: range.end - line })
          const at = { base: range.start, stride: 0 }
          placed[e]!.push({ name: b.name, memory: kind, bytes: b.bytes, tracks: effect.sendOnly ? null : at, sends: at })
          continue
        }
        const tracks = b.per === 'track' && trackSlots ? { base: trackSlots.base + offset, stride: trackSlots.stride } : null
        placed[e]!.push({ name: b.name, memory: kind, bytes: b.bytes, tracks, sends: { base: sendSlots!.base + offset, stride: sendSlots!.stride } })
        offset += align(b.bytes, line)
      }
    }
  }
  // Each effect's buffers back in its declaration order (the kinds were placed one after another).
  effects.forEach((effect, e) => {
    if (!effect || !placed[e]) return
    const order = effect.buffers.map(b => b.name)
    placed[e]!.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
  })
  guards.sort((a, b) => a.memory < b.memory ? -1 : a.memory > b.memory ? 1 : a.address - b.address)
  return { effects: placed, ranges, guards }
}

/** Every address a placed buffer takes: one range a track and a send it has (a single buffer: one). */
export function fxBufferInstances(profile: FxMemoryProfile, buffer: FxPlacedBuffer): FxRange[] {
  const all: FxRange[] = []
  const add = (slots: FxPlacedBuffer['tracks'], count: number) => {
    if (!slots) return
    for (let k = 0; k < (slots.stride ? count : 1); k++) {
      const start = slots.base + slots.stride * k
      if (!all.some(r => r.start === start)) all.push({ start, end: start + buffer.bytes })
    }
  }
  add(buffer.tracks, profile.tracks)
  add(buffer.sends, profile.sends)
  return all
}

/** Check a layout as a base package carries it (it may come from another build): every range inside its kind's arena
 * and clear of every stock range, no two ranges overlapping, every guard a whole line inside a range, and every
 * instance of every buffer inside a range of its kind, clear of every guard line and, within one effect, of its other
 * buffers. Effects may share slots (they run one at a time on a track or a send), so buffers of different effects may
 * overlap only inside the slots. Throws on the first problem. */
export function checkFxBufferLayout(profile: FxMemoryProfile, layout: FxBufferLayout): void {
  const { line } = profile
  for (const [k, r] of layout.ranges.entries()) {
    const arena = profile.arenas[r.memory]
    if (!arena) throw new Error('An effect buffer range names an unknown memory: ' + r.memory)
    if (!(r.start >= arena.start && r.end <= arena.end && r.start < r.end) || r.start % line || r.end % line) {
      throw new Error('An effect buffer range lies outside its arena: ' + hex(r.start) + '-' + hex(r.end))
    }
    const stock = profile.stock.find(s => overlaps(s, r))
    if (stock) throw new Error('An effect buffer range overlaps ' + stock.what + ': ' + hex(r.start) + '-' + hex(r.end))
    if (layout.ranges.some((other, j) => j !== k && overlaps(r, other))) throw new Error('Two effect buffer ranges overlap')
  }
  const guardLines = layout.guards.map(g => ({ memory: g.memory, start: g.address, end: g.address + line }))
  for (const g of guardLines) {
    if (g.start % line || !layout.ranges.some(r => r.memory === g.memory && g.start >= r.start && g.end <= r.end)) {
      throw new Error('An effect buffer guard lies outside the buffer ranges: ' + hex(g.start))
    }
  }
  const singles: (FxRange & { memory: string; effect: number })[] = [], all: typeof singles = []
  for (const [e, buffers] of layout.effects.entries()) {
    const mine: FxRange[] = []
    for (const b of buffers ?? []) {
      for (const at of fxBufferInstances(profile, b)) {
        if (at.start % line || !layout.ranges.some(r => r.memory === b.memory && at.start >= r.start && at.end <= r.end)) {
          throw new Error('Effect buffer ' + b.name + ' lies outside the buffer ranges: ' + hex(at.start))
        }
        if (guardLines.some(g => g.memory === b.memory && overlaps(g, at))) throw new Error('Effect buffer ' + b.name + ' overlaps a guard line at ' + hex(at.start))
        if (mine.some(other => overlaps(other, at))) throw new Error('Effect buffer ' + b.name + ' overlaps another buffer of its effect')
        mine.push(at)
        const entry = { ...at, memory: b.memory, effect: e }
        all.push(entry)
        if (!b.tracks?.stride && !b.sends?.stride) singles.push(entry)
      }
    }
  }
  // A single buffer is its effect's alone: effects run side by side.
  for (const s of singles) {
    if (all.some(other => other.effect !== s.effect && other.memory === s.memory && overlaps(other, s))) {
      throw new Error('A single effect buffer at ' + hex(s.start) + ' overlaps another effect\'s buffer')
    }
  }
}

/** Bytes a profile's layout uses in each memory kind (from the arena's bottom to the end of its last range). */
export function fxBufferUse(profile: FxMemoryProfile, layout: FxBufferLayout): Record<string, number> {
  const use: Record<string, number> = {}
  for (const r of layout.ranges) use[r.memory] = Math.max(use[r.memory] ?? 0, r.end - profile.arenas[r.memory].start)
  return use
}
