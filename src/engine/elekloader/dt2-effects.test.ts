import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DT2_L1_FREE, planDt2Inserts, unpackDt2SharcSection } from '../elektron/dt2-sharc'
import { readEle3Syx } from '../elektron/ele3'
import {
  DT2_EFFECT_STATE_ENTRIES, DT2_FX_MEMORY, DT2_INSERT_SHARC, DT2_MEMORY_TEST, dt2BufferHeaderBytes, planDt2InsertPart, placeDt2EffectState,
  readDt2InsertPart, type Dt2InsertPart,
} from './dt2-effects'
import { checkFxBufferLayout, placeFxBuffers } from './fx-buffers'

const S = DT2_INSERT_SHARC
const pc = (byte: number) => 0xb80000 + (byte - 0x20000000) / 2
const code = (bytes: number) => btoa(String.fromCharCode(...new Uint8Array(bytes)))

describe('the insert effects\' fixed ranges', () => {
  it('keep the dispatcher, its data, the code, the statics and the L2 state in order, below the machine parts', () => {
    const order = [S.dispatcher, S.dispatcherData, S.code, S.data, S.l2State, S.end]
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(S.end).toBeLessThanOrEqual(0x200c0100)
    expect([S.l1State, S.l1End, S.stack.address, S.stack.address + S.stack.bytes]).toEqual([DT2_L1_FREE[0], S.stack.address, DT2_L1_FREE[1] - 4096, DT2_L1_FREE[1]])
    expect(DT2_EFFECT_STATE_ENTRIES).toBe(19)
  })
})

describe('placing the effects\' state', () => {
  it('puts every small effect in one L1 pool and every big one in one L2 pool, 19 blocks of the largest stride each', () => {
    // The development base's effects with code (the glue's 48 bytes included for an "api": "set" one), between gaps.
    const placed = placeDt2EffectState([
      { bytes: 240, sendOnly: false }, { bytes: 160, sendOnly: false }, { bytes: 344, sendOnly: false }, { bytes: 8328, sendOnly: false },
      { bytes: 88, sendOnly: false }, null, { bytes: 14112, sendOnly: false }, null,
    ])
    const l1 = { address: S.l1State, stride: 344, bytes: 344 * 19, memory: 'l1', pool: 'l1' }
    const l2 = { address: S.l2State, stride: 14112, bytes: 14112 * 19, memory: 'l2', pool: 'l2' }
    expect(placed).toEqual([l1, l1, l1, l2, l1, null, l2, null])
  })

  it('gives a send-only effect its own block after the L2 pool and rounds every block to 8 bytes', () => {
    expect(placeDt2EffectState([{ bytes: 4, sendOnly: true }, { bytes: 100, sendOnly: true }, { bytes: 13, sendOnly: false }, { bytes: 1030, sendOnly: false }])).toEqual([
      { address: S.l2State + 1032 * 19 + 40, stride: 0, bytes: 8, memory: 'l2', pool: 'send' }, // 0x20059c98 up to 64 bytes
      { address: S.l2State + 1032 * 19 + 104, stride: 0, bytes: 104, memory: 'l2', pool: 'send' },
      { address: S.l1State, stride: 16, bytes: 16 * 19, memory: 'l1', pool: 'l1' },
      { address: S.l2State, stride: 1032, bytes: 1032 * 19, memory: 'l2', pool: 'l2' },
    ])
    expect(placeDt2EffectState([{ bytes: 100, sendOnly: true }])).toEqual([{ address: S.l2State, stride: 0, bytes: 104, memory: 'l2', pool: 'send' }])
  })

  it('refuses state L2\'s range cannot hold and an invalid size', () => {
    const most = Math.floor((S.end - S.l2State) / 19 / 8) * 8
    expect(placeDt2EffectState([{ bytes: most, sendOnly: false }, { bytes: 9000, sendOnly: false }])[1]!.address).toBe(S.l2State)
    expect(() => placeDt2EffectState([{ bytes: most + 8, sendOnly: false }])).toThrow('does not fit in L2')
    expect(() => placeDt2EffectState([{ bytes: most, sendOnly: false }, { bytes: 4096, sendOnly: true }])).toThrow('does not fit in L2')
    expect(() => placeDt2EffectState([{ bytes: 0, sendOnly: false }])).toThrow('Invalid effect state size')
  })
})

const part = (extra: Partial<Dt2InsertPart> = {}): Dt2InsertPart => ({
  version: 1, sends: true,
  allocations: [{ address: S.code, bytes: new Uint8Array(64), code: true }, { address: S.data, bytes: new Uint8Array(16), code: false }],
  effects: [
    { tag: 'FUZZ', c: pc(S.code), init: pc(S.code + 8), state: S.l1State, stateBytes: 240 },
    null,
    { tag: 'CHOR', c: pc(S.code + 16), init: pc(S.code + 24), state: S.l2State, stateBytes: 104, sendOnly: true },
  ],
  state: [{ address: S.l1State, bytes: 240 * 19 }, { address: S.l2State, bytes: 104 }],
  ...extra,
})

describe('a base package\'s insert part', () => {
  it('reads one as scripts/dt2-effects.mjs writes it, gaps included, and none from a package without', () => {
    const doc = { build: { dt2_inserts: { version: 1, sends: true, toolchain: {}, layout: [],
      allocations: [{ address: S.code, code: true, data: code(8) }],
      effects: [{ tag: 'FUZZ', c: pc(S.code), init: pc(S.code), state: S.l1State, stateBytes: 240 }, null],
      state: [{ address: S.l1State, bytes: 4560 }] } } }
    const read = readDt2InsertPart('base', doc)!
    expect(read.allocations[0].bytes).toEqual(new Uint8Array(8))
    expect(read.effects).toEqual([{ tag: 'FUZZ', c: pc(S.code), init: pc(S.code), state: S.l1State, stateBytes: 240 }, null])
    expect(readDt2InsertPart('base', { build: {} })).toBeNull()
    expect(() => readDt2InsertPart('base', { build: { dt2_inserts: { ...doc.build.dt2_inserts, version: 2 } } })).toThrow('unsupported insert effects part')
    expect(() => readDt2InsertPart('base', { build: { dt2_inserts: { ...doc.build.dt2_inserts, effects: [{ tag: 'FUZZY', c: 1, state: 1, stateBytes: 1 }] } } }))
      .toThrow('malformed insert effect')
  })

  it('refuses code or state outside its range, overlaps, an entry outside the code and state outside a declared range', async () => {
    const none = new Uint8Array(0) // each check comes before the stock section is read
    await expect(planDt2InsertPart(none, part({ allocations: [{ address: S.dispatcherData, bytes: new Uint8Array(8), code: true }] })))
      .rejects.toThrow('outside the effects\' code and data')
    await expect(planDt2InsertPart(none, part({ allocations: [{ address: S.l2State - 4, bytes: new Uint8Array(8), code: false }] })))
      .rejects.toThrow('outside the effects\' code and data')
    await expect(planDt2InsertPart(none, part({ allocations: [{ address: S.code, bytes: new Uint8Array(64), code: true }, { address: S.code + 60, bytes: new Uint8Array(8), code: false }] })))
      .rejects.toThrow('Two insert effect allocations overlap')
    await expect(planDt2InsertPart(none, part({ state: [{ address: S.l1End - 16, bytes: 32 }] }))).rejects.toThrow('state lies outside its ranges')
    await expect(planDt2InsertPart(none, part({ state: [{ address: S.l1State, bytes: 4560 }, { address: S.l1State + 4552, bytes: 16 }] })))
      .rejects.toThrow('Two insert effects\' state overlap')
    const effects = part().effects
    await expect(planDt2InsertPart(none, part({ effects: [{ ...effects[0]!, c: pc(S.data) }] }))).rejects.toThrow('FUZZ: its entry is not in the effects\' code')
    await expect(planDt2InsertPart(none, part({ effects: [{ ...effects[0]!, stateBytes: 248 }] }))).rejects.toThrow('FUZZ: its state is not in a declared state range')
    const noInit = { ...effects[0]! }
    delete noInit.init
    await expect(planDt2InsertPart(none, part({ effects: [noInit, { ...effects[0]!, tag: 'MACK' }] }))).rejects.toThrow('FUZZ: it shares state blocks without an init')
  })
})

// A demo effect with a 64 KiB line a track (no effect of the base declares buffers yet), its header in front of its
// state as scripts/dt2-effects.mjs places it.
const layout = placeFxBuffers(DT2_FX_MEMORY, [{ sendOnly: false, buffers: [{ name: 'line', bytes: 65536, per: 'track', memory: 'ddr' }] }, null, null])
const header = dt2BufferHeaderBytes(1)
const v2 = (extra: Partial<Dt2InsertPart> = {}): Dt2InsertPart => {
  const base = part()
  return {
    ...base, version: 2,
    effects: [{ ...base.effects[0]!, state: S.l1State + header, stateBytes: 248, headerBytes: header, buffers: layout.effects[0]! }, null, base.effects[2]],
    state: [{ address: S.l1State, bytes: 248 * 19 }, { address: S.l2State, bytes: 104 }],
    buffers: { ranges: layout.ranges, guards: layout.guards }, ...extra,
  }
}

describe('a part with effect buffers (version 2)', () => {
  const doc = (p: Dt2InsertPart) => ({ build: { dt2_inserts: { ...p, toolchain: {}, layout: [],
    allocations: p.allocations.map(a => ({ address: a.address, code: a.code, data: btoa(String.fromCharCode(...a.bytes)) })) } } })

  it('reads one as scripts/dt2-effects.mjs writes it, and refuses what version 1 could say or a header that does not fit', () => {
    expect(header).toBe(8)
    expect([dt2BufferHeaderBytes(2), dt2BufferHeaderBytes(3)]).toEqual([8, 16])
    const read = readDt2InsertPart('base', JSON.parse(JSON.stringify(doc(v2()))))!
    expect(read.effects[0]).toMatchObject({ headerBytes: 8, buffers: layout.effects[0] })
    expect(read.buffers).toEqual({ ranges: layout.ranges, guards: layout.guards })
    const bad = (p: Dt2InsertPart, message: string) => expect(() => readDt2InsertPart('base', doc(p))).toThrow(message)
    bad({ ...v2(), buffers: undefined }, 'unsupported insert effects part')
    bad({ ...v2(), effects: part().effects }, 'unsupported insert effects part') // version 2 with nothing to say
    bad({ ...v2(), version: 1 }, 'malformed insert effect')
    bad({ ...v2(), effects: [{ ...v2().effects[0]!, headerBytes: 16 }, null, null] }, 'malformed insert effect')
    expect(readDt2InsertPart('base', doc({ ...part(), version: 2, memoryTest: true }))!.memoryTest).toBe(true)
  })

  it('refuses buffers without an init, a layout over stock\'s memory and the memory test beside buffers', async () => {
    const none = new Uint8Array(0)
    const noInit = { ...v2().effects[0]! }
    delete noInit.init
    await expect(planDt2InsertPart(none, v2({ effects: [noInit, null, null] }))).rejects.toThrow('FUZZ: it has buffers without an init')
    const over = structuredClone(v2())
    over.buffers!.ranges[0] = { ...over.buffers!.ranges[0], start: 0x9d42b000 }
    await expect(planDt2InsertPart(none, over)).rejects.toThrow('outside its arena')
    await expect(planDt2InsertPart(none, v2({ memoryTest: true }))).rejects.toThrow('The memory test fills the arena')
    // The header is part of the block: a state range that starts at the state, past it, is refused.
    await expect(planDt2InsertPart(none, v2({ state: [{ address: S.l1State + header, bytes: 248 * 19 }, { address: S.l2State, bytes: 104 }] })))
      .rejects.toThrow('FUZZ: its state is not in a declared state range')
  })

  it('has a memory test that fills the DDR above the arena\'s first page, the top 16 MiB and L1 block 2, clear of the buffers\' profile', () => {
    expect(DT2_MEMORY_TEST.ranges.map(r => [r.start, r.end])).toEqual([[0x9d501000, 0x9f000000], [0x9f000000, 0xa0000000], [0x300000, 0x31c000]])
    expect(DT2_MEMORY_TEST.crossBus).toBe(DT2_FX_MEMORY.arenas.ddr.start)
    // The control is stock's sampling buffer, which the test only reads.
    const sampling = DT2_FX_MEMORY.stock.find(s => s.what === 'stock\'s sampling buffer')!
    expect(DT2_MEMORY_TEST.control.start).toBeGreaterThanOrEqual(sampling.start)
    expect(DT2_MEMORY_TEST.control.end).toBeLessThanOrEqual(sampling.end)
    // Every test range is either an arena or the unused top of DDR, never another stock range.
    for (const r of DT2_MEMORY_TEST.ranges) {
      expect(DT2_FX_MEMORY.stock.filter(s => s.start < r.end && r.start < s.end).map(s => s.what))
        .toEqual(r.start === 0x9f000000 ? ['the top 16 MiB of DDR (unused until a unit memory test covers them)'] : [])
    }
    expect(() => checkFxBufferLayout(DT2_FX_MEMORY, layout)).not.toThrow()
  })
})

// With the owner's OS 1.17 file (never in the repository): MODWERK_DT2_STOCK=<path to Digitakt_II_OS1.17.syx>.
const STOCK = process.env.MODWERK_DT2_STOCK
describe.runIf(STOCK)('the insert part with the owner\'s OS', () => {
  const sharc = () => unpackDt2SharcSection(readEle3Syx(new Uint8Array(readFileSync(STOCK!))).stored.get(7))

  it('puts the dispatcher and its data at their fixed addresses, then the part\'s code and statics, and calls the effects in core_fx order', async () => {
    const stock = sharc()
    const plan = await planDt2InsertPart(stock, part())
    expect(plan.allocations.map(a => a.address)).toEqual([S.dispatcher, S.dispatcherData, S.code, S.data])
    expect(plan.allocations[0].bytes.length).toBeLessThanOrEqual(S.dispatcherData - S.dispatcher)
    expect(plan.allocations[1].bytes.length).toBeLessThanOrEqual(S.code - S.dispatcherData)
    // The same dispatcher as planDt2Inserts makes for these effects: the gap stays a gap, the send-only effect's one block is shared.
    const direct = await planDt2Inserts(stock, S.dispatcher, S.dispatcherData, [
      { c: pc(S.code), init: pc(S.code + 8), state: S.l1State, stateBytes: 240 }, null,
      { c: pc(S.code + 16), init: pc(S.code + 24), state: S.l2State, stateBytes: 0 },
    ], { stack: { ...S.stack }, sends: true })
    expect(plan.allocations.slice(0, 2)).toEqual(direct.allocations)
    expect({ ...plan, allocations: [] }).toEqual({ ...direct, allocations: [] })
  })

  it('plans a part with buffers, its guards in the dispatcher\'s data, and one with the memory test, each within its ranges', async () => {
    const stock = sharc()
    const buffered = await planDt2InsertPart(stock, v2())
    const data = buffered.allocations[1].bytes, view = new DataView(data.buffer, data.byteOffset)
    const table = Array.from({ length: layout.guards.length }, (_, k) => view.getUint32(data.length - 4 * (layout.guards.length - k), true))
    expect(table).toEqual(layout.guards.map(g => g.address))
    const tested = await planDt2InsertPart(stock, { ...part(), version: 2, memoryTest: true })
    for (const plan of [buffered, tested]) {
      expect(plan.allocations[0].bytes.length).toBeLessThanOrEqual(S.dispatcherData - S.dispatcher)
      expect(plan.allocations[1].bytes.length).toBeLessThanOrEqual(S.code - S.dispatcherData)
    }
  })
})
