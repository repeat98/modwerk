#!/usr/bin/env node
// Shows that a ColdFire-side speed-up (base or module) leaves the Octatrack's output unchanged in the emulator:
// both DSP cores' audio (MAIN, CUE and every other output slot) and the MIDI out. Emulator only: never hardware evidence,
// and it cannot see changes to DMA order or cycle timing.
//
//   npm run octatrack:output-ident -- run BASE.raw CAND.raw --card CARD.img --set SET --project PROJECT [--frames N] [--emu PATH] [--out DIR] [-- EXTRA ot_emu ARGS]
//   npm run octatrack:output-ident -- compare DIR_A DIR_B
//
// `run` boots three batch runs at once on clones of the card: the old image, the old image again (the self control) and the
// new one, with the fx:audit noise as audio in. If the self control is not identical the scenario is not deterministic and
// it stops (exit 2) before judging the candidate. Exit 0: IDENTICAL or EQUAL UP TO SHIFTS; 1: DIFFERS or FAIL.
import { spawn } from 'node:child_process'
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { noiseSamples, readAudio, wavFile } from './fx-audit-analysis.mjs'

export const MAX_SHIFT = 256
const STEM = 'out'

// ---- audio ---------------------------------------------------------------------

/** One channel against another: 0 when identical, the shift (b late is positive) when equal after re-aligning by up to
 *  MAX_SHIFT samples, or null. A length difference beyond MAX_SHIFT is a difference. */
export function channelShift(a, b, maxShift = MAX_SHIFT) {
  if (Math.abs(a.length - b.length) > maxShift) return null
  let order = [0]
  for (let s = 1; s <= maxShift; s++) order.push(s, -s)
  for (const s of order) {
    const startA = Math.max(0, -s), startB = Math.max(0, s), overlap = Math.min(a.length - startA, b.length - startB)
    if (overlap <= 0) continue
    let equal = true, signal = false
    for (let i = 0; i < overlap; i++) {
      if (a[startA + i] !== b[startB + i]) { equal = false; break }
      if (a[startA + i] !== 0) signal = true
    }
    // Silence matches at every lag: a shift counts only when the overlap carries signal (two silent channels are shift 0).
    if (equal && (s === 0 ? a.length === b.length : signal)) return s
  }
  return null
}

const silent = cores => Object.values(cores).every(channels => channels.every(c => c.every(x => x === 0)))

// ---- MIDI ----------------------------------------------------------------------

/** MIDI bytes as messages with their status written out (running status resolved), SysEx whole, and the real-time bytes
 *  (0xF8-0xFF) apart in their own order, since they may fall inside another message. */
export function midiMessages(bytes) {
  const messages = [], realtime = []
  const lengths = { 0x8: 2, 0x9: 2, 0xa: 2, 0xb: 2, 0xc: 1, 0xd: 1, 0xe: 2 }
  const common = { 0xf1: 1, 0xf2: 2, 0xf3: 1, 0xf6: 0 }
  let status = null, current = null, need = 0
  const flush = () => { if (current) messages.push(current.join(' ')); current = null }
  for (const b of bytes) {
    if (b >= 0xf8) { realtime.push(b); continue }
    if (current && current[0] === 'f0') {
      if (b < 0x80) { current.push(b.toString(16)); continue }
      current.push(b === 0xf7 ? 'f7' : 'cut'); flush(); status = null
      if (b === 0xf7) continue
    }
    if (b === 0xf0) { flush(); current = ['f0']; status = null; continue }
    if (b >= 0x80) {
      if (current) { current.push('cut'); flush() }
      if (b < 0xf0) { status = b; current = [b.toString(16)]; need = lengths[b >> 4] }
      else { status = null; current = [b.toString(16)]; need = common[b] ?? 0 }
      if (need === 0) flush()
      continue
    }
    if (!current) {
      if (status === null) { messages.push('stray ' + b.toString(16)); continue }
      current = [status.toString(16)]; need = lengths[status >> 4]
    }
    current.push(b.toString(16))
    if (current.length === need + 1) flush()
  }
  if (current) { current.push('cut'); flush() }
  return { messages, realtime }
}

/** 'identical' (byte for byte), 'equal' (message by message), or 'differs'. Both absent counts as identical. */
export function compareMidi(a, b) {
  if (!a && !b) return 'identical'
  if (!a || !b) return 'differs'
  if (Buffer.compare(a, b) === 0) return 'identical'
  const x = midiMessages(a), y = midiMessages(b)
  return JSON.stringify(x) === JSON.stringify(y) ? 'equal' : 'differs'
}

// ---- runs ----------------------------------------------------------------------

/** A finished run's directory: out.log, out_core<k>.wav, out.midi. Returns { cores, midi } or { fail }. */
export function readRun(dir) {
  const log = existsSync(join(dir, STEM + '.log')) ? readFileSync(join(dir, STEM + '.log'), 'utf8') : ''
  if (!/LOAD PROJECT handled|the power-up load done/.test(log)) return { fail: dir + ': project not loaded (no "LOAD PROJECT handled" in ' + STEM + '.log)' }
  const cores = {}
  for (const k of [0, 1]) {
    const path = join(dir, STEM + '_core' + k + '.wav')
    if (existsSync(path)) cores['core' + k] = readAudio(path, { strict: true })
  }
  if (!Object.keys(cores).length) return { fail: dir + ': no audio file' }
  if (silent(cores)) return { fail: dir + ': silent run' }
  const midiPath = join(dir, STEM + '.midi')
  return { cores, midi: existsSync(midiPath) ? readFileSync(midiPath) : null }
}

/** Two runs: { verdict: IDENTICAL | EQUAL UP TO SHIFTS | DIFFERS | FAIL, lines } */
export function compareRuns(a, b) {
  if (a.fail || b.fail) return { verdict: 'FAIL', lines: [a.fail, b.fail].filter(Boolean) }
  const lines = [], shifts = []
  let differs = false
  for (const core of new Set([...Object.keys(a.cores), ...Object.keys(b.cores)])) {
    const x = a.cores[core], y = b.cores[core]
    if (!x || !y) { differs = true; lines.push(core + ': only in ' + (x ? 'the first' : 'the second') + ' run'); continue }
    if (x.length !== y.length) { differs = true; lines.push(core + ': ' + x.length + ' against ' + y.length + ' channels') }
    for (let c = 0; c < Math.min(x.length, y.length); c++) {
      const s = channelShift(x[c], y[c])
      if (s === null) { differs = true; lines.push(core + ' slot ' + c + ': differs' + (x[c].length !== y[c].length ? ' (' + x[c].length + ' against ' + y[c].length + ' samples)' : '')) }
      else if (s !== 0) { shifts.push(s); lines.push(core + ' slot ' + c + ': equal shifted by ' + (s > 0 ? '+' : '') + s + ' samples (second run relative to first)') }
    }
  }
  const midi = compareMidi(a.midi, b.midi)
  if (midi === 'differs') { differs = true; lines.push('MIDI out: differs') }
  else if (midi === 'equal') lines.push('MIDI out: equal message by message, not byte for byte')
  const verdict = differs ? 'DIFFERS' : shifts.length || midi === 'equal' ? 'EQUAL UP TO SHIFTS' : 'IDENTICAL'
  return { verdict, lines }
}

/** The self control decides first: not identical means the scenario is not deterministic (exit 2). */
export function judge(old, self, candidate) {
  const control = compareRuns(old, self)
  if (control.verdict === 'FAIL') return { code: 1, verdict: 'FAIL', lines: control.lines }
  if (control.verdict !== 'IDENTICAL') return { code: 2, verdict: 'scenario not deterministic', lines: control.lines }
  const result = compareRuns(old, candidate)
  return { code: ['IDENTICAL', 'EQUAL UP TO SHIFTS'].includes(result.verdict) ? 0 : 1, ...result }
}

function emulate(emu, image, card, dir, options, extra) {
  mkdirSync(dir, { recursive: true })
  const cardCopy = join(dir, 'card.img')
  copyFileSync(card, cardCopy, constants.COPYFILE_FICLONE) // an APFS clone where it can: no second copy of the card on disk
  const args = ['--image', image, '--card', cardCopy, '--set', options.set, '--project', options.project, '--load-ms', '30000',
    '--dsp', '--main-level', '64', '--sequencer', '--internal-clock', '--frames', String(options.frames), '--pre-roll', '40',
    '--audio-in', options.noise, '--audio-out', join(dir, STEM), '--midi-out', join(dir, STEM + '.midi'), ...extra]
  writeFileSync(join(dir, 'command.txt'), [emu, ...args].join(' ') + '\n')
  return new Promise(done => {
    const log = []
    const finish = code => { writeFileSync(join(dir, STEM + '.log'), Buffer.concat(log)); rmSync(cardCopy, { force: true }); done(code) }
    let child
    try { child = spawn(emu, args, { stdio: ['ignore', 'pipe', 'pipe'] }) } catch (error) { log.push(Buffer.from(String(error))); return finish(127) }
    child.stdout.on('data', d => log.push(d)); child.stderr.on('data', d => log.push(d))
    child.on('error', error => log.push(Buffer.from(String(error))))
    child.on('close', finish)
  })
}

function report(result) {
  for (const line of result.lines) console.log('  ' + line)
  console.log(result.verdict)
  return result.code ?? (['IDENTICAL', 'EQUAL UP TO SHIFTS'].includes(result.verdict) ? 0 : 1)
}

function usage(problem) {
  console.error((problem ? problem + '\n' : '') + 'Usage: npm run octatrack:output-ident -- run BASE.raw CAND.raw --card CARD.img --set SET --project PROJECT [--frames N] [--emu PATH] [--out DIR] [-- EXTRA ot_emu ARGS]\n       npm run octatrack:output-ident -- compare DIR_A DIR_B')
  process.exit(1)
}

async function main(argv) {
  const dash = argv.indexOf('--'), extra = dash < 0 ? [] : argv.slice(dash + 1), args = dash < 0 ? argv : argv.slice(0, dash)
  const [command, ...rest] = args, paths = [], options = { frames: 400, emu: process.env.MODWERK_OT_EMU }
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) { if (i + 1 >= rest.length) usage('Missing a value for ' + rest[i]); options[rest[i].slice(2)] = rest[++i] }
    else paths.push(rest[i])
  }
  if (command === 'compare' && paths.length === 2) return report(compareRuns(readRun(paths[0]), readRun(paths[1])))
  if (command !== 'run' || paths.length !== 2) usage()
  for (const key of ['card', 'set', 'project', 'emu']) if (!options[key]) usage('Missing --' + key + (key === 'emu' ? ' (or MODWERK_OT_EMU)' : ''))
  for (const path of [...paths, options.card, options.emu]) if (!existsSync(path)) usage('Not found: ' + path)
  const out = resolve(options.out ?? mkdtempSync(join(tmpdir(), 'ot-output-ident-')))
  mkdirSync(out, { recursive: true })
  options.noise = join(out, 'noise.wav')
  writeFileSync(options.noise, wavFile(noiseSamples(3)))
  const runs = [['old', paths[0]], ['self', paths[0]], ['new', paths[1]]]
  console.log('Three emulator runs in ' + out + ' (' + options.frames + ' frames each)...')
  const codes = await Promise.all(runs.map(([tag, image]) => emulate(resolve(options.emu), resolve(image), resolve(options.card), join(out, tag), options, extra)))
  runs.forEach(([tag], i) => { if (codes[i]) console.log('  ' + tag + ': ot_emu exit ' + codes[i] + ' (' + join(out, tag, STEM + '.log') + ')') })
  const [old, self, candidate] = runs.map(([tag]) => readRun(join(out, tag)))
  return report(judge(old, self, candidate))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main(process.argv.slice(2))
