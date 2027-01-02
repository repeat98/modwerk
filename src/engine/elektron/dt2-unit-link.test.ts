import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MidiAccessLike, MidiIn, MidiOut } from './os-upgrade-midi'
import { observeDt2 } from '../../community/dt2-status'
import { pack7 } from './link-wire'
import { DT2_RUN, DT2_BASE_VERSION } from './dt2-base'

const transfers = vi.hoisted(() => ({ published: [] as number[], finished: [] as boolean[] }))
vi.mock('./mc-link', async original => ({ ...await original<typeof import('./mc-link')>(),
  mcPublish: async (_call: unknown, data: Uint8Array) => { transfers.published.push(data[0]); return { phase: 'trial' } },
  mcFinish: async (_call: unknown, save: boolean) => { transfers.finished.push(save); return { phase: 'normal' } } }))
const { Dt2Link } = await import('./dt2-unit-link')

const put32 = (v: number) => [0, 1, 2, 3, 4].map(i => v >>> 7 * i & 0x7f)
const be = (v: number) => [v >>> 24 & 0xff, v >>> 16 & 0xff, v >>> 8 & 0xff, v & 0xff]
const ident = (version?: number, stored = 0x00010b02) => [1, 3, 0, 228, 1, 0, 0, 0, 0, 0, 0, 0x47feffbc, 1, 0, 0, 0, 0x5dca65cf, 62172, stored, ...version === undefined ? [] : [version]].flatMap(put32)
const setPage = (stored = 0x00010b02) => pack7(Uint8Array.from([...be(1), ...be(stored), ...be(0x7d2f8b1f), 1, 1, 0, 0, ...Array.from({ length: 16 }, (_, i) => i)]))
const SET = setPage()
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
afterEach(() => { transfers.published.length = 0; transfers.finished.length = 0 })

describe('the Digitakt II link', () => {
  it('does not send another module when the first save leaves a stale package hash', async () => {
    const version = DT2_BASE_VERSION.split('.').reduce((n, byte) => n * 256 + Number(byte), 0)
    const current = [1, ...Array(11).fill(0), 1, 0, 0, 0, DT2_RUN.crc, DT2_RUN.bytes, 0x00010106, version].flatMap(put32)
    const link = new Dt2Link(async () => unit({ 0x01: current, 0x35: SET }))
    await link.connect()
    expect(link.getState().identity?.dt2Build).toBe('current')
    const change = (id: number) => ({ module: 'm' + id, data: Uint8Array.from([77, 87, 82, 77, ...Array(24).fill(0), ...be(id)]) })
    await link.installModules('Update installed modules', [change(0x7d2f8b1f), change(0x12345678)])
    expect(transfers).toEqual({ published: [77], finished: [true] })
    expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error', text: expect.stringContaining('don’t match') } })
  })
  it('does not offer an OS install after losing a connected base, and re-reads on retry', async () => {
    const access = unit({ 0x01: ident(0x201), 0x35: SET })
    const link = new Dt2Link(async () => access)
    await link.connect()
    const output = (access.outputs as Map<string, MidiOut>).get('o')!
    const send = vi.spyOn(output, 'send')
    vi.useFakeTimers()
    try {
      send.mockImplementationOnce(() => {})
      const retry = link.retry()
      await vi.advanceTimersByTimeAsync(2100)
      await retry
      expect(link.getState()).toMatchObject({ status: 'busy', notice: { tone: 'error' } })
      send.mockClear()
      await link.retry()
      expect(link.getState().status).toBe('ready')
      expect(send.mock.calls.map(([packet]) => packet[7])).toContain(0x35)
    } finally { vi.useRealTimers() }
  })
  it('shares the ordinary poll without adding a single MIDI command and isolates a broken listener', async () => {
    const access = unit({ 0x01: [...ident(0x00000300), ...[0, 0, 7].flatMap(put32)], 0x35: SET,
      0x23: [300, 600, 800, 12, 9000, 300000, 500000, 540000, 750, 0].flatMap(put32) })
    const sent = vi.spyOn((access.outputs as Map<string, MidiOut>).get('o')!, 'send')
    const link = new Dt2Link(async () => access)
    const report = vi.fn()
    link.subscribeReadings(() => { throw new Error('test observer') })
    const stop = link.subscribeReadings(observeDt2(() => report))
    await link.connect()
    expect(link.getState().status).toBe('ready')
    expect(sent.mock.calls.map(([packet]) => packet[7])).toEqual([1, 0x23, 0x35, 0x33])
    expect(report.mock.calls[0][0].dt2).toMatchObject({ signal: 'connected', playing: true,
      cpu: { mean: 300, peak: 600 }, dsp: { measured: 750, mean: 450, peak: 750 } })
    stop()
    await link.retry()
    expect(report).toHaveBeenCalledTimes(1)
  })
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
  it('refuses to report an install on an older controller that still lists the previous package', async () => {
    const link = new Dt2Link(async () => unit({ 0x01: ident(0x00000200), 0x35: SET }))
    await link.connect()
    const change = (n: number) => ({ module: 'm' + n, data: Uint8Array.from([n, ...Array(31).fill(0)]) })
    await link.installModules('My set', [change(1), change(2)])
    expect(transfers).toEqual({ published: [1], finished: [true] })
    expect(link.getState()).toMatchObject({ status: 'ready', notice: { tone: 'error' } })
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
    answers[0x01] = ident(0x00000201, 0x00020b02)
    sent.mockClear()
    await poll()
    expect(commands()).toEqual([0x01, 0x23, 0x35])
    expect(link.getState().dt2Diagnostic).toBeUndefined()
    expect(link.kept()?.[0].id).toBe('7d2f8b1f')

    answers[0x35] = setPage(0x00020b02)
    sent.mockClear()
    await poll()
    expect(commands()).toEqual([0x01, 0x23, 0x35, 0x33])
    expect(link.getState().dt2Diagnostic?.activeSet.modules?.[0].id).toBe('7d2f8b1f')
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
