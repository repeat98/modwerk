// SPDX-License-Identifier: GPL-3.0-or-later
// EP0 vendor transport for the upload session: browser peer of sdk/runtime/upload/vendor.c.
// The interface has no endpoints, so EP3 OUT stays free for USB Audio In.
import { UploadCommand, UPLOAD_HEADER, UPLOAD_MAX_FRAME, UPLOAD_RESPONSE, UPLOAD_VERSION } from './upload-wire.ts'
import type { UploadTransport } from './upload-session.ts'
import { LOAD_BYTES, parseLoadReading, type LoadReading, SAVED_SET_METADATA_BYTES, SAVED_SET_CHUNK_BYTES,
  SAVED_SET_CHUNK_DATA, parseSavedSetMetadata, parseSavedSetChunk, ZERO_DIGEST, type SavedSetMetadata, type SavedSetSnapshot } from './upload-wire.ts'
import { sha, toHex } from '../elektron/bytes.ts'
import { DEVICE_LOG_PAGE, DEVICE_LOG_PAGES, DEVICE_LOG_REQUEST, DEVICE_LOG_SHEDS_PAGE, parseDeviceLog, parseShedsPage, type DeviceLog } from './device-log.ts'
import { parseSetIdentity } from './set-package.ts'
import { MWVS_STATUS_REQUEST, MWVS_STATUS_BYTES, mwvsPending } from './card-write.ts'

export const VENDOR_CLASS = 0xff
export const VENDOR_SUBCLASS = 0x4d // 'M'; must match the base's interface descriptor.
export const VENDOR_PROTOCOL = 1
export const VENDOR_SUBMIT = 1
export const VENDOR_RESULT = 2
export const VENDOR_IDENTIFY = 3
export const VENDOR_IDENTITY_BYTES = 72 // never a multiple of 64: see sdk/runtime/upload/vendor.h
export const VENDOR_SELFTEST = 21 // the Octatrack base's self-test (sdk/machines/octatrack/elekloader/selftest.h)
export const SELFTEST_BYTES = 96
export const VENDOR_MISSING = 14 // the modules the unit's project names that are not installed (elekloader/ep0.c)
export const MISSING_BYTES = 316
export const MISSING_PAGE = 13 // entries a MISSING reply holds; wValue is the first (elekloader/fxids.h)
export const VENDOR_INVENTORY = 27 // the modules installed on the unit, in MISSING's form (sdk/runtime/loader/loader.c)
export const VENDOR_CAPABILITIES = 29 // loader capabilities; older bases stall this read-only request
export const CAPABILITIES_BYTES = 12
export const RuntimeFeature = { sites: 1, stockCopies: 2, fills: 4, tables: 8, machineGroups: 16, sidechain: 32, siteEvents: 128, baseUpdate: 256, moduleSets: 512, uiRoots: 1024, judgedRests: 2048, frameCosts: 4096, screen: 8192, inUse: 16384 } as const
export interface RuntimeCapabilities { abi: number; features: number; maxSites: number; maxCopies: number }
/** MWCP v1. Unknown feature bits are retained: they do not imply features this client requires. */
export function parseRuntimeCapabilities(view: DataView): RuntimeCapabilities {
  if (view.byteLength !== CAPABILITIES_BYTES || view.getUint32(0) !== 0x4d574350 || view.getUint8(4) !== 1 || view.getUint8(5) < 3)
    throw new VendorTransportError('The Octatrack’s loader capabilities could not be read.')
  return { abi: view.getUint8(5), features: view.getUint16(6), maxSites: view.getUint16(8), maxCopies: view.getUint16(10) }
}
export const VENDOR_SLOTS = 39 // the base's two-slot layout (sdk/machines/octatrack/elekloader/flash.h); older bases stall it
export const VENDOR_USB_FUNCTION = 41
const VENDOR_SETTING_PRESETS = 42
export const VENDOR_OFF = 40 // the modules switched off on the unit (elekloader/modset.c's shelf); older bases stall it
export const OFF_PAGE = 5 // entries an OFF reply holds; wValue is the first (elekloader/status.h)
export const OFF_BYTES = 8 + 56 * OFF_PAGE
/** IN USE (elekloader/in_use.h, feature bit 14): where the unit would refuse a change of one installed module as in use,
 * asked before anything is sent. wValue is its INVENTORY entry | how << 8 (1 removed, 2 replaced by the same module). */
export const VENDOR_IN_USE = 44
export const IN_USE_BYTES = 24
export const InUseHow = { removed: 1, replaced: 2 } as const
/** An answered IN USE: the module at that entry; the refusal these checks give (0 none, 7 in use, 11 a window open);
 * `slots` its effect's slots in the current Part (bit i FX1 of track i + 1, bit 8 + i FX2); `parts` a removed machine's
 * Part copies (index copy * 4 + part, copy 0 working and 1 saved; bit t track t + 1); and what holds it. */
export interface InUseAnswer { module: string; refusal: number; effect: boolean; inParts: boolean; page: boolean; elsewhere: boolean; slots: number; parts: number[] }
/** PENDING (ask again), the answer, no module at that entry, or BUSY (the loader is held: not known now). */
export type InUseReply = { status: 'pending' | 'none' | 'busy' } | { status: 'answered'; answer: InUseAnswer }
export function parseInUse(view: DataView, entry: number, how: number): InUseReply {
  if (view.byteLength !== IN_USE_BYTES || view.getUint32(0) !== 0x4d574955 || view.getUint8(4) !== 1 ||
    view.getUint8(6) !== how || view.getUint8(7) !== entry) throw new VendorTransportError('Not an IN USE reply.')
  const status = view.getUint8(5)
  if (status === 0) return { status: 'pending' }
  if (status === 2) return { status: 'none' }
  if (status === 3) return { status: 'busy' }
  if (status !== 1) throw new VendorTransportError('Not an IN USE reply.')
  const held = view.getUint8(13)
  return { status: 'answered', answer: { module: view.getUint32(8).toString(16).padStart(8, '0'), refusal: view.getUint8(12),
    effect: !!(held & 1), inParts: !!(held & 2), page: !!(held & 4), elsewhere: !!(held & 8), slots: view.getUint16(14),
    parts: Array.from({ length: 8 }, (_, i) => view.getUint8(16 + i)) } }
}
export const VENDOR_RESTORE = 43 // what this start's restore did with each saved package (elekloader/modset.c); older bases stall it
export const RESTORE_PAGE = 5 // entries a RESTORE reply holds; wValue is the first (elekloader/status.h)
export const RESTORE_BYTES = 8 + 32 * RESTORE_PAGE
/** A RESTORE entry's refusal when the boot guard left the module out (the last start crashed or froze loading it), past
 * the loader's own codes (sdk/runtime/loader-refusals.json). */
export const RESTORE_GUARD = 0x100
/** A RESTORE entry's refusal when the set was saved by another base and this module is linked to that base (modset.c
 * BOUND_LEFT): after a base update, every other module loads by itself. */
export const RESTORE_BOUND = 0x102
export const SLOTS_BYTES = 24
/** Where the base lives in the unit's flash (docs/OCTATRACK_TWO_SLOT_BASE.md). `fellBack`: the newest slot's base did
 * not start three times, so the boot stub started the previous one. Null before the base's first look after a start. */
export interface BaseSlots {
  layout: 'one' | 'two' | 'other'
  running: 0 | 1 | null
  fellBack: boolean
  confirmed: boolean
  slots: { generation: number; whole: boolean; confirmed: boolean; tries: number }[]
}
export function parseBaseSlots(view: DataView): BaseSlots | null {
  if (view.byteLength !== SLOTS_BYTES) throw new VendorTransportError('The Octatrack’s base slots could not be read.')
  if (view.getUint32(0) !== 0x4d575353) return null // "MWSS": zeros until the base has looked
  const flags = view.getUint8(6), running = view.getUint8(5)
  return { layout: (['one', 'two'] as const)[view.getUint8(4)] ?? 'other', running: running === 0 || running === 1 ? running : null,
    fellBack: !!(flags & 1), confirmed: !!(flags & 2),
    slots: [8, 16].map(at => ({ generation: view.getUint32(at), whole: !!(view.getUint8(at + 4) & 1), confirmed: !!(view.getUint8(at + 4) & 2), tries: view.getUint8(at + 5) })) }
}
/** The device can receive SUBMIT data stages; without it only IDENTIFY answers. */
export const VENDOR_CAN_SUBMIT = 1
export const VENDOR_VERSION = 1
export const VENDOR_RESULT_HEADER = 8
export const VENDOR_RESULT_BYTES = VENDOR_RESULT_HEADER + UPLOAD_RESPONSE
export const VendorStatus = ['none', 'pending', 'ready', 'refused'] as const
export type VendorStatusName = typeof VendorStatus[number]

interface ControlSetup { requestType: 'vendor'; recipient: 'interface'; request: number; value: number; index: number }
/** The WebUSB calls this transport needs; an opened USBDevice with the interface claimed satisfies it. */
export interface ControlDevice {
  controlTransferOut(setup: ControlSetup, data: Uint8Array): Promise<{ status: string; bytesWritten: number }>
  controlTransferIn(setup: ControlSetup, length: number): Promise<{ status: string; data?: DataView }>
}
interface UsbAlternate { interfaceClass: number; interfaceSubclass: number; interfaceProtocol: number; endpoints: readonly unknown[] }
interface UsbInterface { interfaceNumber: number; alternates: readonly UsbAlternate[] }

/** The Modwerk interface number, or undefined. Product names are not identity; HELLO establishes that. */
export function findVendorInterface(configuration: { interfaces: readonly UsbInterface[] } | null | undefined) {
  const found = configuration?.interfaces.filter(item => item.alternates.length === 1 && item.alternates.some(alt =>
    alt.interfaceClass === VENDOR_CLASS && alt.interfaceSubclass === VENDOR_SUBCLASS &&
    alt.interfaceProtocol === VENDOR_PROTOCOL && alt.endpoints.length === 0)) ?? []
  return found.length === 1 ? found[0].interfaceNumber : undefined
}

export class VendorTransportError extends Error {
  /** True only when the device positively reported that the frame was never executed. */
  readonly notExecuted: boolean
  constructor(message: string, notExecuted = false, cause?: unknown) {
    super(message, { cause })
    this.name = 'VendorTransportError'
    this.notExecuted = notExecuted
  }
}
export interface VendorResult { status: VendorStatusName; sequence: number; response?: Uint8Array }
/** `token`: the status byte of the last completed data stage's descriptor (ep0.c `last_token`: 0x40 halted, 0x20 data
 * buffer error, 0x08 transaction error). Not a count, so it is never diffed. */
export interface Ep0Diagnostics { counts: number[]; token: number; supportsRemaining: boolean; remainingBytes?: number }

export interface VendorIdentity {
  canSubmit: boolean; base: string; model: string
  dt2Build?: import('../elektron/dt2-base').Dt2Build
  dt2Restore?: 'waiting' | 'incomplete'
  dt2RestoreMessage?: string
  /** Read separately through MWCP after IDENTIFY; absent on older bases. */
  capabilities?: RuntimeCapabilities
}

/** IDENTIFY's 64 bytes, refused unless every field is exactly what this client speaks. */
/** The base's self-test record (selftest.h): its state (0 idle, 1 running, 2 passed, 3 failed), what failed (bits),
 * the modules checked, the DSP modules that ran, the peaks per mille and the progress. */
export interface SelftestRecord { state: number; failed: number; modules: number; dsp: number; intact: number; ran: number;
  peaks: { cpu: number; tracks1to4: number; tracks5to8: number }; done: number; total: number
  /** The longest time between two frames while it ran, in the base's 132 MHz timer counts (a frame is about 47,900). */
  frameGap: number
  /** Now: the card's saved set (7 saved and read back, 1 restored at boot, 8 the save failed), its modules, modules live. */
  saved: number; savedCount: number; live: number
  /** The module behind the first failure: its runtime id (0 none) and its name as the chooser shows it ('' none). */
  culprit: number; culpritName: string
  /** The loader's last refusal (sdk/runtime/loader/loader.h runtime_refusal), why a "rejected" was rejected. */
  refusal: number
  /** With refusal 7 (in use), the effect slot that runs the module (selftest.h): 1-8 FX1 of T1-T8, 9-16 FX2, 0 unknown
   * (bases before 0.8.2 too). */
  inUseSlot?: number
  /** With any other refusal, the change of the set it is about: its place in the order sent, from 1; 0 none (bases up to
   * 0.8.10 too). A set that cannot be switched in gives it and the real reason; up to 0.8.10 that is always 5 (busy). */
  refusedPlace?: number
  /** Now: why a change may not begin, the reason an `unsafe` names (runtime.h MACHINE_BUSY_*: 1 a track's recorder
   * records, 2 its other recorder row is pending or unknown, 3 the transport runs, 4 a track runs, 5 the loader's journal
   * is busy), the track (0-15) in the high nibble; 0 none, and on bases before 0.8.2. */
  busy?: number }
export function parseSelftest(view: DataView): SelftestRecord {
  if (view.byteLength !== SELFTEST_BYTES) throw new VendorTransportError('The self-test record has the wrong length.')
  const u = (i: number) => view.getUint32(4 * i), refusal = u(23) & 0xffff, which = u(23) >>> 16 & 0xff
  return { state: u(0), failed: u(2), modules: u(3), dsp: u(4), intact: u(5), ran: u(6),
    peaks: { tracks1to4: u(7), tracks5to8: u(8), cpu: u(9) }, done: u(10), total: u(11), frameGap: u(14), saved: u(15), savedCount: u(16), live: u(17),
    culprit: u(18), culpritName: String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + 76, 16)).replace(/\0.*$/s, '').trim(), refusal, inUseSlot: refusal === 7 ? which : 0, refusedPlace: refusal === 7 ? 0 : which,
    busy: u(23) >>> 24 }
}
/** A module the unit's project names that is not installed: its effect handle, parameter layout, module id (the
 * first four bytes of the SHA-256 of its catalogue id, hex) and name. */
export interface MissingModule { handle: number; layout: number; module: string; name: string }
/** MISSING ("MWM") and INVENTORY ("MWI", the handle 0xff for a module without DSP code): a count, then 24 bytes a
 * module (handle, -, layout u16, module id u32, name 16). */
export const parseMissing = (view: DataView) => parseModules(view, 0x4d574d)
export const parseInventory = (view: DataView) => parseModules(view, 0x4d5749)
function parseModules(view: DataView, magic: number): MissingModule[] {
  const n = view.byteLength >= 4 ? view.getUint8(3) : -1
  if (n < 0 || view.getUint32(0) >>> 8 !== magic || view.byteLength !== 4 + 24 * n) throw new VendorTransportError('Not a module list.')
  return Array.from({ length: n }, (_, i) => ({ handle: view.getUint8(4 + 24 * i), layout: view.getUint16(6 + 24 * i),
    module: view.getUint32(8 + 24 * i).toString(16).padStart(8, '0'),
    name: String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + 12 + 24 * i, 16)).replace(/\0.*$/s, '').trim() }))
}
/** A module switched off on the unit (PROJ > MODWERK > MODULES): installed, saved, not running. */
export interface OffModule extends MissingModule { sha256: string }
/** OFF ("MWO"): the entries in this reply, the count of all (u16), two zero bytes, then 56 bytes a module: an INVENTORY
 * entry (handle 0xff, -, layout u16, module id u32, name 16) and its package's SHA-256. */
export function parseOff(view: DataView): { modules: OffModule[]; count: number } {
  const n = view.byteLength >= 8 ? view.getUint8(3) : -1
  if (n < 0 || view.getUint32(0) >>> 8 !== 0x4d574f || view.byteLength !== 8 + 56 * n || view.getUint16(6)) throw new VendorTransportError('Not a list of switched-off modules.')
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
  return { count: view.getUint16(4), modules: Array.from({ length: n }, (_, i) => { const at = 8 + 56 * i; return { handle: bytes[at], layout: view.getUint16(at + 2),
    module: view.getUint32(at + 4).toString(16).padStart(8, '0'),
    name: String.fromCharCode(...bytes.subarray(at + 8, at + 24)).replace(/\0.*$/s, '').trim(),
    sha256: [...bytes.subarray(at + 24, at + 56)].map(byte => byte.toString(16).padStart(2, '0')).join('') } }) }
}
/** One package of the card's set as this start's restore left it: loaded, or left out with the loader's refusal
 * (loader.h runtime_refusal, RESTORE_GUARD the boot guard's), the loader's check that refused it (runtime_check: 1 the
 * module pool, 2 claims, 3 metadata, 4 DSP), its package bytes and the module pool's largest free run then. */
export interface RestoreOutcome { module: string; name: string; loaded: boolean; refusal: number; check: number; bytes: number; largestFree: number }
/** RESTORE as a whole: the card set's result now (the self-test record's `saved`), the packages of the set the start
 * restored, and each one's outcome in the set's order (the loader's rows: 128 at most). */
export interface RestoreReport { result: number; count: number; modules: RestoreOutcome[] }
/** RESTORE ("MWR"): the entries in this reply, the set's packages (u16), the card set's result, version 1, then 32 bytes a
 * package: state (1 loaded, 2 left out), check, refusal u16, module id, package bytes, largest free run, name 16. */
export function parseRestore(view: DataView): RestoreReport {
  const n = view.byteLength >= 8 ? view.getUint8(3) : -1
  if (n < 0 || n > RESTORE_PAGE || view.getUint32(0) >>> 8 !== 0x4d5752 || view.getUint8(7) !== 1 || view.byteLength !== 8 + 32 * n)
    throw new VendorTransportError('Not a list of restored modules.')
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
  return { result: view.getUint8(6), count: view.getUint16(4), modules: Array.from({ length: n }, (_, i) => {
    const at = 8 + 32 * i, state = bytes[at]
    if (state !== 1 && state !== 2) throw new VendorTransportError('Not a list of restored modules.')
    return { module: view.getUint32(at + 4).toString(16).padStart(8, '0'), name: String.fromCharCode(...bytes.subarray(at + 16, at + 32)).replace(/\0.*$/s, '').trim(),
      loaded: state === 1, refusal: view.getUint16(at + 2), check: bytes[at + 1], bytes: view.getUint32(at + 8), largestFree: view.getUint32(at + 12) } }) }
}
export function parseVendorIdentity(bytes: Uint8Array): VendorIdentity {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const fail = (why: string): never => { throw new VendorTransportError('Unsupported vendor identity: ' + why + '.') }
  if (bytes.length !== VENDOR_IDENTITY_BYTES || bytes[0] !== 0x4d || bytes[1] !== 0x57 || bytes[2] !== 0x55 || bytes[3] !== 0x49) fail('framing')
  if (bytes[4] !== VENDOR_VERSION || bytes[5] !== UPLOAD_VERSION) fail('version')
  const capabilities = view.getUint16(6)
  if (capabilities & ~VENDOR_CAN_SUBMIT) fail('capabilities')
  if (view.getUint16(8) !== UPLOAD_MAX_FRAME || view.getUint16(10) !== VENDOR_RESULT_BYTES || view.getUint32(12) !== 0) fail('limits')
  if (bytes.subarray(64).some(byte => byte !== 0)) fail('reserved bytes')
  const model = bytes.subarray(48, 64), length = model.indexOf(0) < 0 ? model.length : model.indexOf(0)
  if (!length || model.subarray(length).some(byte => byte !== 0) || model.subarray(0, length).some(byte => byte < 0x20 || byte > 0x7e)) fail('model')
  return {
    canSubmit: (capabilities & VENDOR_CAN_SUBMIT) !== 0,
    base: Array.from(bytes.subarray(16, 48), byte => byte.toString(16).padStart(2, '0')).join(''),
    model: String.fromCharCode(...model.subarray(0, length)),
  }
}

export function parseVendorResult(bytes: Uint8Array): VendorResult {
  const status = VendorStatus[bytes[5]]
  if (bytes.length < VENDOR_RESULT_HEADER || bytes[0] !== 0x4d || bytes[1] !== 0x57 || bytes[2] !== 0x55 || bytes[3] !== 0x54 ||
      bytes[4] !== VENDOR_VERSION || !status || bytes.length !== (status === 'ready' ? VENDOR_RESULT_BYTES : VENDOR_RESULT_HEADER))
    throw new VendorTransportError(`Malformed vendor result (${bytes.length} bytes: ${Array.from(bytes.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join('')}).`)
  return { status, sequence: bytes[6] << 8 | bytes[7], response: status === 'ready' ? bytes.slice(VENDOR_RESULT_HEADER) : undefined }
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason)
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve() }, ms)
  const stop = () => { clearTimeout(timer); reject(signal.reason) }
  signal.addEventListener('abort', stop, { once: true })
})

/**
 * One SUBMIT per frame, then RESULT polls until the device's engine task has answered.
 * Reading a result has no device side effects, so a lost status stage is reconciled
 * by reading rather than resubmitting. A sequence number is never reused. Only a
 * refusal the device positively reports (or a stalled SETUP, which receives no data)
 * is retried, each time under a new sequence. Everything else rejects, and the
 * session then treats the connection as unconfirmed.
 */
export class UsbVendorTransport implements UploadTransport {
  private device: ControlDevice
  private index: number
  private options: { retries?: number; pollMs?: number }
  private busy = false
  /** Set while a set can start again in smaller pieces: how often one CHUNK's data stage may break off before it does. */
  chunkTries?: number
  constructor(device: ControlDevice, interfaceNumber: number, options: { retries?: number; pollMs?: number } = {}) {
    if (!Number.isInteger(interfaceNumber) || interfaceNumber < 0 || interfaceNumber > 255) throw new RangeError('Invalid interface number.')
    this.device = device; this.index = interfaceNumber; this.options = options
  }
  private setup(request: number, value: number): ControlSetup {
    return { requestType: 'vendor', recipient: 'interface', request, value, index: this.index }
  }
  /** Read-only: answered by the device's USB interrupt, with no frame or engine-task work. */
  async identify(signal?: AbortSignal): Promise<VendorIdentity> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(VENDOR_IDENTIFY, 0), VENDOR_IDENTITY_BYTES)
    signal?.throwIfAborted()
    if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The device did not identify itself.')
    return parseVendorIdentity(new Uint8Array(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength))
  }
  /** Undefined means an older base, not a transport failure or proof that newer modules can run. */
  async capabilities(signal?: AbortSignal): Promise<RuntimeCapabilities | undefined> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(VENDOR_CAPABILITIES, 0), CAPABILITIES_BYTES)
    signal?.throwIfAborted()
    if (reply.status === 'stall') return undefined
    if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The Octatrack did not answer the loader capabilities request.')
    return parseRuntimeCapabilities(reply.data)
  }
  /** Initial settings installed with active packages, from the last completed owner epoch. */
  async settingPresets(signal?: AbortSignal): Promise<Map<number, number> | undefined> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(VENDOR_SETTING_PRESETS, 0), 68)
    signal?.throwIfAborted()
    if (reply.status === 'stall') return undefined
    const data = reply.data
    if (reply.status !== 'ok' || !data || data.byteLength < 4 || data.getUint32(0) >>> 8 !== 0x4d5750 ||
        data.getUint8(3) > 8 || data.byteLength !== 4 + 8 * data.getUint8(3))
      throw new VendorTransportError('The Octatrack did not confirm its installed setting presets.')
    const presets = new Map<number, number>()
    for (let i = 4; i < data.byteLength; i += 8) {
      const key = data.getUint32(i)
      if (!key || presets.has(key)) throw new VendorTransportError('The Octatrack reported a duplicate or empty setting key.')
      presets.set(key, data.getUint32(i + 4))
    }
    return presets
  }
  /** The runtime USB function is being added, is live, or has reconnected in this boot. */
  async hasUsbFunctionChanges(): Promise<boolean> {
    const reply = await this.device.controlTransferIn(this.setup(VENDOR_USB_FUNCTION, 0), 8)
    if (reply.status === 'stall') return false
    const status = reply.data
    if (reply.status !== 'ok' || status?.byteLength !== 8) throw new VendorTransportError('The Octatrack did not answer the USB function status request.')
    return status.getUint32(0) !== 0
  }
  /** Read-only, from the interrupt: undefined from a base before the two slots (it stalls), null before its first look. */
  async slots(signal?: AbortSignal): Promise<BaseSlots | null | undefined> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(VENDOR_SLOTS, 0), SLOTS_BYTES)
    signal?.throwIfAborted()
    if (reply.status === 'stall') return undefined
    if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The Octatrack did not answer the base slots request.')
    return parseBaseSlots(reply.data)
  }
  async screen(signal?: AbortSignal): Promise<Uint8Array> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(7, 0), 1028)
    signal?.throwIfAborted()
    const data = reply.data
    if (reply.status !== 'ok' || data?.byteLength !== 1028 || data.getUint32(0) !== 0x4d574c43)
      throw new VendorTransportError('The Octatrack did not return a complete screen.')
    return new Uint8Array(data.buffer, data.byteOffset + 4, 1024)
  }
  /** Cached, read-only live meters. Older bases explicitly stall this request. */
  async load(signal?: AbortSignal): Promise<LoadReading | undefined> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(30, 0), LOAD_BYTES)
    signal?.throwIfAborted()
    if (reply.status === 'stall') return undefined
    if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The Octatrack did not answer the load request.')
    return parseLoadReading(reply.data)
  }
  /** Two fixed saved files, read while a single caller holds the frontend link lock.
   * An unreadable file is an error record, never proof that the file is absent. */
  async savedBackup(signal?: AbortSignal): Promise<SavedSetSnapshot[] | undefined> {
    const snapshots: SavedSetSnapshot[] = []
    for (const slot of [0, 1] as const) {
      const snapshot = await this.savedSet(slot, signal)
      if (!snapshot) {
        if (snapshots.length) throw new VendorTransportError('The saved-file export disappeared during the backup.')
        return undefined
      }
      snapshots.push(snapshot)
    }
    return snapshots
  }
  private async savedMetadata(value: number, unsupported = false): Promise<SavedSetMetadata | undefined> {
    const reply = await this.device.controlTransferIn(this.setup(31, value), SAVED_SET_METADATA_BYTES)
    if (unsupported && reply.status === 'stall') return undefined
    if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The Octatrack did not confirm its saved-file snapshot.')
    return parseSavedSetMetadata(reply.data)
  }
  private async releaseSavedSet(token: number) {
    // One release attempt for our positively acknowledged token. A lost reply is
    // reconciled by polling, never by replaying Begin or releasing another job.
    let metadata: SavedSetMetadata | undefined
    try {
      const reply = await this.device.controlTransferIn(this.setup(33, token), SAVED_SET_METADATA_BYTES)
      if (reply.status === 'ok' && reply.data) metadata = parseSavedSetMetadata(reply.data)
    } catch { /* A read-only poll establishes whether the owned lease ended. */ }
    if (metadata?.status === 'idle' && metadata.token === token) return
    const current = await this.savedMetadata(0)
    if (current && (current.token > token || current.token === token && current.status === 'idle')) return
    throw new VendorTransportError('The saved-file snapshot release is unconfirmed; wait for its expiry before another operation.')
  }
  private async savedSet(slot: 0 | 1, signal?: AbortSignal): Promise<SavedSetSnapshot | undefined> {
    const deadline = AbortSignal.timeout(60000), stopped = signal ? AbortSignal.any([signal, deadline]) : deadline
    stopped.throwIfAborted()
    const baseline = await this.savedMetadata(0, true)
    stopped.throwIfAborted()
    if (!baseline) return undefined
    if (baseline.status !== 'idle' || baseline.token === 65535) throw new VendorTransportError('A saved-file snapshot is already active or its tokens are exhausted.')
    let owned: number | undefined
    try {
      // If Begin's reply is lost, its ownership is unknown. Do not repeat or
      // release it: the device's export-only timeout safely expires the job.
      const beginDeadline = Date.now() + 3000
      let metadata = await this.savedMetadata(slot + 1)
      let attempts = 1
      while (metadata?.status === 'busy' && metadata.token === baseline.token && metadata.slot === baseline.slot) {
        // A valid BUSY echoes the unchanged idle token and never begins a
        // snapshot. Confirm that same idle baseline before another attempt;
        // a changed token, ambiguous reply or another client's lease stops us.
        if (attempts >= 10 || Date.now() >= beginDeadline)
          throw new VendorTransportError('The Octatrack is busy; finish pending work before backing up saved files.', true)
        await wait(100, stopped)
        const idle = await this.savedMetadata(0)
        stopped.throwIfAborted()
        if (!idle || idle.status !== 'idle' || idle.token !== baseline.token || idle.slot !== baseline.slot)
          throw new VendorTransportError('The saved-file snapshot changed while waiting; no backup was taken.')
        if (Date.now() >= beginDeadline)
          throw new VendorTransportError('The Octatrack is busy; finish pending work before backing up saved files.', true)
        ++attempts
        metadata = await this.savedMetadata(slot + 1)
      }
      if (!metadata || metadata.status === 'busy' || metadata.status === 'idle' || metadata.token !== baseline.token + 1 || metadata.slot !== slot)
        throw new VendorTransportError('The Octatrack did not acknowledge this saved-file snapshot; no backup was taken.')
      owned = metadata.token
      stopped.throwIfAborted()
      while (metadata.status === 'pending') {
        await wait(25, stopped)
        const next = await this.savedMetadata(0)
        stopped.throwIfAborted()
        if (!next || next.token !== owned || next.slot !== slot || ['idle', 'busy'].includes(next.status)) throw new VendorTransportError('The saved-file snapshot changed or expired.')
        metadata = next
      }
      if (metadata.status !== 'ready') {
        if (!['unsafe', 'read-failed', 'invalid'].includes(metadata.status)) throw new VendorTransportError('The saved-file snapshot is not readable.')
        return metadata as SavedSetSnapshot
      }
      const data = new Uint8Array(metadata.length)
      for (let index = 0; index * SAVED_SET_CHUNK_DATA < data.length; index++) {
        stopped.throwIfAborted()
        const reply = await this.device.controlTransferIn(this.setup(32, index), SAVED_SET_CHUNK_BYTES)
        stopped.throwIfAborted()
        if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The Octatrack did not answer the saved-file chunk request.')
        data.set(parseSavedSetChunk(reply.data, metadata, index), index * SAVED_SET_CHUNK_DATA)
      }
      const final = await this.savedMetadata(0)
      stopped.throwIfAborted()
      const fileBase = data.length >= 52 && new DataView(data.buffer).getUint32(0) === 0x4d575354 ? toHex(data.subarray(20, 52)) : ZERO_DIGEST
      if (!final || final.status !== 'ready' || final.token !== owned || final.slot !== slot || final.length !== metadata.length ||
          final.sha256 !== metadata.sha256 || final.fileBase !== metadata.fileBase || sha(data) !== metadata.sha256 || fileBase !== metadata.fileBase)
        throw new VendorTransportError('The saved module file failed its snapshot identity or complete-file hash check.')
      return { ...metadata, status: 'ready', data }
    } finally {
      // Cancellation still releases the known lease. No caller abort signal is
      // passed to cleanup, and an unacknowledged Begin is never adopted.
      if (owned !== undefined) await this.releaseSavedSet(owned)
    }
  }
  /** DIAG version 3 (request 4, ep0.c): the base's EP0 counters, answered in its USB interrupt even while it refuses
   * submissions: frames received, refusals, bus resets, data stages primed, completed and abandoned. */
  async ep0(): Promise<number[]> {
    return (await this.ep0Diagnostics()).counts
  }
  /** The extended read is advertised by the legacy reply and matches only that SUBMIT sequence. */
  async ep0Diagnostics(sequence?: number): Promise<Ep0Diagnostics> {
    const length = sequence === undefined ? 68 : 70
    const reply = await this.device.controlTransferIn(this.setup(4, sequence ?? 0), length), view = reply.data
    if (reply.status !== 'ok' || !view || view.byteLength !== length || view.getUint32(0) !== 0x4d575544 || view.getUint8(4) !== 3)
      throw new VendorTransportError('The Octatrack did not answer DIAG version 3.')
    const counts = [3, 4, 5, 6, 7, 14].map(word => view.getUint32(8 + 4 * word))
    const supportsRemaining = !!(view.getUint8(5) & 1)
    const remaining = length === 70 && supportsRemaining ? view.getUint16(68) : undefined
    return { counts, token: view.getUint32(8 + 4 * 9) & 0xff, supportsRemaining, remainingBytes: remaining !== undefined && remaining <= UPLOAD_MAX_FRAME ? remaining : undefined }
  }
  async result(signal?: AbortSignal): Promise<VendorResult> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(VENDOR_RESULT, 0), VENDOR_RESULT_BYTES)
    signal?.throwIfAborted()
    if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The device did not answer the result request.')
    return parseVendorResult(new Uint8Array(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength))
  }
  /** The unit's diagnostics log (diag.c), read page by page; undefined when the base stalls LOG (one built before it)
   * or holds no log yet. */
  async deviceLog(signal?: AbortSignal): Promise<DeviceLog | undefined> {
    const data = new Uint8Array(DEVICE_LOG_PAGE * DEVICE_LOG_PAGES)
    for (let page = 0; page < DEVICE_LOG_PAGES; ++page) {
      signal?.throwIfAborted()
      const reply = await this.device.controlTransferIn(this.setup(DEVICE_LOG_REQUEST, page), DEVICE_LOG_PAGE)
      if (reply.status === 'stall' && !page) return undefined
      if (reply.status !== 'ok' || reply.data?.byteLength !== DEVICE_LOG_PAGE) throw new VendorTransportError('The Octatrack did not answer the diagnostics log request.')
      data.set(new Uint8Array(reply.data.buffer, reply.data.byteOffset, DEVICE_LOG_PAGE), page * DEVICE_LOG_PAGE)
    }
    return parseDeviceLog(data)
  }
  /** The frame guard's live counts (LOG's last page alone); undefined from a base that stalls LOG or doesn't page them. */
  async sheds(signal?: AbortSignal) {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(DEVICE_LOG_REQUEST, DEVICE_LOG_SHEDS_PAGE), DEVICE_LOG_PAGE)
    if (reply.status === 'stall') return undefined
    if (reply.status !== 'ok' || reply.data?.byteLength !== DEVICE_LOG_PAGE) throw new VendorTransportError('The Octatrack did not answer the diagnostics log request.')
    return parseShedsPage(new Uint8Array(reply.data.buffer, reply.data.byteOffset, DEVICE_LOG_PAGE))
  }
  /** Read only the live card-write flags from MWVS. A stalled or unrecognised reply proves nothing. */
  async cardWrite(signal?: AbortSignal) {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(MWVS_STATUS_REQUEST, 0), MWVS_STATUS_BYTES)
    signal?.throwIfAborted()
    const data = reply.data
    return reply.status === 'ok' && data ? mwvsPending(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) : undefined
  }
  /** The unit's self-test: start it (`start`), or read where it stands. Answered by the USB interrupt; undefined
   * when the base stalls the request (one built before the self-test). */
  async selftest(start: boolean, signal?: AbortSignal): Promise<SelftestRecord | undefined> {
    signal?.throwIfAborted()
    const reply = await this.device.controlTransferIn(this.setup(VENDOR_SELFTEST, start ? 1 : 0), SELFTEST_BYTES)
    signal?.throwIfAborted()
    if (reply.status === 'stall') return undefined
    if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The device did not answer the self-test request.')
    return parseSelftest(reply.data)
  }
  /** The modules the unit's project names that are not installed, answered by the USB interrupt, a page of 13 at a
   * time while pages come back full; undefined when the base stalls the request (one built before it). A base from
   * before pages stalls a later page: its first is all it has. */
  missing(signal?: AbortSignal) { return this.modules(VENDOR_MISSING, parseMissing, signal) }
  /** The modules installed on the unit, the same way; undefined from a base built before INVENTORY. */
  inventory(signal?: AbortSignal) { return this.modules(VENDOR_INVENTORY, parseInventory, signal) }
  /** IN USE for the installed module at INVENTORY `entry`: its answer once the base has looked (it asks again while the
   * reply is PENDING, every `pollMs`, at most `tries` times), 'busy' or 'none' as the base says, or undefined when the
   * base stalls the request (one before it) or never answers in time. */
  async inUse(entry: number, how: number, signal?: AbortSignal, { tries = 40, pollMs = 25 } = {}): Promise<InUseAnswer | 'busy' | 'none' | undefined> {
    for (let attempt = 0; attempt < tries; attempt++) {
      signal?.throwIfAborted()
      const reply = await this.device.controlTransferIn(this.setup(VENDOR_IN_USE, entry | how << 8), IN_USE_BYTES)
      signal?.throwIfAborted()
      if (reply.status === 'stall') return undefined
      if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The device did not answer the IN USE request.')
      const answer = parseInUse(reply.data, entry, how)
      // A new question is always PENDING first, so an answer to the first request is a leftover: one a host asked for
      // earlier and never read (it gave up, or was aborted), possibly from before a track changed. Ask again.
      if (answer.status === 'answered' && attempt === 0) continue
      if (answer.status === 'answered') return answer.answer
      if (answer.status !== 'pending') return answer.status
      await wait(pollMs, signal ?? AbortSignal.timeout(2000))
    }
    return undefined
  }
  /** The modules switched off on the unit, a page of 5 at a time; undefined from a base built before the MODULES page.
   * The base also stalls the request for the moment its list moves (a switch being made), so the first page is asked
   * a few times before a stall means an older base. */
  async off(signal?: AbortSignal): Promise<OffModule[] | undefined> {
    const all: OffModule[] = []
    for (let first = 0, stalls = 0; ; ) {
      signal?.throwIfAborted()
      const reply = await this.device.controlTransferIn(this.setup(VENDOR_OFF, first), OFF_BYTES)
      if (reply.status === 'stall') {
        if (++stalls > 3) { if (!first) return undefined; throw new VendorTransportError('The device did not finish its list of switched-off modules.') }
        await wait(50, signal ?? AbortSignal.timeout(2000)); continue
      }
      if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The device did not answer the switched-off modules request.')
      const page = parseOff(reply.data)
      all.push(...page.modules); first += page.modules.length; stalls = 0
      if (page.modules.length < OFF_PAGE) return all
    }
  }
  /** What this start's restore did with each package of the card's set, a page of 5 at a time; undefined from a base
   * built before RESTORE (it stalls the request), whose unit says only SOME MODULES FAILED. */
  async restore(signal?: AbortSignal): Promise<RestoreReport | undefined> {
    const modules: RestoreOutcome[] = []
    for (let first = 0; ; ) {
      signal?.throwIfAborted()
      const reply = await this.device.controlTransferIn(this.setup(VENDOR_RESTORE, first), RESTORE_BYTES)
      if (reply.status === 'stall' && !first) return undefined
      if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The device did not answer the restored modules request.')
      const page = parseRestore(reply.data)
      modules.push(...page.modules); first += page.modules.length
      if (page.modules.length < RESTORE_PAGE || first >= page.count) return { result: page.result, count: page.count, modules }
    }
  }
  /** Request 38 is a cached, read-only whole-set digest. A stale cache wakes
   * its engine owner; no scan or hash runs in the USB interrupt. */
  async setIdentity(signal?: AbortSignal): Promise<string> {
    const stopped = signal ?? AbortSignal.timeout(2000)
    for (let attempt = 0; attempt < 20; ++attempt) {
      stopped.throwIfAborted()
      const reply = await this.device.controlTransferIn(this.setup(38, 0), 40)
      stopped.throwIfAborted()
      if (reply.status === 'ok' && reply.data) return parseSetIdentity(reply.data)
      if (reply.status !== 'stall') throw new VendorTransportError('The Octatrack did not confirm its installed module set.')
      await wait(50, stopped)
    }
    throw new VendorTransportError('The Octatrack is busy; its installed module set could not be confirmed.')
  }
  private async modules(request: number, parse: (view: DataView) => MissingModule[], signal?: AbortSignal): Promise<MissingModule[] | undefined> {
    const all: MissingModule[] = []
    for (let first = 0; ; first += MISSING_PAGE) {
      signal?.throwIfAborted()
      const reply = await this.device.controlTransferIn(this.setup(request, first), MISSING_BYTES)
      if (reply.status === 'stall') return first ? all : undefined
      if (reply.status !== 'ok' || !reply.data) throw new VendorTransportError('The device did not answer the module list request.')
      const page = parse(reply.data)
      all.push(...page)
      if (page.length < MISSING_PAGE) return all
    }
  }
  async exchange(frame: Uint8Array, signal: AbortSignal, onSubmit?: (sequence: number) => void): Promise<Uint8Array> {
    if (this.busy) throw new VendorTransportError('A vendor exchange is already in progress.')
    if (frame.length < UPLOAD_HEADER || frame.length > UPLOAD_MAX_FRAME) throw new RangeError('Frame length is outside the protocol bounds.')
    this.busy = true
    try {
      const sequence = await this.submit(frame.slice(), signal, onSubmit)
      for (let poll = 0; ; poll++) {
        const state = await this.result(signal)
        if (state.sequence !== sequence) throw new VendorTransportError('The device reports a different submission.')
        if (state.status === 'ready') return state.response!
        if (state.status !== 'pending') throw new VendorTransportError('The device dropped the submission.', state.status === 'refused')
        await wait(Math.min(poll, this.options.pollMs ?? 20), signal)
      }
    } finally { this.busy = false }
  }
  private async submit(frame: Uint8Array, signal: AbortSignal, onSubmit?: (sequence: number) => void) {
    // Another client can have read status while this session was holding a trial.
    // Reusing its sequence can make a refused SUBMIT look like its ready reply.
    let sequence = (await this.result(signal)).sequence
    const retries = this.options.retries ?? 8
    for (let attempt = 0, broken = 0; ; attempt++) {
      sequence = (sequence + 1) & 0xffff
      let sent: { status: string; bytesWritten: number } | undefined
      let transferError: unknown
      onSubmit?.(sequence)
      try { sent = await this.device.controlTransferOut(this.setup(VENDOR_SUBMIT, sequence), frame) } catch (error) { transferError = error }
      signal.throwIfAborted()
      if (sent?.status === 'ok' && sent.bytesWritten === frame.length) return sequence
      // Unconfirmed submission: the device's result says whether it was accepted.
      const state = await this.result(signal)
      if (state.sequence === sequence && (state.status === 'pending' || state.status === 'ready')) return sequence
      // A short OUT may return a byte count or raise NetworkError (#2936). mv_data refuses a short frame before
      // queueing it. Only a matching REFUSED proves we can resend that piece without starting the set over.
      const command = new DataView(frame.buffer, frame.byteOffset).getUint16(6)
      const shortWrite = sent?.status === 'ok' && Number.isInteger(sent.bytesWritten) && sent.bytesWritten >= 0 && sent.bytesWritten < frame.length
      const networkError = transferError instanceof DOMException && transferError.name === 'NetworkError'
      const refusedPiece = (shortWrite || networkError) && state.sequence === sequence && state.status === 'refused' &&
        (command === UploadCommand.begin || command === UploadCommand.chunk)
      const stalled = sent?.status === 'stall' && (state.sequence !== sequence || state.status === 'refused')
      if (!stalled && !refusedPiece) throw new VendorTransportError('The submission failed without a device refusal.', false, transferError)
      // Refused under this sequence: the unit took the SETUP, and it ended the data stage itself after half a second
      // (ep0.c), which the browser reports as a stall (#3050).
      const brokeOff = state.sequence === sequence
      if (brokeOff) broken++
      if (attempt >= retries || command === UploadCommand.chunk && broken >= (this.chunkTries ?? Infinity))
        throw new VendorTransportError('The device kept refusing the submission.', true,
          transferError ?? (brokeOff ? new DOMException('The data stage did not complete.', 'NetworkError') : undefined))
      await wait(2 ** Math.min(attempt, 5), signal)
    }
  }
}
