// SPDX-License-Identifier: GPL-3.0-or-later
// How sdk:check (scripts/sdk-check.mjs) splits its jobs into shards and admits them by memory.
//
//   npm run sdk:check -- --shard 1/2     # the first of two shards; every shard prints the same partition fingerprint
//   npm run sdk:check -- --list          # the jobs it would run, in order, without running them
//
// The split is a pure function of the job names and the committed weights (scripts/sdk-weights.json), so the shards of one run
// compute the same partition whatever each runner has cached, and no job runs in two shards or in none. The local times file
// (node_modules/.cache/sdk-check-times.json) only orders the jobs inside a shard.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sdkJobReserve, workersFor } from './machine-slots.mjs'

export const WEIGHTS_PATH = 'scripts/sdk-weights.json'

/** The committed weights: seconds per job, from the unittest times of three CI runs of the suite (median,
 * rounded up, at least 1: a job costs at least its process start). Throws for anything but whole seconds of 1 or more. */
export function readWeights(root) {
  const weights = JSON.parse(readFileSync(resolve(root, WEIGHTS_PATH), 'utf8'))
  for (const [name, seconds] of Object.entries(weights)) {
    if (!Number.isInteger(seconds) || seconds < 1) throw new Error(WEIGHTS_PATH + ': ' + name + ' weighs ' + JSON.stringify(seconds) + '; a weight is whole seconds, 1 or more.')
  }
  return weights
}

/** scripts/sdk-weights.json as text: one job per line, sorted, so two pull requests that each weigh a job touch two lines. */
export const weightsText = weights => '{\n' + Object.keys(weights).sort(byName).map(name => '  ' + JSON.stringify(name) + ': ' + weights[name]).join(',\n') + '\n}\n'

// Code-unit order, the same on every platform and locale.
const byName = (a, b) => a < b ? -1 : a > b ? 1 : 0

/** The shard of a job without a weight: the first four bytes of the SHA-256 of its name, modulo n. */
export const hashShard = (name, n) => createHash('sha256').update(name).digest().readUInt32BE(0) % n

/** `names` in `n` shards, each sorted by name. Weighted jobs go heaviest first (equal weights by name), each to the shard with the
 * least weight so far (the first of equals); a job without a weight goes to its hashShard, so a new job moves no other. */
export function partition(names, weights, n) {
  if (!Number.isInteger(n) || n < 1) throw new Error('A partition needs a whole number of shards, 1 or more; got ' + n + '.')
  const sorted = [...names].sort(byName)
  const twice = sorted.filter((name, i) => name === sorted[i - 1])
  if (twice.length) throw new Error('Two SDK jobs share a name: ' + [...new Set(twice)].join(', '))
  const weighed = name => Object.hasOwn(weights, name)
  const shards = Array.from({ length: n }, () => []), load = Array(n).fill(0)
  for (const name of sorted.filter(weighed).sort((a, b) => weights[b] - weights[a] || byName(a, b))) {
    const lightest = load.indexOf(Math.min(...load))
    shards[lightest].push(name)
    load[lightest] += weights[name]
  }
  for (const name of sorted) if (!weighed(name)) shards[hashShard(name, n)].push(name)
  return shards.map(shard => shard.sort(byName))
}

/** The fingerprint every shard prints: the SHA-256 of the whole partition. */
export const fingerprint = shards => createHash('sha256').update(JSON.stringify(shards)).digest('hex')

/** What is wrong with a partition of `names`: a job in no shard, in two, or one that is not a job. */
export function coverageProblems(names, shards) {
  const seen = new Map()
  for (const [i, shard] of shards.entries()) for (const name of shard) seen.set(name, [...seen.get(name) ?? [], i + 1])
  return [
    ...names.filter(name => !seen.has(name)).map(name => name + ' is in no shard'),
    ...[...seen].filter(([, at]) => at.length > 1).map(([name, at]) => name + ' is in shards ' + at.join(' and ')),
    ...[...seen.keys()].filter(name => !names.includes(name)).map(name => name + ' is no job of this run'),
  ]
}

/** `--shard i/n` as { index, count }; throws with the usage for anything else. */
export function parseShard(text) {
  const match = /^(\d+)\/(\d+)$/.exec(text ?? '')
  const index = Number(match?.[1]), count = Number(match?.[2])
  if (!match || count < 1 || index < 1 || index > count) throw new Error('--shard takes i/n with 1 <= i <= n, such as --shard 1/2; got ' + JSON.stringify(text ?? '') + '.')
  return { index, count }
}

/** The order jobs start in: the slowest of the last run first, a job without a time (new) before them all, ties as listed. */
export const inOrder = (names, times) => [...names].sort((a, b) => (times[b] ?? Infinity) - (times[a] ?? Infinity))

/** What one run executes. Without a shard: every job, in inOrder. With one: the whole partition, checked to cover every job once,
 * its fingerprint, and this shard's jobs in inOrder. `times` never changes which shard a job is in. */
export function planRun({ names, weights, times, shard }) {
  if (!shard) return { run: inOrder(names, times) }
  const shards = partition(names, weights, shard.count), problems = coverageProblems(names, shards)
  if (problems.length) throw new Error('The shards do not cover every SDK job exactly once: ' + problems.join('; '))
  const mine = new Set(shards[shard.index - 1])
  return { shards, fingerprint: fingerprint(shards), run: inOrder(names.filter(name => mine.has(name)), times),
    line: `shard ${shard.index}/${shard.count}: ${mine.size} of ${names.length} jobs, partition ${fingerprint(shards)}` }
}

/** Whether a test file names an emulator, read from its text, comments included: a word that starts with "emulat" (emulator,
 * emulated), "emu" on its own or as part of a name (ot_emu, emu.run), or "unicorn" (the CPU emulator some tests drive). A
 * test that starts an emulator only through a helper that names it is not seen: such a job keeps 1 GiB only if it has no record. */
export const namesEmulator = text => /emulat|(?<![a-z])emu(?![a-z])|unicorn/i.test(text)

/** The default peak for jobs in scripts/sdk-weights.json, in MB. Phase 1 (8 December 2026) ran the original jobs twice
 * under /usr/bin/time: no process of any of them held more than 282 MB, and the nine job trees sampled that start compilers or
 * emulators peaked at 42 to 197 MB. Measure new jobs and record higher peaks in PEAKS_SEEN. */
export const RECORDED_PEAK_MB = 282

/** Jobs whose largest process was seen above 400 MB since, with what was seen in MB: each job of the suite alone under
 * /usr/bin/time -l on the owner's 16 GB Mac, 8 December 2026 (macOS runs tools that phase 1's Linux run skipped or ran smaller;
 * test_dsp_programs.py with the upstream:tools DSP toolchain, ELEKLOADER_DSP_ASM and ELEKLOADER_DSP56300 set). */
export const PEAKS_SEEN = {
  'test_dsp_gate.py': 598, 'test_dsp_programs.py': 416, 'test_usb_hardware_probe.py': 863,
  // 16 December 2026, /usr/bin/time -l with an empty Selache cache for each job (Rust 1.98.1).
  'test_dt2_fx_packages.py': 1409,
  'test_dt2_single_fx.py': 1343,
  'test_effects.py': 1349,
}

/** A job's recorded peak in MB: what PEAKS_SEEN holds for it, else RECORDED_PEAK_MB when scripts/sdk-weights.json weighs it, else none. */
export const recordedPeakMb = (name, weights) => Object.hasOwn(PEAKS_SEEN, name) ? PEAKS_SEEN[name] : Object.hasOwn(weights, name) ? RECORDED_PEAK_MB : undefined

/** The memory sdk:check leaves to everything else. */
export const KEPT_BYTES = 1024 ** 3

/** A job's test file: a module host test by its path, any other in sdk/tests. */
export const jobFile = name => name.includes('/') ? name : 'sdk/tests/' + name

/** How sdk:check's jobs share the memory: what each reserves (sdkJobReserve, from its file's text, `text(name)`, and its recorded
 * peak), how many may run at once (sized by the smallest reserve; runAdmitted holds the rest to `budget`) and the line saying why. */
export function memoryPlan(names, { weights, text, available, most }) {
  const reserves = new Map(names.map(name => {
    const emulator = namesEmulator(text(name)), peakMb = recordedPeakMb(name, weights)
    return [name, { emulator, peakMb, bytes: sdkJobReserve({ peakMb, namesEmulator: emulator }) }]
  }))
  const workers = workersFor({ most, each: Math.min(...[...reserves.values()].map(reserve => reserve.bytes)), keep: KEPT_BYTES, available })
  const large = [...reserves.values()].filter(reserve => reserve.bytes >= 1024 ** 3)
  const emulators = large.filter(reserve => reserve.emulator).length, unrecorded = large.filter(reserve => !reserve.emulator && reserve.peakMb === undefined).length
  const line = `SDK jobs: up to ${workers} at a time (${workersFor({ most, each: 1024 ** 3, keep: KEPT_BYTES, available })} if each reserved 1 GiB), `
    + `${Math.round(available / 1024 ** 2)} MB free, ${KEPT_BYTES / 1024 ** 2} kept: ${reserves.size - large.length} reserve 512 MiB (recorded peak below 400 MB), `
    + `${large.length} reserve 1 GiB (${emulators} name an emulator, ${large.length - emulators - unrecorded} seen above 400 MB, ${unrecorded} never measured).`
  return { reserves, workers, budget: available - KEPT_BYTES, line }
}

/** Runs `jobs` in their order, at most `workers` at once, each holding `reserve(job)` bytes of `budget` while it runs. The next job
 * waits until it fits, unless nothing runs: a job larger than the whole budget still runs, alone. */
export async function runAdmitted(jobs, { workers, budget, reserve, run }) {
  const running = new Set()
  let free = budget
  for (const job of jobs) {
    const need = reserve(job)
    while (running.size >= workers || (running.size > 0 && need > free)) await Promise.race(running)
    free -= need
    const done = Promise.resolve(run(job)).finally(() => { running.delete(done); free += need })
    running.add(done)
  }
  await Promise.all(running)
}
