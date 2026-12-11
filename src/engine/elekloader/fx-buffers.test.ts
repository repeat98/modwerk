import { describe, expect, it } from 'vitest'
import { DT2_FX_MEMORY } from './dt2-effects'
import { checkFxBufferLayout, checkFxBufferNeeds, fxBufferInstances, fxBufferUse, placeFxBuffers, type FxBufferEffect, type FxBufferLayout } from './fx-buffers'

const P = DT2_FX_MEMORY
const MiB = 1 << 20
const need = (name: string, bytes: number, per: 'track' | 'send' | 'single', memory = 'ddr') => ({ name, bytes, per, memory })
// Demo effects only (no effect of the base declares buffers yet): a delay with a 1 MiB line a track, a looper with half
// that and a 64 KiB scratch, and a send-only reverb with 2 MiB a send.
const DELAY: FxBufferEffect = { sendOnly: false, buffers: [need('line', MiB, 'track')] }
const LOOPER: FxBufferEffect = { sendOnly: false, buffers: [need('loop', MiB / 2, 'track'), need('scratch', 64 * 1024, 'single')] }
const REVERB: FxBufferEffect = { sendOnly: true, buffers: [need('tank', 2 * MiB, 'send')] }
const ALL = [DELAY, null, LOOPER, REVERB]

describe('placing effect buffers', () => {
  it('gives every track and every send its own slot, sized by the largest effect, with a guard line after each', () => {
    const layout = placeFxBuffers(P, ALL)
    const ddr = P.arenas.ddr.start
    const track = (MiB / 64 + 1) * 64                 // 16385 lines: the need and a guard, odd already
    const send = (2 * MiB / 64 + 1) * 64              // the reverb's 2 MiB is the largest a send needs
    expect(layout.ranges).toEqual([
      { memory: 'ddr', start: ddr, end: ddr + 64, what: 'guard' },
      { memory: 'ddr', start: ddr + 64, end: ddr + 64 + 16 * track, what: 'track slots' },
      { memory: 'ddr', start: ddr + 64 + 16 * track, end: ddr + 64 + 16 * track + 3 * send, what: 'send slots' },
      { memory: 'ddr', start: ddr + 64 + 16 * track + 3 * send, end: ddr + 64 + 16 * track + 3 * send + 64 * 1024 + 64, what: 'effect 3 scratch' },
    ])
    expect(layout.effects[0]).toEqual([{ name: 'line', memory: 'ddr', bytes: MiB, tracks: { base: ddr + 64, stride: track },
      sends: { base: ddr + 64 + 16 * track, stride: send } }])
    expect(layout.effects[1]).toBeNull()
    // The looper's loop shares the slots' start with the delay's line: a track runs one effect at a time.
    expect(layout.effects[2]![0].tracks).toEqual({ base: ddr + 64, stride: track })
    expect(layout.effects[2]![1]).toMatchObject({ name: 'scratch', tracks: { stride: 0 }, sends: { stride: 0 } })
    expect(layout.effects[3]).toEqual([{ name: 'tank', memory: 'ddr', bytes: 2 * MiB, tracks: null, sends: { base: ddr + 64 + 16 * track, stride: send } }])
    expect(layout.guards).toHaveLength(1 + 16 + 3 + 1)
    expect(() => checkFxBufferLayout(P, layout)).not.toThrow()
    // Every track and send of every effect at once: 22 MiB of the 27.
    expect(fxBufferUse(P, layout).ddr).toBe(64 + 16 * track + 3 * send + 64 * 1024 + 64)
    expect(fxBufferUse(P, layout).ddr).toBeLessThan(P.arenas.ddr.end - P.arenas.ddr.start)
    const lines = fxBufferInstances(P, layout.effects[0]![0])
    expect(lines).toHaveLength(16 + 3)
    expect(new Set(lines.map(r => r.start)).size).toBe(19)
  })

  it('makes every slot an odd number of cache lines, so the slots start in different cache sets', () => {
    const even = placeFxBuffers(P, [{ sendOnly: false, buffers: [need('a', 64 * 3, 'track')] }])
    expect(even.effects[0]![0].tracks!.stride).toBe(64 * 5)  // three lines and a guard: four, made five
    const odd = placeFxBuffers(P, [{ sendOnly: false, buffers: [need('a', 64 * 4, 'track')] }])
    expect(odd.effects[0]![0].tracks!.stride).toBe(64 * 5)
    const unaligned = placeFxBuffers(P, [{ sendOnly: false, buffers: [need('a', 100, 'track'), need('b', 4, 'track')] }])
    expect(unaligned.effects[0]!.map(b => b.tracks!.base - unaligned.effects[0]![0].tracks!.base)).toEqual([0, 128])
    expect(unaligned.effects[0]![0].tracks!.stride).toBe(64 * 5) // 128 + 64 and a guard: four lines, made five
  })

  it('places L1 buffers in L1 block 2 and leaves out a memory no buffer uses', () => {
    const layout = placeFxBuffers(P, [{ sendOnly: false, buffers: [need('taps', 1024, 'track', 'l1'), need('line', 4096, 'track')] }])
    expect(layout.effects[0]!.map(b => [b.name, b.memory, b.tracks!.base >= P.arenas[b.memory].start])).toEqual([['taps', 'l1', true], ['line', 'ddr', true]])
    expect(layout.ranges.filter(r => r.memory === 'l1')[0].start).toBe(0x300000)
    expect(placeFxBuffers(P, [DELAY]).ranges.every(r => r.memory === 'ddr')).toBe(true)
    expect(placeFxBuffers(P, [null, { sendOnly: false, buffers: [] }])).toEqual({ effects: [null, null], ranges: [], guards: [] })
    expect(placeFxBuffers(P, ALL)).toEqual(placeFxBuffers(P, ALL))
  })

  it('refuses what the arena cannot hold, and a malformed need', () => {
    expect(() => placeFxBuffers(P, [{ sendOnly: false, buffers: [need('line', 2 * MiB, 'track')] }])).toThrow('do not fit')
    expect(() => placeFxBuffers(P, [{ sendOnly: false, buffers: [need('taps', 8 * 1024, 'track', 'l1')] }])).toThrow('do not fit')
    const refused = (sendOnly: boolean, b: ReturnType<typeof need>, message: string) => expect(() => checkFxBufferNeeds(P, 'x', sendOnly, [b])).toThrow(message)
    refused(false, need('Line', 64, 'track'), 'lower-case C name')
    refused(false, need('line', 6, 'track'), 'positive multiple of 4')
    refused(false, need('line', 0, 'track'), 'positive multiple of 4')
    refused(true, need('line', 64, 'track'), 'per send')
    refused(false, need('line', 64, 'send'), 'per track covers the sends')
    refused(false, need('line', 64, 'track', 'sram'), 'memory is one of ddr, l1')
    refused(false, { ...need('line', 64, 'track'), per: 'voice' as never }, 'track, send or single')
    expect(() => checkFxBufferNeeds(P, 'x', false, [need('a', 64, 'track'), need('a', 64, 'single')])).toThrow('two buffers are called a')
  })
})

describe('checking a layout a base package carries', () => {
  const good = () => placeFxBuffers(P, ALL)
  const refused = (change: (layout: FxBufferLayout) => void, message: string) => {
    const layout = structuredClone(good())
    change(layout)
    expect(() => checkFxBufferLayout(P, layout)).toThrow(message)
  }

  it('refuses a range outside its arena, over stock\'s memory or over another range', () => {
    refused(l => { l.ranges[0].start = 0x9d42b000; l.guards[0].address = 0x9d42b000 }, 'outside its arena')
    refused(l => { l.ranges.push({ memory: 'ddr', start: 0x9f000000, end: 0x9f001000, what: 'x' }) }, 'outside its arena')
    refused(l => { l.ranges.push({ memory: 'l1', start: 0x31c000, end: 0x31d000, what: 'x' }) }, 'outside its arena')
    refused(l => { l.ranges.push({ memory: 'ddr', start: l.ranges[1].start, end: l.ranges[1].start + 64, what: 'x' }) }, 'Two effect buffer ranges overlap')
    refused(l => { l.ranges.push({ memory: 'sram', start: 0, end: 64, what: 'x' }) }, 'unknown memory')
    const stocked = { ...P, arenas: { ...P.arenas, ddr: { start: 0x9d400000, end: 0x9f000000 } } }
    expect(() => checkFxBufferLayout(stocked, placeFxBuffers(stocked, ALL))).toThrow('overlaps the sample pool')
  })

  it('refuses a guard outside the ranges and a buffer over a guard, another buffer of its effect or another effect\'s single', () => {
    refused(l => { l.guards.push({ memory: 'ddr', address: 0x9e000000 + 64 * 1024 * 300 }) }, 'guard lies outside')
    refused(l => { l.effects[0]![0].tracks!.stride += 64 }, 'overlaps a guard line')
    refused(l => { l.effects[2]![1].sends!.base = l.effects[2]![0].tracks!.base + 64; l.effects[2]![1].tracks!.base = l.effects[2]![1].sends!.base }, 'overlaps another buffer of its effect')
    refused(l => { l.effects[0]!.push({ ...l.effects[2]![1], name: 'theirs' }) }, 'overlaps another effect\'s buffer')
    refused(l => { l.effects[0]![0].tracks!.base = P.arenas.ddr.start + 32 }, 'lies outside the buffer ranges')
  })

  it('holds for the profile\'s own placements of every demo effect alone and together', () => {
    for (const effects of [[DELAY], [LOOPER], [REVERB], ALL, [REVERB, LOOPER, DELAY]]) expect(() => checkFxBufferLayout(P, placeFxBuffers(P, effects))).not.toThrow()
  })
})
