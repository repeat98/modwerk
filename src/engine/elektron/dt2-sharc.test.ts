import { describe, expect, it } from 'vitest'
import {
  combineDt2Plans, DT2_INSERT_MAGIC, DT2_INSERT_SIMD_BITS, dt2InsertDispatcher, dt2TestInsert, planDt2FrameReceive,
  planDt2Inserts, planDt2MachinePlayers, planDt2MachineSelectors,
} from './dt2-sharc'
import { assembleSharc, sharcProgramCounter } from './sharc-asm'

// No Elektron firmware here: the stock-dependent checks are proved locally against the owner's OS file, and these
// tests cover what does not need it.
const allocation = (address: number) => ({ address, bytes: new Uint8Array(8) })
const site = (address: number) => ({ address, guard: '0'.repeat(64), instruction: new Uint8Array(6) })

describe('Digitakt II SHARC plans', () => {
  it('combines a render plan with base sites and keeps every allocation', () => {
    const render = { renderInstruction: Uint8Array.of(1, 2, 3, 4, 5, 6), allocations: [allocation(0x200a0000)] }
    const machines = { sites: [site(0x28384e62)], allocations: [allocation(0x200c0100)] }
    expect(combineDt2Plans(render, null, machines)).toEqual({
      renderInstruction: render.renderInstruction,
      receiveInstruction: undefined,
      sites: machines.sites,
      allocations: [...render.allocations, ...machines.allocations],
    })
    expect(combineDt2Plans(null)).toBeNull()
  })

  it('refuses two plans that set the same fixed site', () => {
    const render = { renderInstruction: new Uint8Array(6), allocations: [allocation(0x200a0000)] }
    expect(() => combineDt2Plans(render, render)).toThrow('Two SHARC plans set the same site')
  })

  it('passes frame receivers on, and never sets the receive site for them', () => {
    const render = { renderInstruction: new Uint8Array(6), allocations: [allocation(0x200a0000)], frameReceivers: [0x200a0000] }
    const plan = combineDt2Plans(render, { allocations: [allocation(0x200c0100)] })!
    expect(plan.frameReceivers).toEqual([0x200a0000])
    expect(plan.receiveInstruction).toBeUndefined()
  })

  it('refuses a SHARC section that is not the pinned stock image before reading it', async () => {
    const stock = new Uint8Array(64)
    await expect(planDt2MachineSelectors(stock, 0x200c0100, [0, 0, 0, 0])).rejects.toThrow('Unsupported Digitakt II SHARC image')
    await expect(planDt2MachinePlayers(stock, 0x200c1000, 0x200c2000, 0x200c0f00, [{ type: 7, entry: 0xbe0858 }], 0x200c2cf4))
      .rejects.toThrow('Unsupported Digitakt II SHARC image')
    await expect(planDt2FrameReceive(stock, 0x200c2800, 0x200c2c00, 0x200c0f80, [])).rejects.toThrow('Unsupported Digitakt II SHARC image')
    await expect(planDt2Inserts(stock, 0x200c4400, 0x200c3c00, [])).rejects.toThrow('Unsupported Digitakt II SHARC image')
  })
})

// One statement's encoding as it sits in code: a 48-bit instruction is 6 bytes, a register move 4 (CCALL: its call).
const encoding = (statement: string) => {
  const bytes = assembleSharc(`.code 0x200d0000\n${statement}`).blocks[0].bytes
  return bytes.length === 4 ? bytes : bytes.subarray(0, 6)
}
const offsets = (code: Uint8Array, statement: string) => {
  const needle = encoding(statement), found: number[] = []
  for (let at = 0; at + needle.length <= code.length; at += 2) {
    if (needle.every((byte, k) => code[at + k] === byte)) found.push(at)
  }
  return found
}
const only = (code: Uint8Array, statement: string) => {
  const found = offsets(code, statement)
  expect(found, statement).toHaveLength(1)
  return found[0]
}

describe('Digitakt II insert dispatcher', () => {
  const CODE = 0x200c4400, DATA = 0x200c3c00, DISPLACED = Uint8Array.of(1, 2, 3, 4, 5, 6)
  const ASM = 0xbe1d00, C = 0xbe2000, C2 = 0xbe2100, STATE = 0x200c6000
  const effects = [ASM, { c: C, state: STATE, stateBytes: 16 }, { c: C2 }]
  // The pinned save list, in save order: the doc comment at INSERT_REGISTERS says why each is there.
  const KEPT = ['MODE1', 'ASTATX', 'ASTATY', 'STKYX', 'STKYY', 'R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R12',
    ...Array.from({ length: 16 }, (_, n) => `S${n}`), 'I0', 'I1', 'I2', 'I4', 'I12', 'M4', 'M5', 'M12', 'L0', 'L1', 'L2']
  const plan = dt2InsertDispatcher(DISPLACED, CODE, DATA, effects)
  const code = plan.allocations[0].bytes
  const save = DATA / 4 + 2

  it('refuses effects outside L2 program memory, more than fifteen, or a state beyond 32 bits', () => {
    const refused = (list: Parameters<typeof dt2InsertDispatcher>[3]) =>
      expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, list)).toThrow('Invalid SHARC insert entry')
    refused([0xb7ffff])
    refused([0xc00000])
    refused([ASM + 0.5])
    refused([{ c: 0xc00000 }])
    refused([{ c: C, state: -4 }])
    refused([{ c: C, state: 0xfffffff0, stateBytes: 16 }])
    refused(Array.from({ length: 16 }, () => ASM))
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, Array.from({ length: 15 }, () => ASM))).not.toThrow()
    expect(() => dt2InsertDispatcher(DISPLACED.subarray(0, 4), CODE, DATA, effects)).toThrow('Invalid SHARC displaced instruction')
  })

  it('places the dispatcher and its save area at the given addresses, inside free L2', () => {
    expect(plan.allocations.map(({ address }) => address)).toEqual([CODE, DATA])
    expect(plan.allocations[1].bytes).toHaveLength(4 * (2 + KEPT.length))
    expect(Array.from(plan.renderInstruction!)).toEqual(Array.from(encoding(`JUMP ${sharcProgramCounter(CODE)}`)))
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, CODE + 0x40, effects)).toThrow('Invalid SHARC render allocation')
    expect(() => dt2InsertDispatcher(DISPLACED, 0x20000000, DATA, effects)).toThrow('Invalid SHARC render allocation')
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, 0x200fa000, effects)).toThrow('Invalid SHARC render allocation')
  })

  it('replays the displaced instruction, then resumes stock after it', () => {
    const resume = only(code, 'JUMP 0x1c18a9')
    expect(Array.from(code.subarray(resume - 6, resume))).toEqual(Array.from(DISPLACED))
  })

  it('gives a frame receiver inside its code that keeps the tail\'s two insert words, or zeros without the magic', () => {
    const [receiver] = plan.frameReceivers!
    expect(receiver).toBeGreaterThanOrEqual(CODE)
    expect(receiver + 6).toBeLessThanOrEqual(CODE + code.length)
    expect(only(code, 'R0 = I3')).toBe(receiver - CODE)
    only(code, `R1 = ${DT2_INSERT_MAGIC}`)
    expect(offsets(code, `DM(${DATA / 4}) = R0`)).toHaveLength(2)
    expect(offsets(code, `DM(${DATA / 4 + 1}) = R0`)).toHaveLength(2)
  })

  it('calls assembly effects and C effects on every track, a C effect with its track\'s state', () => {
    expect(offsets(code, `CALL ${ASM}`)).toHaveLength(16)
    expect(offsets(code, `CCALL ${C}`)).toHaveLength(16)
    expect(offsets(code, `CCALL ${C2}`)).toHaveLength(16)
    for (let t = 0; t < 16; t++) only(code, `R8 = ${STATE + 16 * t}`)
    expect(offsets(code, 'R8 = 0')).toHaveLength(16)
    expect(offsets(code, 'R4 = I0')).toHaveLength(32)
    expect(offsets(code, 'R2 = I6')).toHaveLength(32)
    expect(offsets(code, 'M4 = 1')).toHaveLength(16)
  })

  it('saves MODE1 first, clears its SIMD bits, keeps every register it lists and restores them in reverse', () => {
    const stores = KEPT.map((name, k) => only(code, `DM(${save + k}) = ${name}`))
    const loads = KEPT.map((name, k) => only(code, `${name} = DM(${save + k})`))
    expect(stores[0]).toBe(0)
    expect(only(code, `BIT CLR MODE1 ${DT2_INSERT_SIMD_BITS}`)).toBe(6)
    expect(stores.every((at, k) => k === 0 || at > stores[k - 1])).toBe(true)
    expect(loads.every((at, k) => k === 0 || at < loads[k - 1])).toBe(true)
    const calls = [...offsets(code, `CALL ${ASM}`), ...offsets(code, `CCALL ${C}`), ...offsets(code, `CCALL ${C2}`)]
    expect(Math.max(...stores)).toBeLessThan(Math.min(...calls))
    expect(Math.min(...loads)).toBeGreaterThan(Math.max(...calls))
    expect(loads[0]).toBeLessThan(only(code, 'JUMP 0x1c18a9'))
  })

  it('makes the test insert at the given address: halve the bus through I0 and M4, then return', () => {
    const { allocation, entry } = dt2TestInsert(0x200c3a00)
    expect(allocation.address).toBe(0x200c3a00)
    expect(entry).toBe(sharcProgramCounter(0x200c3a00))
    const insert = allocation.bytes
    expect(only(insert, 'R0 = I0')).toBe(0)
    only(insert, 'F12 = 0.5')
    only(insert, 'F3 = F3 * F12')
    only(insert, 'DM(I2, M4) = R3')
    const rts = only(insert, 'RTS')
    expect(insert.subarray(rts + 6).every(byte => byte === 0)).toBe(true)
    expect(() => dt2TestInsert(0x1000)).toThrow(/L2 loader byte address/)
  })
})
