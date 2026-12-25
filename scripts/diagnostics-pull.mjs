// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// Pulls the private diagnostics members chose to share, for the owner or a designated diagnostics administrator.
// It uses a read-only key that opens only GET /api/admin/octatrack/diagnostics; the Worker holds its SHA-256.
// Not part of npm run check. See docs/APP_DEVELOPMENT.md#private-diagnostics.
//
//   npm run diagnostics:pull -- --init   # once: put a key in the macOS Keychain and print the Worker secret
//   npm run diagnostics:pull             # write every retained record to ~/.cache/modwerk-local/diagnostics/latest.json
//   npm run diagnostics:pull -- --delegate --init  # on the delegate's computer: print only their key's hash
//   npm run diagnostics:pull -- --delegate         # print the summary without saving a copy of the records
//   npm run diagnostics:pull -- --machine digitakt-ii  # device totals only, no accounts or cache writes
import { parseArgs } from 'node:util'
import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DIAGNOSTIC_USB_EVENTS, DSP_REPORT_NAMES, DT2_BASE_GUIDE_STEPS, describeBrake, describeDetail, describeSaveFailure as saveFailure, describeStallFrames, describeUsbGone, pickName, freezeSamples, freezeStack, usbGone } from '../src/community/octatrack-diagnostics-contract.ts'
import { USB_AUDIO_MODULE } from '../src/config/usb-audio.ts'
import { crashNames, namesFor, withName } from '../src/dev/address-names.ts'
// The pipeline may not import the maintenance bot's policy.mjs (npm run licenses:check), so it names the owner itself.
const OWNER = 'repeat98'

const ROOT = new URL('..', import.meta.url)
const delegate = process.argv.includes('--delegate')
const SERVICE = delegate ? 'modwerk-diagnostics-delegate' : 'modwerk-diagnostics-read'
const KEY_ENV = delegate ? 'MODWERK_DIAGNOSTICS_DELEGATE_KEY' : 'MODWERK_DIAGNOSTICS_KEY'
const API = process.env.MODWERK_API_URL ?? 'https://octamod-community.octamod.workers.dev/api'
const OUT = join(homedir(), '.cache/modwerk-local/diagnostics')
/** Module ids (the package's `module`, 8 hex digits) to names, for the unit's `set` records. */
const MODULE_NAMES = new Map((() => { try { return JSON.parse(readFileSync(new URL('src/engine/assets/octatrack-module-packages.json', ROOT), 'utf8')).packages.map(p => [p.module, p.name ?? p.id]) } catch { return [] } })())
// All USB Audio layouts share a runtime ID. The catalogue lists them separately from ordinary packages.
MODULE_NAMES.set(createHash('sha256').update(USB_AUDIO_MODULE).digest('hex').slice(0, 8), 'USB Audio')
const PAGE = 500
const PROBLEMS = ['sync_failed', 'link_failed', 'build_failed', 'browser_error', 'unhandled_rejection', 'unresponsive']

/** Pages through every retained record, oldest first; `page(since)` answers with the endpoint's JSON. */
export async function pullAll(page, from) {
  const events = new Map()
  let since = from, counts, steps
  for (;;) {
    const body = await page(since)
    counts = body.counts
    steps = body.steps // Each page repeats the same daily totals.
    for (const entry of body.events) events.set(entry.username + '/' + entry.eventId, entry)
    const last = body.events.at(-1)?.createdAt
    // shortcut: a full page sharing one timestamp ends the pull early; uploads are capped at 120 an hour per member.
    if (body.events.length < PAGE || !last || last === since) break
    since = last
  }
  return { events: [...events.values()], counts, steps }
}

/** This computer's local time, as Discord shows it. */
export const when = iso => new Date(iso).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })
/** Fresh half-second LOAD samples and the last observation before a loss are separate from the volatile log.
 * A backwards tick count also fits a replug or replacement. Never count either as a crash. */
const dt2Problem = ({ event, dt2 }) => event === 'dt2_status' && (
  ['missing', 'disconnected', 'meter-stalled', 'counter-reset', 'high-load'].includes(dt2.signal) ||
  ['connected', 'counter-reset', 'resumed', 'changed'].includes(dt2.signal) &&
    (['incomplete', 'effect-failed'].includes(dt2.restore) || dt2.cpu?.peak >= 900 || dt2.dsp?.peak >= 900))
const dt2Line = ({ dt2: d, set }) => {
  const meter = m => [m.mean !== undefined && percent(m.mean) + ' mean', m.peak !== undefined && percent(m.peak) + ' peak'].filter(Boolean).join(' ')
  const modules = d.modules?.map(m => m.id + (m.version ? '@' + m.version : ' (version unknown)') + (!m.on ? ' off' : '') + (!m.live ? ' inactive' : ''))
  if (d.unknown) modules.push(d.unknown + ' unlisted')
  return ['Digitakt II', set.crc.toString(16).padStart(8, '0') + '/' + set.bytes, d.signal,
    ['missing', 'disconnected', 'before-reset'].includes(d.signal) && 'last read ' + d.ageSeconds + ' s earlier',
    d.ticks + ' ticks', d.windows !== undefined && d.windows / 2 + ' s of audio windows', d.restore && 'restore ' + d.restore,
    d.playing === undefined ? 'playback unknown' : d.playing ? 'playing' : 'stopped',
    d.cpu && 'CPU ' + meter(d.cpu), d.dsp && 'DSP ' + meter(d.dsp) + ' (' + d.dsp.measured + '/750 blocks)',
    modules && 'modules ' + (modules.join(', ') || 'none')].filter(Boolean).join(' · ')
}
const line = ({ createdAt, username, data }) => [when(createdAt), '@' + username, data.event, data.phase,
  data.dt2 && dt2Line(data), data.failure && 'failure=' + data.failure, data.client && [data.client.browser, data.client.major].filter(Boolean).join(' ') + '/' + data.client.os,
  cardSaveFailed(data) && 'card=' + SAVED[data.reading.saved],
  data.error && 'error=' + data.error, data.result && 'result=' + data.result, data.refusal !== undefined && 'refusal=' + data.refusal,
  data.buildKind, data.area && 'area=' + data.area, data.kind && 'type=' + data.kind, data.step && 'step=' + data.step, data.reconnect && 'reconnect=' + data.reconnect, data.reason && 'reason=' + data.reason,
  data.upload && 'command=' + data.upload.command, data.upload?.chunkOffset !== undefined && 'chunkOffset=' + data.upload.chunkOffset,
  data.upload?.remainingBytes !== undefined && 'remainingBytes=' + data.upload.remainingBytes,
  data.frames && 'chunk=' + data.frames.chunk + ' restarts=' + data.frames.restarts,
  data.live?.cpu && 'cpu ' + data.live.cpu.map(percent).join('/'), data.modules?.map(module => module.id + '@' + module.catalogVersion).join(',')].filter(Boolean).join(' ')
function percent(permille) { return (permille / 10).toFixed(1) + '%' }
/** The loader's refusals (loader.h runtime_refusal), as a restore's set record names its first refused package's (modset.c). */
const REFUSALS = Object.assign(['no refusal', 'malformed', 'module memory', 'conflict', 'no free handle', 'busy', 'DSP time', 'in use', 'stock bytes differ', 'a base event', 'a base feature down', 'window open', 'meets a buffer'],
  { 0x100: 'the last start crashed or froze loading it', 0x102: 'linked to the base that saved the set', 0x103: 'the restore still waiting for the card ten seconds on (its module field: 1 a host journal, 2 the card gate, 4 paused or MIDI-stopped)', 0x104: 'a failed save' }) // modset.c's boot guard, base update and save, past the loader's codes
/** An incident from the unit's own log (diag.c): when in its session, what, and what the unit was doing. */
const ids = r => [...r.machines, ...r.fx, ...r.keys].slice(0, 4 * r.a).map((b, i, all) => i % 4 ? '' : all.slice(i, i + 4).map(x => x.toString(16).padStart(2, '0')).join('')).filter(Boolean)
const STATELESS = ['crash', 'stall', 'set', 'base', 'freeze_pc', 'usb_gone', 'detail'] // records that carry no cpu, keys or screen
/** A refused restore's set record from base 0.7.10 on (diag.c): the loader's check that refused it (dsp1's low byte, read as
 * dsp1to4; loader.h runtime_check) and the module pool then, in 16-byte units (cpu the bytes used, dsp0 the largest free run,
 * read as dsp5to8, with their bits 16-19 in dsp1's bits 8-11 and 12-15, 0 below 1 MiB). Older bases leave all three 0. A
 * module-memory refusal by the claims check is a DSP claim meeting a delay buffer. */
const REFUSED_CHECKS = ['', 'the module pool', 'its DSP claims', 'the machine metadata', 'the DSP limits']
const refusedPool = r => {
  if (!(r.cpu || r.dsp5to8 || r.dsp1to4)) return ''
  const check = r.dsp1to4 & 0xff, used = r.cpu + (r.dsp1to4 >> 8 & 15) * 65536, largest = r.dsp5to8 + (r.dsp1to4 >> 12 & 15) * 65536
  return (check ? `, by ${r.tempo24 === 2 && check === 2 ? 'its DSP claims meeting a delay buffer' : REFUSED_CHECKS[check] ?? 'check ' + check}` : '') +
    `, module memory ${Math.round(used / 64)} KiB used, largest free block ${(largest / 64).toFixed(1)} KiB`
}
export { saveFailure }
// diag.c stores up to fourteen package IDs in the set record. A full record can be only part of the inventory.
const SET_ID_CAPACITY = 14
/** A CPU record from base 0.8.2 on (diag.h): bits 16-23 are the tracks refused since the last one, each named by the
 * machine signature its Part holds in the record (`machine`: type byte, then two ASCII bytes); older records carry none. */
const cpuLine = r => !(r.a >>> 16 & 0xff) ? ` ${r.a & 0xffffff} machines refused for CPU, tracks ${[...Array(8).keys()].filter(t => r.a >>> 24 >> t & 1).map(t => t + 1).join(',')}`
  : ` ${r.a & 0xffff} machines refused for CPU since the start, this time ${[...Array(8).keys()].filter(t => r.a >>> 16 >> t & 1).map(t => {
    const [type, a, b] = r.machines.slice(3 * t, 3 * t + 3)
    return `T${t + 1} ` + (type <= 1 && (a || b) ? String.fromCharCode(a, b) : 'stock')
  }).join(', ')}`
/** A USB_GONE record the host caused: the base was settled when the frames stopped, and every sample shows either no
 * VBUS (the cable or the host's port) or a configured, suspended port with the pull-up on (the computer slept or idled
 * the port). #2290's stuck ports read otherwise: mid-reconnect, held in reset, or attached and not suspended. */
export const hostLeft = r => (({ stopped, samples }) => stopped === 0 && samples.every(s => !(s.otgsc & 0x800) ||
  s.usbcmd & 1 && s.portsc & 0x80 && s.ufState === 0 && s.flags & 2))(usbGone(r))
const incident = r => `#${r.seq} start ${r.boot} +${Math.floor(r.second / 60)}m${r.second % 60}s ${r.kind}` +
  (r.kind === 'base' ? ` ${r.a.toString(16).padStart(8, '0')}` : r.kind === 'set' ? ` ${r.a === SET_ID_CAPACITY ? 'at least ' : ''}${r.a} installed: ${ids(r).map(id => MODULE_NAMES.get(id) ?? id).join(', ') || 'none'}` +
    (r.tempo24 === 0x101 ? '; all held: the last start crashed or froze' : r.tempo24 === 0x104 ? '; ' + saveFailure(r) : r.screen ? `; refused ${MODULE_NAMES.get(r.screen.toString(16).padStart(8, '0')) ?? r.screen.toString(16).padStart(8, '0')} (${REFUSALS[r.tempo24] ?? 'refusal ' + r.tempo24}${refusedPool(r)})` : '') : '') +
  (r.kind === 'freeze' ? (r.a ? ` ${(r.a * 16 / 44100).toFixed(1)} s` : ' until a restart') : r.kind === 'freeze_pc' ? ' where the processor was: ' +
    freezeSamples(r).map(s => `0x${s.pc.toString(16)} level ${s.level} in ${s.task}` + (stockLoop(s.pc) ? ` (${stockLoop(s.pc)})` : '')).join('; ') : r.kind === 'hot' ? ` (${r.a} half-seconds at 90 %+)` : r.kind === 'crash' ? ` pc 0x${r.a.toString(16)}` : r.kind === 'stall' ? ` reason ${r.a}` : r.kind === 'cpu' ? cpuLine(r) : r.kind === 'shed' ? ` ${r.a & 0xffffff} renders skipped, tracks ${[...Array(8).keys()].filter(t => r.a >>> 24 >> t & 1).map(t => t + 1).join(',')}` : r.kind === 'brake' ? ' ' + describeBrake(r) : r.kind === 'late' ? ` late frame entries held, each a skipped DSP frame (${r.a & 0xffffff} since boot)` + (r.a >>> 24 ? `, ${r.a >>> 24} later than the wait can hold` : '') : r.kind === 'usb' ? ` the host never enumerated it: offered again (OTGSC 0x${(r.a >>> 16).toString(16)}, PORTSC1 0x${(r.a & 0xffff).toString(16)})` : r.kind === 'usb_gone' ? ': ' + describeUsbGone(r) + (hostLeft(r) ? ' (the host suspended the port or the cable came out: not a stuck port)' : '') : r.kind === 'detail' ? ': ' + describeDetail(r) : '') +
  (STATELESS.includes(r.kind) ? '' : `, cpu ${percent(r.cpu)} T1-4 ${percent(r.dsp1to4)} T5-8 ${percent(r.dsp5to8)}, ${r.playing ? 'playing' : 'stopped'} at ${(r.tempo24 / 24).toFixed(1)} BPM, screen 0x${r.screen.toString(16)}` +
    `, keys ${r.keys.filter(k => k !== 255).map(k => k.toString(16)).join(' ') || '-'}, fx ${r.fx.map(f => f.toString(16)).join(' ')}, machines ${r.machines.join(' ')}`)

/** A FREEZE_PC's stack at 5 s (bases from 0.8.6): a loop's return address names its caller. */
const stackLine = (r, n) => (s => s.length ? '; its stack held ' + s.map(w => '0x' + w.toString(16) + withName(n, w)).join(' ') : '')(freezeStack(r))
/** The base a log began on: its first base record (diag.c writes one after each start), else the base the site saw
 * when it first uploaded from it (logs written before the base records). */
const logBase = (incidents, epoch) => {
  const mine = incidents.filter(r => r.epoch === epoch), first = mine.find(r => r.kind === 'base')
  return first ? first.a.toString(16).padStart(8, '0') : mine[0]?.upload?.slice(0, 8) ?? 'unknown'
}
/** Stock code a frozen processor sat in (OS 1.40C, MAIN loaded at 0x40000400): the flash routines, which write the flash
 * with the UI stopped (0xaaaa/0x5554 unlock, then a busy poll per erase or word), so only an OS upgrade or a reflash; and
 * the USB DISK reply senders, which spin on a send slot until it is no longer ACTIVE (elekloader/usb_stock_sends.h: a
 * bus reset retires those slots from base 0.8.3), with the flush wait of stock's bus reset. A busy USB DISK copy waits
 * there too, in the disk task with interrupts masked (level 7), so that name alone proves no hang.
 * On 5 December 2026 an MKI's reflash (FUNC + 0x30 opens its PROJECT menu: no PROJ key) was counted as a hang. */
const STOCK_FLASH = [0x400205e4, 0x4002086e]
const STOCK_USB_DISK = [[0x4001c8b0, 0x4001d0e4], [0x4001d6d8, 0x4001d6e0]]
const USB_DISK_WAIT = 'stock’s USB DISK reply wait'
const flashing = pc => pc >= STOCK_FLASH[0] && pc < STOCK_FLASH[1]
const stockLoop = pc => flashing(pc) ? 'stock’s flash routines' : STOCK_USB_DISK.some(([from, to]) => pc >= from && pc < to) ? USB_DISK_WAIT : ''
const PROJ = 0x1c, DOWN = 0x20, RIGHT = 0x21, YES = 0x31, UP = 0x33 // stock key codes (scripts/device.mjs)
/** RIGHT then YES on the same row: a DOWN and an UP between them cancel, any other key or a net move breaks it. */
const rightYes = keys => {
  let walk = keys.map(k => k === RIGHT ? 'R' : k === YES ? 'Y' : k === UP ? 'U' : k === DOWN ? 'D' : '-').join('')
  while (/UD|DU/.test(walk)) walk = walk.replace(/UD|DU/g, '')
  return walk.includes('RY')
}
/** The stall record's report words that help triage (dsp.c modwerk_dsp_report); cpu is per mille. */
const STALL_WORDS = ['frames', 'watchTicks', 'rejected0', 'rejected1', 'errors', 'edmaErrors', 'missed', 'setModules', 'cpu']
const stallWords = report => STALL_WORDS.map(name => [name, report[DSP_REPORT_NAMES.indexOf(name)]]).filter(([, word]) => word !== undefined)
  .map(([name, word]) => name + ' ' + (name === 'cpu' ? percent(word) : word)).join(', ')

/** The unit's last incidents, oldest first, each log's in turn; an earlier log's name the base they ran on. A stall
 * found at a start that runs another base than the session before is an OS upgrade (stock halts the DSPs for it while
 * the loader may have a job open; beta finding 55), not a hang: said so. One after a session that ended stopped at
 * 95 % CPU or more after PROJ … RIGHT YES (PROJ may have left the 16 keys the unit keeps), with the log's last set record
 * showing none installed, is likely one too, or USB disk mode (beta finding 72): only a hint, since the base stayed the same.
 * A freeze until a restart, stopped, in a session whose next start runs another base is the upgrade seen by diag.c's
 * freeze watch (six of the 37 such freezes in the 16 November 2026 pull): said so. One whose base stayed but whose keys
 * end in that walk (PROJ … YES YES: pick the file, confirm) is likely the same image flashed again: the 17 November 2026
 * pull had 21 stopped freezes after the walk, all until a restart, 9 before another base and 12 before the same one.
 * Any other stopped freeze until a restart after PROJ … RIGHT YES is likely USB disk mode (or an upgrade prompt) left
 * open, as finding 72's stalls: 13 of the 42 stopped freezes from 25 October to 24 November 2026 followed that walk. */
export function unitLines(incidents, names = namesFor) {
  const all = [...incidents].map(r => ({ epoch: 0, ...r })).sort((a, b) => a.epoch - b.epoch || a.seq - b.seq)
  const { at, base, note } = hangNotes(all)
  const latest = Math.max(...all.map(r => r.epoch)), on = r => base.has(at(r)) ? base.get(at(r)).toString(16).padStart(8, '0') : logBase(all, r.epoch)
  // A second or two at 90 % while stopped is a key press or a project load: 185 of 280 hot records from 11 to 14 November 2026 were such, 60 of them with nothing installed.
  const brief = r => r.kind === 'hot' && r.a < 10 && !r.playing, left = all.filter(brief).length
  // Base 0.8 on logs a brake and late frame entries at most starts, before anything is installed: the start's own frame lag,
  // released at STOP (machine_registry.c brake_tick). On 24 November 2026 they filled most of a unit's 12 lines.
  const starting = r => (r.kind === 'brake' || r.kind === 'late') && r.second === 0 && !r.cpu && !r.playing, lag = all.filter(starting).length
  return [...left ? [`  unit: ${left} hot spell${left > 1 ? 's' : ''} under 5 s while stopped left out (key presses and project loads)`] : [],
    ...lag ? [`  unit: ${lag} brake or late-entry record${lag > 1 ? 's' : ''} at a start left out (the start's own frame lag)`] : [],
    ...all.filter(r => r.kind !== 'start' && !brief(r) && !starting(r)).slice(-12).map(r => '  unit: ' + incident(r) + (r.kind === 'crash' ? withName(names(on(r)), r.a) : r.kind === 'freeze_pc' ? stackLine(r, names(on(r))) : '') +
    note(r) + (r.epoch < latest ? ` (an earlier log, base ${on(r)})` : ''))]
}
/** One log's incidents, sorted: each start's base, and why a stall or freeze is no hang ('' when it may be one). */
function hangNotes(all) {
  const at = (r, boot = r.boot) => r.epoch + '/' + boot
  const base = new Map(all.filter(r => r.kind === 'base').map(r => [at(r), r.a]))
  const upgrade = r => r.kind === 'stall' && base.has(at(r)) && base.has(at(r, r.boot - 1)) && base.get(at(r)) !== base.get(at(r, r.boot - 1))
  // The freeze twin: stock's OS upgrade stops the UI tick while the frames still run, and the record keeps the boot it happened in.
  const upgraded = r => r.kind === 'freeze' && !r.a && !r.playing && base.has(at(r)) && base.has(at(r, r.boot + 1)) && base.get(at(r)) !== base.get(at(r, r.boot + 1))
  const reflashed = r => {
    const keys = r.keys.filter(k => k !== 255)
    return r.kind === 'freeze' && !r.a && !r.playing && base.has(at(r)) && base.get(at(r)) === base.get(at(r, r.boot + 1)) && keys.includes(PROJ) && keys.at(-1) === YES && keys.at(-2) === YES
  }
  const sampled = (r, test) => {
    const pcs = r.kind === 'freeze' && !r.a ? all.find(p => p.epoch === r.epoch && p.seq === r.seq + 1 && p.kind === 'freeze_pc') : undefined
    const samples = pcs ? freezeSamples(pcs) : []
    return samples.length > 0 && samples.every(test)
  }
  // The freeze's own FREEZE_PC (diag.h, the record after it): every sample in stock's flash routines is a flash being written.
  const flashed = r => sampled(r, s => flashing(s.pc))
  // Every sample in a USB DISK reply wait inside the USB interrupt (level 4): a hang, whatever the keys before it say.
  const usbWait = r => sampled(r, s => s.level === 4 && stockLoop(s.pc) === USB_DISK_WAIT)
  const system = r => {
    if (r.kind !== 'stall') return false
    const last = all.findLast(p => at(p) === at(r, r.boot - 1) && !STATELESS.includes(p.kind))
    const set = all.findLast(p => p.epoch === r.epoch && p.seq < r.seq && p.kind === 'set')
    const keys = last?.keys.filter(k => k !== 255) ?? [], from = keys.lastIndexOf(PROJ), walk = from >= 0 ? keys.slice(from) : keys.length === 16 ? keys : []
    return last?.cpu >= 950 && !last.playing && rightYes(walk) && set?.a === 0
  }
  const diskMode = r => {
    if (r.kind !== 'freeze' || r.a || r.playing) return false
    const keys = r.keys.filter(k => k !== 255), from = keys.lastIndexOf(PROJ)
    return rightYes(from >= 0 ? keys.slice(from) : keys.length === 16 ? keys : [])
  }
  return { at, base, note: r => usbWait(r) ? '' : upgrade(r) ? ' (an OS upgrade: this start runs another base; not a hang)' : upgraded(r) ? ' (an OS upgrade: the next start runs another base; not a hang)' : reflashed(r) ? ' (likely an OS upgrade of the same base: PROJ … YES YES before it; not a hang)' : flashed(r) ? ' (an OS upgrade or reflash: the processor sat in stock’s flash routines; not a hang)' : system(r) ? ' (likely an OS upgrade or USB disk mode, beta finding 72: the session before ended stopped at 95 %+ CPU after PROJ … RIGHT YES, no module installed)'
    : diskMode(r) ? ' (likely USB disk mode or an upgrade prompt, beta finding 72: PROJ … RIGHT YES before it; not a hang)' : '' }
}

/** Per base the units ran: starts, the hours their load logs cover, and the hangs no OS upgrade or reflash explains
 * (a stall counts for the session before the start that found it), with each base's syncs. The owner's development
 * unit is left out: it stalls on purpose. Named bases (base-versions.json) by version; the rest add up as one line. */
export function stabilityLines(found, events, versions = new Map(), owner = OWNER) {
  const rows = new Map(), blank = () => ({ units: new Set(), starts: 0, hours: 0, playing: 0, stall: 0, crash: 0, stopped: 0, frozen: 0, started: 0, kept: 0, lost: 0 })
  const row = id => rows.get(id) ?? rows.set(id, blank()).get(id)
  const hex = a => a.toString(16).padStart(8, '0')
  for (const [name, member] of found) {
    if (name === owner) continue
    const all = [...member.incidents?.values() ?? []].sort((a, b) => a.epoch - b.epoch || a.seq - b.seq)
    const { at, base, note } = hangNotes(all)
    for (const r of all) {
      const a = base.get(at(r, r.kind === 'stall' && base.has(at(r, r.boot - 1)) ? r.boot - 1 : r.boot))
      if (a === undefined || note(r)) continue
      const b = row(hex(a)); b.units.add(name)
      if (r.kind === 'start') b.starts++
      else if (r.kind === 'stall' || r.kind === 'crash') b[r.kind]++
      else if (r.kind === 'freeze' && !r.a) b[r.playing ? 'frozen' : 'stopped']++
    }
    // Hours count only starts whose base the incident log still holds (85 % of load records on 24 November 2026). The base
    // the site saw at upload would credit a just-updated unit's older sessions to the newest base and flatter it.
    // shortcut: the two logs are matched by epoch and start number; give loads their own base records if they drift apart.
    for (const r of member.loads?.values() ?? []) {
      const a = base.get(at(r))
      if (a === undefined) continue
      const b = row(hex(a)); b.units.add(name)
      b.hours += 5 / 60; b.playing += r.samples ? 5 / 60 * r.playing / r.samples : 0
    }
  }
  for (const { username, data } of events) {
    if (username === owner || !data.base || !['sync_started', 'kept', 'sync_failed'].includes(data.event)) continue
    const b = row(data.base.slice(0, 8)); b.units.add(username)
    if (data.event === 'sync_started') b.started++
    else if (data.event === 'kept') b.kept++
    else if (data.error === 'transport') b.lost++
  }
  const named = [...rows].filter(([id]) => versions.has(id)), other = [...rows].filter(([id]) => !versions.has(id))
  const sum = list => list.reduce((s, [, r]) => { for (const k in r) s[k] = k === 'units' ? new Set([...s[k], ...r[k]]) : s[k] + r[k]; return s }, blank())
  // Each layout of a version has its own identity: one line per version.
  const byVersion = Map.groupBy(named, ([id]) => versions.get(id))
  const lines = [...byVersion].map(([version, list]) => [version, sum(list)]).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  if (other.length) lines.push([`${other.length} other bases`, sum(other)])
  const one = h => h.toFixed(1)
  return lines.map(([label, r]) => {
    const hard = r.stall + r.crash + r.stopped + r.frozen
    // Under 15 logged hours or 20 starts a rate swings with one event: none is printed.
    return `  ${label}: units ${r.units.size}, starts ${r.starts}, ${one(r.hours)} h logged (${one(r.playing)} playing); stalls ${r.stall}, crashes ${r.crash}, ` +
      `freezes until a restart ${r.stopped + r.frozen} (${r.frozen} playing)` + (r.hours >= 15 ? `; hard events ${one(100 * hard / r.hours)} per 100 h` : '') +
      (r.starts >= 20 ? `; stalls ${one(100 * r.stall / r.starts)} per 100 starts` : '') + `; syncs kept ${r.kept} of ${r.started}, link lost ${r.lost}`
  })
}

/** Each module machine's skipped renders in the field beside what admission books for it (frame-costs.json), most first
 * (owner, 26 November 2026: nothing put the two side by side). A start's count (the guard's skips since the start, hushed renders included) goes to every
 * machine on a track it shed; `several`: starts with two or more of its tracks in one Part. `named`: the units and starts
 * whose log shows it on a track at all, from records that carry a track list (a start's is written before the project
 * may have loaded, so it does not count). The owner's unit is left out. */
export function shedLines(found, costs = {}, sigs = new Map(), owner = OWNER) {
  const rows = new Map(), blank = () => ({ named: new Set(), namedStarts: 0, units: new Set(), starts: 0, skipped: 0, several: 0 })
  const row = sig => rows.get(sig) ?? rows.set(sig, blank()).get(sig)
  const signature = ({ machines: m = [] }, t) => m[3 * t] <= 1 && m[3 * t + 1] ? String.fromCharCode(m[3 * t + 1], m[3 * t + 2]) : ''
  for (const [name, member] of found) {
    if (name === owner) continue
    for (const records of Map.groupBy([...member.incidents?.values() ?? []], r => r.epoch + '/' + r.boot).values()) {
      const shown = records.filter(r => r.kind !== 'start' && !STATELESS.includes(r.kind))
      for (const sig of new Set(shown.flatMap(r => [...Array(8).keys()].map(t => signature(r, t)).filter(Boolean)))) {
        row(sig).named.add(name)
        row(sig).namedStarts++
      }
      const sheds = records.filter(r => r.kind === 'shed')
      if (!sheds.length) continue
      const skipped = Math.max(...sheds.map(r => r.a & 0xffffff)), most = new Map()
      // Each shed record's own tracks and machines only: the base's mask accumulates since boot, and another record of the
      // boot may show a Part whose machine never ran on a shed track (VECTOR credited for others' sheds, 28 November 2026).
      for (const r of sheds) {
        const count = new Map()
        for (let t = 0; t < 8; t++) {
          const sig = signature(r, t)
          if (sig && (r.a >>> 24) >> t & 1) count.set(sig, (count.get(sig) ?? 0) + 1)
        }
        for (const [sig, n] of count) most.set(sig, Math.max(n, most.get(sig) ?? 0))
      }
      for (const [sig, n] of most) {
        const dropped = row(sig)
        dropped.units.add(name)
        dropped.starts++
        dropped.skipped += skipped
        if (n > 1) dropped.several++
      }
    }
  }
  return [...rows].sort((a, b) => b[1].skipped - a[1].skipped).map(([sig, r]) => {
    const id = sigs.get(sig), cost = costs[id]
    return `  ${id ?? 'unknown'} (${sig}): dropped on ${r.units.size} of ${r.named.size} unit${r.named.size > 1 ? 's' : ''} whose log names it, ${r.starts} of ${r.namedStarts} start${r.namedStarts > 1 ? 's' : ''}, ${r.skipped.toLocaleString('en-US')} renders skipped` +
      (r.several ? `, ${r.several} of those starts with two or more of its tracks` : '') + (cost ? `; booked first ${cost.first}, each ${cost.each}` : '; not booked')
  })
}
/** What the units' last refused picks were (DETAIL): each names only the last one, so these are not refusal counts. The
 * same refusal can be logged again beside a LATE record, without its figures: the count of refusals since the start tells. */
export function refusedLines(found, owner = OWNER) {
  const seen = new Map(), rows = new Map()
  for (const [unit, member] of found) if (unit !== owner) for (const r of member.incidents?.values() ?? []) {
    if (r.kind !== 'detail' || !r.a) continue
    const key = [unit, r.epoch, r.boot, r.a].join('/')
    seen.set(key, { unit, pick: `${pickName(r) || 'unnamed'} (${r.tempo24 >>> 16 & 1 ? 'machine' : 'effect'})`, stopped: (r.machines[10] & 1) === 1 || !!seen.get(key)?.stopped })
  }
  for (const { unit, pick, stopped } of seen.values()) {
    const row = rows.get(pick) ?? rows.set(pick, { units: new Set(), count: 0, stopped: 0 }).get(pick)
    row.units.add(unit)
    row.count++
    if (stopped) row.stopped++
  }
  return [...rows].sort((a, b) => b[1].count - a[1].count).map(([pick, r]) =>
    `  ${pick}: last refused pick ${r.count} time${r.count > 1 ? 's' : ''} on ${r.units.size} unit${r.units.size > 1 ? 's' : ''}, ${r.stopped} while stopped`)
}
/** Each machine's Part signature (two letters) to its module id: the module's own descriptor in its C source, or its port. */
export function machineSignatures(root) {
  const sigs = new Map(), modules = join(root, 'sdk/octatrack/modules')
  for (const id of readdirSync(modules)) for (const file of readdirSync(join(modules, id)).filter(f => f.endsWith('.c'))) {
    const m = /\.sig\s*=\s*\{\s*'(.)'\s*,\s*'(.)'/.exec(readFileSync(join(modules, id, file), 'utf8'))
    if (m) sigs.set(m[1] + m[2], id)
  }
  for (const [id, port] of Object.entries(JSON.parse(readFileSync(join(root, 'sdk/machines/octatrack/module-adapters/machine-ports.json'), 'utf8')).ports))
    if (port?.machine?.sig) sigs.set(port.machine.sig, id)
  return sigs
}

/** The base's saved-set result (modset.c) as a reading's `saved` reports it; 1-6 are what a boot's restore found. */
const SAVED = ['', 'RESTORED', 'nothing saved', 'skipped (PROJ or FUNC held)', 'another base’s set', 'damaged', 'refused', 'saved', 'save failed', 'too big',
  'left out after a failed start', 'held after a failed start']
const cardSaveFailed = data => data.event === 'health' && (data.reading?.saved === 8 || data.reading?.saved === 9)

/** Each member's records in order: the bases, set reloads, the last finished self-test and the event counts. */
export function members(events) {
  const found = new Map()
  for (const entry of [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const { username, createdAt, data } = entry
    const member = found.get(username) ?? { last: '', kinds: {}, bases: [], reloads: [], selftest: undefined }
    member.last = createdAt
    member.kinds[data.event] = (member.kinds[data.event] ?? 0) + 1
    if (data.event === 'dt2_status') {
      const status = member.dt2 ??= []
      status.push(entry)
      found.set(username, member)
      continue
    }
    if (data.base && member.bases.at(-1) !== data.base) member.bases.push(data.base)
    // A connection's first reading says what the boot's restore did, until a save replaces it (7, 8, 9).
    if (data.event === 'connected') member.connected = true
    else if (member.connected && data.reading) {
      member.connected = false
      const { saved, savedCount, live } = data.reading, last = member.reloads.at(-1)
      // A refused restore (6, or 10 the boot guard's) names what it dropped: the modules the site saw before, missing now.
      const missing = (saved === 6 || saved === 10) && data.modules?.length && member.modules ? member.modules.filter(id => !data.modules.some(m => m.id === id)) : []
      if ((saved >= 1 && saved <= 6 || saved === 10 || saved === 11) && !(last && last.saved === saved && last.savedCount === savedCount && last.live === live))
        member.reloads.push({ at: createdAt, saved, savedCount, live, missing })
    }
    // A base with RESTORE (request 43) says itself which modules that start left out and why: it replaces the guess.
    if (data.restore?.length && data.reading && member.reloads.at(-1)?.saved === data.reading.saved) member.reloads.at(-1).restore = data.restore
    // A write can fail after Keep. Keep its first status reading and let a new set or a recovery start a new occurrence.
    if (data.event === 'health' && data.reading) {
      const last = member.lastCardReading
      if (cardSaveFailed(data) && (last?.reading.saved !== data.reading.saved || last.base !== data.base || last.active !== data.active))
        (member.saveFailures ??= []).push(entry)
      member.lastCardReading = data
    }
    if (data.modules?.length) member.modules = data.modules.map(m => m.id)
    if (data.event === 'load' && data.live) member.live = { ...data.live, at: createdAt }
    // Another machine's log (`machine`: the Analog Rytm MKII's, from 25 November 2026) is kept apart, once per record:
    // the Octatrack's bases, keys, restarts and freeze readings don't apply to it (machineLines).
    if (data.machine) {
      // On Digitakt II the set identifies the controller. Never attribute an earlier build's windows to the last one.
      const key = data.machine === 'digitakt-ii' && data.set ? `${data.machine}/${data.set.crc}/${data.set.bytes}` : data.machine
      const unit = (member.machines ??= {})[key] ??= { machine: data.machine, loads: new Map(), incidents: new Map(), logs: { loads: { epoch: 0, seen: new Map(), last: 0 }, incidents: { epoch: 0, seen: new Map(), last: 0 } } }
      if (data.set) unit.set = data.set
      // Its log starts again at every boot (start 1, seq 1): the Octatrack's rule below tells one log from the next (a
      // seq seen with other content, or a new one below the highest), so a group sent again, even regrouped, counts once.
      // shortcut: two boots whose records match byte for byte at the same seqs read as one, as on the Octatrack.
      for (const kind of ['incidents', 'loads']) {
        const records = data.log?.[kind] ?? [], log = unit.logs[kind]
        const same = r => JSON.stringify(r)
        if (records.some(r => log.seen.has(r.seq) ? log.seen.get(r.seq) !== same(r) : r.seq < log.last)) Object.assign(log, { epoch: log.epoch + 1, seen: new Map(), last: 0 })
        for (const r of records) { log.seen.set(r.seq, same(r)); log.last = Math.max(log.last, r.seq); unit[kind].set(log.epoch + '/' + r.seq, { ...r, epoch: log.epoch, receivedAt: createdAt }) }
      }
      found.set(username, member)
      continue
    }
    // The unit's log arrives in pieces and can arrive twice: keep each record once, by its log and seq. A base that
    // brings a new log restarts it at start 1, seq 1 (diag.c), and the site uploads each log in rising seqs, so a
    // piece holding a seq this log has with other content, or a new one below its highest, is the next log's.
    // shortcut: a piece lost in upload and sent again later by another browser also opens a log; upload a hash of the log's nonce if that shows.
    for (const kind of ['incidents', 'loads']) {
      const records = data.log?.[kind] ?? []
      if (!records.length) continue
      const log = (member.logs ??= {})[kind] ??= { epoch: 0, seen: new Map(), last: 0 }, kept = member[kind] ??= new Map()
      const same = r => JSON.stringify([r.boot, r.kind, r.second ?? r.minute, r.a, r.cpu])
      if (records.some(r => log.seen.has(r.seq) ? log.seen.get(r.seq) !== same(r) : r.seq < log.last)) Object.assign(log, { epoch: log.epoch + 1, seen: new Map(), last: 0 })
      for (const r of records) {
        log.seen.set(r.seq, same(r))
        log.last = Math.max(log.last, r.seq)
        // `upload`: the base the site saw, for logs written before the base records.
        kept.set(log.epoch + '/' + r.seq, { ...r, epoch: log.epoch, receivedAt: createdAt, upload: data.base })
      }
    }
    if (data.log?.crash) Object.assign(member, { crash: data.log.crash, crashBase: data.base }) // the base that sent it: a crash restarts on the same one
    if (data.log?.stall) member.stall = data.log.stall
    if (data.event === 'selftest' && data.reading?.state >= 2) {
      member.selftest = data.reading
      // Peaks are measured only while DSP modules run; a test without them leaves zeros.
      if (data.reading.ran && data.reading.cpu >= (member.peak?.cpu ?? 0)) member.peak = { ...data.reading, at: createdAt }
    }
    found.set(username, member)
  }
  return found
}

/** Site reports by the Modwerk username their body links to, from `gh issue list --json number,title,state,body`. */
export function reportsByMember(issues) {
  const found = new Map()
  for (const issue of issues) {
    const name = issue.body?.match(/modwerk\.app\/forum\/profile\/([A-Za-z0-9_]+)\//)?.[1]
    if (name) found.set(name, [...found.get(name) ?? [], issue])
  }
  return found
}

/** These logs count a freeze in 32-sample blocks at 48 kHz. Digitakt II's base/diag.c also counts the
 * longest gap between UI ticks in blocks. Its CPU and playback fields are placeholders. */
const MACHINE_NAMES = { 'analog-rytm-mkii': 'Analog Rytm MKII', 'model-cycles': 'Model:Cycles', 'digitakt-ii': 'Digitakt II' }
const BLOCKS_PER_SECOND = 48000 / 32
function machineLoad(machine, loads) {
  if (!loads.length) return 'no load records'
  const windows = `${loads.length} five-minute record${loads.length === 1 ? '' : 's'}`
  if (machine === 'digitakt-ii') {
    const gaps = loads.map(r => r.tickGap).filter(Number.isFinite)
    return windows + (gaps.length ? `, longest UI tick gap ${Math.round(gaps.reduce((peak, gap) => Math.max(peak, gap), 0) * 1000 / BLOCKS_PER_SECOND)} ms` : '')
  }
  return `${windows}, CPU peak ${percent(loads.reduce((peak, r) => Math.max(peak, r.cpu[1]), 0))}, mean ${percent(loads.reduce((sum, r) => sum + r.cpu[0], 0) / loads.length)}`
}

export function machineLines(member) {
  return Object.values(member.machines ?? {}).flatMap(unit => {
    const { machine, set } = unit
    const dt2 = machine === 'digitakt-ii'
    const loads = [...unit.loads.values()], incidents = [...unit.incidents.values()].filter(r => r.kind !== 'start').sort((a, b) => a.epoch - b.epoch || a.seq - b.seq)
    const describe = r => `${r.kind}` + (r.kind === 'freeze' ? ` ${(r.a / BLOCKS_PER_SECOND).toFixed(1)} s` : r.kind === 'hot' ? ` (${r.a} half-seconds at 90 %+)` : r.kind === 'base' ? ` set ${r.a.toString(16).padStart(8, '0')}` : '')
      + (r.kind === 'base' || dt2 ? '' : `, cpu ${percent(r.cpu)}${machine === 'model-cycles' ? '' : r.playing ? ', playing' : ', stopped'}`)
      + (r.kind === 'base' ? '' : `, keys ${r.keys.filter(k => k !== 255).map(k => k.toString(16)).join(' ') || '-'}`)
    const identity = set ? ` (${dt2 ? 'controller' : 'set'} ${set.crc.toString(16).padStart(8, '0')}, ${set.bytes} bytes)` : ''
    return [`  ${MACHINE_NAMES[machine] ?? machine}'s log${identity}: ${machineLoad(machine, loads)}`,
      ...incidents.slice(-12).map(r => `  ${machine}: #${r.seq} +${Math.floor(r.second / 60)}m${r.second % 60}s ` + describe(r))]
  })
}

/** Restarts as the unit's own log counts them: each start after the first it still holds, per log. */
function restarts(member) {
  const incidents = [...member.incidents?.values() ?? []], latest = Math.max(0, ...incidents.map(r => r.epoch))
  return [...Map.groupBy(incidents.filter(r => r.kind === 'start'), r => r.epoch)].sort(([a], [b]) => a - b).flatMap(([epoch, starts]) => {
    const boots = starts.map(r => r.boot).sort((a, b) => a - b)
    return boots.length > 1 ? [`  restarts ${boots.length - 1} (the unit's ${epoch < latest ? 'earlier ' : ''}log` +
      (latest ? ', from base ' + logBase(incidents, epoch) : '') + `, starts ${boots[0]}-${boots.at(-1)})`] : []
  })
}

// crash.s refreshes the two instruction snapshots only when the program counter is in SDRAM.
function crashLine({ count, vector, pc, code, memory }) {
  const line = `  crash record ${count}: vector ${vector} pc 0x${pc.toString(16)}`
  if (pc < 0x40000000 || pc >= 0x41000000) return line + ', instruction bytes unavailable (PC outside SDRAM)'
  const hex = words => words.map(word => word.toString(16).padStart(8, '0')).join(' ')
  return line + ` code ${hex(code)} uncached ${hex(memory)}`
}

// A burst of the same browser error can fill all 30 lines. Group only the display, newest first,
// in windows of one minute from the newest match. Keep the counts and each distinct USB or build attempt.
function problemLines(problems) {
  const rows = [], bursts = new Map()
  for (const entry of problems) {
    const { username, data: { event, kind, area, client } } = entry
    const row = { entry, count: 1, span: 0 }
    if (event === 'browser_error' || event === 'unhandled_rejection') {
      const key = JSON.stringify([username, event, kind, area, client?.browser, client?.major, client?.os])
      const last = bursts.get(key)
      if (last) {
        const span = Date.parse(last.entry.createdAt) - Date.parse(entry.createdAt)
        if (span < 60_000) {
          last.count++
          last.span = span
          continue
        }
      }
      bursts.set(key, row)
    }
    rows.push(row)
  }
  return rows.slice(0, 30).map(({ entry, count, span }) =>
    '  ' + line(entry) + (count > 1 ? ` (${count} reports in ${Math.ceil(span / 1000)} s)` : ''))
}

// The configuration page checks the card build on every module change: a refused selection is not a failure.
const selection = ({ data }) => data.event === 'build_failed' && data.error === 'selection'
function problemEvents(events, found) {
  const saveFailures = new Set([...found.values()].flatMap(member => member.saveFailures ?? []))
  // A claim that lost a race (another tab, or the unit's reconnect after an install) while the sync was kept all the same.
  const kept = Map.groupBy(events.filter(({ data }) => data.event === 'kept'), entry => entry.username)
  const race = ({ username, createdAt, data }) => data.event === 'link_failed' && data.failure === 'claim-failed' &&
    (kept.get(username) ?? []).some(k => { const ms = Date.parse(k.createdAt) - Date.parse(createdAt); return ms >= 0 && ms <= 10_000 })
  return events.filter(entry => !selection(entry) && !race(entry) && (saveFailures.has(entry) || dt2Problem(entry.data) || PROBLEMS.includes(entry.data.event) || entry.data.error || (entry.data.result && entry.data.result !== 'ok')))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

function setupCounts(steps) {
  return DT2_BASE_GUIDE_STEPS.flatMap(step => {
    const total = steps.filter(row => row.event === 'dt2_base_guide_step' && row.detail === step).reduce((sum, row) => sum + row.count, 0)
    return total ? [`${step} ${total}`] : []
  })
}

// The pre-existing USB stream is the Octatrack's. Untagged site and older Elekloader builds have no device.
function forMachine(data, machine) {
  if (data.machine) return data.machine === machine
  if (data.event === 'build_failed') return machine === 'octatrack'
    ? ['octatrack-base', 'octatrack-firmware'].includes(data.buildKind)
    : data.buildKind === 'elekloader-' + machine
  return machine === 'octatrack' && (DIAGNOSTIC_USB_EVENTS.includes(data.event) || data.event === 'link_failed' || data.area === 'octatrack')
}

function checkMachine(machine) {
  if (machine !== 'octatrack' && !Object.hasOwn(MACHINE_NAMES, machine))
    throw new Error('Choose --machine octatrack, digitakt-ii, analog-rytm-mkii or model-cycles.')
}

/** The device pass needs symptoms and coverage, never accounts, raw logs or a copy of the full pull. */
export function machineSummary({ events, steps = [] }, machine) {
  checkMachine(machine)
  const rows = events.filter(({ data }) => forMachine(data, machine))
  const found = members(rows)
  const last = [...found.values()].map(member => member.last).sort().at(-1)
  const lines = [(MACHINE_NAMES[machine] ?? 'Octatrack') + ' · last 30 days · ' + rows.length + (rows.length === 1 ? ' report' : ' reports') + (last ? ' · latest ' + last : '')]
  const totals = new Map()
  const count = (key, at) => {
    const row = totals.get(key) ?? { total: 0, latest: '' }
    row.total++
    if (at > row.latest) row.latest = at
    totals.set(key, row)
  }
  for (const { data, createdAt } of problemEvents(rows, found)) {
    const d = data.dt2
    count([data.event, data.buildKind, data.failure, data.error, data.step, data.reason,
      data.refusal > 0 && 'refusal ' + data.refusal, data.result, cardSaveFailed(data) && SAVED[data.reading.saved],
      d?.signal, d?.restore, d?.cpu?.peak >= 900 && 'high CPU', d?.dsp?.peak >= 900 && 'high DSP'].filter(Boolean).join(' '), createdAt)
  }
  for (const { data, createdAt } of rows) {
    if (data.event === 'selftest' && data.reading?.state === 3 && !data.error && (!data.result || data.result === 'ok'))
      count('failed self-test', createdAt)
  }
  const loads = []
  for (const [user, member] of found) {
    for (const r of member.reloads) if (r.saved >= 4) count('restore ' + SAVED[r.saved], r.at)
    // As in stabilityLines, omit deliberate development stalls and hangs explained by an upgrade.
    if (machine === 'octatrack' && user === OWNER) continue
    for (const log of machine === 'octatrack' ? [member] : Object.values(member.machines ?? {})) {
      for (const r of log.loads?.values() ?? []) loads.push(r)
      const records = [...log.incidents?.values() ?? []]
      const notes = machine === 'octatrack' ? hangNotes(records) : null
      for (const r of records) {
        if (['crash', 'freeze', 'stall', 'hot', 'shed', 'cpu', 'usb_gone'].includes(r.kind) && !notes?.note(r))
          count('log ' + r.kind, r.receivedAt)
      }
    }
  }
  if (loads.length) lines.push(machineLoad(machine, loads))
  for (const [key, row] of [...totals].sort((a, b) => b[1].latest.localeCompare(a[1].latest)))
    lines.push(key + ' × ' + row.total + ' · latest upload ' + row.latest)
  if (machine === 'digitakt-ii') {
    const setup = setupCounts(steps)
    if (setup.length) lines.push('Setup steps · ' + setup.join(', '))
  }
  return lines.join('\n')
}

export function summary({ events, counts, steps = [] }, { base = '', layouts = {}, reports = new Map(), names = namesFor, versions = new Map(), costs = {}, sigs = new Map() } = {}) {
  const found = members(events)
  const problems = problemEvents(events, found)
  const checks = Object.entries(Object.groupBy(events.filter(selection), entry => entry.username)).sort((a, b) => b[1].length - a[1].length)
  const days = Map.groupBy(counts, row => row.day)
  const setup = setupCounts(steps)
  // A unit on another output layout of the current base (base-binding.json's variants) runs the current base too.
  const layout = hash => Object.keys(layouts).find(name => layouts[name] === hash)
  const baseName = hash => hash.slice(0, 8) + (!base ? '' : hash === base ? ' (the site’s current base)' : layout(hash) ? ` (the site’s current base, ${layout(hash)} layout)` : ' (older than the site’s ' + base.slice(0, 8) + ')')
  return [
    `${events.length} records from ${found.size} members (last 30 days; times are this computer's)`,
    ...[...found].sort((a, b) => b[1].last.localeCompare(a[1].last)).flatMap(([name, member]) => [
      '', `@${name}  last ${when(member.last)}` + (member.bases.length ? '  base ' + member.bases.map(baseName).join(' → ') : ''),
      ...(reports.get(name) ?? []).map(issue => `  report #${issue.number} ${issue.state.toLowerCase()}: ${issue.title}`),
      ...restarts(member),
      ...member.reloads.length ? ['  set reloads at boot: ' + member.reloads.map(r => `${when(r.at)} ${SAVED[r.saved]}` + (r.saved === 1 ? ` ${r.live}/${r.savedCount}` : '') + (r.restore?.length ? ` (left out ${r.restore.map(m => `${m.id}: ${REFUSALS[m.refusal] ?? 'refusal ' + m.refusal}`).join(', ')})`
        : r.missing?.length ? ` (missing ${r.missing.join(', ')})` : '')).join(', ')] : [],
      ...member.saveFailures?.length ? ['  card save failures: ' + member.saveFailures.map(({ createdAt, data }) => `${when(createdAt)} ${SAVED[data.reading.saved]}`).join(', ')] : [],
      ...member.selftest ? [`  last self-test ${member.selftest.state === 2 ? 'passed' : 'failed (bits ' + member.selftest.failed + ')'}` + (member.selftest.ran ? '' : ', no DSP module ran')] : [],
      ...member.peak ? [`  highest self-test peaks ${when(member.peak.at)}: CPU ${percent(member.peak.cpu)}, DSP T1-4 ${percent(member.peak.tracks1to4)}, T5-8 ${percent(member.peak.tracks5to8)}`] : [],
      ...member.live ? [`  live load ${when(member.live.at)}: CPU ${member.live.cpu?.map(percent).join(' mean, ') ?? '-'} peak, T1-4 ${member.live.dsp1to4?.map(percent).join('/') ?? '-'}, T5-8 ${member.live.dsp5to8?.map(percent).join('/') ?? '-'} (${member.live.samples} readings)`] : [],
      ...member.loads?.size ? [`  unit's load log: ${member.loads.size} five-minute records, CPU peak ${percent(Math.max(...[...member.loads.values()].map(r => r.cpu[1])))}, mean ${percent([...member.loads.values()].reduce((a, r) => a + r.cpu[0], 0) / member.loads.size)}`] : [],
      ...(member.loads && [...member.loads.values()].some(r => r.frameGap !== undefined) ? [`  longest frame gap ${Math.max(...[...member.loads.values()].map(r => r.frameGap ?? 0))} us (frames are 363, DSPs starve past about 515), longest UI-tick gap ${Math.max(...[...member.loads.values()].map(r => r.tickGap ?? 0))} frames (freeze at 13,781)`] : []),
      ...member.crash ? [crashLine(member.crash),
        ...[crashNames(names(member.crashBase), member.crash.pc, member.crash.stack ?? [])].filter(Boolean).map(line => '    ' + line)] : [],
      ...member.stall ? [`  stall record ${member.stall.count}: reason ${member.stall.reason} (1 frames stopped, 2 eDMA refused) at tick ${member.stall.ticks}`,
        ...member.stall.report?.length ? ['    report: ' + stallWords(member.stall.report)] : [],
        ...[describeStallFrames(member.stall.frames, member.stall)].filter(Boolean).map(line => '    ' + line)] : [],
      ...unitLines([...member.incidents?.values() ?? []], names),
      ...machineLines(member),
      ...(member.dt2 ?? []).filter((entry, i, all) => entry.data.dt2.signal !== 'sample' || i === all.length - 1)
        .slice(-12).map(entry => '  ' + when(entry.createdAt) + ' ' + dt2Line(entry.data)),
      '  ' + Object.entries(member.kinds).map(([kind, n]) => kind + ' ' + n).join(', '),
    ]),
    '', 'Self-test peaks are measured only while DSP modules run. Live load comes from the site while connected; the unit\'s log covers the time without it. Screen codes are stock input layers, keys stock key codes.',
    '', `Problems (${problems.length}, newest first, up to 30):`, ...problemLines(problems),
    ...checks.length ? ['', 'Card-build checks that refused a selection (on every module change; not failures): ' + checks.map(([name, rows]) => `@${name} ${rows.length}`).join(', ')] : [],
    '', `Stability per base (without @${OWNER}'s development unit; OS upgrades and reflashes left out; hours from the units' load logs):`,
    ...stabilityLines(found, events, versions),
    ...(found => found.length ? ['', `Skipped renders by machine (the last 30 days, older bases included, without @${OWNER}'s unit; a start with several machines counts for each), beside what admission books for it now (frame-costs.json):`, ...found] : [])(shedLines(found, costs, sigs)),
    ...(found => found.length ? ['', `Last refused picks for CPU (by the first four letters of the name; each log record keeps only the last one, so not a count of refusals; "while stopped" from base 0.8.5):`, ...found] : [])(refusedLines(found)),
    ...setup.length ? ['', 'Digitakt II setup (anonymous step counts): ' + setup.join(', ')] : [],
    '', 'Daily USB sync counts (everyone, sharing or not):',
    ...[...days].map(([day, rows]) => '  ' + day + '  ' + rows.map(row => row.event.replace('usb_sync_', '') + ' ' + row.count).join(', ')),
  ].join('\n')
}

function keychainKey() {
  if (process.platform !== 'darwin') return ''
  try { return execFileSync('/usr/bin/security', ['find-generic-password', '-s', SERVICE, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() }
  catch { return '' }
}

async function main() {
  const { values: { machine, init } } = parseArgs({ options: {
    machine: { type: 'string' }, init: { type: 'boolean' }, delegate: { type: 'boolean' },
  } })
  if (machine !== undefined) {
    checkMachine(machine)
    if (init) throw new Error('Use --machine only with a read.')
  }
  let key = process.env[KEY_ENV] || keychainKey()
  if (init) {
    if (!key) {
      if (process.platform !== 'darwin') throw new Error('Provide 32 random bytes as lowercase hex in ' + KEY_ENV + '.')
      key = randomBytes(32).toString('hex')
      // Keep the key out of process arguments and errors. Only the fixed service and generated hex go to stdin.
      execFileSync('/usr/bin/security', ['-i'], {
        input: `add-generic-password -s ${SERVICE} -a modwerk -w ${key}\n`, stdio: ['pipe', 'ignore', 'ignore'],
      })
      if (keychainKey() !== key) throw new Error('Could not save the diagnostics key in the macOS Keychain.')
    }
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Expected 32 random bytes as lowercase hex.')
    const hash = createHash('sha256').update(key).digest('hex')
    if (delegate) {
      console.log('Send only this SHA-256 hash privately to the site owner. Keep the key on this computer.')
      console.log(hash)
      return
    }
    console.log('Set this Worker secret on octamod-community')
    console.log('(Cloudflare dashboard: Workers & Pages > octamod-community > Settings > Variables and Secrets, type Secret):')
    console.log('  DIAGNOSTICS_READ_KEY_SHA256 = ' + hash)
    return
  }
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('No read key. Run npm run diagnostics:pull -- ' + (delegate ? '--delegate ' : '') + '--init first.')
  const page = async since => {
    const response = await fetch(API + '/admin/octatrack/diagnostics?since=' + encodeURIComponent(since), { redirect: 'error', headers: { 'X-Modwerk-Diagnostics': key } })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) {
      const hint = delegate ? ' Ask the owner to check the delegate hash and expiry.' : ' Check DIAGNOSTICS_READ_KEY_SHA256 against the hash from --init.'
      throw new Error(`HTTP ${response.status}: ${body.error ?? 'not JSON'}` + (response.status === 403 ? hint : ''))
    }
    return body
  }
  const from = new Date(Date.now() - 30 * 86400000).toISOString()
  const data = await pullAll(page, from)
  if (machine) {
    console.log(machineSummary(data, machine))
    return
  }
  let reports = new Map(), note = ''
  if (!delegate) {
    // Replace the owner's copy on each successful pull. A delegate gets the terminal summary only.
    const file = join(OUT, 'latest.json')
    mkdirSync(OUT, { recursive: true, mode: 0o700 })
    writeFileSync(file, JSON.stringify({ pulledAt: new Date().toISOString(), ...data }, null, 2), { mode: 0o600 })
    chmodSync(file, 0o600)
    try {
      reports = reportsByMember(JSON.parse(execFileSync('gh', ['issue', 'list', '--label', 'issue-report', '--state', 'all', '--limit', '300',
        '--search', 'created:>=' + from.slice(0, 10), '--json', 'number,title,state,body'], { cwd: fileURLToPath(ROOT), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })))
    } catch (error) { note = '\n\nGitHub reports not matched: ' + (error.stderr?.toString().trim() || error.message) }
    note += '\n\nEvery record: ' + file
  }
  // The site serves main's base; a checkout on an older commit would name current bases older.
  const fromMain = path => {
    try { return execFileSync('git', ['show', 'origin/main:' + path], { cwd: fileURLToPath(ROOT), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) }
    catch { return readFileSync(new URL(path, ROOT), 'utf8') }
  }
  const { identity: base, variants: layouts } = JSON.parse(fromMain('sdk/machines/octatrack/base-binding.json'))
  const versions = new Map(JSON.parse(fromMain('sdk/machines/octatrack/base-versions.json')).bases.flatMap(b => b.identities.map(id => [id.slice(0, 8), b.version])))
  const costs = JSON.parse(fromMain('sdk/machines/octatrack/frame-costs.json')).costs, sigs = machineSignatures(fileURLToPath(ROOT))
  console.log(summary(data, { base, layouts, reports, versions, costs, sigs }) + note)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exit(1) })
}
