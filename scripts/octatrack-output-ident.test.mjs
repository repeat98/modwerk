import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { channelShift, compareMidi, compareRuns, judge, midiMessages, readRun } from './octatrack-output-ident.mjs'

// Synthetic data only: a deterministic pseudo-random signal per slot, no emulator and no firmware.
const signal = (length, seed) => Float64Array.from({ length }, () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 9) / 8388608 - 0.5)
const run = (overrides = {}) => ({ cores: { core0: [signal(4000, 1), signal(4000, 2)], core1: [signal(4000, 3), new Float64Array(4000)] }, midi: Buffer.from([0x90, 60, 100, 61, 100, 0x80, 60, 0]), ...overrides })

function wav24(channels) {
  const frames = channels[0].length, data = Buffer.alloc(frames * channels.length * 3), header = Buffer.alloc(44)
  for (let n = 0; n < frames; n++) channels.forEach((c, k) => data.writeIntLE(Math.round(c[n] * 8388607), (n * channels.length + k) * 3, 3))
  header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20); header.writeUInt16LE(channels.length, 22); header.writeUInt32LE(44100, 24)
  header.writeUInt32LE(44100 * 3 * channels.length, 28); header.writeUInt16LE(3 * channels.length, 32); header.writeUInt16LE(24, 34)
  header.write('data', 36); header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

function runDir(log, channels) {
  const dir = mkdtempSync(join(tmpdir(), 'ident-test-'))
  writeFileSync(join(dir, 'out.log'), log)
  if (channels) writeFileSync(join(dir, 'out_core0.wav'), wav24(channels))
  return dir
}
const LOADED = 'load run ended: LOAD PROJECT handled, 12.0 ms after the post\n'

describe('octatrack output ident', () => {
  it('finds two identical runs identical', () => {
    expect(compareRuns(run(), run()).verdict).toBe('IDENTICAL')
  })

  it('fails a truncated candidate', () => {
    const short = run(); short.cores.core0[0] = short.cores.core0[0].slice(0, 3000)
    const result = compareRuns(run(), short)
    expect(result.verdict).toBe('DIFFERS')
    expect(result.lines.join('\n')).toMatch(/core0 slot 0: differs \(4000 against 3000 samples\)/)
  })

  it('reports a shifted channel with its shift', () => {
    const late = run(), a = run().cores.core1[0]
    late.cores.core1[0] = Float64Array.from({ length: 4000 }, (_, n) => n < 37 ? 0 : a[n - 37])
    const result = compareRuns(run(), late)
    expect(result.verdict).toBe('EQUAL UP TO SHIFTS')
    expect(result.lines).toEqual(['core1 slot 0: equal shifted by +37 samples (second run relative to first)'])
    expect(channelShift(a, late.cores.core1[0], 16)).toBeNull()
  })

  it('treats a moved real-time byte and running status as equal message by message', () => {
    const a = Buffer.from([0x90, 60, 100, 0xf8, 0x90, 61, 100]), b = Buffer.from([0x90, 0xf8, 60, 100, 61, 100])
    expect(compareMidi(a, b)).toBe('equal')
    expect(midiMessages(b)).toEqual({ messages: ['90 3c 64', '90 3d 64'], realtime: [0xf8] })
    expect(compareMidi(a, Buffer.from([0x90, 60, 100, 0x90, 61, 101, 0xf8]))).toBe('differs')
    expect(midiMessages(Buffer.from([0xf0, 0x00, 0xf8, 0x20, 0xf7, 61, 0xb0, 7, 0x7f]))).toEqual({ messages: ['f0 0 20 f7', 'stray 3d', 'b0 7 7f'], realtime: [0xf8] })
    expect(compareRuns(run({ midi: Buffer.from([0x90, 60, 100, 0xf8, 61, 100, 0x80, 60, 0]) }), run({ midi: Buffer.from([0x90, 60, 0xf8, 100, 61, 100, 0x80, 60, 0]) })).verdict).toBe('EQUAL UP TO SHIFTS')
  })

  it('fails a silent run, a run without audio and a project that never loaded', () => {
    expect(readRun(runDir(LOADED, [new Float64Array(100), new Float64Array(100)])).fail).toMatch(/silent run/)
    expect(readRun(runDir(LOADED)).fail).toMatch(/no audio file/)
    expect(readRun(runDir('load run ended: TIME -- LOAD PROJECT never entered\n', [signal(100, 5)])).fail).toMatch(/project not loaded/)
    const good = readRun(runDir(LOADED, [signal(100, 5)]))
    expect(compareRuns(good, readRun(runDir(LOADED, [new Float64Array(100)]))).verdict).toBe('FAIL')
  })

  it('stops with exit 2 when the self control is not identical, before judging the candidate', () => {
    const noisy = run(); noisy.cores.core0[1] = signal(4000, 99)
    expect(judge(run(), noisy, run())).toMatchObject({ code: 2, verdict: 'scenario not deterministic' })
    expect(judge(run(), run(), run()).code).toBe(0)
    expect(judge(run(), run(), run({ midi: Buffer.from([0x90, 60, 99]) }))).toMatchObject({ code: 1, verdict: 'DIFFERS' })
  })
})
