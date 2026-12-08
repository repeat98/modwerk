// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { HOST_TEST_CAP } from './checks.mjs'
import { listedModuleTests } from './module-tests.mjs'
import { PEAKS_SEEN, RECORDED_PEAK_MB, WEIGHTS_PATH, coverageProblems, fingerprint, hashShard, inOrder, namesEmulator, parseShard, partition, planRun, readWeights, recordedPeakMb, runAdmitted, weightsText } from './sdk-shards.mjs'
import { sdkJobReserve } from './machine-slots.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const weights = readWeights(root)
// The jobs sdk:check runs at HEAD on this platform, as it lists them itself.
const listed = (...args) => execFileSync(process.execPath, ['scripts/sdk-check.mjs', '--list', ...args], { cwd: root, encoding: 'utf8' }).trim().split('\n')
let names
beforeAll(() => { names = listed() })

describe('sdk:check shards', () => {
  it('reads committed weights, one job per line, sorted, in whole seconds', () => {
    expect(readFileSync(resolve(root, WEIGHTS_PATH), 'utf8')).toBe(weightsText(weights))
    expect(Object.keys(weights).length).toBeGreaterThan(100)
    // The reference models are the heaviest jobs: two shards each get some of them, and their loads differ by less than one job.
    const references = Object.keys(weights).filter(name => name.endsWith('/test_reference.py') && weights[name] >= 10)
    expect(references.length).toBeGreaterThanOrEqual(5)
    const shards = partition(names, weights, 2), load = shards.map(shard => shard.reduce((sum, name) => sum + (weights[name] ?? 0), 0))
    for (const shard of shards) expect(references.filter(name => shard.includes(name)).length).toBeGreaterThanOrEqual(2)
    expect(Math.abs(load[0] - load[1])).toBeLessThanOrEqual(Math.max(...Object.values(weights)))
  })

  it.each([1, 2, 3])('puts every job sdk:check runs at HEAD in exactly one of %i shards', n => {
    expect(names.length).toBeGreaterThan(100)
    const shards = partition(names, weights, n)
    expect(coverageProblems(names, shards)).toEqual([])
    expect(shards.flat().sort()).toEqual([...names].sort())
    // Jobs without a weight (added since the weights were measured) are among them and land by their hash.
    for (const name of names.filter(name => !Object.hasOwn(weights, name))) expect(shards[hashShard(name, n)]).toContain(name)
  })

  it('lands a new job in exactly one shard and moves no other', () => {
    for (const n of [1, 2, 3]) {
      const before = partition(names, weights, n), after = partition([...names, 'test_a_job_nobody_weighed.py'], weights, n)
      expect(after.flat().filter(name => name === 'test_a_job_nobody_weighed.py')).toHaveLength(1)
      expect(after.map(shard => shard.filter(name => name !== 'test_a_job_nobody_weighed.py'))).toEqual(before)
    }
  })

  it('splits the same with no times file, a full one and a perturbed one; times only order a shard', () => {
    const full = Object.fromEntries(names.map((name, i) => [name, (i * 7919) % 101 + 0.5]))
    const perturbed = Object.fromEntries(names.filter((_, i) => i % 3).map((name, i) => [name, (i * 104729) % 997]))
    for (const n of [2, 3]) for (let index = 1; index <= n; index++) {
      const plans = [{}, full, perturbed].map(times => planRun({ names, weights, times, shard: { index, count: n } }))
      expect(new Set(plans.map(plan => plan.fingerprint)).size).toBe(1)
      expect(new Set(plans.map(plan => plan.line)).size).toBe(1)
      for (const plan of plans) expect([...plan.run].sort()).toEqual(plan.shards[index - 1])
    }
    // Inside a shard the slowest of the last run starts first, a job without a time before all.
    const { run } = planRun({ names, weights, times: perturbed, shard: { index: 1, count: 2 } })
    const untimed = run.filter(name => !Object.hasOwn(perturbed, name)).length
    expect(run.slice(untimed).map(name => perturbed[name])).toEqual(run.slice(untimed).map(name => perturbed[name]).sort((a, b) => b - a))
  })

  it('does not depend on the order the jobs are listed in', () => {
    const reversed = [...names].reverse()
    expect(fingerprint(partition(reversed, weights, 2))).toBe(fingerprint(partition(names, weights, 2)))
  })

  it('without --shard runs every job, in the order sdk:check always used', () => {
    const times = { 'test_b.py': 3, 'test_c.py': 9 }
    expect(planRun({ names: ['test_a.py', 'test_b.py', 'test_c.py', 'test_d.py'], weights, times }).run).toEqual(['test_a.py', 'test_d.py', 'test_c.py', 'test_b.py'])
    expect(inOrder(names, {})).toEqual(names)
  })

  it('prints the same fingerprint from both shards, whose union is the unsharded list', () => {
    const one = listed('--shard', '1/2'), two = listed('--shard=2/2')
    expect(one[0]).toMatch(/^shard 1\/2: \d+ of \d+ jobs, partition [0-9a-f]{64}$/)
    expect(one[0].split(' partition ')[1]).toBe(two[0].split(' partition ')[1])
    const jobs = [...one.slice(1), ...two.slice(1)]
    expect(new Set(jobs).size).toBe(jobs.length)
    expect(jobs.sort()).toEqual([...names].sort())
  })

  it('names what a broken partition misses or repeats', () => {
    expect(coverageProblems(['a', 'b', 'c'], [['a', 'b'], ['b', 'x']])).toEqual(['c is in no shard', 'b is in shards 1 and 2', 'x is no job of this run'])
    expect(() => partition(['a', 'a'], {}, 2)).toThrow(/share a name: a/)
    expect(() => partition(['a'], {}, 0)).toThrow(/whole number of shards/)
  })

  it.each([['1/2', { index: 1, count: 2 }], ['3/3', { index: 3, count: 3 }]])('reads --shard %s', (text, shard) => expect(parseShard(text)).toEqual(shard))
  it.each(['0/2', '3/2', '1/0', 'a/b', '1', '', undefined])('refuses --shard %s', text => expect(() => parseShard(text)).toThrow(/--shard takes i\/n/))
})

describe('sdk:check memory', () => {
  it.each([
    ['from emulator import run', true],
    ['# runs under the Octatrack emulator', true],
    ['EMULATED = True', true],
    ['subprocess.run([ot_emu, image])', true],
    ['emu.press("PLAY")', true],
    ['from unicorn import Uc', true],
    ['a host test needs no firmware, no unit', false],
    ['temu = demux(menu)', false],
    ['emus = 3; emulsion = 1', false],
  ])('reads %j as naming an emulator: %s', (text, named) => expect(namesEmulator(text)).toBe(named))

  it('records a peak for a weighed job and for one seen above it, none for a job never measured', () => {
    expect(recordedPeakMb('test_module_compat.py', weights)).toBe(RECORDED_PEAK_MB)
    expect(recordedPeakMb('test_a_job_nobody_weighed.py', weights)).toBeUndefined()
    for (const [name, mb] of Object.entries(PEAKS_SEEN)) {
      expect(names, name).toContain(name)
      expect(recordedPeakMb(name, weights)).toBe(mb)
      // Each was seen above the line, so it keeps 1 GiB though its file names no emulator.
      expect(sdkJobReserve({ peakMb: recordedPeakMb(name, weights), namesEmulator: false })).toBe(1024 ** 3)
    }
  })

  it('admits jobs in order, no more at once than the workers, and none beyond the memory unless it runs alone', async () => {
    const log = [], release = new Map()
    let running = 0, peak = 0, held = 0, heldPeak = 0
    const jobs = [['big1', 4], ['small1', 1], ['small2', 1], ['huge', 9], ['small3', 1], ['big2', 4], ['small4', 1]]
    const run = ([name, size]) => new Promise(done => {
      running++; held += size; log.push([name, running])
      peak = Math.max(peak, running); if (running > 1) heldPeak = Math.max(heldPeak, held)
      release.set(name, () => { running--; held -= size; done() })
    })
    const finished = runAdmitted(jobs, { workers: 3, budget: 6, reserve: ([, size]) => size, run })
    // Finish the oldest running job whenever the scheduler waits.
    for (;;) {
      await new Promise(done => setTimeout(done, 1))
      if (!release.size) break
      const [name, finish] = release.entries().next().value
      release.delete(name); finish()
    }
    await finished
    expect(log.map(([name]) => name)).toEqual(jobs.map(([name]) => name))
    expect(log.find(([name]) => name === 'huge')[1]).toBe(1)
    expect(peak).toBeLessThanOrEqual(3)
    expect(heldPeak).toBeLessThanOrEqual(6)
  })

  it('lists only module host tests that exist as exceptions to the CPU cap', () => {
    const tests = listedModuleTests(root)
    for (const name of HOST_TEST_CAP.exceptions) expect(tests, name).toContain(name)
    expect(HOST_TEST_CAP.capCpuMs.ci).toBeGreaterThanOrEqual(HOST_TEST_CAP.capCpuMs.local)
  })
})
