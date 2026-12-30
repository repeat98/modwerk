// SPDX-License-Identifier: GPL-3.0-or-later
// Local development only. No imports from check, pr:ready or test:procedure.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { pythonCommand } from '../python.mjs'
import { capture, validate } from './capture.mjs'
import { evidence, scenarios } from './scenarios.mjs'

const root = resolve(import.meta.dirname, '../..')
const sha = data => createHash('sha256').update(data).digest('hex')
const digest = value => sha(JSON.stringify(value))
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const files = ['impact.mjs', 'capture.mjs', 'scenarios.mjs', 'session.mjs', 'usb-replies.mjs',
  '../usb-bench.mjs', '../python.mjs', '../../desktop/src/bridge-access.mjs']

export function pair(id) {
  const match = /^(sdk\/(?:[a-z0-9_-]+\/)+test_[a-z0-9_]+\.py)::([A-Za-z_]\w*\.test_\w+)$/.exec(id)
  assert.ok(match, 'Expected sdk/.../test_*.py::Class.test_method')
  return match.slice(1)
}

export function contract(id) {
  const [file, method] = pair(id)
  const report = spawnSync(pythonCommand(), ['-B', file, '-v', method], { cwd: root, encoding: 'utf8' })
  if (report.error) throw report.error
  if (!passed(report)) throw new Error(id + ' did not pass. ' + report.stderr)
  console.log('Passed', method)
}

export function passed({ status, stderr }) {
  return status === 0 && /^Ran 1 test in /m.test(stderr) && /\bOK\s*$/.test(stderr) && !/\.\.\. skipped/.test(stderr)
}

export function inputs(build, emulator, mki) {
  const image = join(build, 'MAIN.raw'), proof = read(join(build, 'proofs.json'))
  const symbols = read(join(build, 'symbols.json'))
  const bytes = readFileSync(image), hash = sha(bytes)
  assert.equal(hash, proof.manifest.main_sha256, 'The image does not match the proof')
  assert.equal(bytes.length, proof.manifest.main_len)
  assert.match(proof.configurationHash, /^[a-f0-9]{64}$/)
  const [lo, hi] = proof.manifest.link.layout.ddr
  assert.ok(lo >= 0x40000000 && lo < hi && hi <= 0x42000000)
  for (const key of ['usbmidi_rx_setcfg_shim', 'modwerk_ep0_bus_reset', 'mw_frame_enter']) {
    const pc = symbols['core:' + key]
    assert.ok(Number.isInteger(pc) && pc >= lo && pc < hi && pc === symbols[key], 'Missing or invalid base symbol ' + key)
  }
  const key = digest([hash, proof, symbols, sha(readFileSync(emulator)), mki, process.version, process.platform, process.arch,
    files.map(file => sha(readFileSync(resolve(import.meta.dirname, file))))])
  return { image, emulator, mki, hash, base: proof.configurationHash, symbols, sources: proof.sources, lo, hi, key }
}

// An exact symbol entry is evidence that the address ran. Never extend the
// preceding name across a gap or attribute runtime allocations to the base.
export function describe({ trace, name, result }, { symbols, lo, hi }) {
  const reached = new Set(trace.pcs)
  const entries = Object.keys(symbols).filter(key => key.startsWith('core:') &&
    symbols[key] >= lo && symbols[key] < hi && reached.has(symbols[key])).map(k => k.slice(5)).sort()
  const isr = row => row[7] + row[8] // frame, sample, then masks 0 through 7
  const peak = trace.frames.reduce((best, row) => !best || isr(row) > isr(best) ? row : best, null)
  const labels = Object.entries(symbols).filter(([k, pc]) => k.startsWith('core:') && pc >= lo && pc < hi)
    .sort((a, b) => b[1] - a[1])
  const hot = trace.samples.filter(([mask]) => mask === 5 || mask === 6)
    .sort((a, b) => b[2] - a[2]).slice(0, 10).map(([mask, pc, count]) => {
      const near = pc < hi && labels.find(([, addr]) => addr <= pc && pc - addr < 4096)
      return { mask, pc, count, nearby: near ? near[0] + '+' + (pc - near[1]) : null }
    })
  return { name, result, hits: trace.hits, entries, frames: trace.frames.length,
    peak: peak && { frame: peak[0], sample: peak[1], isr: isr(peak), masks: peak.slice(2), hot } }
}

export function lookup(record, key, name, symbols) {
  try {
    const { data, checksum } = record
    if (!data || digest(data) !== checksum || data.key !== key || data.name !== name || data.status !== 'passed' || !data.clean) return
    if (data.summary?.length !== data.phases.length || !data.summary.every(row => Array.isArray(row.entries))) return
    for (const { trace } of data.phases) validate(trace, scenarios[name].dsp)
    evidence(name, data.phases, symbols)
    return data
  } catch { return undefined }
}

// Keep only hashes and entry names in the history. A pass from a different
// image can decide the order of work but can never count as a pass here.
export function changes(previous, current) {
  if (!previous || !current) return []
  const paths = new Set([...Object.keys(previous), ...Object.keys(current)])
  return [...paths].filter(path => previous[path] !== current[path])
    .map(path => path.replace(/^sdk\/machines\/octatrack\//, ''))
}

export function plan(names, records, { changed = [], symbol = [], reuse = false, history = {}, sources } = {}) {
  const known = changed.every(file => names.some(name => scenarios[name].paths.includes(file)))
  const ranked = names.map(name => {
    const prior = records[name], last = history[name]
    const entries = prior?.summary.flatMap(row => row.entries) ?? last?.entries ?? []
    const touched = entries.some(entry => symbol.includes(entry))
    const paths = [...changed, ...changes(last?.sources, sources)]
    const match = paths.some(file => scenarios[name].paths.includes(file))
    // Execution can promote a case. Absence of a hit never authorizes a skip.
    const reason = touched ? 'executed symbol' : match ? 'declared dependency' : !prior ? 'no matching pass' :
      scenarios[name].dsp ? 'timing' : !known ? 'unknown path' : symbol.length || changed.length ? 'unproven impact' : 'exact pass'
    return { name, reason, priority: touched ? 0 : match ? 1 : prior ? 3 : 2, run: !reuse || reason !== 'exact pass' }
  })
  return ranked.sort((a, b) => a.priority - b.priority)
}

async function main() {
  const { values: args } = parseArgs({ options: {
    build: { type: 'string' }, emulator: { type: 'string' }, case: { type: 'string', multiple: true },
    changed: { type: 'string', multiple: true }, symbol: { type: 'string', multiple: true },
    reuse: { type: 'boolean' }, mki: { type: 'boolean', default: false }, contracts: { type: 'boolean' },
  } })
  const names = [...new Set(args.case ?? Object.keys(scenarios))]
  for (const name of names) assert.ok(Object.hasOwn(scenarios, name), 'Unknown scenario ' + name)
  const ids = [...new Set(names.flatMap(name => scenarios[name].contracts))]
  for (const id of ids) contract(id)
  if (args.contracts) return
  assert.ok(args.build && args.emulator, 'Supply --build DIR --emulator PATH or --contracts')
  const build = resolve(args.build), emulator = resolve(args.emulator)
  const ctx = inputs(build, emulator, args.mki)
  const cache = join(homedir(), '.cache/modwerk-local/octatrack/impact')
  const folder = join(cache, ctx.hash)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const revision = git('rev-parse', 'HEAD')
  const clean = () => !git('status', '--porcelain', '--untracked-files=normal')
  const startedClean = clean()
  const reuse = args.reuse && startedClean
  if (args.reuse && !reuse) console.log('Working tree changed. Running every selected scenario.')
  const keys = {}, records = {}, paths = {}, history = {}
  const latest = name => join(cache, (ctx.mki ? 'mki-' : 'mkii-') + name + '.json')
  for (const name of names) {
    try {
      const last = read(latest(name))
      if (Array.isArray(last.entries)) history[name] = last
    } catch { /* Optional, used for ranking only. */ }
    const key = keys[name] = digest([ctx.key, name, revision, scenarios[name].contracts])
    const file = paths[name] = join(folder, name + '-' + key + '.json')
    try { records[name] = lookup(read(file), key, name, ctx.symbols) }
    catch (error) { if (error.code !== 'ENOENT') console.warn('Unreadable record. Repeating ' + name) }
  }
  console.log('Base', ctx.base, 'local reports', folder)
  let failed = false
  for (const { name, reason, run } of plan(names, records, { ...args, reuse, history, sources: ctx.sources })) {
    const scenario = scenarios[name], file = paths[name]
    console.log(name, reason, run ? 'emulator' : 'contracts only')
    if (!run) continue
    // A failed or interrupted rerun must never leave the old pass reusable.
    if (existsSync(file)) rmSync(file)
    const start = Date.now()
    try {
      const phases = await capture({ ...ctx, dsp: scenario.dsp }, runner => scenario.run(runner, ctx.symbols))
      evidence(name, phases, ctx.symbols)
      const summary = phases.map(p => describe(p, ctx))
      const data = { name, status: 'passed', key: keys[name], base: ctx.base, image: ctx.hash, revision,
        clean: startedClean && clean() && git('rev-parse', 'HEAD') === revision,
        elapsedMs: Date.now() - start, phases, summary }
      assert.equal(inputs(build, emulator, args.mki).key, ctx.key, 'Build changed during run')
      const temp = file + '.' + randomUUID()
      writeFileSync(temp, JSON.stringify({ data, checksum: digest(data) }), { mode: 0o600, flag: 'wx' })
      const index = latest(name) + '.' + randomUUID()
      writeFileSync(index, JSON.stringify({ sources: ctx.sources, entries: summary.flatMap(row => row.entries) }),
        { mode: 0o600, flag: 'wx' })
      renameSync(index, latest(name))
      renameSync(temp, file)
      for (const { name: phase, hits, entries, frames, peak, result } of summary)
        console.log(phase, { hits, entries: entries.length, frames, worstISR: peak?.isr, ...result })
      console.log('Recorded', file, data.elapsedMs + ' ms')
    } catch (error) {
      failed = true
      console.error(name, reason === 'exact pass' ? 'SHADOW MISS' : 'failed', error.message)
    }
  }
  if (failed) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1 })
}
