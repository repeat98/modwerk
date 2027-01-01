// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II link (sdk/machines/digitakt-ii/LINK.md, base/link.c): what a Modwerk base on the Digitakt II answers
// over USB MIDI SysEx, read from the computer. Every base: `ident`, `load`, `diag` and `log`; a development base adds
// the runtime loader: `upload` (one whole controller frame a request, where the Model:Cycles and Rytm take parts) and
// `mods`. Keys, screen and the RAM boot are tools/dt2_link.py's, never this file's. The wire is link-wire.ts, the
// module list, load and upload code the Model:Cycles' (mc-link.ts); this file keeps the Digitakt II's identity layout,
// its log parts and its port name. The set identity of a built image is rytm-link.ts's rytmSetIdentity(…, 'digitakt-ii').
import { DEVICE_LOG_IMAGE_BYTES, DEVICE_LOG_PAGE, DEVICE_LOG_PAGES, parseDeviceLog, type DeviceLog } from '../elekloader/device-log'
import { DT2_SHARED_MACHINE_FEATURE } from './dt2-machine-slots'
import { get32, linkExchange, u32 as put32, unpack7 } from './link-wire'
import { McRefused, mcModules, parseMcLoad, type McCall, type McLoad, type McModules } from './mc-link'
import { findUnit, midiLine, type MidiAccessLike } from './os-upgrade-midi'

const IDENT = 0x01, DIAG = 0x22, LOAD = 0x23, LOG = 0x24, UPLOAD = 0x30, SET = 0x35
const LOG_PART = 128, LOG_HEADER = 40   // diag.c's header up to freeze_state: unchanged means no record was written
const BAD_REQUEST = 2
const STATUS = ['ok', 'not armed (SETTINGS > MODWERK > SETTINGS > REMOTE CTRL)', 'bad request', 'busy', 'out of range', 'a person is at the unit',
  'an OS upload waits at UPGRADE OS NOW?', 'no UPGRADE OS NOW? waits']
/** The model name the Digitakt II's USB MIDI port carries ("Elektron Digitakt II"). */
export const DT2_PORT = 'Digitakt II'
const BOOT: Record<number, string> = { 0: 'none', 1: 'booted from RAM', 2: 'mailbox without a software reset', 3: 'check word',
  4: 'lengths', 5: 'container CRC', 6: 'no MAIN OS section', 8: 'failed after the unpack (reset)' }
const REFUSALS = ['none', 'malformed', 'memory', 'conflict', 'full', 'busy', 'cycles', 'in use', 'stock bytes differ', 'event site',
  'feature', 'UI open', 'buffer']
// ident's numbers in order (link.c, CMD_IDENT): a release base sends zeros from `armed` to `diagAt`; a base before
// the USB ring guard ends after `refusal`, one before the set identity after `replyDrops`.
const FIELDS = ['linkVersion', 'received', 'dropped', 'ticks', 'armed', 'personAtUnit', 'personPresses', 'posted', 'refused',
  'bootStatus', 'bootImageCrc', 'diagAt', 'live', 'testValue', 'refusal', 'replyDrops', 'setCrc', 'setBytes', 'storedSet', 'baseVersion', 'fxState', 'fxProgress', 'features'] as const
// The stored set's results (setstore.h, enum mw_set_result).
const STORED = ['waiting', 'empty', 'restored', 'partly restored', 'skipped (SETTINGS held)', 'damaged', 'saved', 'not saved',
  'foreign /MODWERK', 'full (64 MB reserve)', 'lost', 'I/O error', 'stop playback first', 'refused', 'busy']

export type Dt2Identity = {
  linkVersion: number
  /** Development bases: SETTINGS > MODWERK > SETTINGS > REMOTE CTRL, on at every boot; a release base has no arm and sends false. */
  armed: boolean
  personAtUnit: boolean
  counts: { received: number; dropped: number; posted: number; refused: number; personPresses: number; ticks: number; replyDrops: number }
  ramBoot: { status: string; imageCrc: number }
  /** True for a release base: no keys, screen or RAM boot (since 9 December 2026 it carries the loader). */
  release: boolean
  /** The runtime loader's live modules and its last refusal (zero from a base without the loader). */
  loader: { live: number; refusal: string }
  /** The CRC32 and length of the running set's .run block, taken at boot; null from a base without it. */
  set: { crc: number; bytes: number } | null
  /** The set kept on the +Drive (/MODWERK) and restored at start; null from a base without it. */
  stored: { result: string; modules: number; generation: number } | null
  /** The base's version for people (base/version.c, "0.2.0"); null from a base before it (the released 0.1). */
  baseVersion: string | null
  /** The controller can keep one progress display open between package saves. */
  syncDisplay?: boolean
  /** Absent on controllers without an explicit transport flag. */
  playing?: boolean
  fx?: { machines?: true; pending: number; failed: number; lastPacket?: { slot: number; bytes: number } }
}

/** A module the unit runs or keeps (link.c CMD_SET): switched on, live now, and the first 16 bytes of its kept
 * package's SHA-256 in hex (empty for an unsaved module), to compare with a published package for updates. */
export type Dt2SetModule = { id: string; on: boolean; live: boolean; sha: string }

/** A refusal by the unit's link, with its status byte: a McRefused, so code that handles the Model:Cycles' handles it. */
export class Dt2Refused extends McRefused {
  constructor(status: number) {
    super(status)
    this.message = 'The Digitakt II link refused: ' + (STATUS[status] ?? 'status ' + status) + '.'
  }
}

// An effect layout returns after the last USB machine acknowledgement.
export function machineReadyLayout(payload: Uint8Array) {
  const offset = FIELDS.indexOf('fxState') * 5
  if (payload.length < offset + 5) return false
  const state = get32(payload, offset), featuresAt = FIELDS.indexOf('features') * 5
  return state >>> 28 === 0xe || (state >>> 30 === 2 && payload.length >= featuresAt + 5 &&
    !!(get32(payload, featuresAt) & DT2_SHARED_MACHINE_FEATURE))
}

/** ident's payload as named fields. */
export function parseDt2Ident(payload: Uint8Array): Dt2Identity {
  if (payload.length < 5 * 4) throw new Error('The Digitakt II link sent a short identity.')
  const n = Math.min(FIELDS.length, Math.floor(payload.length / 5))
  const v = Object.fromEntries(FIELDS.map((name, i) => [name, i < n ? get32(payload, 5 * i) : 0])) as Record<typeof FIELDS[number], number>
  const sharedMachineSlots = !!(v.features & DT2_SHARED_MACHINE_FEATURE)
  const pendingMask = sharedMachineSlots ? 0xf : 0x3
  return {
    linkVersion: v.linkVersion, armed: v.armed === 1, personAtUnit: v.personAtUnit === 1,
    counts: { received: v.received, dropped: v.dropped, posted: v.posted, refused: v.refused, personPresses: v.personPresses, ticks: v.ticks, replyDrops: v.replyDrops },
    ramBoot: { status: BOOT[v.bootStatus] ?? 'status ' + v.bootStatus, imageCrc: v.bootImageCrc },
    release: v.diagAt === 0,
    loader: { live: v.live, refusal: REFUSALS[v.refusal] ?? 'refusal ' + v.refusal },
    set: n >= 18 && v.setBytes ? { crc: v.setCrc, bytes: v.setBytes } : null,
    stored: n >= 19 ? { result: STORED[v.storedSet & 0xff] ?? 'result ' + (v.storedSet & 0xff), modules: v.storedSet >> 8 & 0xff, generation: v.storedSet >>> 16 } : null,
    ...(v.features & 2 ? { playing: !!(v.features & 4) } : {}),
    ...(v.features & 1 ? { syncDisplay: true } : {}),
    // Layout D is emitted only while a machine is pending or failed. A
    // zero mask, reserved bits or any failure cannot acknowledge a transfer.
    ...(v.fxState >>> 28 === 0xd ? { fx: {
      machines: true as const, pending: v.fxState & pendingMask,
      failed: (v.fxState & (0x0fffffff ^ pendingMask)) || !(v.fxState & pendingMask) ? 1 : 0,
    } } : v.fxState >>> 28 === 0xe || v.fxState >>> 30 === 2 ? { fx: {
      ...(v.fxState >>> 30 === 2
        ? { pending: v.fxState & 0x7fff, failed: v.fxState >>> 15 & 0x7fff }
        : { pending: v.fxState & 0x3fff, failed: v.fxState >>> 14 & 0x3fff }),
      ...(v.fxProgress >>> 24 ? { lastPacket: { slot: v.fxProgress >>> 24, bytes: v.fxProgress & 0xffffff } } : {}),
    } } : {}),
    baseVersion: n >= 20 ? [v.baseVersion >>> 16 & 0xff, v.baseVersion >>> 8 & 0xff, v.baseVersion & 0xff].join('.') : null,
  }
}

/** Requests to the connected Digitakt II over one line: each gives its reply's payload, or null without a reply; the
 * whole is null without a unit. Throws Dt2Refused on a refusal. The call uploads whole frames (`upload`). */
export async function withDt2<T>(access: MidiAccessLike, timeoutMs: number, work: (call: McCall) => Promise<T | null>): Promise<T | null> {
  const unit = findUnit(access, DT2_PORT)
  if (!unit) return null
  const line = midiLine(unit.input, unit.output)
  let seq = Date.now() / 100 & 0x7f
  const call: McCall = async (cmd, body = []) => {
    const reply = await linkExchange(line, seq = seq + 1 & 0x7f, cmd, body, timeoutMs)
    if (reply?.status) throw new Dt2Refused(reply.status)
    return reply ? reply.payload : null
  }
  call.setOf = ident => parseDt2Ident(ident).set
  call.uploadCommand = UPLOAD
  call.readModules = () => dt2Modules(call)
  try { return await work(call) } finally { line.close() }
}

const optional = async <T>(read: () => Promise<T | null>) => {
  try { return await read() } catch (error) { if (error instanceof McRefused && error.status === BAD_REQUEST) return null; throw error }
}

// UI-only. Two seven-bit counts, not a change to the upload transaction.
// Position zero ends the display after a verified save, two zeros abort it.
export async function dt2SyncDisplay(call: McCall, position: number, total: number) {
  if (!Number.isInteger(total) || !Number.isInteger(position) || position < 0 || position > total || total > 127)
    throw new Error('Invalid Digitakt II sync position.')
  if (!await call(0x36, [position, total])) throw new Error('The Digitakt II stopped answering.')
}

/** The live and stored modules with their kept packages' hashes, three a reply; null without a reply. */
export async function dt2Set(call: McCall): Promise<Dt2SetModule[] | null> {
  const out: Dt2SetModule[] = []
  let snapshot: { total: number; state: number } | undefined
  for (let first = 0; ; ) {
    const p = await call(SET, put32(first))
    if (!p) return null
    const bytes = unpack7(p), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (bytes.length < 8) throw new Error('The unit sent a short module list.')
    // Each SET page includes the +Drive generation, saved count and restore result.
    // A replacement can change the generation without changing the number of modules.
    const total = view.getUint32(0), state = view.getUint32(4)
    if (snapshot && (snapshot.total !== total || snapshot.state !== state))
      throw new Error('The Digitakt II module list changed while reading it. Check the list again.')
    snapshot ??= { total, state }
    const count = Math.min(3, total - first)
    if (total > 255 || bytes.length < 8 + 24 * count) throw new Error('The unit sent a malformed module set.')
    for (let i = 0; i < count; i++) {
      const e = bytes.subarray(8 + 24 * i, 32 + 24 * i), sha = e.subarray(8, 24)
      const id = view.getUint32(8 + 24 * i).toString(16).padStart(8, '0')
      if (e[4] > 1 || e[5] > 1 || out.some(module => module.id === id))
        throw new Error('The Digitakt II sent an inconsistent module list. Check the list again.')
      out.push({ id, on: e[4] === 1, live: e[5] === 1,
        sha: sha.every(b => b === 0) ? '' : Array.from(sha, b => b.toString(16).padStart(2, '0')).join('') })
    }
    first += count
    if (first === total) return out
  }
}

// Older Digitakt II bases do not have room for a full page of live names.
// Ask for pool counters past the last slot and use the authoritative SET
// inventory for ids. This works even if a restore finishes between requests.
export async function dt2Modules(call: McCall, set?: readonly Dt2SetModule[] | null) {
  const pool = await mcModules(cmd => call(cmd, put32(255)))
  if (!pool) return null
  const rows = set === undefined && pool.active ? await optional(() => dt2Set(call)) : set
  return { ...pool, modules: rows?.filter(row => row.live).map(row => ({ id: row.id, name: '' })) ?? [] }
}

export type Dt2Status = { identity: Dt2Identity; modules: McModules | null; load: McLoad | null; set: Dt2SetModule[] | null }
/** What the machine page's Status shows, over one line: the identity, then the live modules and the load, each null
 * from a base without them. Null when no unit answers the identity. */
export async function readDt2Status(access: MidiAccessLike, timeoutMs = 2000): Promise<Dt2Status | null> {
  return withDt2(access, timeoutMs, async call => {
    const ident = await call(IDENT)
    if (!ident) return null
    const set = await optional(() => dt2Set(call))
    return { identity: parseDt2Ident(ident), modules: await optional(() => dt2Modules(call, set)), load: await optional(async () => { const p = await call(LOAD); return p && parseMcLoad(p) }), set }
  })
}

/** Ask the connected Digitakt II for its identity; null when no unit or no reply (a stock OS). */
export async function readDt2Identity(access: MidiAccessLike, timeoutMs = 2000): Promise<Dt2Identity | null> {
  const payload = await withDt2(access, timeoutMs, call => call(IDENT))
  return payload && parseDt2Ident(payload)
}

/** The audio's share of the CPU (link.c CMD_LOAD, base/load.c): null when no unit or no reply, 'unsupported' from a
 * base before the load. */
export async function readDt2Load(access: MidiAccessLike, timeoutMs = 2000): Promise<McLoad | 'unsupported' | null> {
  try {
    const payload = await withDt2(access, timeoutMs, call => call(LOAD))
    return payload && parseMcLoad(payload)
  } catch (error) {
    if (error instanceof McRefused && error.status === BAD_REQUEST) return 'unsupported'
    throw error
  }
}

/** The log in parts of 128 bytes (link.c CMD_LOG: the offset, then the log's seq, then the bytes), taken only when
 * no record was written during the read: every part's seq the same and the header unchanged at the end. */
export async function readDt2LinkLog(call: McCall): Promise<{ bytes: Uint8Array; log: DeviceLog | undefined } | null> {
  const place = await call(DIAG)
  if (!place) return null
  const size = get32(place, 5)
  // diag.c's whole image: the log, the crash and stall records and the trace after them (the Octatrack's pages)
  if (size < LOG_HEADER || size > DEVICE_LOG_PAGES * DEVICE_LOG_PAGE) throw new Error(`The Digitakt II named a ${size}-byte log.`)
  const part = async (at: number) => {
    const p = await call(LOG, put32(at))
    if (!p) return null
    const data = unpack7(p.subarray(10))
    if (p.length < 10 || get32(p, 0) !== at || data.length !== Math.min(LOG_PART, size - at)) throw new Error('The Digitakt II sent another log part than asked for.')
    return { seq: get32(p, 5), data }
  }
  for (let tries = 0; tries < 3; tries++) {
    const bytes = new Uint8Array(size), seqs = new Set<number>()
    for (let at = 0; at < size; at += LOG_PART) {
      const got = await part(at)
      if (!got) return null
      bytes.set(got.data, at)
      seqs.add(got.seq)
    }
    const again = await part(0)
    if (!again) return null
    if (seqs.size === 1 && seqs.has(again.seq) && again.data.subarray(0, LOG_HEADER).every((b, i) => b === bytes[i])) {
      const image = new Uint8Array(Math.max(size, DEVICE_LOG_IMAGE_BYTES))
      image.set(bytes)                  // a shorter log: zeros past it, as an older Octatrack base answers
      return { bytes, log: parseDeviceLog(image) }
    }
  }
  throw new Error('The Digitakt II’s log kept changing while it was read.')
}

/** The diagnostics log (base/diag.c, the Octatrack's layout): null when no unit or no reply, 'unsupported' from a
 * base before the log. `stop` is asked before each part, so a page that went away frees the line within one. */
export async function readDt2Log(access: MidiAccessLike, timeoutMs = 2000, stop?: () => boolean): Promise<{ bytes: Uint8Array; log: DeviceLog | undefined } | 'unsupported' | null> {
  try {
    return await withDt2(access, timeoutMs, call => readDt2LinkLog(!stop ? call : Object.assign(async (cmd: number, body?: number[]) => { if (stop()) throw new Error('The log read was stopped.'); return call(cmd, body) }, call)))
  } catch (error) {
    if (error instanceof McRefused && error.status === BAD_REQUEST) return 'unsupported'
    throw error
  }
}
