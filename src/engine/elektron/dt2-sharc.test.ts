import { describe, expect, it } from 'vitest'
import {
  combineDt2Plans, DT2_CACHE_WRITE_BACK, DT2_INSERT_ECHO, DT2_INSERT_ECHO_MAGIC, DT2_INSERT_GENERATION_SHIFT, DT2_INSERT_GUARD_ECHO,
  DT2_INSERT_GUARD_PATTERN, DT2_INSERT_INIT_DUE, DT2_INSERT_MAILBOX, DT2_INSERT_MODE1_CLEAR,
  DT2_INSERT_MODE1_SET, DT2_INSERT_PARAMS_AT, DT2_MEMORY_TEST_FIELDS, DT2_MEMORY_TEST_MAGIC, DT2_MEMORY_TEST_PATTERN,
  DT2_MEMORY_TEST_REPLY, DT2_MEMORY_TEST_WORDS, DT2_SEND_CHANNEL, DT2_SEND_NUMBER_SLOT, type Dt2MemoryTest,
  DT2_INSERT_STACK_BYTES, DT2_L1_FREE, type Dt2InsertEffect, type Dt2InsertOptions, dt2InsertDispatcher, dt2TestInsert,
  planDt2FrameReceive, planDt2Inserts, planDt2MachinePlayers, planDt2MachineSelectors,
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
      if (code.includes(address)) this.code.push({ pc: sharcProgramCounter(address), bytes })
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
      if (!block) throw new Error('no code at ' + pc.toString(16) + ', after calls to ' + this.calls.map(c => c.pc.toString(16)).join(', '))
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
      const dag = hi & 1 ? 8 : 0 // G: PM through DAG2 (I8-I15, M8-M15), one memory here
      const ureg = lo >>> 23 & 0xff, write = lo >>> 31, address = this.address((hi >> 9 & 7) + dag, (hi >> 6 & 7) + dag, !!(hi >> 12 & 1))
      const value = write ? this.r(ureg) : this.word(address)
      if (lo & 0x7fffff) this.compute(lo & 0x7fffff)
      if (write) this.mem.set(address, value); else this.reg.set(ureg, value)
      return null
    }
    if (hi >> 12 === 9) { this.mem.set(this.address(hi >> 9 & 7, hi >> 6 & 7, true), lo); return null } // type 16a
    switch (hi >> 8) {
      case 0x00: if (hi || lo) throw new Error('unknown'); return null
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

  // Shared by the effect buffers' and the memory test's cases: stock's send calls, the frame and the reply records.
  const STOCK_FX = [0xb82680, 0xb82150, 0xb80fe0], FRAME = 0x264000, REPLIES = [0x266220, 0x267220]
  const stubbed = (p: ReturnType<typeof dt2InsertDispatcher>, pcs: readonly number[]) => {
    const stubs = new Map<number, Effect>(STOCK_FX.map(pc => [pc, { kind: 'c', clobber: C_SCRATCH }]))
    for (const pc of pcs) stubs.set(pc, { kind: 'c', clobber: C_SCRATCH })
    stubs.set(DT2_CACHE_WRITE_BACK, { kind: 'c', clobber: [...C_SCRATCH, U.M(4)] }) // stock's write-back: M4 may change
    return new Machine(p.allocations, [CODE], stubs)
  }
  const effectCalls = (m: Machine) => m.calls.filter(c => c.pc !== DT2_CACHE_WRITE_BACK).map(c => c.pc)
  const flushes = (m: Machine) => m.calls.filter(c => c.pc === DT2_CACHE_WRITE_BACK).map(({ reg }) => [reg.get(U.R(4)), reg.get(U.R(8)), reg.get(U.R(12))])

  describe('its effect buffers', () => {
    const BUF_C = 0xbe1000, BUF_INIT = 0xbe1100, SEND_C = 0xbe1200, SEND_INIT = 0xbe1300, BSTATE = 0x200c6800, BSTRIDE = 40
    const SEND_STATE = 0x200c6f08
    const GUARDS = [0x9d500000, 0x9d500fc0, 0x9d501fc0]
    const buffers = [
      { tracks: { base: 0x9d500040, stride: 0x1040 }, sends: { base: 0x9d520000, stride: 0x2040 } },
      { tracks: { base: 0x9d530000, stride: 0x40 }, sends: { base: 0x9d540000, stride: 0x40 } },
    ]
    // 1: two buffers on tracks and sends; 2: no buffers; 3: send-only, one buffer.
    const list: Dt2InsertEffect[] = [
      { c: BUF_C, init: BUF_INIT, state: BSTATE + 8, stateBytes: BSTRIDE, buffers },
      { c: C, init: C_INIT, state: STATE, stateBytes: 16 },
      { c: SEND_C, init: SEND_INIT, state: SEND_STATE, stateBytes: 0, buffers: [{ tracks: null, sends: { base: 0x9d550000, stride: 0 } }] },
    ]
    const setup = (numbers: Record<number, number>) => {
      const p = dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, list, { stack: { address: STACK }, sends: true, guards: GUARDS }, ['g0', 'g1', 'g2'])
      const m = stubbed(p, [BUF_C, BUF_INIT, C, C_INIT, SEND_C, SEND_INIT])
      const [w0, w1] = nibbles(numbers)
      m.mem.set(DATA, w0).set(DATA + 4, w1)
      // The buffers' words close the data: GEN, GEN_DONE, TRIPPED, the fill and check places, the line, the guard table.
      const gen = p.allocations[1].bytes.length / 4 - 6 - GUARDS.length
      return { m, p, GEN: DATA + 4 * gen, GEN_DONE: DATA + 4 * (gen + 1), TRIPPED: DATA + 4 * (gen + 2) }
    }
    const sendRun = (m: Machine, p: ReturnType<typeof dt2InsertDispatcher>, k: number, number: number) => {
      const IN = 0x200ca000, OUT = 0x200cb000, IO = 0x200cc000
      m.mem.set(IO + 4, IN).set(IO + 12, OUT).set(IN, IN + 0x100).set(IN + 4, IN + 0x200).set(OUT, OUT + 0x100).set(OUT + 4, OUT + 0x200)
      for (let i = 0; i < 32; i++) m.mem.set(IN + 0x100 + 4 * i, 100 + i).set(IN + 0x200 + 4 * i, 200 + i).set(OUT + 0x100 + 4 * i, 7).set(OUT + 0x200 + 4 * i, 7)
      m.mem.set(ROW(DT2_SEND_CHANNEL + k, DT2_SEND_NUMBER_SLOT), number << 8)
      m.reg.set(U.R(12), IO)
      m.mem.set(STOCK_I7, STOCK_I6).set(STOCK_I7 - 4, RESUME - 1)
      m.reg.set(U.I(6), STOCK_I7).set(U.I(7), STOCK_I7 - 8)
      m.calls = []
      const b = p.sites![k].instruction
      m.run((b[2] << 16 | b[3] << 24 | b[4] | b[5] << 8) >>> 0)
      return Array.from({ length: 64 }, (_, i) => m.word(OUT + (i < 32 ? 0x100 : 0x200) + 4 * (i % 32)))
    }
    const mail = (seq: number, generation: number, numbers: Record<number, number>) => {
      const w = new Array<number>(16).fill(0)
      w[1] = (seq << 24 | generation << DT2_INSERT_GENERATION_SHIFT) >>> 0;
      [w[2], w[3]] = nibbles(numbers)
      let sum = 0
      for (let k = 1; k < 16; k++) sum = (sum + w[k]) >>> 0
      w[0] = (DT2_INSERT_MAILBOX << 16 | ((sum >>> 16) + (sum & 0xffff)) & 0xffff) >>> 0
      return w
    }
    const receive = (m: Machine, p: ReturnType<typeof dt2InsertDispatcher>, words: readonly number[]) => {
      m.mem.set(FRAME, 0x12340003)
      words.forEach((word, k) => m.mem.set(FRAME + 0x804 + 4 * k, word))
      m.reg.set(U.I(3), FRAME)
      m.run(sharcProgramCounter(p.frameReceivers![0]))
    }

    it('writes each buffer\'s address for the track into the header below its state before the init', () => {
      const { m } = setup({ 2: 1, 5: 2 })
      block(m)
      expect(effectCalls(m)).toEqual([BUF_INIT, BUF_C, C_INIT, C])
      const init = m.calls.find(c => c.pc === BUF_INIT)!, state = BSTATE + 8 + BSTRIDE * 2
      expect(init.reg.get(U.R(4))).toBe(state)
      expect([init.mem.get(state - 4), init.mem.get(state - 8)]).toEqual([0x9d500040 + 0x1040 * 2, 0x9d530000 + 0x40 * 2])
      expect(m.calls.find(c => c.pc === BUF_C)!.reg.get(U.R(8))).toBe(state)
      expect(m.word(STATE + 16 * 5 - 4)).toBe(0) // nothing in front of an effect's state without buffers
      // A send-only effect with buffers on a track: the track passes unchanged.
      const other = setup({ 0: 3 })
      block(other.m)
      expect(effectCalls(other.m)).toEqual([])
    })

    it('writes a send\'s addresses before the send\'s init, a send-only effect\'s too', () => {
      const { m, p } = setup({})
      sendRun(m, p, 1, 1)
      expect(effectCalls(m)).toEqual([BUF_INIT, BUF_C])
      const state = BSTATE + 8 + BSTRIDE * (DT2_SEND_CHANNEL + 1), init = m.calls[0]
      expect(init.reg.get(U.R(4))).toBe(state)
      expect([init.mem.get(state - 4), init.mem.get(state - 8)]).toEqual([0x9d520000 + 0x2040, 0x9d540000 + 0x40])
      sendRun(m, p, 2, 3)
      expect(effectCalls(m)).toEqual([SEND_INIT, SEND_C])
      expect([m.calls[0].reg.get(U.R(4)), m.calls[0].mem.get(SEND_STATE - 4)]).toEqual([SEND_STATE, 0x9d550000])
    })

    it('fills one guard line a block and writes it out, then checks one a block in turn after writing it back', () => {
      const { m, TRIPPED } = setup({ 0: 2 })
      for (const g of GUARDS) {
        block(m)
        expect(flushes(m)).toEqual([[g, g + 64, 1]])
      }
      for (const g of GUARDS) for (let k = 0; k < 16; k++) expect(m.word(g + 4 * k)).toBe(((g + 4 * k) ^ DT2_INSERT_GUARD_PATTERN) >>> 0)
      for (const g of [...GUARDS, GUARDS[0]]) {
        block(m)
        expect(flushes(m)).toEqual([[g, g + 64, 1]])
        expect(m.word(TRIPPED)).toBe(0)
      }
      expect(effectCalls(m)).toEqual([C])
      m.mem.set(GUARDS[1] + 20, 0) // an effect wrote past its buffer
      block(m)
      expect(m.word(TRIPPED)).toBe(GUARDS[1])
      block(m)
      expect(flushes(m)).toEqual([]) // a bad line stays bad: nothing more is filled or checked
    })

    it('stops effects with buffers on a bad guard: their tracks pass unchanged, their sends go silent, the echo names the line', () => {
      const { m, p, TRIPPED } = setup({ 0: 1, 1: 2 })
      block(m)
      expect(effectCalls(m)).toEqual([BUF_INIT, BUF_C, C_INIT, C])
      m.mem.set(TRIPPED, GUARDS[1])
      block(m)
      expect(effectCalls(m)).toEqual([C])
      expect(sendRun(m, p, 0, 1)).toEqual(new Array(64).fill(0))
      expect(effectCalls(m)).toEqual([])
      expect(sendRun(m, p, 2, 3)).toEqual(new Array(64).fill(0))
      expect(sendRun(m, p, 1, 2)).toEqual([...Array.from({ length: 32 }, (_, i) => 100 + i), ...Array.from({ length: 32 }, (_, i) => 200 + i)])
      expect(effectCalls(m)).toEqual([C_INIT, C])
      receive(m, p, mail(1, 0, { 0: 1, 1: 2 }))
      for (const record of REPLIES) {
        expect([0, 1, 2, 3, 4].map(k => m.word(record + 4 * (DT2_INSERT_ECHO + k)))).toEqual([DT2_INSERT_ECHO_MAGIC, ...nibbles({ 0: 1, 1: 2 }), 1, GUARDS[1]])
      }
      expect(DT2_INSERT_GUARD_ECHO).toBe(DT2_INSERT_ECHO + 4)
    })

    it('starts effects with buffers afresh, and only them, when the project generation changes (mod 16)', () => {
      const { m, p, GEN, GEN_DONE } = setup({})
      receive(m, p, mail(1, 3, { 0: 1, 1: 2 }))
      expect([m.word(GEN), m.word(GEN_DONE)]).toEqual([3, 3]) // the first mailbox's generation is where the count starts
      block(m)
      expect(effectCalls(m)).toEqual([BUF_INIT, BUF_C, C_INIT, C])
      block(m)
      expect(effectCalls(m)).toEqual([BUF_C, C])
      m.mem.set(ROW(DT2_SEND_CHANNEL, DT2_SEND_NUMBER_SLOT), 1 << 8).set(ROW(DT2_SEND_CHANNEL, DT2_SEND_NUMBER_SLOT - 1), 1)
      m.mem.set(ROW(DT2_SEND_CHANNEL + 1, DT2_SEND_NUMBER_SLOT), 2 << 8).set(ROW(DT2_SEND_CHANNEL + 1, DT2_SEND_NUMBER_SLOT - 1), 2)
      receive(m, p, mail(2, 4, { 0: 1, 1: 2 }))
      expect(m.word(GEN)).toBe(4)
      block(m)
      expect(effectCalls(m)).toEqual([BUF_INIT, BUF_C, C])
      expect([m.word(ROW(DT2_SEND_CHANNEL, DT2_SEND_NUMBER_SLOT - 1)), m.word(ROW(DT2_SEND_CHANNEL + 1, DT2_SEND_NUMBER_SLOT - 1))]).toEqual([0xffffffff, 2])
      block(m)
      expect(effectCalls(m)).toEqual([BUF_C, C])
      // A new kit in the same mailbox: a track that keeps its effect with buffers still starts afresh.
      receive(m, p, mail(3, 15, { 0: 1, 1: 1 }))
      block(m)
      expect(effectCalls(m)).toEqual([BUF_INIT, BUF_C, BUF_INIT, BUF_C])
      receive(m, p, mail(4, 0, { 0: 1, 1: 1 }))
      block(m)
      expect(effectCalls(m)).toEqual([BUF_INIT, BUF_C, BUF_INIT, BUF_C])
      receive(m, p, mail(5, 0, { 0: 1, 1: 1 }))
      block(m)
      expect(effectCalls(m)).toEqual([BUF_C, BUF_C])
    })

    it('walks the guards while only a send runs an effect with buffers, and refuses guards without buffers', () => {
      const { m } = setup({})
      block(m)
      expect(m.steps).toBeLessThan(35) // the quiet path, which also reads the three sends
      m.mem.set(ROW(DT2_SEND_CHANNEL + 2, DT2_SEND_NUMBER_SLOT), 3 << 8)
      block(m)
      expect(flushes(m)).toEqual([[GUARDS[0], GUARDS[0] + 64, 1]])
      expect(() => dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, effects, { guards: GUARDS })).toThrow('Invalid SHARC insert guards')
      expect(() => dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, list, { sends: true, guards: [0x9d500020] })).toThrow('Invalid SHARC insert guards')
      expect(() => dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, [{ c: BUF_C, state: BSTATE + 8, stateBytes: BSTRIDE, buffers }]))
        .toThrow('Invalid SHARC insert entry') // buffers need an init
    })

    it('leaves the dispatcher as it was for effects without buffers', () => {
      const plain = dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: STACK }, sends: true })
      const again = dt2InsertDispatcher(DISPLACED, CODE, DATA, effects, { stack: { address: STACK }, sends: true, guards: [] })
      expect(again).toEqual(plain)
      expect(offsets(plain.allocations[0].bytes, `CCALL ${DT2_CACHE_WRITE_BACK}`)).toEqual([])
    })
  })

  describe('its memory test', () => {
    const TEST: Dt2MemoryTest = {
      ranges: [{ start: 0x9d501000, end: 0x9d503000 }], control: { start: 0x82a01000, end: 0x82a02000 },
      selfTest: 0x9d501040, crossBus: 0x9d500000, timing: [0x200c9000, 0x9d600000],
    }
    const setup = () => {
      const p = dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, effects, { stack: { address: STACK }, memoryTest: TEST })
      const m = stubbed(p, [C, C_INIT, C2]) // no track has an insert: the test runs alone
      const report = (record = 0) => Object.fromEntries(DT2_MEMORY_TEST_FIELDS.map((field, k) => [field, m.word(REPLIES[record] + 4 * (DT2_MEMORY_TEST_REPLY + k))]))
      const blocks = (n: number) => { for (let k = 0; k < n; k++) block(m) }
      return { m, report, blocks }
    }
    const pattern = (address: number) => (address ^ DT2_MEMORY_TEST_PATTERN) >>> 0

    it('fills the ranges a page a block, spoils one word, and passes its self-test when the next pass finds exactly that one', () => {
      const { m, report, blocks } = setup()
      block(m)
      expect(m.steps).toBeGreaterThan(1024) // never the quiet path
      expect(flushes(m)).toEqual([[0x200c9000, 0x200c9400, 1], [0x9d501000, 0x9d502000, 1]])
      for (const at of [0x9d501000, 0x9d501ffc]) expect(m.word(at)).toBe(pattern(at))
      expect(report()).toMatchObject({ magic: DT2_MEMORY_TEST_MAGIC, passes: 0, cursor: 0x9d502000, crossBusRounds: 1, crossBusBad: 0 })
      blocks(2) // the second page, then the control: the first pass is done and the self-test's word spoilt
      expect(report()).toMatchObject({ passes: 1, selfTest: 0, cursor: 0x9d501000 })
      expect(m.word(TEST.selfTest)).toBe(~pattern(TEST.selfTest) >>> 0)
      blocks(3)
      expect(report()).toMatchObject({ passes: 2, selfTest: 1, bad: 0, firstBad: 0, bad0: 0 })
      expect(m.word(TEST.selfTest)).toBe(pattern(TEST.selfTest)) // put right
      expect(report(1)).toEqual(report(0))
      expect(DT2_MEMORY_TEST_FIELDS).toHaveLength(DT2_MEMORY_TEST_WORDS)
    })

    it('counts a word that changed under it, where and in which range, and puts it right', () => {
      const { m, report, blocks } = setup()
      blocks(6)
      m.mem.set(0x9d502100, 0)
      blocks(3)
      expect(report()).toMatchObject({ passes: 3, bad: 1, firstBad: 0x9d502100, lastBad: 0x9d502100, bad0: 1, bad1: 0, selfTest: 1 })
      expect(m.word(0x9d502100)).toBe(pattern(0x9d502100))
      blocks(3)
      expect(report()).toMatchObject({ passes: 4, bad: 1 }) // counts stay for the person to read
    })

    it('only reads the control, and counts a pass whose sum differs from the last', () => {
      const { m, report, blocks } = setup()
      blocks(9)
      expect(report().controlChanges).toBe(0)
      m.mem.set(0x82a01800, 5) // stock sampled into it
      blocks(3)
      expect(report().controlChanges).toBe(1)
      blocks(3)
      expect(report().controlChanges).toBe(1)
      expect([...m.mem.keys()].filter(a => a >= 0x82a01000 && a < 0x82a02000)).toEqual([0x82a01800])
    })

    it('writes and reads a line of its cross-bus page over DM and PM each block, and times each address in turn', () => {
      const { m, report, blocks } = setup()
      blocks(4)
      expect(report()).toMatchObject({ crossBusRounds: 4, crossBusBad: 0 })
      expect([...m.mem.keys()].filter(a => a >= TEST.crossBus && a < TEST.crossBus + 4096).sort()).toEqual([1, 2, 3, 4].map(k => TEST.crossBus + 64 * k))
      block(m)
      expect(flushes(m)[0]).toEqual([0x200c9000, 0x200c9400, 1])
      block(m)
      expect(flushes(m)[0]).toEqual([0x9d600000, 0x9d600400, 1])
      expect(() => dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, effects, { memoryTest: { ...TEST, selfTest: 0x9d503000 } }))
        .toThrow('Invalid SHARC memory test')
      expect(() => dt2InsertDispatcher(new Uint8Array(6), CODE, DATA, effects, { memoryTest: { ...TEST, crossBus: 0x9d501000 } }))
        .toThrow('Invalid SHARC memory test')
    })
  })
})
