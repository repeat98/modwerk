import { afterEach, describe, expect, it, vi } from 'vitest'
import { observeDt2, type Dt2Reporter } from './dt2-status'
import type { Dt2Reading } from '../engine/elektron/dt2-unit-link'
import { parseDt2Ident } from '../engine/elektron/dt2-link'
import { u32 } from '../engine/elektron/link-wire'
import published from '../engine/assets/digitakt-ii-module-packages.json'
import { MIDIVERB_USB } from '../engine/elektron/dt2-midiverb'
import { validateDiagnostic } from '../../server/octatrack-diagnostics'

const identity = (features: number) => parseDt2Ident(Uint8Array.from(Array.from({ length: 23 }, (_, i) =>
  u32(i === 22 ? features : i === 17 ? 200 : i === 18 ? 2 : i === 16 ? 7 : 0)).flat()))
const row = published.packages[0]
const sample = (ticks = 100, measured = 750): Dt2Reading => ({
  identity: { ...identity(7), counts: { ...identity(7).counts, ticks } },
  modules: null,
  set: [row, MIDIVERB_USB].map(p => ({ id: p.module, sha: p.sha256.slice(0, 32), live: true, on: true })),
  load: { windows: 5, blocks: 3750, windowPercent: 33.4, windowPeakPercent: 75.6, peakPercent: 90,
    dsp: { measured, windowCycles: 300000, windowPeakCycles: 500000, peakCycles: 550000, last: 0 } },
})
afterEach(() => { vi.useRealTimers() })

describe('Digitakt II connection reports', () => {
  it('distinguishes a missing transport flag from stopped and playing, keeping batch support', () => {
    expect(identity(1).playing).toBeUndefined()
    expect(identity(5).playing).toBeUndefined()
    expect(identity(3)).toMatchObject({ syncDisplay: true, playing: false })
    expect(identity(7)).toMatchObject({ syncDisplay: true, playing: true })
  })
  it('sends only public IDs, verifies versions by digest and omits partial averages', () => {
    const send = vi.fn<Dt2Reporter>(), observe = observeDt2(() => send)
    const read = sample(10, 350)
    read.set!.push({ id: 'private-id', on: true, live: true, sha: 'private-hash' })
    read.set![0].sha = ''
    observe(read)
    const event = send.mock.calls[0][0]
    expect(event.dt2).toEqual({ signal: 'connected', ticks: 10, windows: 5, ageSeconds: 0, playing: true,
      cpu: { mean: 334, peak: 756 }, dsp: { measured: 350, peak: 750 }, unknown: 1,
      modules: [{ id: row.id, on: true, live: true }, { id: 'midiverb', version: MIDIVERB_USB.version, on: true, live: true }] })
    const payload = { ...event, id: crypto.randomUUID(), client: { browser: 'chrome', os: 'macos' } }
    expect(validateDiagnostic(payload)).toEqual(payload)
    for (const bad of [{ text: 'private' }, { modules: read.set }, { modules: [{ id: row.id, version: 'unknown', live: true, on: true }] },
      { dsp: { measured: 749, mean: 230 } }, { dsp: { measured: 751 } }, { playing: 1 }, { signal: 'crash' }, { restore: 'private' }, { windows: -1 }])
      expect(() => validateDiagnostic({ ...payload, dt2: { ...event.dt2, ...bad } })).toThrow()
    expect(() => validateDiagnostic({ ...payload, log: {} })).toThrow()
  })
  it('accepts each published package against the public catalogue used by the Worker', () => {
    const send = vi.fn<Dt2Reporter>(), observe = observeDt2(() => send)
    const read = sample()
    read.set = published.packages.map(row => {
      const pkg = row.id === MIDIVERB_USB.id ? MIDIVERB_USB : row
      return { id: pkg.module, sha: pkg.sha256.slice(0, 32), live: true, on: true }
    })
    observe(read)
    const event = send.mock.calls[0][0]
    expect(event.dt2.modules?.map(m => m.version)).toEqual(published.packages.map(p => p.version))
    expect(() => validateDiagnostic({ ...event, id: crypto.randomUUID(), client: { browser: 'chrome', os: 'macos' } })).not.toThrow()
  })
  it('reports a restore transition even if the installed list stays the same', () => {
    const send = vi.fn<Dt2Reporter>(), observe = observeDt2(() => send)
    const read = sample()
    observe(read)
    for (const result of ['waiting', 'partly restored', 'skipped (SETTINGS held)', 'restored']) {
      read.identity.stored = { result, modules: 2, generation: 1 }
      observe(read)
    }
    read.identity.fx = { pending: 0, failed: 1 }
    observe(read)
    expect(send.mock.calls.map(([e]) => e.dt2.restore)).toEqual([undefined, 'waiting', 'incomplete', 'skipped', undefined, 'effect-failed'])
  })
  it('reports the reading before a direct counter reset and limits high load notices', () => {
    vi.useFakeTimers()
    const send = vi.fn<Dt2Reporter>(), observe = observeDt2(() => send)
    const read = sample()
    observe(read)
    read.load!.windows++
    read.load!.windowPeakPercent = 99
    observe(read)
    read.load!.windows++
    observe(read)
    observe(sample(2))
    expect(send.mock.calls.map(([e]) => e.dt2.signal)).toEqual(['connected', 'high-load', 'before-reset', 'counter-reset'])
    expect(send.mock.calls[2][0].dt2.ticks).toBe(100)
    expect(send.mock.calls[3][0].dt2.ticks).toBe(2)
  })
  it('retains the last good sample across a lost connection and detects a backwards counter without calling it a crash', () => {
    vi.useFakeTimers()
    const send = vi.fn<Dt2Reporter>(), observe = observeDt2(() => send)
    observe(sample())
    vi.advanceTimersByTime(6000)
    observe('missing')
    expect(send).toHaveBeenCalledTimes(1)
    observe('missing')
    observe('disconnected')
    expect(send.mock.calls[1][0].dt2).toMatchObject({ signal: 'missing', ageSeconds: 6, ticks: 100, dsp: { mean: 450 } })
    observe(sample(10))
    observe('disconnected')
    observe(sample(120))
    expect(send.mock.calls.map(([e]) => e.dt2.signal)).toEqual(['connected', 'missing', 'counter-reset', 'disconnected', 'resumed'])
  })
  it('separates a stuck meter from a missing reply, skips stale load and forgets the old account', () => {
    vi.useFakeTimers()
    const send = vi.fn<Dt2Reporter>(), next = vi.fn<Dt2Reporter>()
    let current: Dt2Reporter | undefined = send
    const observe = observeDt2(() => current)
    observe(sample())
    vi.advanceTimersByTime(6000)
    observe(sample(300))
    expect(send.mock.calls[1][0].dt2.signal).toBe('meter-stalled')
    expect(send.mock.calls[1][0].dt2.cpu).toBeUndefined()
    const fresh = sample(400)
    fresh.load!.windows++
    observe(fresh)
    expect(send.mock.calls[2][0].dt2.signal).toBe('meter-resumed')
    current = undefined
    observe('disconnected')
    current = next
    observe('disconnected')
    expect(next).not.toHaveBeenCalled()
    observe({ ...sample(), identity: identity(1), set: null, load: null })
    expect(next.mock.calls[0][0].dt2).toEqual({ signal: 'connected', ticks: 0, ageSeconds: 0 })
  })
})
