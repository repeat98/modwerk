import { describe, expect, it } from 'vitest'
import {
  combineDt2Plans, DT2_INSERT_CLOCK_SLOT, DT2_INSERT_ECHO, DT2_INSERT_ECHO_MAGIC, DT2_INSERT_INIT_DUE, DT2_INSERT_MAILBOX,
  DT2_INSERT_MAILBOX_TIMED, DT2_INSERT_MODE1_CLEAR, DT2_INSERT_MODE1_SET, DT2_INSERT_PAIRS_TIMED, DT2_INSERT_PARAMS_AT,
  DT2_INSERT_STEP_SLOT, DT2_MACHINE_WIRE, DT2_MACHINE_WIRE_MAGIC, DT2_SEND_CHANNEL, DT2_SEND_NUMBER_SLOT,
  DT2_INSERT_STACK_BYTES, DT2_L1_FREE, type Dt2InsertEffect, type Dt2InsertOptions, dt2InsertDispatcher, dt2TestInsert,
  planDt2FrameReceive, planDt2Inserts, planDt2MachinePlayers, planDt2MachineSelectors,
} from './dt2-sharc'
import { FX_CACHE_ADDRESS, FX_CACHE_PC, fxCacheBlock } from './dt2-fx-receiver'
import { machineReady, machineSlots } from './dt2-machine-slots'
import { FX_LAYOUT5_TAGS, FX_TANK, FX_START, FX_BYTES, FX_TAGS, FX_WIDE, FX_VOICES, fxSlot } from './dt2-fx-slots'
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

// A small interpreter for the instruction forms sharc-asm.ts emits (the dispatcher uses no others), so the tests below
// run the dispatcher rather than read its bytes. Universal register numbers as sharc-asm.ts; byte addresses in I
// registers, modifiers in words; normal-word addresses in direct accesses. ASTAT keeps AZ (bit 0) and AN (bit 2).
const U = {
  R: (n: number) => n, I: (n: number) => 0x10 + n, M: (n: number) => 0x20 + n, L: (n: number) => 0x30 + n,
  B: (n: number) => 0x40 + n, S: (n: number) => 0x50 + n,
  MODE1: 0x72, ASTATX: 0x76, ASTATY: 0x77, STKYX: 0x78, STKYY: 0x79,
}
const SYSTEM = [0x60, 0x61, 0x72, -1, 0x74, -1, 0x76, 0x77, 0x78, 0x79] // a bit operation's field to its register
const AZ = 1, AN = 4, PEYEN = 0x200000, CBUFEN = 0x1000000
const RESUME = 0x1c18a9, STOP = -1
// The site's state in the coupled emulator (10 December 2026): MODE1, the C constants, stock's circular stack.
const STOCK_MODE1 = 0x39011cf8, STOCK_I6 = 0x2cb3c0, STOCK_I7 = 0x2cb3b8, STOCK_STACK = 0x2ca5a0, STOCK_L7 = 994

type Call = { pc: number; reg: Map<number, number>; mem: Map<number, number> }
type Effect = { kind: 'asm' | 'c'; clobber?: readonly number[]; act?: (machine: Machine) => void }

class Machine {
  // Cache operations are observable instructions. This interpreter does not model cache timing.
  cacheOps: number[] = []
  reg = new Map<number, number>()
  mem = new Map<number, number>()
  calls: Call[] = []
  steps = 0
  private pcs: number[] = []
  private code: { pc: number; bytes: Uint8Array }[] = []
  private effects: Map<number, Effect>

  constructor(allocations: readonly { address: number; bytes: Uint8Array }[], code: readonly number[], effects = new Map<number, Effect>()) {
    this.effects = effects
    for (const { address, bytes } of allocations) {
      if (address === FX_CACHE_ADDRESS) this.code.push({ pc: FX_CACHE_PC, bytes })
      else if (code.includes(address)) this.code.push({ pc: sharcProgramCounter(address), bytes })
      else for (let k = 0; k < bytes.length; k += 4) this.mem.set(address + k, new DataView(bytes.buffer, bytes.byteOffset).getUint32(k, true))
    }
    for (let n = 0; n < 0x80; n++) this.reg.set(n, (0x5a000000 + n * 0x1001) >>> 0) // recognisable junk
    for (let n = 0; n < 16; n++) this.reg.set(U.L(n), 0)
    this.reg.set(U.MODE1, STOCK_MODE1)
    for (const [n, value] of [[5, 0], [6, 1], [7, -1], [13, 0], [14, 1], [15, -1]]) this.reg.set(U.M(n), value >>> 0)
    this.reg.set(U.I(6), STOCK_I6).set(U.I(7), STOCK_I7).set(U.B(6), STOCK_STACK).set(U.B(7), STOCK_STACK)
    this.reg.set(U.L(6), STOCK_L7).set(U.L(7), STOCK_L7)
  }

  r = (u: number) => this.reg.get(u)!
  word = (address: number) => this.mem.get(address) ?? 0

  /** Run from `pc` until the dispatcher resumes stock, or an RTS with nothing to return to (a frame receiver's). */
  run(pc: number): this {
    for (let guard = 0; pc !== RESUME; guard++) {
      if (guard > 100000) throw new Error('runaway')
      const effect = this.effects.get(pc)
      if (effect) { pc = this.enter(pc, effect); continue }
      const block = this.code.find(c => pc >= c.pc && (pc - c.pc) * 2 < c.bytes.length)
      if (!block) throw new Error('no code at ' + pc.toString(16))
      const at = (pc - block.pc) * 2, parcel = (k: number) => block.bytes[at + 2 * k] | block.bytes[at + 2 * k + 1] << 8
      this.steps++
      if (parcel(0) >> 12 === 7) { this.move((parcel(0) << 16 | parcel(1)) >>> 0); pc += 2; continue }
      if (parcel(0) === 0x083f && parcel(1) === 0x343f) { // JUMP (M14, I12) (DB); its delay slots: NOP, RFRAME
        if (parcel(2) || parcel(3) || parcel(4) || parcel(5) !== 0x1901) throw new Error('unknown return')
        const frame = this.r(U.I(6))
        this.reg.set(U.I(7), frame).set(U.I(6), this.word(frame))
        this.steps += 2
        pc = (this.r(U.I(12)) + (this.r(U.M(14)) | 0)) >>> 0
        continue
      }
      const next = this.execute(parcel(0), (parcel(1) << 16 | parcel(2)) >>> 0, pc + 3, block)
      if (next === STOP) return this
      pc = next ?? pc + 3
    }
    return this
  }

  private enter(pc: number, effect: Effect): number {
    this.calls.push({ pc, reg: new Map(this.reg), mem: new Map(this.mem) })
    effect.act?.(this)
    for (const u of effect.clobber ?? []) this.reg.set(u, 0xdead0000 + u)
    if (effect.kind === 'asm') return this.pcs.pop()!
    const frame = this.r(U.I(6)), back = this.word(frame - 4) + 1 // the epilogue: JUMP (M14, I12) with I12 = DM(M7, I6); RFRAME
    this.reg.set(U.I(7), frame).set(U.I(6), this.word(frame))
    return back
  }

  private address(i: number, m: number, post: boolean): number {
    const index = this.r(U.I(i)), moved = (index + 4 * (this.r(U.M(m)) | 0)) >>> 0
    if (!post) return moved
    const length = 4 * this.r(U.L(i)), base = this.r(U.B(i))
    let next = moved
    if (length && this.r(U.MODE1) & CBUFEN) next = next < base ? next + length : next >= base + length ? next - length : next
    this.reg.set(U.I(i), next >>> 0)
    return index
  }

  private condition(code: number): boolean {
    const astat = this.r(U.ASTATX), z = !!(astat & AZ), n = !!(astat & AN)
    const base = [z, n && !z, n || z][code & 0xf]
    if (code === 0x1f) return true
    if ((code & 0xf) > 2) throw new Error('condition ' + code)
    return code & 0x10 ? !base : base
  }

  private flags(value: number, negative = (value | 0) < 0) {
    this.reg.set(U.ASTATX, (this.r(U.ASTATX) & ~(AZ | AN)) | (value === 0 ? AZ : 0) | (negative ? AN : 0))
  }

  private compute(c: number): void {
    const unit = c >> 20 & 3, op = c >> 12 & 0xff, n = c >> 8 & 0xf, x = this.r(c >> 4 & 0xf), y = this.r(c & 0xf)
    const set = (value: number) => { this.reg.set(n, value >>> 0); return value >>> 0 }
    if (unit === 1 && op === 0x70) { set(Math.imul(x, y)); return }
    if (unit === 2 && op === 0x00) { const by = y | 0; set(by >= 32 || by <= -32 ? 0 : by >= 0 ? x << by : x >>> -by); return }
    if (unit !== 0) throw new Error('compute ' + c.toString(16))
    const alu: Record<number, () => number> = {
      0x01: () => set(x + y), 0x02: () => set(x - y), 0x21: () => set(x), 0x22: () => set(-x), 0x29: () => set(x + 1),
      0x2a: () => set(x - 1), 0x40: () => set(x & y), 0x41: () => set(x | y), 0x42: () => set(x ^ y),
    }
    if (op === 0x0a) { this.flags(x === y ? 0 : 1, (x | 0) < (y | 0)); return }
    if (!alu[op]) throw new Error('alu ' + op.toString(16))
    this.flags(alu[op]())
  }

  private move(w: number): void {
    const s = ((w >>> 22 & 0x1f) << 2) | ((w >>> 16 & 1) << 1) | (w >>> 15 & 1), d = w >>> 7 & 0x7f
    if (this.condition(w >>> 17 & 0x1f)) this.reg.set(d, this.r(s))
  }

  /** Execute one 48-bit instruction; returns the next pc, or null to fall through (or, after an RTS to nothing, stop). */
  private execute(hi: number, lo: number, after: number, block: { pc: number; bytes: Uint8Array }): number | null {
    const cond = hi >> 1 & 0x1f
    if (this.r(U.MODE1) & PEYEN) throw new Error('an instruction in SIMD mode')
    if (hi >> 13 === 0b010) { // type 3a
      if (!this.condition(cond)) return null
      const ureg = lo >>> 23 & 0xff, write = lo >>> 31, address = this.address(hi >> 9 & 7, hi >> 6 & 7, !!(hi >> 12 & 1))
      const value = write ? this.r(ureg) : this.word(address)
      if (lo & 0x7fffff) this.compute(lo & 0x7fffff)
      if (write) this.mem.set(address, value); else this.reg.set(ureg, value)
      return null
    }
    if (hi >> 12 === 9) { this.mem.set(this.address(hi >> 9 & 7, hi >> 6 & 7, true), lo); return null } // type 16a
    if ((hi >> 8 === 0x10 || hi >> 8 === 0x11) && lo === 0x3e000) {
      if (block.pc !== FX_CACHE_PC) throw new Error('cache access outside L1')
      const at = (after - block.pc) * 2
      if (at + 72 > block.bytes.length || block.bytes.subarray(at, at + 72).some(Boolean)) throw new Error('cache MMR wait')
      this.cacheOps.push(hi >> 8 === 0x10 ? -1 : this.r(hi & 0xff))
    }
    switch (hi >> 8) {
      case 0x00:
        if (hi === 0x40 && !lo && block.pc === FX_CACHE_PC) { this.cacheOps.push(0); return null }
        if (hi || lo) throw new Error('unknown')
        return null
      case 0x01: if (this.condition(cond)) this.compute(lo & 0x7fffff); return null
      case 0x06: {
        if (!this.condition(cond)) return null
        if (hi & 0x80) this.pcs.push(after)
        return lo & 0xffffff
      }
      case 0x0a: {
        if (!this.condition(cond)) return null
        return this.pcs.pop() ?? STOP
      }
      case 0x0f: this.reg.set(hi & 0xff, lo); return null
      case 0x10: this.reg.set(hi & 0xff, this.word(4 * lo)); return null
      case 0x11: this.mem.set(4 * lo, this.r(hi & 0xff)); return null
      case 0x14: {
        const sreg = SYSTEM[hi & 0xf], op = hi >> 5 & 7, value = this.r(sreg)
        this.reg.set(sreg, (op === 0 ? value | lo : op === 1 ? value & ~lo : value ^ lo) >>> 0)
        return null
      }
      case 0x18: { // CJUMP (DB): R2 = I6, I6 = I7, then the two delay slots, then the jump
        this.reg.set(U.R(2), this.r(U.I(6))).set(U.I(6), this.r(U.I(7)))
        for (const k of [0, 1]) {
          const at = (after + 3 * k - block.pc) * 2, parcel = (j: number) => block.bytes[at + 2 * j] | block.bytes[at + 2 * j + 1] << 8
          this.steps++
          this.execute(parcel(0), (parcel(1) << 16 | parcel(2)) >>> 0, after + 3 * k + 3, block)
        }
        return lo & 0xffffff
      }
    }
    throw new Error('unknown instruction ' + hi.toString(16))
  }
}

describe('Digitakt II insert dispatcher', () => {
  const CODE = 0x200c4400, DATA = 0x200c3400, DISPLACED = Uint8Array.of(1, 2, 3, 4, 5, 6)
  const ASM = 0xbe1d00, C = 0xbe2000, C2 = 0xbe2100, C_INIT = 0xbe1e00, STATE = 0x200c6000, PARAMS = 0x200c7000
  const STACK = 0x200c8000
  const effects: Dt2InsertEffect[] = [ASM, { c: C, init: C_INIT, state: STATE, stateBytes: 16, params: PARAMS, paramBytes: 24 }, { c: C2 }]
  const plan = dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: STACK } })
  const code = plan.allocations[0].bytes
  // Every register a C effect may change under Selache's convention, and an assembly effect under the dispatcher's.
  const C_SCRATCH = [0, 1, 3, 4, 5, 6, 7, ...Array.from({ length: 16 }, (_, n) => U.S(n)), U.I(4), U.I(12), U.M(12),
    U.ASTATX, U.ASTATY, U.STKYX, U.STKYY]
  const ASM_SCRATCH = [0, 1, 3, 12, U.I(1), U.I(2), U.M(5), U.ASTATX, U.STKYX]
  const machine = (insertWords: readonly [number, number], list: readonly (Dt2InsertEffect | null)[] = effects, options: Dt2InsertOptions = { stack: { address: STACK } },
    act?: (pc: number) => Effect['act']) => {
    const p = dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, list, options)
    const stubs = new Map<number, Effect>()
    for (const effect of list) {
      if (typeof effect === 'number') stubs.set(effect, { kind: 'asm', clobber: ASM_SCRATCH, act: act?.(effect) })
      else if (effect) for (const pc of [effect.c, effect.init]) if (pc !== undefined) stubs.set(pc, { kind: 'c', clobber: C_SCRATCH, act: act?.(pc) })
    }
    const m = new Machine(p.allocations, [CODE], stubs)
    m.mem.set(DATA, insertWords[0]).set(DATA + 4, insertWords[1])
    return { m, entry: p.renderInstruction!, plan: p }
  }
  const block = (m: Machine) => { m.calls = []; m.steps = 0; return m.run(sharcProgramCounter(CODE)) }
  const nibbles = (numbers: Record<number, number>) => {
    const words: [number, number] = [0, 0]
    for (const [track, n] of Object.entries(numbers)) words[Number(track) >> 3] = (words[Number(track) >> 3] | n << 4 * (Number(track) % 8)) >>> 0
    return words
  }
  const regsOf = (m: Machine) => new Map(m.reg)
  const ROW = (track: number, slot = 0) => DATA + 4 * (DT2_INSERT_PARAMS_AT + 16 * track + slot)

  it('refuses effects outside L2 program memory, more than fifteen, tables beyond 32 bits or a bad stack', () => {
    const refused = (list: Parameters<typeof dt2InsertDispatcher>[3]) =>
      expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, list)).toThrow('Invalid SHARC insert entry')
    refused([0xb7ffff])
    refused([0xc00000])
    refused([ASM + 0.5])
    refused([{ c: 0xc00000 }])
    refused([{ c: C, init: 0xb7ffff }])
    refused([{ c: C, state: -4 }])
    refused([{ c: C, state: 0xfffffff0, stateBytes: 16 }])
    refused([{ c: C, params: 0xfffffff0, paramBytes: 16 }])
    refused(Array.from({ length: 16 }, () => ASM))
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, Array.from({ length: 15 }, () => ASM))).not.toThrow()
    expect(() => dt2InsertDispatcher(DISPLACED.subarray(0, 4), CODE, DATA, effects)).toThrow('Invalid SHARC displaced instruction')
    for (const stack of [{ address: STACK + 4 }, { address: STACK, bytes: 2044 }, { address: STACK, bytes: 56 }]) {
      expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack })).toThrow('Invalid SHARC insert stack')
    }
  })

  it('passes a number with no code (a gap in the list) unchanged: its tracks call nothing, the others run', () => {
    const list = [null, { c: C2 }, null]
    const { m } = machine(nibbles({ 0: 1, 1: 2, 2: 3, 3: 2 }), list)
    const before = regsOf(m)
    block(m)
    expect(m.calls.map(({ pc, reg }) => [pc, reg.get(U.R(4))])).toEqual([[C2, 0x252df8 + 0x100], [C2, 0x252df8 + 0x300]])
    expect(m.reg).toEqual(before)
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, list, { sends: true })).not.toThrow()
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, [null, null, ...effects])).not.toThrow()
  })

  it('keeps a stack in the free tail of L1 block 1 without an allocation, and refuses one that leaves it', () => {
    const top = DT2_L1_FREE[1] - 4096
    const p = dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: top, bytes: 4096 } })
    expect(p.allocations.map(({ address }) => address)).toEqual([CODE, DATA])
    const { m } = machine(nibbles({ 0: 2 }), effects, { stack: { address: top, bytes: 4096 } })
    block(m)
    expect(m.calls.map(({ reg }) => [reg.get(U.I(6)), reg.get(U.L(7))])).toEqual([[DT2_L1_FREE[1] - 8, 0], [DT2_L1_FREE[1] - 8, 0]])
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: DT2_L1_FREE[1] - 2048, bytes: 4096 } }))
      .toThrow('Invalid SHARC insert stack')
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: DT2_L1_FREE[0] - 8, bytes: 64 } }))
      .toThrow('Invalid SHARC insert stack')
  })

  it('places the dispatcher, its data and the stack at the given addresses, inside free L2', () => {
    expect(plan.allocations.map(({ address, bytes }) => [address, bytes.length])).toEqual([[CODE, code.length], [DATA, 4 * (DT2_INSERT_PARAMS_AT + 512 + 48)], [STACK, DT2_INSERT_STACK_BYTES]])
    const without = dt2InsertDispatcher(DISPLACED, CODE, DATA, effects)
    expect(without.allocations.map(({ address, bytes }) => [address, bytes.length])).toEqual([[CODE, without.allocations[0].bytes.length], [DATA, 4 * (DT2_INSERT_PARAMS_AT + 512 + 44)]])
    expect(dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: STACK, bytes: 576 } }).allocations[2].bytes).toHaveLength(576)
    expect(Array.from(plan.renderInstruction!)).toEqual(Array.from(encoding(`JUMP ${sharcProgramCounter(CODE)}`)))
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, CODE + 0x40, effects)).toThrow('Invalid SHARC render allocation')
    expect(() => dt2InsertDispatcher(DISPLACED, 0x20000000, DATA, effects)).toThrow('Invalid SHARC render allocation')
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, 0x200fa000, effects)).toThrow('Invalid SHARC render allocation')
    expect(() => dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: 0x200f9c00 } })).toThrow('Invalid SHARC render allocation')
  })

  it('replays the displaced instruction, then resumes stock after it', () => {
    const resume = only(code, 'JUMP 0x1c18a9')
    expect(Array.from(code.subarray(resume - 6, resume))).toEqual(Array.from(DISPLACED))
  })

  it('walks the tracks in one loop: each effect is called from one place, whatever the number of tracks', () => {
    expect(offsets(code, `CALL ${ASM}`)).toHaveLength(1)
    expect(offsets(code, `CCALL ${C}`)).toHaveLength(1)
    expect(offsets(code, `CCALL ${C2}`)).toHaveLength(1)
    expect(offsets(code, `CCALL ${C_INIT}`)).toHaveLength(1)
    expect(code.length).toBeLessThan(3072) // the receiver's included
  })

  describe('its frame receiver', () => {
    const FRAME = 0x264000, TAIL = FRAME + 0x804, REPLIES = [0x266220, 0x267220]
    const block18 = (t: number, w: number) => FRAME + 4 * (55 + 24 * t + w)
    type Mail = { seq?: number; numbers?: Record<number, number>; cleared?: number; pairs?: [number, number, number][]; n?: number }
    const mailbox = ({ seq = 1, numbers = {}, cleared = 0, pairs = [], n = pairs.length }: Mail) => {
      const w = new Array<number>(16).fill(0)
      w[1] = (seq << 24 | n << 16 | cleared) >>> 0;
      [w[2], w[3]] = nibbles(numbers)
      pairs.forEach(([channel, index, value], k) => { w[4 + 2 * k] = channel << 8 | index; w[5 + 2 * k] = value })
      let sum = 0
      for (let k = 1; k < 16; k++) sum = (sum + w[k]) >>> 0
      w[0] = (DT2_INSERT_MAILBOX << 16 | ((sum >>> 16) + (sum & 0xffff)) & 0xffff) >>> 0
      return w
    }
    // A track's six main values (knob order A, B, C, E, F, G) at halfwords 42, 45, 43, 44, 37 and 46 of its block;
    // the other halves of words 18 and 23 hold a pattern the receiver must keep.
    const putMain = (m: Machine, t: number, v: readonly number[]) => {
      m.mem.set(block18(t, 21), (v[0] | v[2] << 16) >>> 0).set(block18(t, 22), (v[3] | v[1] << 16) >>> 0)
        .set(block18(t, 23), (0xaaaa0000 | v[5]) >>> 0).set(block18(t, 18), (0xbbbb | v[4] << 16) >>> 0)
    }
    const main = (m: Machine, t: number) => {
      const w = (k: number) => m.word(block18(t, k))
      return [w(21) & 0xffff, w(22) >>> 16, w(21) >>> 16, w(22) & 0xffff, w(18) >>> 16, w(23) & 0xffff]
    }
    const row = (m: Machine, t: number, from = 0, to = 6) => Array.from({ length: to - from }, (_, k) => m.word(ROW(t, from + k)))
    const echo = (m: Machine, record: number) => [0, 1, 2, 3].map(k => m.word(REPLIES[record] + 4 * (DT2_INSERT_ECHO + k)))
    const setup = () => {
      const { m, plan: p } = machine([0, 0])
      const receiver = sharcProgramCounter(p.frameReceivers![0])
      const receive = (words: readonly number[], command = 3) => {
        m.mem.set(FRAME, (0x12340000 | command) >>> 0)
        words.forEach((word, k) => m.mem.set(TAIL + 4 * k, word))
        m.reg.set(U.I(3), FRAME)
        m.steps = 0
        return m.run(receiver)
      }
      return { m, receive }
    }
    const V = [0x1100, 0x2200, 0x3300, 0x4400, 0x5500, 0x7f80], W = [0x0100, 0x0200, 0x0300, 0x0400, 0x0500, 0x0600]

    it('sits inside the dispatcher\'s code', () => {
      const [receiver] = plan.frameReceivers!
      expect(receiver).toBeGreaterThanOrEqual(CODE)
      expect(receiver + 6).toBeLessThanOrEqual(CODE + code.length)
    })

    it('holds a good mailbox\'s numbers, writes its pairs into the table and echoes in both reply records', () => {
      const { m, receive } = setup()
      const before = regsOf(m)
      receive(mailbox({ seq: 5, numbers: { 2: 1, 9: 3 }, pairs: [[2, 6, 0x4000], [9, 11, 0x7f00], [15, 15, 0x80]] }))
      const numbers = nibbles({ 2: 1, 9: 3 })
      expect([m.word(DATA), m.word(DATA + 4)]).toEqual(numbers)
      expect([m.word(ROW(2, 6)), m.word(ROW(9, 11)), m.word(ROW(15, 15))]).toEqual([0x4000, 0x7f00, 0x80])
      for (const record of [0, 1]) expect(echo(m, record)).toEqual([DT2_INSERT_ECHO_MAGIC, ...numbers, 5])
      // planDt2FrameReceive's contract: a receiver may change R0, R1, I0-I2, M0, ASTATX and STKYX only.
      const free = new Set([U.R(0), U.R(1), U.I(0), U.I(1), U.I(2), U.M(0), U.ASTATX, U.STKYX])
      for (const [u, value] of before) if (!free.has(u) && u !== U.I(3)) expect([u, m.r(u)]).toEqual([u, value])
    })

    it('copies an insert track\'s six main values into its row, then clears them in the frame; Default tracks keep theirs', () => {
      const { m, receive } = setup()
      putMain(m, 0, V)
      putMain(m, 1, W)
      receive(mailbox({ numbers: { 0: 1 } }))
      expect(row(m, 0)).toEqual(V)
      expect(main(m, 0)).toEqual([0, 0, 0, 0, 0, 0])
      expect([m.word(block18(0, 23)) >>> 16, m.word(block18(0, 18)) & 0xffff]).toEqual([0xaaaa, 0xbbbb])
      expect(main(m, 1)).toEqual(W)
      expect(row(m, 1)).toEqual([0, 0, 0, 0, 0, 0])
    })

    it('keeps the values of a track the ColdFire cleared, takes the ones it sends as pairs, and clears the track', () => {
      const { m, receive } = setup()
      putMain(m, 4, V)
      receive(mailbox({ seq: 1, numbers: { 4: 2 } }))
      putMain(m, 4, [0, 0, 0, 0, 0, 0x0700]) // the ColdFire cleared five; the sixth must still go
      receive(mailbox({ seq: 2, numbers: { 4: 2 }, cleared: 1 << 4, pairs: [[4, 0, 0x1234]] }))
      expect(row(m, 4)).toEqual([0x1234, ...V.slice(1)])
      expect(main(m, 4)).toEqual([0, 0, 0, 0, 0, 0])
    })

    it('holds what it has on a bad, repeated or older mailbox, and still clears the tracks it holds', () => {
      const { m, receive } = setup()
      putMain(m, 1, V)
      receive(mailbox({ seq: 10, numbers: { 1: 3 } }))
      const broken = mailbox({ seq: 11 })
      broken[0] ^= 1
      for (const words of [broken, mailbox({ seq: 10 }), mailbox({ seq: 9 }), mailbox({ seq: 140 }), [0, ...mailbox({ seq: 11 }).slice(1)]]) {
        putMain(m, 1, W)
        receive(words)
        expect([m.word(DATA), m.word(DATA + 4)]).toEqual(nibbles({ 1: 3 }))
        expect(row(m, 1)).toEqual(V) // the frame's values may be the ColdFire's zeros: not taken
        expect(main(m, 1)).toEqual([0, 0, 0, 0, 0, 0])
      }
      expect(echo(m, 0)[3]).toBe((5 << 8 | 10) >>> 0)
      putMain(m, 1, W)
      receive(mailbox({ seq: 11 }))
      expect([m.word(DATA), m.word(DATA + 4)]).toEqual([0, 0])
      expect(main(m, 1)).toEqual(W)
      expect(echo(m, 1)[3]).toBe((5 << 8 | 11) >>> 0)
    })

    it('takes any seq the first time, and counts on across 255', () => {
      const { m, receive } = setup()
      receive(mailbox({ seq: 200, numbers: { 0: 1 } }))
      expect(m.word(DATA)).toBe(1)
      receive(mailbox({ seq: 3, numbers: { 0: 2 } }))
      expect(m.word(DATA)).toBe(2)
    })

    it('takes a pair for any channel 0-31 into its row, ignores one past a row or the channels, and takes six at most', () => {
      const { m, receive } = setup()
      const pairs: [number, number, number][] = [[16, 0, 1], [1, 16, 2], [31, 3, 3], [32, 4, 7], [3, 7, 5], [4, 8, 6]]
      receive(mailbox({ pairs, n: 7 }))
      expect([m.word(ROW(16, 0)), m.word(ROW(31, 3)), m.word(ROW(3, 7)), m.word(ROW(4, 8))]).toEqual([1, 3, 5, 6])
      const table = Array.from({ length: 512 }, (_, k) => m.word(DATA + 4 * (DT2_INSERT_PARAMS_AT + k)))
      expect(table.filter(Boolean)).toEqual([5, 6, 1, 3])
    })

    it('leaves frames other than render frames alone', () => {
      const { m, receive } = setup()
      putMain(m, 0, V)
      receive(mailbox({ numbers: { 0: 1 } }), 1)
      expect([m.word(DATA), main(m, 0), echo(m, 0)]).toEqual([0, V, [0, 0, 0, 0]])
      expect(m.steps).toBeLessThan(25)
    })

    it('costs about 150 instructions with every track on Default, then about fifty an insert track', () => {
      const { m, receive } = setup()
      receive(mailbox({ seq: 1 }))
      const none = m.steps
      receive(mailbox({ seq: 2, numbers: Object.fromEntries(Array.from({ length: 8 }, (_, t) => [t, 1])), pairs: [[0, 6, 1]] }))
      expect(none).toBeLessThan(160)
      expect(m.steps).toBeLessThan(900) // eight insert tracks, the kit's limit (the round 3 prototype: about 780)
    })
  })

  describe('its frame receiver with the timing record (insert part version 2)', () => {
    const FRAME = 0x264000, TAIL = FRAME + 0x804
    const TIMED: Dt2InsertOptions = { stack: { address: STACK }, timing: true }
    type Mail = { seq?: number; numbers?: Record<number, number>; pairs?: [number, number, number][]; n?: number; note?: number; clock?: number; magic?: number }
    const mailbox = ({ seq = 1, numbers = {}, pairs = [], n = pairs.length, note = 0, clock = 0, magic = DT2_INSERT_MAILBOX_TIMED }: Mail) => {
      const w = new Array<number>(16).fill(0)
      w[1] = (seq << 24 | n << 16) >>> 0;
      [w[2], w[3]] = nibbles(numbers)
      pairs.forEach(([channel, index, value], k) => { w[4 + 2 * k] = channel << 8 | index; w[5 + 2 * k] = value })
      w[14] = note >>> 0
      w[15] = clock >>> 0
      let sum = 0
      for (let k = 1; k < 16; k++) sum = (sum + w[k]) >>> 0
      w[0] = (magic << 16 | ((sum >>> 16) + (sum & 0xffff)) & 0xffff) >>> 0
      return w
    }
    // The machine wire after the mailbox: its magic, the 1X step, then each track's step (machine-frame.c).
    const wire = (oneX: number, steps: readonly number[]) => [DT2_MACHINE_WIRE_MAGIC, oneX, ...steps]
    const CLOCK = (tempo120: number, playing: number, plays: number) => (tempo120 | playing << 16 | plays << 17) >>> 0
    const setup = (options = TIMED) => {
      const { m, plan: p } = machine([0, 0], effects, options)
      const receiver = sharcProgramCounter(p.frameReceivers![0])
      const receive = (words: readonly number[], tail: readonly number[] | null = null) => {
        m.mem.set(FRAME, 0x12340003)
        words.forEach((word, k) => m.mem.set(TAIL + 4 * k, word))
        for (let k = 0; k < 18; k++) m.mem.set(TAIL + 4 * (DT2_MACHINE_WIRE + k), tail ? tail[k] ?? 0 : 0)
        m.reg.set(U.I(3), FRAME)
        m.steps = 0
        return m.run(receiver)
      }
      return { m, receive }
    }
    const slot = (m: Machine, row: number, s: number) => m.word(ROW(row, s))
    const STEPS = Array.from({ length: 16 }, (_, t) => [3000, 4000, 6000, 8000, 12000, 24000, 48000][t % 7])

    it('writes CLOCK into slot 12 and the step at each track\'s speed into slot 13 of rows 0-18, the sends the 1X step', () => {
      const { m, receive } = setup()
      const clock = CLOCK(14400, 1, 5)
      receive(mailbox({ clock }), wire(6000, STEPS))
      for (let row = 0; row < 16; row++) expect([row, slot(m, row, DT2_INSERT_CLOCK_SLOT), slot(m, row, DT2_INSERT_STEP_SLOT)]).toEqual([row, clock, STEPS[row]])
      for (let row = 16; row < 19; row++) expect([row, slot(m, row, DT2_INSERT_CLOCK_SLOT), slot(m, row, DT2_INSERT_STEP_SLOT)]).toEqual([row, clock, 6000])
      expect(slot(m, 19, DT2_INSERT_CLOCK_SLOT)).toBe(0)
      expect(slot(m, 19, DT2_INSERT_STEP_SLOT)).toBe(0)
    })

    it('steps a track\'s NOTE count once for each mailbox with its bit set, wrapping at 256; never a send\'s', () => {
      const { m, receive } = setup()
      const count = (row: number) => slot(m, row, DT2_INSERT_STEP_SLOT) >>> 24
      receive(mailbox({ seq: 1, note: 1 << 0 | 1 << 5 | 1 << 15, clock: CLOCK(14400, 1, 0) }), wire(6000, STEPS))
      expect(Array.from({ length: 19 }, (_, r) => count(r))).toEqual(Array.from({ length: 19 }, (_, r) => [0, 5, 15].includes(r) ? 1 : 0))
      for (let k = 0; k < 300; k++) receive(mailbox({ seq: (2 + k) & 0xff, note: 0xffff | 0xffff0000, clock: CLOCK(14400, 1, 0) }), wire(6000, STEPS))
      expect(count(0)).toBe((1 + 300) % 256)
      expect(count(1)).toBe(300 % 256)
      expect([count(16), count(17), count(18)]).toEqual([0, 0, 0])
      expect(slot(m, 1, DT2_INSERT_STEP_SLOT) & 0xffffff).toBe(STEPS[1]) // the count never spills into the step
    })

    it('writes STEP 0 (the count kept) when the frame carries no machine wire', () => {
      const { m, receive } = setup()
      receive(mailbox({ seq: 1, note: 1 << 2, clock: CLOCK(9000, 0, 1) }), wire(6000, STEPS))
      receive(mailbox({ seq: 2, note: 1 << 2, clock: CLOCK(9000, 0, 1) }), null)
      expect(slot(m, 2, DT2_INSERT_STEP_SLOT)).toBe((2 << 24) >>> 0)
      expect(slot(m, 17, DT2_INSERT_STEP_SLOT)).toBe(0)
      expect(slot(m, 2, DT2_INSERT_CLOCK_SLOT)).toBe(CLOCK(9000, 0, 1))
    })

    it('leaves the record as it was on a bad, repeated or older mailbox, and refuses the first mailbox\'s magic', () => {
      const { m, receive } = setup()
      receive(mailbox({ seq: 10, note: 1, clock: CLOCK(14400, 1, 3) }), wire(6000, STEPS))
      const before = Array.from({ length: 19 }, (_, r) => [slot(m, r, 12), slot(m, r, 13)])
      const broken = mailbox({ seq: 11, note: 1, clock: CLOCK(18000, 0, 4) })
      broken[15] ^= 1
      for (const words of [broken, mailbox({ seq: 10, note: 1, clock: CLOCK(18000, 0, 4) }), mailbox({ seq: 9, note: 1 }),
        mailbox({ seq: 11, note: 1, clock: CLOCK(18000, 0, 4), magic: DT2_INSERT_MAILBOX })]) {
        receive(words, wire(3000, STEPS.map(s => s / 2)))
        expect(Array.from({ length: 19 }, (_, r) => [slot(m, r, 12), slot(m, r, 13)])).toEqual(before)
      }
      // and a receiver without the record refuses the timed magic
      const old = setup({ stack: { address: STACK } })
      old.receive(mailbox({ seq: 1, numbers: { 0: 1 } }), wire(6000, STEPS))
      expect(old.m.word(DATA)).toBe(0)
    })

    it('takes five pairs at most, keeps slots 0-11 and a send\'s 14 and 15, and keeps every register it may not change', () => {
      const { m, receive } = setup()
      m.mem.set(ROW(16, 14), 0x5).set(ROW(16, DT2_SEND_NUMBER_SLOT), 0x200)
      const before = regsOf(m)
      const pairs: [number, number, number][] = [[0, 0, 1], [1, 6, 2], [2, 11, 3], [16, 3, 4], [18, 0, 5], [3, 1, 6]]
      receive(mailbox({ pairs, n: 6, note: 0xffff, clock: CLOCK(14400, 1, 1) }), wire(6000, STEPS))
      expect(DT2_INSERT_PAIRS_TIMED).toBe(5)
      expect([m.word(ROW(0, 0)), m.word(ROW(1, 6)), m.word(ROW(2, 11)), m.word(ROW(16, 3)), m.word(ROW(18, 0)), m.word(ROW(3, 1))]).toEqual([1, 2, 3, 4, 5, 0])
      expect([m.word(ROW(16, 14)), m.word(ROW(16, DT2_SEND_NUMBER_SLOT))]).toEqual([0x5, 0x200])
      const free = new Set([U.R(0), U.R(1), U.I(0), U.I(1), U.I(2), U.M(0), U.ASTATX, U.STKYX])
      for (const [u, value] of before) if (!free.has(u) && u !== U.I(3)) expect([u, m.r(u)]).toEqual([u, value])
    })

    it('costs under 300 instructions a frame more than the receiver without it, with no NOTE bit or all sixteen', () => {
      const timed = setup(), plain = setup({ stack: { address: STACK } })
      const insert = Object.fromEntries(Array.from({ length: 8 }, (_, t) => [t, 1]))
      timed.receive(mailbox({ seq: 1, numbers: insert, pairs: [[0, 6, 1]], clock: CLOCK(14400, 1, 0) }), wire(6000, STEPS))
      const none = timed.m.steps
      timed.receive(mailbox({ seq: 2, numbers: insert, pairs: [[0, 6, 1]], note: 0xffff, clock: CLOCK(14400, 1, 0) }), wire(6000, STEPS))
      const all = timed.m.steps
      const w = mailbox({ seq: 1, numbers: insert, pairs: [[0, 6, 1]] })
      w[0] = (DT2_INSERT_MAILBOX << 16 | (w[0] & 0xffff)) >>> 0
      plain.receive(w, wire(6000, STEPS))
      const before = plain.m.steps
      expect(before).toBeGreaterThan(300)
      expect(none - before).toBeLessThan(300)
      expect(all - before).toBeLessThan(300)
    })
  })

  it('costs a few instructions and changes nothing when no track has an insert, now or in the last block', () => {
    const { m } = machine([0, 0])
    const before = regsOf(m)
    block(m)
    expect(m.calls).toHaveLength(0)
    expect(m.steps).toBeLessThan(25)
    expect(m.reg).toEqual(before)
  })

  it('calls each track\'s effect with its bus, state and parameters, and keeps every register for stock', () => {
    const { m } = machine(nibbles({ 0: 2, 1: 1, 7: 3, 8: 2, 15: 1 }))
    const before = regsOf(m)
    block(m)
    const bus = (t: number) => 0x252df8 + 0x100 * t
    const seen = m.calls.map(({ pc, reg }) => pc === ASM ? ['asm', reg.get(U.I(0)), reg.get(U.M(4))]
      : [pc.toString(16), reg.get(U.R(4)), reg.get(U.R(8)), reg.get(U.R(12))])
    expect(seen).toEqual([
      ['be1e00', STATE, PARAMS, expect.anything()], ['be2000', bus(0), STATE, PARAMS], // the first block: init first
      ['asm', bus(1), 1],
      ['be2100', bus(7), 0, ROW(7)], // no params of its own: the receiver's table
      ['be1e00', STATE + 16 * 8, PARAMS + 24 * 8, expect.anything()], ['be2000', bus(8), STATE + 16 * 8, PARAMS + 24 * 8],
      ['asm', bus(15), 1],
    ])
    expect(m.reg).toEqual(before)
  })

  it('calls an effect\'s init when a track\'s number changes to it, so A, B, A starts A afresh', () => {
    const { m } = machine(nibbles({ 3: 2 }))
    const called = () => m.calls.map(({ pc }) => pc)
    const receive = (numbers: Record<number, number>) => { const [w0, w1] = nibbles(numbers); m.mem.set(DATA, w0).set(DATA + 4, w1) }
    block(m)
    expect(called()).toEqual([C_INIT, C])
    block(m)
    expect(called()).toEqual([C])
    receive({ 3: 3 })
    block(m)
    expect(called()).toEqual([C2])
    receive({ 3: 2 })
    block(m)
    expect(called()).toEqual([C_INIT, C])
    expect(m.word(DATA + 4 * (DT2_INSERT_PARAMS_AT - 16 + 3))).toBe(2) // the track's number, its init done
    receive({ 3: 2, 4: 2, 12: 9 })
    block(m)
    expect(called()).toEqual([C, C_INIT, C]) // track 4's init only; 9 is no effect's number
    receive({})
    block(m)
    expect(called()).toEqual([])
    expect(m.steps).toBeGreaterThan(25) // the last block had inserts: the numbers are cleared
    block(m)
    expect(m.steps).toBeLessThan(25) // and now the quiet path
    receive({ 3: 2 })
    block(m)
    expect(called()).toEqual([C_INIT, C])
    expect(DT2_INSERT_INIT_DUE).toBeGreaterThan(15)
  })

  it('runs C effects on the base\'s stack: I6/I7 at its last double word, L6/L7 0, then stock\'s again', () => {
    const top = STACK + DT2_INSERT_STACK_BYTES - 8
    const { m } = machine(nibbles({ 0: 2, 5: 3 }))
    const before = regsOf(m)
    block(m)
    for (const { reg, mem } of m.calls) {
      // CJUMP made I6 the stack pointer at the call: the old frame pointer and the return address are pushed below it.
      expect([reg.get(U.I(6)), reg.get(U.I(7)), reg.get(U.L(6)), reg.get(U.L(7))]).toEqual([top, top - 8, 0, 0])
      expect(mem.get(top)).toBe(top)
    }
    expect(m.reg).toEqual(before)
    const stock = machine(nibbles({ 0: 2 }), effects, {})
    block(stock.m)
    expect(stock.m.calls.map(({ reg }) => [reg.get(U.I(6)), reg.get(U.L(7))])).toEqual([[STOCK_I7, STOCK_L7], [STOCK_I7, STOCK_L7]])
  })

  it('sets the MODE1 bits C code relies on while effects run, keeps the register bank selects, and restores MODE1', () => {
    // Stock's, and one with RND32 clear and TRUNCATE, ALUSAT and PEYEN set.
    for (const mode1 of [STOCK_MODE1, (STOCK_MODE1 & ~0x10000) | 0x8000 | 0x2000 | PEYEN]) {
      const { m } = machine(nibbles({ 0: 1, 1: 2 }))
      m.reg.set(U.MODE1, mode1 & ~PEYEN) // the interpreter refuses SIMD; the bit itself is cleared like the others
      block(m)
      for (const { reg } of m.calls) {
        const during = reg.get(U.MODE1)!
        expect(during & DT2_INSERT_MODE1_CLEAR).toBe(0)
        expect(during & DT2_INSERT_MODE1_SET).toBe(DT2_INSERT_MODE1_SET)
        expect(during & 0x4f8).toBe(STOCK_MODE1 & 0x4f8) // SRD1H, SRD1L, SRD2H, SRD2L, SRRFH, SRRFL as stock's
      }
      expect(m.r(U.MODE1)).toBe(mode1 & ~PEYEN)
    }
    expect(only(code, `BIT CLR MODE1 ${DT2_INSERT_MODE1_CLEAR}`)).toBe(6)
    expect(DT2_INSERT_MODE1_CLEAR & 0x10000).toBe(0)
  })

  it('gives a C effect M5 = 0 after an assembly effect changed it', () => {
    const { m } = machine(nibbles({ 0: 1, 1: 3 }), effects, { stack: { address: STACK } },
      pc => pc === ASM ? (mm => { mm.reg.set(U.M(5), 7) }) : undefined)
    block(m)
    expect(m.calls.map(({ pc, reg }) => [pc, reg.get(U.M(5))])).toEqual([[ASM, 0], [C2, 0]])
    expect(m.r(U.M(5))).toBe(0)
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

  describe('its send slots', () => {
    const STOCK_FX = [0xb82680, 0xb82150, 0xb80fe0], IN = 0x200ca000, OUT = 0x200cb000, IO = 0x200cc000
    const send = (k: number, number: number, act?: (pc: number) => Effect['act']) => {
      const p = dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, effects, { stack: { address: STACK }, sends: true }, ['g0', 'g1', 'g2'])
      const stubs = new Map<number, Effect>(STOCK_FX.map(pc => [pc, { kind: 'c', clobber: C_SCRATCH }]))
      for (const effect of effects) {
        if (typeof effect !== 'number') for (const pc of [effect.c, effect.init]) if (pc !== undefined) stubs.set(pc, { kind: 'c', clobber: C_SCRATCH, act: act?.(pc) })
      }
      const m = new Machine(p.allocations, [CODE], stubs)
      // stock's send driver: the record, its pointer pairs and buffers, then the call (CJUMP) with RESUME after it
      m.mem.set(IO + 4, IN).set(IO + 12, OUT).set(IN, IN + 0x100).set(IN + 4, IN + 0x200).set(OUT, OUT + 0x100).set(OUT + 4, OUT + 0x200)
      for (let i = 0; i < 32; i++) m.mem.set(IN + 0x100 + 4 * i, 100 + i).set(IN + 0x200 + 4 * i, 200 + i)
      m.mem.set(ROW(DT2_SEND_CHANNEL + k, DT2_SEND_NUMBER_SLOT), number << 8)
      m.reg.set(U.R(12), IO)
      const frame = STOCK_I7
      m.mem.set(frame, STOCK_I6).set(frame - 4, RESUME - 1)
      m.reg.set(U.I(6), frame).set(U.I(7), frame - 8)
      const target = (site: { instruction: Uint8Array }) => { const b = site.instruction; return (b[2] << 16 | b[3] << 24 | b[4] | b[5] << 8) >>> 0 }
      return { m, p, entry: target(p.sites![k]), frame }
    }
    const out = (m: Machine) => Array.from({ length: 64 }, (_, i) => m.word(OUT + (i < 32 ? 0x100 : 0x200) + 4 * (i % 32)))

    it('sends each of stock\'s three send calls to its own entry', () => {
      const { p } = send(0, 0)
      expect(p.sites!.map(site => [site.address, site.guard])).toEqual(
        [[0x28000000 + 2 * 0x1c1d3d, 'g0'], [0x28000000 + 2 * 0x1c1db4, 'g1'], [0x28000000 + 2 * 0x1c1e6d, 'g2']])
      expect(p.sites!.map(site => [site.instruction[0], site.instruction[1]])).toEqual([[0x04, 0x18], [0x04, 0x18], [0x04, 0x18]])
      expect(dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, effects, { sends: true }).sites).toBeUndefined()
    })

    it('goes on to stock\'s effect with number 0, every register as stock left it', () => {
      for (const k of [0, 1, 2]) {
        const { m, entry } = send(k, 0)
        const before = regsOf(m)
        m.run(entry)
        expect(m.calls.map(c => c.pc)).toEqual([STOCK_FX[k]])
        const changed = [...before].filter(([u, v]) => m.calls[0].reg.get(u) !== v).map(([u]) => u)
        expect(changed).toEqual([])            // R0 and the flags too: nothing of stock's changes on its way through
        expect(m.steps).toBeLessThan(16)
      }
    })

    it('runs the chosen effect on a copy of the input, writes the output and returns to stock with its registers', () => {
      const add = (mm: Machine) => { const bus = mm.r(U.R(4)); for (let i = 0; i < 64; i++) mm.mem.set(bus + 4 * i, mm.word(bus + 4 * i) + 1000) }
      const { m, entry, frame } = send(2, 2, pc => pc === C ? add : undefined)
      const before = regsOf(m)
      m.run(entry)
      expect(m.calls.map(c => c.pc)).toEqual([C_INIT, C])
      const run = m.calls[1].reg
      expect([run.get(U.R(8)), run.get(U.R(12))]).toEqual([STATE + 16 * (DT2_SEND_CHANNEL + 2), PARAMS + 24 * (DT2_SEND_CHANNEL + 2)])
      expect(m.calls[0].reg.get(U.R(4))).toBe(STATE + 16 * (DT2_SEND_CHANNEL + 2))
      expect(out(m)).toEqual([...Array.from({ length: 32 }, (_, i) => 1100 + i), ...Array.from({ length: 32 }, (_, i) => 1200 + i)])
      const changed = [...before].filter(([u, v]) => m.r(u) !== v).map(([u]) => u)
      expect(changed.sort()).toEqual([U.I(6), U.I(7), U.I(12)].sort())
      expect([m.r(U.I(6)), m.r(U.I(7))]).toEqual([STOCK_I6, frame])
      // the next block: no init
      m.calls = []
      m.reg.set(U.I(6), frame).set(U.I(7), frame - 8)
      m.run(entry)
      expect(m.calls.map(c => c.pc)).toEqual([C])
    })

    it('starts the effect fresh again after stock\'s turn', () => {
      const { m, entry, frame } = send(1, 2)
      m.run(entry)
      m.mem.set(ROW(DT2_SEND_CHANNEL + 1, DT2_SEND_NUMBER_SLOT), 0)
      m.calls = []; m.reg.set(U.I(6), frame).set(U.I(7), frame - 8); m.run(entry)
      expect(m.calls.map(c => c.pc)).toEqual([STOCK_FX[1]])
      m.mem.set(ROW(DT2_SEND_CHANNEL + 1, DT2_SEND_NUMBER_SLOT), 2 << 8)
      m.calls = []; m.reg.set(U.I(6), frame).set(U.I(7), frame - 8); m.run(entry)
      expect(m.calls.map(c => c.pc)).toEqual([C_INIT, C])
    })
  })
})

describe('independent Digitakt II FX packages', () => {
  it('keeps cache maintenance in the L1 gap with a type 26a barrier and rejects any other L1 block', () => {
    const cache = fxCacheBlock()
    expect(cache.address).toBe(0x28000000 + FX_CACHE_PC * 2)
    expect(cache.address + cache.bytes.length).toBeLessThanOrEqual(0x282eb000)
    expect([...cache.bytes.subarray(0, 6)]).toEqual([0x40, 0, 0, 0, 0, 0])
    expect(combineDt2Plans({ allocations: [cache] })?.allocations).toEqual([cache])
    expect(() => combineDt2Plans({ allocations: [allocation(cache.address)] })).toThrow()
    expect(() => combineDt2Plans({ allocations: [{ ...cache, address: cache.address - 64 }] })).toThrow()
  })

  it('keeps USB machine dispatch shut until the entire fixed slot is acknowledged', () => {
    const code = 0x20020000, data = 0x20024000, frame = 0x264000
    const entries = new Map<number, Effect>()
    const effects = FX_TAGS.map((_, i) => {
      const { c, init, state, capacity, sendOnly } = fxSlot(i)
      entries.set(c, { kind: 'c' }).set(init, { kind: 'c' })
      return { c, init, state, stateBytes: sendOnly || i === FX_WIDE ? 0 : capacity }
    })
    const plan = dt2InsertDispatcher(new Uint8Array(6), code, data, effects,
      { sends: true, timing: true, packages: true, usbMachines: true, stack: { address: 0x2eb000, bytes: 4096 } }, ['g0', 'g1', 'g2'])
    const m = new Machine(plan.allocations, [code], entries)
    m.mem.set(4 * 0x3e000, 0x414141)
    const receive = (token: number, offset: number, total: number, valid = true) => {
      const packet = [0x44584631, token, offset, total, 1, 2, 3, 4, 5, 6, 7, 8]
      const check = packet.reduce((c, word) => ((c >>> 1 | c << 31) ^ word) >>> 0)
      m.mem.set(frame, 3)
      m.reg.set(U.I(3), frame)
      packet.push(valid ? check : check ^ 1)
      packet.forEach((v, k) => m.mem.set(frame + 0x804 + 4 * k, v))
      const replies = [0x266220, 0x267220].map(start => start + 4 * DT2_INSERT_ECHO)
      for (const address of replies) m.mem.set(address, 0)
      m.run(sharcProgramCounter(plan.frameReceivers![0]))
      for (const address of replies) {
        if (!m.word(address)) continue
        expect([0, 1, 2, 3].map(k => m.word(address + 4 * k))).toEqual([0x46584131, token, offset, check])
      }
      expect(m.word(replies[0])).toBe(m.word(replies[1]))
      return !!m.word(replies[0])
    }
    for (const [i, slot] of machineSlots.entries()) {
      const token = 50 + i, offset = slot.start - FX_START, length = slot.end - slot.start
      const ready = machineReady + 4 * i
      expect(m.word(ready)).toBe(0)
      expect(receive(token, offset + 32, 0)).toBe(false)
      expect(receive(token, offset, length)).toBe(false)
      expect(receive(token, offset, 0)).toBe(true)
      expect(receive(token + 1, offset, length)).toBe(false)
      expect(receive(token, offset, length - 32)).toBe(false)
      expect(receive(token, offset, length + 32)).toBe(false)
      expect(receive(token, offset + 32, length)).toBe(false)
      expect(receive(token, offset, length, false)).toBe(false)
      expect(receive(token, offset + 1, length)).toBe(false)
      for (let at = 0; at < length; at += 32) {
        expect(m.word(ready)).toBe(0)
        expect(receive(token, offset + at, length)).toBe(true)
        expect(m.word(slot.start + at + 28)).toBe(8)
      }
      expect(m.word(ready)).toBe(1)
      expect(receive(token, offset + length - 32, length)).toBe(true)
      expect(receive(token, offset + length, length)).toBe(false)
      expect(receive(token + 2, offset, 0)).toBe(true)
      expect(m.word(ready)).toBe(0)
    }
    expect(receive(99, 0x200f1000 - FX_START, 0)).toBe(false)
    expect(receive(99, 0x200c0fc0 - FX_START, 0)).toBe(false)
    expect(receive(99, 0, 0)).toBe(true)
    expect(receive(99, 0, 32)).toBe(true)
  })

  it('initialises exactly the acknowledged slot and rejects gaps, bad checksums and cross-slot writes', () => {
    const code = 0x20020000, data = 0x20024000, frame = 0x264000
    const entries = new Map<number, Effect>()
    const effects = FX_TAGS.map((_, i) => {
      const { c, init, state, capacity, sendOnly } = fxSlot(i)
      entries.set(c, { kind: 'c' }).set(init, { kind: 'c' })
      return { c, init, state, stateBytes: sendOnly || i === FX_WIDE ? 0 : capacity }
    })
    const plan = dt2InsertDispatcher(new Uint8Array(6), code, data, effects,
      { sends: true, timing: true, packages: true, stack: { address: 0x2eb000, bytes: 4096 } }, ['g0', 'g1', 'g2'])
    const m = new Machine(plan.allocations, [code], entries)
    m.mem.set(4 * 0x3e000, 0x414141)
    const receive = (token: number, offset: number, total: number, valid = true) => {
      const packet = [0x44584631, token, offset, total, 1, 2, 3, 4, 5, 6, 7, 8]
      const check = packet.reduce((c, word) => ((c >>> 1 | c << 31) ^ word) >>> 0)
      m.mem.set(frame, 3)
      m.reg.set(U.I(3), frame)
      packet.push(valid ? check : check ^ 1)
      packet.forEach((v, k) => m.mem.set(frame + 0x804 + 4 * k, v))
      const replies = [0x266220, 0x267220].map(start => start + 4 * DT2_INSERT_ECHO)
      for (const address of replies) m.mem.set(address, 0)
      m.run(sharcProgramCounter(plan.frameReceivers![0]))
      for (const address of replies) {
        if (!m.word(address)) continue
        expect([0, 1, 2, 3].map(k => m.word(address + 4 * k))).toEqual([0x46584131, token, offset, check])
      }
      expect(m.word(replies[0])).toBe(m.word(replies[1]))
      return !!m.word(replies[0])
    }
    const play = (number: number) => {
      m.mem.set(data, number)
      m.calls = []
      m.run(sharcProgramCounter(code))
      return m.calls.map(call => call.pc)
    }
    for (const [i, engine] of effects.entries()) {
      const token = i + 1, start = (i === 13 ? 16 : i) * FX_BYTES
      expect(fxSlot(i).address).toBe(0x20025000 + start)
      expect(receive(token, 17 * FX_BYTES, 0)).toBe(false)
      expect(receive(token, 13 * FX_BYTES, 0)).toBe(false)
      expect(play(token)).toEqual([])
      expect(receive(token, start, 0)).toBe(true)
      expect(receive(token, start, fxSlot(i).bytes + 32)).toBe(false)
      expect(receive(token, start, 64, false)).toBe(false)
      expect(receive(token, start + FX_BYTES, 64)).toBe(false)
      expect(receive(token, start + 32, 64)).toBe(false)
      expect(receive(token, start, 64)).toBe(true)
      expect(receive(token, start, 64)).toBe(true)
      expect(receive(token + 1, start + 32, 64)).toBe(false)
      expect(m.cacheOps).toEqual([])
      expect(receive(token, start + 32, 64)).toBe(true)
      expect(m.word(fxSlot(i).address + 60)).toBe(8)
      // SYNC, read CFG, DM+PM write-back/invalidate, SYNC, I invalidate, SYNC.
      expect(m.cacheOps.splice(0)).toEqual([0, -1, 0xc1c101, 0, 0x10141, 0])
      if (!fxSlot(i).sendOnly) {
        expect(play(token)).toEqual([engine.init, engine.c])
        expect(play(token)).toEqual([engine.c])
      }
    }
    const midiverb = effects[FX_WIDE]
    const voice = (n: number) => {
      play(n)
      return m.calls.map(call => [call.pc, call.reg.get(U.R(call.pc === midiverb.init ? 4 : 8))])
    }
    const a = FX_VOICES[0], b = FX_VOICES[1]
    // Return track 1 from Scat to Midiverb before extending it across tracks.
    expect(voice(0xd)).toEqual([[midiverb.init, a], [midiverb.c, a]])
    expect(voice(0xddd)).toEqual([[midiverb.c, a], [midiverb.init, b], [midiverb.c, b]])
    expect(voice(0xdd0)).toEqual([[midiverb.c, b], [midiverb.init, a], [midiverb.c, a]])
    expect(voice(0xdd0)).toEqual([[midiverb.c, b], [midiverb.c, a]])
    expect(voice(0)).toEqual([])
    // A reverb on a send and another on any track. Retiring the send frees
    // just its own buffer, even if its number arrives after the track change.
    const io = 0x200cc000, input = 0x200ca000, output = 0x200cb000
    m.mem.set(io + 4, input).set(io + 12, output).set(input, input + 256).set(input + 4, input + 512)
    m.mem.set(output, output + 256).set(output + 4, output + 512)
    const sendNumber = data + 4 * (DT2_INSERT_PARAMS_AT + 16 * DT2_SEND_CHANNEL + DT2_SEND_NUMBER_SLOT)
    m.mem.set(sendNumber, 13 << 8)
    const insn = plan.sites![0].instruction
    const send = () => {
      m.mem.set(STOCK_I7, STOCK_I6).set(STOCK_I7 - 4, RESUME - 1)
      m.reg.set(U.R(12), io).set(U.I(6), STOCK_I7).set(U.I(7), STOCK_I7 - 8)
      m.calls = []
      m.run((insn[2] << 16 | insn[3] << 24 | insn[4] | insn[5] << 8) >>> 0)
      return m.calls.map(call => [call.pc, call.reg.get(U.R(call.pc === midiverb.init ? 4 : 8))])
    }
    expect(send()).toEqual([[midiverb.init, a], [midiverb.c, a]])
    expect(voice(0xd)).toEqual([[midiverb.init, b], [midiverb.c, b]])
    expect(send()).toEqual([[midiverb.c, a]])
    expect(voice(0xdd)).toEqual([[midiverb.c, b]])
    m.mem.set(sendNumber, 0)
    expect(voice(0xdd)).toEqual([[midiverb.c, b], [midiverb.init, a], [midiverb.c, a]])
    expect(receive(99, 0, 0)).toBe(true)
    expect(play(1)).toEqual([])
    expect(play(2)).toEqual([effects[1].init, effects[1].c])
  })
})

// Layout 5 uses the unused send-only track code. Exercise actual dispatcher
// instructions and readiness checks with a synthetic engine, without a bank.
describe('Digitakt II development FX slot 16', () => {
  it.each([false, true])('isolates the 16 inserts and three sends with USB machines %s', usbMachines => {
    const code = 0x20020000, data = 0x20024000, frame = 0x264000
    const entries = new Map<number, Effect>()
    const effects = FX_LAYOUT5_TAGS.map((_, i) => {
      const { c, init, state, capacity, sendOnly } = fxSlot(i, 5)
      entries.set(c, { kind: 'c' }).set(init, { kind: 'c' })
      if (i < 15) expect(fxSlot(i, 5)).toEqual(fxSlot(i, true))
      return { c, init, state, stateBytes: sendOnly || i === FX_WIDE ? 0 : capacity }
    })
    const plan = dt2InsertDispatcher(new Uint8Array(6), code, data, effects,
      { sends: true, timing: true, packages: true, usbMachines, stack: { address: 0x2eb000, bytes: 4096 } }, ['g0', 'g1', 'g2'])
    const m = new Machine(plan.allocations, [code], entries)
    const q = fxSlot(15, 5), start = q.address - FX_START
    expect(q.address + q.bytes).toBeLessThanOrEqual(machineSlots[0].start)
    expect(q.state).toBeGreaterThanOrEqual(FX_TANK.start + FX_TANK.channels * FX_TANK.stride)
    expect(q.state + 19 * q.capacity).toBeLessThanOrEqual(0x9f000000)
    expect(q.capacity).toBeGreaterThanOrEqual(263424)
    const receive = (at: number, size: number) => {
      m.mem.set(frame, 3)
      m.reg.set(U.I(3), frame)
      const packet = [0x44584631, 123, at, size, 1, 2, 3, 4, 5, 6, 7, 8]
      packet.push(packet.reduce((c, word) => ((c >>> 1 | c << 31) ^ word) >>> 0))
      packet.forEach((v, k) => m.mem.set(frame + 0x804 + 4 * k, v))
      const reply = 0x266220 + 4 * DT2_INSERT_ECHO
      m.mem.set(reply, 0)
      m.run(sharcProgramCounter(plan.frameReceivers![0]))
      return m.word(reply) === 0x46584131
    }
    const play = () => {
      m.mem.set(data, 0xcccccccc).set(data + 4, 0xcccccccc)
      m.calls = []
      m.run(sharcProgramCounter(code))
      return m.calls.map(call => [call.pc, call.reg.get(U.R(call.pc === q.init ? 4 : 8))])
    }
    expect(receive(start - 32, 0)).toBe(false)
    expect(receive(start + 32, 0)).toBe(false)
    expect(receive(start, 0)).toBe(true)
    expect(receive(start, q.bytes + 32)).toBe(false)
    expect(receive(start + 32, 64)).toBe(false)
    expect(receive(start, 64)).toBe(true)
    expect(receive(start + q.bytes, 64)).toBe(false)
    expect(receive(start + 32, 64)).toBe(true)
    const tracks = Array.from({ length: 16 }, (_, t) => q.state + t * q.capacity)
    expect(play()).toEqual(tracks.flatMap(s => [[q.init, s], [q.c, s]]))
    expect(play()).toEqual(tracks.map(s => [q.c, s]))
    const io = 0x200c6800, input = 0x200c7000, output = 0x200c7400
    m.mem.set(io + 4, input).set(io + 12, output).set(input, input + 256).set(input + 4, input + 512)
    m.mem.set(output, output + 256).set(output + 4, output + 512)
    for (let k = 0; k < 3; ++k) {
      const channel = DT2_SEND_CHANNEL + k, state = q.state + channel * q.capacity
      m.mem.set(data + 4 * (DT2_INSERT_PARAMS_AT + 16 * channel + DT2_SEND_NUMBER_SLOT), 16 << 8)
      m.mem.set(STOCK_I7, STOCK_I6).set(STOCK_I7 - 4, RESUME - 1)
      m.reg.set(U.R(12), io).set(U.I(6), STOCK_I7).set(U.I(7), STOCK_I7 - 8)
      const insn = plan.sites![k].instruction
      m.calls = []
      m.run((insn[2] << 16 | insn[3] << 24 | insn[4] | insn[5] << 8) >>> 0)
      expect(m.calls.map(call => [call.pc, call.reg.get(U.R(call.pc === q.init ? 4 : 8))]))
        .toEqual([[q.init, state], [q.c, state]])
    }
    expect(receive(start, 0)).toBe(true)
    expect(play()).toEqual([])
  })
})
