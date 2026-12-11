import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MidiAccessLike, MidiIn, MidiOut } from './os-upgrade-midi'
import { pack7 } from './link-wire'

const trials = vi.hoisted(() => ({ tried: [] as number[], finished: [] as boolean[] }))
vi.mock('./mc-link', async original => ({ ...await original<typeof import('./mc-link')>(),
  mcTry: async (_call: unknown, data: Uint8Array) => { trials.tried.push(data[0]); return { phase: 'trial' } },
  mcFinish: async (_call: unknown, keep: boolean) => { trials.finished.push(keep); return { phase: 'normal' } } }))
const { Dt2Link } = await import('./dt2-unit-link')

const put32 = (v: number) => [0, 1, 2, 3, 4].map(i => v >>> 7 * i & 0x7f)
const be = (v: number) => [v >>> 24 & 0xff, v >>> 16 & 0xff, v >>> 8 & 0xff, v & 0xff]
const ident = (version?: number) => [1, 3, 0, 228, 1, 0, 0, 0, 0, 0, 0, 0x47feffbc, 1, 0, 0, 0, 0x5dca65cf, 62172, 0x00010b02, ...version === undefined ? [] : [version]].flatMap(put32)
const SET = pack7(Uint8Array.from([...be(1), ...be(0x00010b02), ...be(0x7d2f8b1f), 1, 1, 0, 0, ...Array.from({ length: 16 }, (_, i) => i)]))
/** A Digitakt II on USB answering ident (0x01) and set (0x35); null: a stock OS that never answers. */
function unit(answers: Record<number, number[]> | null, name = 'Elektron Digitakt II'): MidiAccessLike {
  const input: MidiIn = { id: 'i', name, onmidimessage: null }
  const output: MidiOut = { id: 'o', name, send(data) {
    const body = answers?.[data[7]]
    if (!answers) return
    queueMicrotask(() => input.onmidimessage?.({ data: Uint8Array.from([0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], data[7] | 0x40, body ? 0 : 2, ...body ?? [], 0xf7]) }))
  } }
  return { inputs: new Map([['i', input]]), outputs: new Map([['o', output]]) }
}
afterEach(() => { trials.tried.length = 0; trials.finished.length = 0 })

describe('the Digitakt II link', () => {
  it('connects to a base that syncs and names it by its version', async () => {
    const link = new Dt2Link(async () => unit({ 0x01: ident(0x00000200), 0x35: SET }))
    await link.connect()
    expect(link.getState()).toMatchObject({ status: 'ready', identity: { canSubmit: true, base: 'digitakt-ii@0.2.0', model: 'Digitakt II' } })
    expect(link.kept()?.[0]).toMatchObject({ id: '7d2f8b1f', on: true, live: true })
    expect(await link.liveSet()).toContain('7d2f8b1f+l')
  })
  it('sees an older base it can’t sync to, and a stock OS', async () => {
    const old = new Dt2Link(async () => unit({ 0x01: ident() }))
    await old.connect()
    expect(old.getState()).toMatchObject({ status: 'ready', identity: { canSubmit: false, base: 'digitakt-ii@0.1' } })
    const stock = new Dt2Link(async () => unit(null))
    await stock.connect()
    expect(stock.getState().status).toBe('stock')
  })
  it('keeps every change but the last at once, and the last on keep()', async () => {
    const link = new Dt2Link(async () => unit({ 0x01: ident(0x00000200), 0x35: SET }))
    await link.connect()
    const change = (n: number) => ({ module: 'm' + n, data: Uint8Array.of(n) })
    await link.update('My set', [change(1), change(2)])
    expect(link.getState()).toMatchObject({ status: 'trial', module: 'My set' })
    expect(trials).toEqual({ tried: [1, 2], finished: [true] })
    await link.keep()
    expect(trials.finished).toEqual([true, true])
    expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'success' } })
  })
  it('polls only the identity and the load, and reads the set again when the identity says it changed', async () => {
    const answers: Record<number, number[]> = { 0x01: ident(0x00000201), 0x35: SET }
    const access = unit(answers), sent = vi.spyOn((access.outputs as Map<string, MidiOut>).get('o')!, 'send')
    const link = new Dt2Link(async () => access)
    await link.connect()
    const commands = () => sent.mock.calls.map(([data]) => data[7])
    expect(commands()).toEqual([0x01, 0x23, 0x35, 0x33])
    const poll = () => (link as unknown as { read: () => Promise<void> }).read()
    sent.mockClear()
    await poll()
    await poll()
    expect(commands()).toEqual([0x01, 0x23, 0x01, 0x23])
    expect(link.kept()?.[0]).toMatchObject({ id: '7d2f8b1f' })
    // A module kept or switched on the unit: the kept set's generation moves, so the next poll reads the set.
    answers[0x01] = ident(0x00000201).map((byte, i) => i === 5 * 18 + 3 ? byte + 1 : byte)
    sent.mockClear()
    await poll()
    expect(commands()).toEqual([0x01, 0x23, 0x35, 0x33])
  })
  it('sends nothing while an OS update holds the line', async () => {
    const access = unit({ 0x01: ident(0x00000200), 0x35: SET }), sent = vi.spyOn((access.outputs as Map<string, MidiOut>).get('o')!, 'send')
    const link = new Dt2Link(async () => access)
    await link.connect()
    const release = await link.hold(), before = sent.mock.calls.length
    await link.retry()
    expect(sent.mock.calls.length).toBe(before)
    release()
    await link.retry()
    expect(sent.mock.calls.length).toBeGreaterThan(before)
  })
  it('reads the base’s own log only between syncs and outside an OS update, and none from a base without it', async () => {
    const access = unit({ 0x01: ident(0x00000200), 0x35: SET }), sent = vi.spyOn((access.outputs as Map<string, MidiOut>).get('o')!, 'send')
    const link = new Dt2Link(async () => access)
    expect(await link.readLog()).toBeNull() // not connected
    await link.connect()
    const release = await link.hold(), before = sent.mock.calls.length
    expect(await link.readLog()).toBeNull()
    expect(sent.mock.calls.length).toBe(before)
    release()
    expect(await link.readLog()).toBeNull() // this unit answers DIAG as a bad request: a base without the log
    expect(sent.mock.calls.length).toBe(before + 1)
  })
})
