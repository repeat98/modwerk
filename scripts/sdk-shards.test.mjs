// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { HOST_TEST_CAP } from './checks.mjs'
import { listedModuleTests } from './module-tests.mjs'
import { KEPT_BYTES, PEAKS_SEEN, RECORDED_PEAK_MB, WEIGHTS_PATH, coverageProblems, fingerprint, hashShard, inOrder, jobFile, memoryPlan, namesEmulator, parseShard, partition, planRun, readWeights, recordedPeakMb, runAdmitted, weightsText } from './sdk-shards.mjs'
import { sdkJobReserve } from './machine-slots.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const weights = readWeights(root)
// The jobs sdk:check runs at HEAD on this platform, as it lists them itself.
const listedWith = (env, ...args) => execFileSync(process.execPath, ['scripts/sdk-check.mjs', '--list', ...args], { cwd: root, encoding: 'utf8', env }).trim().split('\n')
const listed = (...args) => listedWith(process.env, ...args)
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

  it('splits the same whether or not npm run check leaves the own-builder tests out, which then run in no shard', () => {
    const own = name => name.startsWith('test_own_builder_'), without = { ...process.env }, left = { ...process.env, MODWERK_SKIP_OWN_BUILDER: '1' }
    delete without.MODWERK_SKIP_OWN_BUILDER
    const all = ['1/2', '2/2'].map(shard => listedWith(without, '--shard', shard)), skipped = ['1/2', '2/2'].map(shard => listedWith(left, '--shard', shard))
    expect(all.flat().filter(own).length).toBeGreaterThan(0)
    expect(skipped.map(lines => lines[0])).toEqual(all.map(lines => lines[0]))
    expect(skipped.map(lines => lines.slice(1))).toEqual(all.map(lines => lines.slice(1).filter(name => !own(name))))
  })

  it('names what a broken partition misses or repeats', () => {
    expect(coverageProblems(['a', 'b', 'c'], [['a', 'b'], ['b', 'x']])).toEqual(['c is in no shard', 'b is in shards 1 and 2', 'x is no job of this run'])
    expect(() => partition(['a', 'a'], {}, 2)).toThrow(/share a name: a/)
    expect(() => partition(['a'], {}, 0)).toThrow(/whole number of shards/)
  })

  it.each([['1/2', { index: 1, count: 2 }], ['3/3', { index: 3, count: 3 }]])('reads --shard %s', (text, shard) => expect(parseShard(text)).toEqual(shard))
  it.each(['0/2', '3/2', '1/0', 'a/b', '1', '', undefined, '1/2x', '1/2 ', '1/2\n', ' 1/2', '+1/2', '1/2.0'])('refuses --shard %j', text => expect(() => parseShard(text)).toThrow(/--shard takes i\/n/))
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

  it('admits no more at once than the workers when the memory would take more', async () => {
    let running = 0, peak = 0
    const run = () => new Promise(done => { peak = Math.max(peak, ++running); setTimeout(() => { running--; done() }, 2) })
    await runAdmitted([1, 2, 3, 4, 5], { workers: 2, budget: 100, reserve: () => 1, run })
    expect(peak).toBe(2)
  })

  it('reserves 1 GiB for a job that names an emulator, was seen above 400 MB or was never measured, and sizes the workers by memory', () => {
    const MB = 1024 ** 2, GB = 1024 ** 3, all = [...names, 'test_a_job_nobody_weighed.py']
    const text = name => name === 'test_a_job_nobody_weighed.py' ? 'a host test' : readFileSync(resolve(root, jobFile(name)), 'utf8')
    const plan = available => memoryPlan(all, { weights, text, available, most: 4 })
    const { reserves, line } = plan(64 * GB)
    // An emulator named in the file, a peak seen above 400 MB (test_dsp_programs.py names neither emulator nor "emu"), a weighed job, a new one.
    expect(Object.fromEntries(['test_resident_engines.py', 'test_dsp_programs.py', 'test_usb_hardware_probe.py', 'test_module_compat.py', 'test_a_job_nobody_weighed.py']
      .map(name => [name, reserves.get(name).bytes / MB]))).toEqual({
      'test_resident_engines.py': 1024, 'test_dsp_programs.py': 1024, 'test_usb_hardware_probe.py': 1024, 'test_module_compat.py': 512, 'test_a_job_nobody_weighed.py': 1024,
    })
    expect(reserves.size).toBe(all.length)
    expect(line).toMatch(/^SDK jobs: up to \d+ at a time .* reserve 512 MiB .* reserve 1 GiB \(\d+ name an emulator, \d+ seen above 400 MB, \d+ never measured\)\.$/)
    // The smallest reserve sizes the count, and memory binds before the cap of four does.
    expect(plan(KEPT_BYTES + 600 * MB).workers).toBe(1)
    expect(plan(KEPT_BYTES + 1100 * MB).workers).toBe(Math.min(2, availableParallelism()))
    expect(plan(KEPT_BYTES + 1100 * MB).budget).toBe(1100 * MB)
  })

  it('lists only module host tests that exist as exceptions to the CPU cap', () => {
    const tests = listedModuleTests(root)
    for (const name of HOST_TEST_CAP.exceptions) expect(tests, name).toContain(name)
    expect(HOST_TEST_CAP.capCpuMs.ci).toBeGreaterThanOrEqual(HOST_TEST_CAP.capCpuMs.local)
  })
})

describe('sdk:check verdict', () => {
  // A checkout of its own: sdk:check's scripts, one machine with one module, a failing SDK test and a module host test that fails and
  // one that dies by a signal (module host tests run under the CPU parent, whose exit code is their verdict). Windows runs neither.
  it.skipIf(process.platform === 'win32')('fails each shard that holds a failing SDK test or module host test, names it, and passes the others', () => {
    const dir = mkdtempSync(join(tmpdir(), 'modwerk-sdk-check-'))
    try {
      cpSync(resolve(root, 'scripts'), join(dir, 'scripts'), { recursive: true })
      const write = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
      const test = body => 'import os, signal, unittest\nclass T(unittest.TestCase):\n    def test_it(self):\n        ' + body + '\nif __name__ == "__main__":\n    unittest.main()\n'
      write('scripts/sdk-weights.json', '{}\n')
      write('src/devices/machines.generated.json', JSON.stringify([{ id: 'octatrack', sdk: { platform: 'octabam', modules: 'sdk/octatrack/modules' } }]))
      write('sdk/tests/test_fails.py', test('self.fail("on purpose")'))
      write('sdk/tests/test_passes.py', test('pass'))
      write('sdk/octatrack/modules/demo/tests/test_fails.py', test('self.fail("on purpose")'))
      write('sdk/octatrack/modules/demo/tests/test_killed.py', test('os.kill(os.getpid(), signal.SIGKILL)'))
      write('sdk/octatrack/modules/demo/tests/test_passes.py', test('pass'))
      write('sdk/runtime/upload/tests/run_host.sh', 'exit 0\n')
      write('sdk/machines/octatrack/elekloader/test_recipe.py', test('pass'))
      const env = { ...process.env, MODWERK_SLOTS: '0' }
      delete env.MODWERK_SKIP_OWN_BUILDER
      const runs = ['1/2', '2/2'].map(shard => spawnSync(process.execPath, ['scripts/sdk-check.mjs', '--shard', shard], { cwd: dir, env, encoding: 'utf8' }))
      const named = runs.map(run => /^SDK checks FAILED: (.+)$/m.exec(run.stderr)?.[1].split(', ') ?? [])
      expect(named.flat().sort()).toEqual(['sdk/octatrack/modules/demo/tests/test_fails.py', 'sdk/octatrack/modules/demo/tests/test_killed.py', 'test_fails.py'])
      for (const [i, run] of runs.entries()) {
        expect(run.stdout.split('\n')[0]).toMatch(new RegExp(`^shard ${i + 1}/2: \\d of 7 jobs, partition [0-9a-f]{64}$`))
        expect(run.status, run.stdout + run.stderr).toBe(named[i].length ? 1 : 0)
      }
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }, 120_000)
})
