import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildDt2RenderSection, dt2FilterSiteEncoding, unpackDt2SharcSection, type Dt2RenderPlan } from '../elektron/dt2-sharc'
import { readEle3Syx } from '../elektron/ele3'
import type { ParsedMod } from '../elektron/elemod'
import { sharcProgramCounter } from '../elektron/sharc-asm'
import { DIGITAKT_MK2 } from '../elektron/devices'
import { DT2_BASE_SHARC, dt2RegisteredFilters, dt2SharcCost, dt2RegisteredMachines, planDt2MachineParts, readDt2SharcPart, type Dt2SharcPart } from './dt2-render-build'

const code8 = btoa('\x01\x02\x03\x04\x05\x06\x07\x08')
const part = (extra: Record<string, unknown> = {}) => ({ build: { dt2_sharc: { version: 2, allocations: [{ address: 0x200d0000, data: code8, code: true }], players: [{ type: 7, entry: 0xbe8000 }], ...extra } } })

describe('Digitakt II machine sound-chip parts', () => {
  it('reads a module\'s allocations and players, and finds none in a package without a part', () => {
    expect(readDt2SharcPart('mikrotakt', part())).toEqual({
      module: 'mikrotakt',
      allocations: [{ address: 0x200d0000, bytes: Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8), code: true }],
      players: [{ type: 7, entry: 0xbe8000 }],
      filters: [],
    })
    expect(readDt2SharcPart('plain', { build: {} })).toBeNull()
    expect(readDt2SharcPart('vowel', part({ players: [], filters: [{ type: 7, entry: 0xbe8000 }] }))!.filters).toEqual([{ type: 7, entry: 0xbe8000 }])
    expect(() => readDt2SharcPart('vowel', part({ filters: [{ type: 7, entry: 0xbe9000 }] }))).toThrow('filter routine for type 7 does not start')
    expect(readDt2SharcPart('vowel', part({ cost: 9000 }))!.cost).toBe(9000)
    expect(() => readDt2SharcPart('vowel', part({ cost: -1 }))).toThrow('malformed sound-chip cost')
  })

  it('counts machines, filters and effects against one budget', () => {
    const p = (module: string, cost?: number, filters = false): Dt2SharcPart =>
      ({ module, allocations: [], players: [], filters: filters ? [{ type: 7, entry: 0xbe8000 }] : [], ...(cost === undefined ? {} : { cost }) })
    expect(dt2SharcCost([p('vowel', 20000, true), p('notch', 15000, true), p('grains')])).toEqual({ total: 35000, uncounted: ['grains'] })
    expect(() => dt2SharcCost([p('vowel', 40000, true), p('morph', 30000)])).toThrow('past the 60000 they share')
    expect(() => dt2SharcCost([p('vowel', undefined, true)])).toThrow('declares no sound-chip cost')
    expect(() => dt2SharcCost([p('vowel', 0, true)])).toThrow('declares no sound-chip cost above 0')
    expect(dt2SharcCost([p('quiet', 0)])).toEqual({ total: 0, uncounted: [] })
  })

  it('leaves the sidechain work\'s render-hook format (version 1) to its own path', () => {
    expect(readDt2SharcPart('sidechain', { build: { dt2_sharc: { version: 1, code: '', data: '' } } })).toBeNull()
  })

  it('refuses an unknown version, a malformed entry and code over the base\'s machine parts', () => {
    expect(() => readDt2SharcPart('m', part({ version: 3 }))).toThrow('unsupported sound-chip part')
    expect(() => readDt2SharcPart('m', part({ players: [{ type: '7', entry: 1 }] }))).toThrow('malformed machine player')
    expect(() => readDt2SharcPart('m', part({ allocations: [{ address: DT2_BASE_SHARC.dispatcher, data: btoa('xxxx'), code: true }] })))
      .toThrow('overlaps the base')
    expect(() => readDt2SharcPart('m', part({ allocations: [{ address: 0x200d0000, data: code8 }] }))).toThrow('malformed sound-chip allocation')
  })

  it('refuses a player that does not start in the part\'s own code', () => {
    expect(() => readDt2SharcPart('m', part({ allocations: [{ address: 0x200d0000, data: code8, code: false }] })))
      .toThrow('does not start in its own sound-chip code')
    expect(() => readDt2SharcPart('m', part({ players: [{ type: 7, entry: 0xbe9000 }] }))).toThrow('does not start in its own sound-chip code')
  })
})

/** A mod that registers machines as a build does: core_machines entries pointing at records in its .run. */
function machineMod(records: [type: number, standsFor: number][]): ParsedMod {
  const run = new Uint8Array(16 * records.length)
  records.forEach(([type, standsFor], index) => { new DataView(run.buffer).setUint32(16 * index, type); new DataView(run.buffer).setUint32(16 * index + 4, standsFor) })
  return {
    sections: { '.run': { align: 4, length: run.length, parts: [{ kind: 'hex', bytes: run }] } },
    symbols: new Map(records.map((_, index) => ['machine' + index, ['.run', 16 * index]])),
    contribute: records.map((_, index) => ({ to: 'core_machines', order: 50, data: new Uint8Array(4), relocs: [{ offset: 0, type: 'abs32', target: 'sym:machine' + index, addend: 0 }], claims: [], index })),
  } as unknown as ParsedMod
}

describe('the machines a module registers', () => {
  it('reads each core_machines record\'s type and stand-in', () => {
    expect(dt2RegisteredMachines('two', machineMod([[7, 0], [9, 4]]))).toEqual([
      { module: 'two', type: 7, standsFor: 0 }, { module: 'two', type: 9, standsFor: 4 }])
    expect(dt2RegisteredMachines('none', machineMod([]))).toEqual([])
  })

  it('refuses an entry whose record it cannot read', () => {
    const mod = machineMod([[7, 0]])
    mod.contribute[0].relocs[0].target = 'sym:missing'
    expect(() => dt2RegisteredMachines('m', mod)).toThrow('cannot be read')
  })

  it('reads a record the package copies from the stock image, as the development base\'s test machine is', () => {
    // The record's eight bytes: two from the end of one stock copy, six from the start of the next.
    const stockMain = new Uint8Array(64)
    stockMain.set([0xaa, 0xbb, 0, 0, 0, 7], 8)
    stockMain.set([0, 0, 0, 4, 0xcc, 0xdd], 32)
    const mod = machineMod([[9, 0]])
    const run = mod.sections['.run'] as unknown as { length: number; parts: unknown[] }
    run.parts = [...run.parts, { kind: 'stock', addr: DIGITAKT_MK2.mainLoad + 8, length: 6 }, { kind: 'stock', addr: DIGITAKT_MK2.mainLoad + 32, length: 6 }]
    run.length += 12
    mod.symbols.set('machine0', ['.run', 18])
    expect(dt2RegisteredMachines('dev', mod, stockMain)).toEqual([{ module: 'dev', type: 7, standsFor: 4 }])
    expect(() => dt2RegisteredMachines('dev', mod)).toThrow('cannot be read') // no stock image to copy from
    mod.symbols.set('machine0', ['.run', 22]) // runs past the section
    expect(() => dt2RegisteredMachines('dev', mod, stockMain)).toThrow('cannot be read')
  })
})

describe('the base\'s sound-chip parts for a set', () => {
  const sharc = new Uint8Array(64) // not the stock section: these cases are refused before it is read
  it('leaves the sound chip stock for a set with no machine, part or frame receiver', async () => {
    expect(await planDt2MachineParts(sharc, [], [])).toBeNull()
  })

  it('refuses a player for a type its module does not register, a type registered twice and a bad stand-in', async () => {
    const player: Dt2SharcPart = { module: 'a', allocations: [], players: [{ type: 7, entry: 0xbe8000 }] }
    await expect(planDt2MachineParts(sharc, [{ module: 'b', type: 7, standsFor: 0 }], [player])).rejects.toThrow('which it does not register')
    await expect(planDt2MachineParts(sharc, [{ module: 'a', type: 7, standsFor: 0 }, { module: 'b', type: 7, standsFor: 0 }], [])).rejects.toThrow('same machine type')
    await expect(planDt2MachineParts(sharc, [{ module: 'a', type: 7, standsFor: 7 }], [])).rejects.toThrow('not a stock type')
    await expect(planDt2MachineParts(sharc, [{ module: 'a', type: 11, standsFor: 0 }], [])).rejects.toThrow('not one of 7-10')
  })

  it('refuses a filter type registered twice, a stock or out-of-range number and a bad stand-in', async () => {
    await expect(planDt2MachineParts(sharc, [], [], [], [{ module: 'a', type: 7, standsFor: 0 }, { module: 'b', type: 7, standsFor: 1 }])).rejects.toThrow('same filter type')
    await expect(planDt2MachineParts(sharc, [], [], [], [{ module: 'a', type: 5, standsFor: 0 }])).rejects.toThrow('not one of 7-126')
    await expect(planDt2MachineParts(sharc, [], [], [], [{ module: 'a', type: 127, standsFor: 0 }])).rejects.toThrow('not one of 7-126')
    await expect(planDt2MachineParts(sharc, [], [], [], [{ module: 'a', type: 8, standsFor: 6 }])).rejects.toThrow('not a stock filter type')
  })

  it('refuses more filter routines than the four slots', async () => {
    const types = [7, 8, 9, 10, 11]
    const parts: Dt2SharcPart[] = types.map(type => ({ module: 'f' + type, allocations: [], players: [], filters: [{ type, entry: 0xbe8000 }], cost: 100 }))
    await expect(planDt2MachineParts(sharc, [], parts, [], types.map(type => ({ module: 'f' + type, type, standsFor: 0 })))).rejects.toThrow('More than 4 filter routines')
  })

  it('refuses module code over the base\'s filter parts', () => {
    for (const address of [DT2_BASE_SHARC.filterTable, DT2_BASE_SHARC.filterSlots, DT2_BASE_SHARC.filterEnd - 4]) {
      expect(() => readDt2SharcPart('m', part({ allocations: [{ address, data: code8, code: true }] }))).toThrow('overlaps the base\'s filter parts')
    }
    expect(readDt2SharcPart('m', part({ allocations: [{ address: DT2_BASE_SHARC.filterEnd, data: code8, code: true }], players: [] }))).not.toBeNull()
  })
})

describe('the filter types a module registers', () => {
  it('reads each core_filters record\'s type and stand-in', () => {
    const mod = machineMod([[7, 0], [11, 2]])
    mod.contribute.forEach(entry => { entry.to = 'core_filters' })
    expect(dt2RegisteredFilters('two', mod)).toEqual([{ module: 'two', type: 7, standsFor: 0 }, { module: 'two', type: 11, standsFor: 2 }])
    expect(dt2RegisteredMachines('two', mod)).toEqual([])
  })
})

// With the owner's OS 1.17 file (never in the repository): MODWERK_DT2_STOCK=<path to Digitakt_II_OS1.17.syx>.
const STOCK = process.env.MODWERK_DT2_STOCK
describe.runIf(STOCK)('the base\'s sound-chip parts with the owner\'s OS', () => {
  const sharc = () => unpackDt2SharcSection(readEle3Syx(new Uint8Array(readFileSync(STOCK!))).stored.get(7))
  const block = (plan: Dt2RenderPlan, address: number) => plan.allocations.find(item => item.address === address)!.bytes
  const jump = (pc: number) => Uint8Array.of(0x3e, 0x06, (pc >>> 16) & 255, pc >>> 24, pc & 255, (pc >>> 8) & 255)
  const RTS = Uint8Array.of(0xbe, 0x0a, 0, 0, 0, 0)
  const slot = (plan: Dt2RenderPlan, base: number, k: number) => block(plan, base).subarray(6 * k, 6 * k + 6)
  const fixture: Dt2SharcPart = { module: 'grains', allocations: [{ address: 0x200d0000, bytes: new Uint8Array(8), code: true }], players: [{ type: 7, entry: 0xbe8000 }] }

  it('gives a machine with no player its stand-in\'s selector and leaves every player slot empty', async () => {
    const stock = sharc()
    const plan = (await planDt2MachineParts(stock, [{ module: 'synth', type: 8, standsFor: 2 }], []))!
    const table = block(plan, DT2_BASE_SHARC.selectors)
    expect(table.length).toBe(4 * 11)
    expect(table.subarray(4 * 8, 4 * 9)).toEqual(table.subarray(4 * 2, 4 * 3))
    for (const k of [0, 2, 3]) expect(table.subarray(4 * (7 + k), 4 * (8 + k))).toEqual(table.subarray(0, 4))
    const empty = slot(plan, DT2_BASE_SHARC.playerSlots, 0)
    for (let k = 1; k < 4; k++) expect(slot(plan, DT2_BASE_SHARC.playerSlots, k)).toEqual(empty)
    for (let k = 0; k < 4; k++) expect(slot(plan, DT2_BASE_SHARC.frameSlots, k)).toEqual(RTS)
    await buildDt2RenderSection(stock, plan)
  })

  it('runs two machines beside the stock types, one with its own player, through the same base code', async () => {
    const stock = sharc()
    const one = (await planDt2MachineParts(stock, [{ module: 'synth', type: 8, standsFor: 2 }], []))!
    const two = (await planDt2MachineParts(stock, [{ module: 'grains', type: 7, standsFor: 0 }, { module: 'synth', type: 9, standsFor: 4 }], [fixture]))!
    expect(slot(two, DT2_BASE_SHARC.playerSlots, 0)).toEqual(jump(0xbe8000))
    expect(slot(two, DT2_BASE_SHARC.playerSlots, 2)).toEqual(slot(one, DT2_BASE_SHARC.playerSlots, 2))
    const table = block(two, DT2_BASE_SHARC.selectors)
    expect(table.subarray(4 * 9, 4 * 10)).toEqual(table.subarray(4 * 4, 4 * 5))
    // The base's code and the sites it changes are the same whatever the set: only slots and selector words follow it.
    for (const address of [DT2_BASE_SHARC.dispatcher, DT2_BASE_SHARC.wire]) expect(block(two, address)).toEqual(block(one, address))
    expect(two.sites).toEqual(one.sites)
    expect(two.receiveInstruction).toEqual(one.receiveInstruction)
    await buildDt2RenderSection(stock, two)
  })

  it('calls frame receivers through the frame slots instead of giving them the receive site', async () => {
    const stock = sharc()
    const plan = (await planDt2MachineParts(stock, [], [], [0x200d0000]))!
    expect(slot(plan, DT2_BASE_SHARC.frameSlots, 0)).toEqual(jump(sharcProgramCounter(0x200d0000)))
    for (let k = 1; k < 4; k++) expect(slot(plan, DT2_BASE_SHARC.frameSlots, k)).toEqual(RTS)
  })

  it('gives a registered filter type its stand-in\'s field and every other added number none, through one site', async () => {
    const stock = sharc()
    const plan = (await planDt2MachineParts(stock, [], [], [], [{ module: 'vowel', type: 7, standsFor: 1 }, { module: 'notch', type: 11, standsFor: 2 }]))!
    const table = block(plan, DT2_BASE_SHARC.filterTable)
    // Indices -128 to 255, so a stored 0xff or a negative word never reads outside the table.
    expect(table.length).toBe(4 * 384)
    expect(DT2_BASE_SHARC.filterTable + table.length).toBeLessThanOrEqual(DT2_BASE_SHARC.filterSlots)
    const word = (k: number) => new DataView(table.buffer, table.byteOffset + 4 * (128 + k), 4).getUint32(0, true)
    // Stock: Multi-Mode 1, Lowpass 4 3, Equalizer 2, Comb- 4, Legacy 5, Comb+ 6.
    expect([0, 1, 2, 3, 4, 5].map(word)).toEqual([1, 3, 2, 4, 5, 6])
    expect(word(7)).toBe(3)
    expect(word(11)).toBe(2)
    for (const k of [-128, -1, 6, 8, 9, 10, 12, 126, 127, 128, 255]) expect(word(k)).toBe(0)
    expect(plan.sites).toHaveLength(1)
    // No machine: the machine parts stay out, so only the filter table and its site change.
    expect(plan.allocations).toHaveLength(1)
    await buildDt2RenderSection(stock, plan)
    const other = (await planDt2MachineParts(stock, [], [], [], [{ module: 'vowel', type: 9, standsFor: 0 }]))!
    expect(other.sites).toEqual(plan.sites)
  })

  it('replaces the filter site\'s relative jump with an absolute one under the same condition', () => {
    // Stock 0x1c6c13 is `IF GE JUMP (PC, 0x2a4)` (type 8b: 0x07 in the top byte). The base's code is too far for a
    // relative jump, so the site becomes the absolute form (type 8a: 0x06) with the same condition bits.
    const stockSite = Uint8Array.of(0x22, 0x07, 0x00, 0x00, 0xa4, 0x02) // as the guard covers it
    const ours = dt2FilterSiteEncoding(0xbe2180)
    expect(ours[1]).toBe(0x06)
    expect(ours[0]).toBe(stockSite[0]) // condition GE and the low bits of the top parcel
    expect([ours[2], ours[3], ours[4], ours[5]]).toEqual([0xbe, 0x00, 0x80, 0x21])
    expect(sharc().length).toBeGreaterThan(0)
  })

  it('sends a routed filter type to its slot and calls the module\'s routine there', async () => {
    const stock = sharc()
    const vowel: Dt2SharcPart = { module: 'vowel', allocations: [{ address: 0x200d0000, bytes: new Uint8Array(8), code: true }], players: [], filters: [{ type: 9, entry: 0xbe8000 }], cost: 1000 }
    const plan = (await planDt2MachineParts(stock, [], [vowel], [], [{ module: 'vowel', type: 9, standsFor: 0 }, { module: 'notch', type: 11, standsFor: 2 }]))!
    const table = block(plan, DT2_BASE_SHARC.filterTable)
    const word = (k: number) => new DataView(table.buffer, table.byteOffset + 4 * (128 + k), 4).getUint32(0, true)
    expect(word(9)).toBe(7)  // slot 0
    expect(word(11)).toBe(2) // no routine: its stand-in, Equalizer
    expect(slot(plan, DT2_BASE_SHARC.filterSlots, 0)).toEqual(jump(0xbe8000))
    expect(plan.sites).toHaveLength(2)
    // A filter-only set: the filter parts and the module's code, none of the machine parts.
    expect(plan.allocations.map(item => item.address).sort()).toEqual(
      [DT2_BASE_SHARC.filterTable, DT2_BASE_SHARC.filterSlots, DT2_BASE_SHARC.filterDispatcher, 0x200d0000].sort())
    const dispatcher = block(plan, DT2_BASE_SHARC.filterDispatcher)
    expect(DT2_BASE_SHARC.filterDispatcher + dispatcher.length).toBeLessThanOrEqual(DT2_BASE_SHARC.filterEnd)
    await buildDt2RenderSection(stock, plan)
    await expect(planDt2MachineParts(stock, [], [vowel], [], [{ module: 'other', type: 9, standsFor: 0 }])).rejects.toThrow('does not register in core_filters')
  })

  it('refuses a set whose stock section is not the pinned one', async () => {
    const changed = sharc().slice()
    changed[changed.length - 1] ^= 1
    await expect(planDt2MachineParts(changed, [{ module: 'synth', type: 8, standsFor: 2 }], [])).rejects.toThrow('Unsupported Digitakt II SHARC image')
  })
})
