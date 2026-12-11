import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DT2_L1_FREE, planDt2Inserts, unpackDt2SharcSection } from '../elektron/dt2-sharc'
import { readEle3Syx } from '../elektron/ele3'
import { DT2_EFFECT_STATE_ENTRIES, DT2_INSERT_SHARC, planDt2InsertPart, placeDt2EffectState, readDt2InsertPart, type Dt2InsertPart } from './dt2-effects'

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
  it('gives each effect 19 blocks (16 tracks, 3 sends), small ones in L1\'s free tail and big ones in L2, gaps none', () => {
    // The development base's five effects with code today (the glue's 48 bytes included), between gaps.
    const placed = placeDt2EffectState([
      { bytes: 240, sendOnly: false }, { bytes: 160, sendOnly: false }, { bytes: 344, sendOnly: false }, { bytes: 8328, sendOnly: false },
      { bytes: 88, sendOnly: false }, null, null,
    ])
    expect(placed).toEqual([
      { address: 0x2d7800, stride: 240, bytes: 240 * 19, memory: 'l1' },
      { address: 0x2d89d0, stride: 160, bytes: 160 * 19, memory: 'l1' },
      { address: 0x2d95b0, stride: 344, bytes: 344 * 19, memory: 'l1' },
      { address: 0x20055000, stride: 8328, bytes: 8328 * 19, memory: 'l2' },
      { address: 0x2daf38, stride: 88, bytes: 88 * 19, memory: 'l1' },
      null, null,
    ])
  })

  it('gives a send-only effect one block in L2 and rounds every block to 8 bytes', () => {
    expect(placeDt2EffectState([{ bytes: 4, sendOnly: true }, { bytes: 100, sendOnly: true }, { bytes: 13, sendOnly: false }])).toEqual([
      { address: S.l2State, stride: 0, bytes: 8, memory: 'l2' },
      { address: S.l2State + 64, stride: 0, bytes: 104, memory: 'l2' },
      { address: S.l1State, stride: 16, bytes: 16 * 19, memory: 'l1' },
    ])
  })

  it('moves to L2 once L1\'s tail is full, and refuses state L2\'s range cannot hold', () => {
    const placed = placeDt2EffectState(Array.from({ length: 6 }, () => ({ bytes: 1000, sendOnly: false })))
    expect(placed.map(s => s!.memory)).toEqual(['l1', 'l1', 'l1', 'l1', 'l2', 'l2'])
    expect(placed[3]!.address + placed[3]!.bytes).toBeLessThanOrEqual(S.l1End)
    expect(placed[5]!.address).toBe(S.l2State + 19000 + 8) // the second L2 block starts on 64 bytes
    expect(() => placeDt2EffectState([{ bytes: 40000, sendOnly: false }])).toThrow('does not fit in L2')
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
})
