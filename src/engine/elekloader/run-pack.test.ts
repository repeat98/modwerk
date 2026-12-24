import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sha } from '../elektron/bytes.ts'
import { packSection } from '../elektron/codec/pack.ts'
import { depackSection } from '../elektron/codec/depack.ts'
import { packMain, packRun } from './run-pack.ts'

const load = 0x40000400, runLoad = 0x40000500, start = 0x40a955e0

describe('the base .run stored packed', () => {
  it('replaces the trailing plain .run with the kit section that unpacks to it', () => {
    const run = Uint8Array.from({ length: 4096 }, (_, i) => (i % 97) ^ (i >> 9))
    const main = new Uint8Array(runLoad - load + run.length)
    main.fill(0x4e, 0, runLoad - load)
    main.set(run, runLoad - load)
    const packed = packRun(main, { run_load: runLoad, ddr: [start, start + run.length] }, load)
    expect(packed.subarray(0, runLoad - load)).toEqual(main.subarray(0, runLoad - load))
    expect(packed.length).toBeLessThan(main.length)
    expect(depackSection(packed.subarray(runLoad - load))).toEqual(run)
  })

  it('refuses an image that does not end with its linked .run', () => {
    const main = new Uint8Array(runLoad - load + 16)
    expect(() => packRun(main, { run_load: runLoad, ddr: [start, start + 12] }, load)).toThrow('linked .run')
    expect(() => packRun(main, { run_load: load, ddr: [start, start + main.length] }, load)).toThrow('linked .run')
  })

  it('packs the bytes build_core.py packs (sdk/tests/test_run_pack.py pins the same digest)', () => {
    const base = Uint8Array.from({ length: 40000 }, (_, i) => ((i * i >> 3) ^ (i >> 7)) & 0xff)
    const data = new Uint8Array(52000)
    data.set(base)
    for (let k = 0; k < 3; k++) data.set(base.subarray(1000, 5000), 40000 + 4000 * k)
    expect(sha(packSection(data))).toBe('5b6b45e7041999bafc6b033b54293555634303df90ce3fb8cfa39e0f52951eb3')
  })

  // test_run_pack.py packs these bytes too and pins the same digest.
  const prefix = new TextEncoder().encode('ABCD'.repeat(64) + 'ACDDC')
  const block = new Uint8Array([...prefix, ...Uint8Array.from({ length: 256 }, (_, i) => i)])
  const data = new Uint8Array(block.length * 4)
  for (let i = 0; i < 4; i++) data.set(block, i * block.length)
  const byCost = '18a1ec5957209010d48c7b5be07baa265d0382a0119a7af893f2802b9a2bd7f3'

  it('selects the same lower-cost stream as the native beta builder', () => {
    const main = new Uint8Array(runLoad - load + data.length)
    main.set(data, runLoad - load)
    const layout = { run_load: runLoad, ddr: [start, start + data.length] as [number, number] }
    const packed = packRun(main, layout, load, 'cost').subarray(runLoad - load)
    expect(packed.length).toBeLessThan(packSection(data, true, true).length)
    expect(sha(packed)).toBe(byCost)
    expect(depackSection(packed)).toEqual(data)
  })

  it('packs the whole image that way only for a base that asks for it, so the published ones keep their bytes', () => {
    expect(packMain(data, new Map([['mw_run_unpack', 0], ['mw_run_cost', 0]]))).toEqual(packSection(data))
    // The name the next base's boot exports: build_core.py packs its image by cost.
    const boot = readFileSync(new URL('../../../sdk/machines/octatrack/elekloader/run_unpack.s', import.meta.url), 'utf8')
    const symbols = new Map([...boot.matchAll(/^\s*\.globl\s+(\w+)$/gm)].map(([, name]) => [name, 0]))
    expect(sha(packMain(data, symbols))).toBe(byCost)
  })

  it('matches the boot decoder fixture when lookahead and a deeper search save space', () => {
    const prefix = 'abcXbcdefghXabcdefgh'
    const middle = Array.from({ length: 79 }, (_, i) => 'abc' + String.fromCharCode(i + 1)).join('')
    const data = new TextEncoder().encode(prefix + middle + prefix + '\0'.repeat(8192))
    const main = new Uint8Array(runLoad - load + data.length)
    main.set(data, runLoad - load)
    const layout = { run_load: runLoad, ddr: [start, start + data.length] as [number, number] }
    const original = packRun(main, layout, load).subarray(runLoad - load)
    const packed = packRun(main, layout, load, true).subarray(runLoad - load)
    expect(original).toEqual(packSection(data))
    expect(packed.length).toBeLessThan(original.length)
    expect(sha(packed)).toBe('fdf3855cbf827d390c7895b1b97ac561a444a7c916257f9e4031dd32ad35302c')
    expect(depackSection(packed)).toEqual(data)
  })
})
