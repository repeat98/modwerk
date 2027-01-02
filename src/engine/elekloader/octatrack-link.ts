// SPDX-License-Identifier: GPL-3.0-or-later
// The site's USB link to an Octatrack running the Modwerk base: find the unit,
// install a reviewed set under one USB lock, then verify the card write.
// A failed upload is recovered by the device even if the page disappears.
import { cardWriteVerdict } from './card-write.ts'
import { runSelftest, waitUntilSaved } from './selftest.ts'
import { sha } from '../elektron/bytes.ts'
import { setBudget, UploadDeviceError, UploadSession, UploadUnconfirmedError } from './upload-session.ts'
import { UPLOAD_CHUNK, type UploadResultName } from './upload-wire.ts'
import { findVendorInterface, InUseHow, RuntimeFeature, UsbVendorTransport, VendorTransportError, type BaseSlots, type ControlDevice, type MissingModule, type OffModule, type RestoreReport, type SelftestRecord, type VendorIdentity } from './upload-usb.ts'
import * as formats from '../elektron/firmware-formats.ts'
import type { ElekFile } from '../elektron/octatrack-container.ts'
import { OCTATRACK } from '../elektron/devices.ts'
import type { OctatrackDiagnostic, DiagnosticReading, DiagnosticSyncStep } from '../../community/octatrack-diagnostics-contract'
import { isStagingCommand } from '../../community/octatrack-diagnostics-contract'
import type { Ep0Diagnostics } from './upload-usb.ts'
import type { ElektronDiagnosticIdentity } from '../elektron/diagnostic-identity'
import { encodeModuleSet, frameCostTable } from './set-package.ts'
import { baseVersion, describeBase } from './base-variants.ts'
import { PARTLY_RESTORED } from './restore-outcomes.ts'
import { LinkTrail, linkAttachment } from './link-trail.ts'
import { diagnosticErrorKind } from '../../community/site-diagnostic-events'
import loaderRefusals from '../../../sdk/runtime/loader-refusals.json' with { type: 'json' }
import { IN_USE_REFUSAL, inUseBeforeSyncText, packageTarget, UI_OPEN_REFUSAL, type InUseFinding } from './in-use.ts'

export type UnitHealth = DiagnosticReading & { card?: ReturnType<typeof cardWriteVerdict> }
export type LinkDiagnostic = Omit<OctatrackDiagnostic, 'id' | 'modules'>
/** Numeric status fields only; exclude the device's free-text culprit name. */
export function diagnosticReading(record: SelftestRecord): DiagnosticReading {
  const {state,failed,modules,dsp,intact,ran,frameGap,saved,savedCount,live,culprit,refusal,peaks} = record
  return {state,failed,modules,dsp,intact,ran,frameGap,saved,savedCount,live,culprit,refusal,cpu:peaks.cpu,tracks1to4:peaks.tracks1to4,tracks5to8:peaks.tracks5to8}
}

export const ELEKTRON_VENDOR_ID = 0x1935
/** The Octatrack's, MKI and MKII alike (one OS for both): stock's device descriptor, which the base keeps (usb_base.py
 * STOCK_DEVICE and device()). */
export const OCTATRACK_PRODUCT_ID = 0x0002
/** Chrome's picker lists Octatracks only, not every Elektron device on the computer. */
export const OCTATRACK_FILTERS = [{ vendorId: ELEKTRON_VENDOR_ID, productId: OCTATRACK_PRODUCT_ID }]
/** 2: the base's interface; 1: an Octatrack without it (the original OS); 0: another Elektron device, left alone. */
export function octatrackRank(device: LinkDevice) {
  if (findVendorInterface(device.configuration) !== undefined) return 2
  return device.productId === OCTATRACK_PRODUCT_ID || /octatrack/i.test(device.productName ?? '') ? 1 : 0
}
/** The allowed device to open without the picker: one showing the base's interface first, else an Octatrack. A Digitakt
 * or Syntakt listed first must not read as "an Octatrack on the original OS". */
export function pickOctatrack(devices: readonly LinkDevice[]): LinkDevice | undefined {
  return devices.find(device => octatrackRank(device) === 2) ?? devices.find(device => octatrackRank(device) === 1)
}
/** Where a retry alone won't help: Linux needs a udev rule, and Windows binds WinUSB only to the base's interface
 * (docs/OCTATRACK_HARDWARE_TRAPS.md, USB and EP0), so a unit on the original OS can't be opened there at all. */
export function openFailure(agent = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  const why = /Windows/.test(agent) ? ' On Windows that works only once it runs the Modwerk base: with the original OS, install the base from the card first.'
    : /Linux/.test(agent) && !/Android/.test(agent) ? ' On Linux, Chrome needs permission first: see Can’t connect? in Setup.' : ''
  return 'Chrome couldn’t open the Octatrack.' + (why || ' Unplug it, plug it back in and try again.')
}
/** Well inside the base's 10 s quiet limit (sdk/runtime/upload/vendor.c mv_tick); any vendor request counts. */
const KEEPALIVE_MS = 1000
/** Leave time for recovery before the base’s quiet-USB timer expires. */
const EP0_DIAGNOSTIC_MS = 1000
/** Asked while playing, the base presses STOP itself and answers `unsafe` that once; ask again until it has stopped. */
const STOP_RETRY_MS = 200
/** How often a unit another window or app holds is tried again, so it connects once they let go. */
const BUSY_RETRY_MS = 3000
/** A published base's version as one number (0.8.10 is 8010); 0 for one from before versions or a development build. */
function release(base?: string) {
  const [major = 0, minor = 0, patch = 0] = baseVersion(base)?.split('.').map(Number) ?? []
  return major * 1e6 + minor * 1e3 + patch
}
/** Up to 0.8.10 a base takes no set while the last one is not on the card yet. */
const refusesWhileSaving = (base?: string) => release(base) <= 8010
/** From 0.8.7 to 0.8.10 a base takes an updated effect off its tracks while it still checks the set, and then refuses
 * every later change to an effect in it as busy (dsp.c modwerk_machine_dsp_admit; emulator, 0.8.9, 23 December 2026). */
const busyAfterRunningEffect = (base?: string) => release(base) >= 8007 && release(base) <= 8010
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const errorName = (error: unknown) => error instanceof Error || error instanceof DOMException ? error.name : ''
/** Payload bytes a CHUNK frame carries: the full 4 KiB control transfer, then the smaller pieces a sync starts again in
 * after its transfer stalled. On some computers every sync stopped at its first CHUNK while ENTER and BEGIN (48 and 120
 * bytes) went through: 121 syncs on 11 units, 31 October to 30 November 2026, macOS and Windows, every base; the base's
 * counters showed the data stage primed and never arriving. Every published base takes a CHUNK of any length from 1 to
 * 4,096 bytes at the next offset (sdk/runtime/upload/upload.c mu_chunk, wire.c, vendor.c mv_setup). */
export const STAGE_CHUNKS = [UPLOAD_CHUNK, 1024, 256] as const
/** This browser's piece size once a smaller one got a set through (or set by hand to test it: 1024 or 256). */
export const STAGE_CHUNK_KEY = 'modwerk.octatrack.stageChunk'
function rememberedChunk(): number {
  try {
    const stored = Number(globalThis.localStorage?.getItem(STAGE_CHUNK_KEY))
    return STAGE_CHUNKS.slice(1).some(size => size === stored) ? stored : UPLOAD_CHUNK
  } catch { return UPLOAD_CHUNK }
}
/** Data stages of one CHUNK that may break off, half a second each, before the set starts again in smaller pieces. */
const CHUNK_TRIES = 3
/** A CHUNK whose transfer the browser reported failed, whose data stage broke off, or that got no reply in time: no
 * refusal from the unit (a SUBMIT it kept stalling at SETUP). No malformed reply, not
 * cancelled or unplugged. */
function stalledChunk(error: unknown) {
  if (!(error instanceof UploadUnconfirmedError) || error.upload?.command !== 'chunk') return false
  const cause = error.cause
  return cause instanceof VendorTransportError ? !cause.notExecuted || errorName(cause.cause) === 'NetworkError' : ['NetworkError', 'TimeoutError'].includes(errorName(cause))
}

/** The base on the unit stages less than this image needs (its upload capacity). Nothing was sent. */
export class BaseTooBigError extends Error {
  readonly bytes: number
  readonly capacity: number
  constructor(bytes: number, capacity: number) {
    super('This base is too big for the base on the Octatrack to take over USB in one update.')
    this.name = 'BaseTooBigError'; this.bytes = bytes; this.capacity = capacity
  }
}
// lib.dom has no WebUSB types; only what the link calls.
export interface LinkDevice extends ControlDevice {
  readonly configuration: Parameters<typeof findVendorInterface>[0]
  readonly opened: boolean
  readonly vendorId?: number; readonly productId?: number; readonly productName?: string
  open(): Promise<void>; close(): Promise<void>
  selectConfiguration(value: number): Promise<void>
  claimInterface(index: number): Promise<void>; releaseInterface(index: number): Promise<void>
}
type DeviceListener = (event: { device: LinkDevice }) => void
export interface UsbFilter { vendorId: number; productId?: number }
export interface LinkUsb {
  requestDevice(options: { filters: UsbFilter[] }): Promise<LinkDevice>
  getDevices(): Promise<LinkDevice[]>
  addEventListener(type: 'connect' | 'disconnect', listener: DeviceListener): void
  removeEventListener(type: 'connect' | 'disconnect', listener: DeviceListener): void
}
export type LinkSession = Pick<UploadSession, 'status' | 'connectionTrusted' | 'stage' | 'activate' | 'startTrial' | 'holdTrial' |
  'accept' | 'rollback' | 'cancel' | 'adopt' | 'leaveUploadMode'>
type Connect = (transport: UsbVendorTransport, base: string, options?: { timeoutMs?: number }) => Promise<LinkSession>
/** A base update over USB, step by step: the new base staged and started from RAM (the trial), then, running, writing its own
 * container to NOR and restarting on it. */
export type BaseUpdateStep = 'staging' | 'starting' | 'started' | 'writing' | 'saving' | 'reconnecting' | 'restarting' | 'done'
/** `slow`: a restart ('starting', 'restarting') is not back after POWER_CYCLE_MS, and switching off and on is safe now. */
export type BaseUpdateReport = (step: BaseUpdateStep, fraction?: number, slow?: boolean) => void
/** A base write ended without a verdict this many times: the user is told to keep the unit on and try again. */
const BASE_WRITE_ATTEMPTS = 4
/** How long a unit may take to come back after a write step failed (a slow NOR erase, then the restart). */
const RECONNECT_MS = 120000
/** How long a trial waits for the unit to come back after the base's own reconnect: the base takes half a second off
 * the bus and counts a host that has not reached it again within 20 s as unplugged (usb_function.c). */
export const RECONNECT_WAIT_MS = 45000
/** A restart is back in 5-13 s in the field (docs/OCTATRACK_BETA_TEST_PLAN.md item 78), 12-16 s on the bench: past this
 * the unit has more likely lost USB, which only a power cycle brings back (the soft reset stops the USB controller first;
 * such a stop is reported to leave the USB PHY dead about once in 76 to 200 stops, not measured on a Modwerk base). The
 * site then asks for one and still takes a late return. */
export const POWER_CYCLE_MS = 25000
/** Not back from the trial's restart: nothing is written yet, so a power cycle starts the flashed base. */
const NOT_BACK = 'Your Octatrack didn’t come back after its restart. Switch it off and on, then start the update again.'
/** Not back from the restart after a verified save (a base before the two slots): it starts the new base. */
const NOT_BACK_SAVED = 'Your Octatrack didn’t come back after saving the new base. Switch it off and on: it starts on the new base.'
/** Connected this long without going away again: any restart the reconnect set off has happened. */
const STEADY_MS = 2000
/** Two slots: the save goes into the spare slot, so the current base stays whole whatever happens to it. */
const UNCONFIRMED_TWO = 'The Octatrack hasn’t confirmed that the new base is saved. Keep it switched on, check the USB cable and press Try again. Switched off, it starts its current base, which the update leaves in place.'
const UNCONFIRMED = 'The Octatrack hasn’t confirmed that the new base is saved. Keep it switched on, check the USB cable and press Try again. Switched off before the save is confirmed, it may need the startup menu’s MIDI recovery to start again.'
/** The running base refused the container before writing anything (flash.c's checks). */
class NothingWritten extends Error {}

/** One step of a module set load: a runtime package, and the package that puts back what it changes (absent when the
 * site has none, such as for a removed module it does not publish). `replaces`: it removes or replaces a module already
 * on the unit, so a track may be using it (the loader's refusal 7, RUNTIME_IN_USE). */
/** `reconnects`: the change makes the base take the unit off USB and back once (a module's USB function coming, going or
 * changing: usb_function.c), and the sync stays open across it. */
/** For refusal 7's text (inUseText), with `replaces`: `heldAs`, how a track can hold the module (its catalogue kind);
 * `removes`, the sync takes it out rather than updating it. A machine package is no module of its own: `holds` names the
 * members it takes out and `keeps` the ones it updates in place, in place of `module`. */
export interface SetChange { readonly module: string; readonly data: Uint8Array; readonly replaces?: boolean; readonly reconnects?: boolean
  readonly heldAs?: 'effect' | 'machine'; readonly removes?: boolean; readonly holds?: readonly string[]; readonly keeps?: readonly string[] }

/** Whether a change replaces or removes a module's DSP code, as far as its package tells: a removal carries none. */
const changesEffect = ({ data, replaces, removes }: SetChange) => !!replaces && (!!removes ||
  data.length >= 50 && data[5] >= 5 && new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(32) > 0)
/** The change of `module`, an effect a track runs, behind the last other change to an effect. Never behind a new module:
 * that may need bytes the effect's old version still holds, and the loader frees them in order (#3028). */
function runningLast(changes: readonly SetChange[], module: string): readonly SetChange[] {
  const at = changes.findIndex(change => packageTarget(change.data)?.module === module)
  const last = changes.reduce((found, change, i) => changesEffect(change) && !change.reconnects ? i : found, at)
  return [...changes.slice(0, at), ...changes.slice(at + 1, last + 1), changes[at], ...changes.slice(last + 1)]
}

export type LinkStatus = 'unsupported' | 'idle' | 'connecting' | 'stock' | 'busy' | 'ready' | 'sending' | 'testing' | 'finishing'
export interface LinkState {
  readonly status: LinkStatus
  /** A USB Audio change reconnects the unit before it can save. */
  readonly reconnecting?: boolean
  /** The browser has not made the returning unit available automatically. */
  readonly offerPairing?: boolean
  /** From IDENTIFY. `ready` without `canSubmit` is a base this page cannot send to. */
  readonly identity?: VendorIdentity
  /** HELLO's running set: the base's own digest while no module runs; null or absent when unknown. */
  readonly active?: string | null
  readonly module?: string
  /** Current package in a multi-module sync, including the save after its transfer. */
  readonly syncItem?: { id: string; position: number; total: number }
  /** 0–1 across the entire sync. */
  readonly progress?: number
  /** `card`: the sync dialog offers the set as the card file beside the text (a sync that keeps failing in transport). */
  readonly notice?: { tone: 'success' | 'error'; text: string; card?: boolean }
  /** Readback after an interrupted Digitakt II transfer. */
  readonly dt2Recovery?: 'unconfirmed' | 'restored' | 'unsaved' | 'checked'
  /** null while replacing a previously read Digitakt II port. */
  readonly dt2Diagnostic?: ElektronDiagnosticIdentity | null
  /** The device picker closed with nothing chosen: a cancel, or the Octatrack was not in its list. */
  readonly noDevice?: boolean
  /** A base update over USB is running (updateBase), through its restarts: the cable must stay in. */
  readonly baseUpdate?: BaseUpdateStep
  /** Where the base lives in the unit's flash (SLOTS, flash.h): on two slots an update restarts the unit once. */
  readonly slots?: BaseSlots | null
}

const REFUSED: Partial<Record<UploadResultName, string>> = {
  unsafe: 'Stop playback or finish recording on the Octatrack to continue.',
  identity: 'This module was built for a different Modwerk base.',
  limit: 'This module is too big for the Octatrack’s free memory.',
  length: 'This module is too big for the Octatrack’s free memory.',
  hash: 'The module arrived damaged. Nothing changed; send it again.',
  rejected: 'The Octatrack can’t run this module file.',
}
/** An `unsafe` refusal in the musician's words, from what the base says kept the change from beginning (the self-test
 * record's `busy`, runtime.h MACHINE_BUSY_*, base 0.8.2 on): a recorder names its track. */
export function unsafeText(busy = 0) {
  const reason = busy & 15
  if (reason === 1 || reason === 2) return `Track ${(busy >> 4) + 1}’s recorder is still recording. Let it finish or press STOP, then try again.`
  if (reason === 5) return 'The Octatrack is still finishing its last change. Try again in a few seconds.'
  return REFUSED.unsafe!
}
/** Why the loader rejected a module, read from the base after a "rejected": the musician's text for each of the
 * loader's refusals (sdk/runtime/loader-refusals.json). A code without one shows the plain text above. */
const REJECTED: Partial<Record<number, string>> = Object.fromEntries(
  loaderRefusals.refusals.flatMap(refusal => 'musician' in refusal && refusal.musician ? [[refusal.code, refusal.musician]] : []))
/** Refusal 4 for an effect that can only have one number (a package's header flag 2, the number at byte 38: BBD Delay
 * 14, Euclid 29): the installed effect that has it, or the one the open project still names there. Bases 0.8.6 and 0.8.7
 * gave those numbers to other effects, and a project keeps them: until December 2026 the text above sent testers to
 * remove other modules, which never helped. Undefined when no change is such an effect. */
export function takenNumberText(changes: readonly Pick<SetChange, 'module' | 'data' | 'replaces'>[], installed: readonly MissingModule[] = [], missing: readonly MissingModule[] = []) {
  const fixed = changes.filter(({ data }) => data.length >= 68 && data[5] >= 6 && data[7] & 2)
  const named = (list: readonly MissingModule[], data: Uint8Array) => list.find(item => item.handle === data[38] && item.module !== packageTarget(data)?.module)?.name
  for (const { module, data } of fixed) {
    const holder = named(installed, data), used = named(missing, data)
    if (holder) return `${module} can’t be added while ${holder} has the only effect number ${module} works with, so nothing changed. ` +
      `Sync once without both, then add ${module} and sync. ${holder} can come back after that.`
    if (used) return `${module} can’t be added yet, so nothing changed: this project still uses ${used} with the only effect number ${module} works with. ` +
      'PROJ > MODWERK > MISSING on the Octatrack shows where. Pick another effect there, then sync again.'
  }
  // After a project load a base up to 0.8.10 still lists the numbers from before it; a restart puts that right.
  const first = fixed.find(change => !change.replaces)
  if (first) return `The Octatrack couldn’t add ${first.module}, so nothing changed. Another effect may have the only effect number ${first.module} works with. ` +
    `Restart the Octatrack and sync again to see which one, or sync without ${first.module}.`
}
/** A "rejected" with no loader refusal while the record's `saved` is still 0: this start's restore has not run, and the
 * base takes no change until it has (modset.c modwerk_modset_check_set). In November 2026 three units synced their whole
 * set into that window, read "can't run this module file", and had it back from the restore moments later. */
const NOT_RESTORED = 'The Octatrack hasn’t loaded its saved modules yet, so nothing changed. It loads them a few seconds after it starts, while nothing plays or records. Wait until Status shows them, then sync again if anything is missing.'
/** The restore ran while the set was on its way (`saved` RESTORED, REFUSED or LEFT_OUT), so the set no longer fits what runs. */
const RESTORED_MEANWHILE = 'The Octatrack loaded its saved modules while you were syncing, so nothing changed. Check Status, then sync again if anything is missing.'
/** NOT_RESTORED's case with `saved` 8: the last sync's card write failed, and the base takes no change until it lands (it retries
 * every ten seconds while stopped; a restart drops it). On 26 November 2026 a tester's 166-198 kB sets never saved, and
 * each sync after one read "can't run this module file". */
const NOT_SAVED = 'The Octatrack couldn’t save your last change to its card yet, so nothing changed. It takes no new change until that save lands, and keeps trying while it’s stopped. If Status doesn’t show “Saved and checked” soon, the card may be full: switch the Octatrack off and on, make room on the card, then sync again.'
/** `saved` 8 on a base that takes a new set meanwhile: a smaller one can replace the set its card has no room for. */
const NOT_TAKEN = 'The Octatrack didn’t take this sync, so nothing changed. Your last change isn’t on its card yet either. Sync again. If saving keeps failing, make room on the card or sync fewer modules.'
// MWVS is a snapshot after the refusal. A save may have finished since VERIFY, and a failed read
// cannot rule out a pending write that a power cycle would lose (#3021, #3106).
const busyAdvice = {
  pending: 'The Octatrack is still saving your last change to its card. Press STOP and wait until Status shows “Saved and checked”, then sync again.',
  failed: 'The Octatrack couldn’t save your last change to its card. Press STOP and leave it on while it retries. Check the card status before syncing again.',
  unknown: 'The Octatrack is busy. We couldn’t check whether it’s saving to the card. Press STOP and check Status before trying again. Keep it on while a save may be pending.',
  idle: 'The Octatrack was busy. It now reports no pending card save. Press STOP and sync again. If it stays busy, save your project, wait for card activity to finish, then switch the Octatrack off and on.',
  // Pending or failed on a base that takes a set meanwhile (refusesWhileSaving): the save is not why it was busy.
  unsaved: 'The Octatrack was busy, so nothing changed. Press STOP and sync again. Keep it on: your last change isn’t on its card yet.',
}
/** From the second sync in a row that stopped while sending: retrying failed 61 of 64 times (20-27 November 2026, #1596),
 * and the card file takes the same set there without USB. */
const CARD_INSTEAD = ' If it keeps failing, load this set from the card instead:'
const RUNTIME_FULL = 4, RUNTIME_IN_USE = 7
/** A module a sync removes or replaces (SetChange.replaces), as refusal 7 names it. */
export interface Replaced { readonly module: string; readonly heldAs?: 'effect' | 'machine'; readonly removes?: boolean }
/** Each name once, at most five ("2 more" in the fifth place past that). */
function shownNames(items: readonly Replaced[]) {
  const names = [...new Set(items.map(item => item.module))]
  return names.length > 5 ? [...names.slice(0, 4), `${names.length - 4} more`] : names
}
const either = (names: readonly string[]) => new Intl.ListFormat('en', { type: 'disjunction' }).format(names)
/** The musician's text for refusal 7 (RUNTIME_IN_USE): a track is using a module the sync removes or replaces. No read of
 * a release base tells the site beforehand what each track runs (LIVE_FX, the Parts' machines), so the sync goes and
 * the base refuses before anything changes. `slot`: what the record says after it (selftest.h `refusal` bits 16-23, from
 * base 0.8.2): 1-8 FX1 of T1-T8, 9-16 FX2, the first effect slot that runs one of them (dsp.c in_use); 0 unknown. The base
 * names a slot only for an effect the current Part's tracks run. A machine the sync takes out is refused while any of the
 * bank's four Parts names it, working or saved (machine_parts.c); one it updates in place only while one of its pages is
 * open (machine_ui_lifetime), whatever the Parts hold. No slot comes with either. */
export function inUseText(slot: number, replaced: readonly Replaced[]) {
  if (slot >= 1 && slot <= 16) {
    const track = (slot - 1) % 8 + 1, fx = `FX${slot > 8 ? 2 : 1}`
    // A machine never runs in an effect slot; a module of unknown kind may.
    const effects = replaced.filter(item => item.heldAs !== 'machine'), names = shownNames(effects)
    const verb = effects.every(item => item.removes) ? 'removes' : effects.some(item => item.removes) ? 'changes or removes' : 'updates'
    const runs = names.length === 1 ? `Track ${track} runs ${names[0]} as its ${fx} effect, and this sync ${verb} it` :
      names.length ? `Track ${track} runs one of ${new Intl.ListFormat('en').format(names)} as its ${fx} effect, and this sync ${verb} them` :
        `Track ${track} runs a module this sync changes or removes as its ${fx} effect`
    return `${runs}, so the Octatrack can’t change it now. Pick another effect for ${fx} on Track ${track}, then sync again. ` +
      'If another track runs it too, the next sync names that one.'
  }
  const machine = replaced.filter(item => item.heldAs === 'machine'), machines = shownNames(machine.filter(item => item.removes))
  const updated = shownNames(machine.filter(item => !item.removes)), effects = shownNames(replaced.filter(item => item.heldAs === 'effect'))
  const others = shownNames(replaced.filter(item => !item.heldAs)), them = updated.length === 1 ? 'it' : 'them'
  // Only machines it updates in place: no Part or track is the cause, an open page of one is.
  if (updated.length && !machines.length && !effects.length && !others.length)
    return `The Octatrack shows a page of ${either(updated)}, which this sync updates, so it can’t change ${them} now. ` +
      `Tracks can keep ${them}: open another page on the Octatrack, then sync again.`
  return REJECTED[RUNTIME_IN_USE]! +
    (machines.length ? ` Look for ${either(machines)} as a track’s machine in all four Parts of this bank, and save each Part you change: the Octatrack checks the saved Parts too.` : '') +
    (updated.length ? ` This sync updates ${new Intl.ListFormat('en').format(updated)}, so tracks can keep ${them}, but no page of ${them} may be open on the Octatrack.` : '') +
    (effects.length ? ` Look for ${either(effects)} as an effect on the tracks.` : '') +
    (others.length ? ` Look for ${either(others)} on the tracks.` : '')
}
/** The browser couldn't claim the unit. In the data (11 Nov 2026) that was mostly Modwerk in another tab or browser, which
 * reads the unit every second while connected, not an Elektron app (they use the MIDI and audio interfaces). It is also the
 * unit itself: a claim fails for a few seconds while the Octatrack starts, and for as long as its UI is stuck (25 Nov 2026,
 * one tab on macOS: every claim failure came at a start or after the UI stopped following SAVE PROJECT, issue #2212), so
 * the text names the unit first. On Windows it can also be the computer: an interface it set up without the base's
 * interface GUID never claims (the same NetworkError), and only a base with a new USB revision makes Windows set it up
 * again (usb_base.py device()), so that one comes from the card. */
export function linkBusy(agent = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  return 'Your Octatrack isn’t answering this page. If it is starting or saving a project, wait until its screen responds. ' +
    'Otherwise Modwerk is open in another tab or browser, or another app is using it: close it. This page connects by itself.' +
    (/Windows/.test(agent) ? ' If nothing else is open, install the latest base from the card once, and this computer connects from then on.' : '')
}
export const LINK_BUSY = linkBusy()
const UNPLUG = 'Unplug the USB cable to undo anything unfinished, then plug it back in.'
/** The boot stub started the previous base after the new one failed to start three times (BaseSlots.fellBack). */
const FELL_BACK = 'The last base update didn’t start, so your Octatrack went back to its previous base. Nothing was lost. Try the update again, and if it happens again, report it with Report a problem on the Your Octatrack page.'
const RECOVERED = 'The Octatrack missed a reply, so nothing changed. Try again.'

/** The unit changed between planning a load and sending it (another tab loaded first). */
export class StaleLoadError extends Error {}
class WholeSetBaseRequired extends Error {}

/** What a failed step means for the user, in their words. */
export function explainLinkError(error: unknown): string {
  if (error instanceof StaleLoadError) return 'Another tab changed your Octatrack meanwhile, so nothing was synced. Review the sync again.'
  if (error instanceof WholeSetBaseRequired) return 'Install the latest Modwerk base before syncing several module changes together. Nothing was sent.'
  if (error instanceof DOMException && error.name === 'AbortError') return 'Cancelled. Nothing changed on the Octatrack.'
  if (error instanceof UploadDeviceError) return REFUSED[error.status.result] ?? 'The Octatrack refused this step.'
  if (error instanceof UploadUnconfirmedError) return 'The Octatrack stopped answering.'
  return 'Something went wrong talking to the Octatrack.'
}
const unsafe = (error: unknown) => error instanceof UploadDeviceError && error.status.result === 'unsafe'

/** The read could not ask the unit just now (not idle, another tab or app holds it, or the transfer failed): try again
 * later. A base that does not know the request is not this error; its read resolves to undefined. */
export class LinkBusyError extends Error { readonly retry = true }

/** The Web Locks the link takes, so tabs of the site never claim the unit at once (`navigator.locks`; tests share a fake). */
export interface UsbLocks { request<T>(name: string, options: { signal?: AbortSignal }, job: (lock: unknown) => Promise<T>): Promise<T> }
/** The Web Lock every USB job of the site takes; a remote debug session holds it for its whole length. */
export const USB_LOCK = 'modwerk-octatrack-usb'
const LOCK = USB_LOCK, READ_WAIT_MS = 1000
/** Without Web Locks: one job at a time within this tab, as before; `signal` gives up a turn not yet started. */
export function tabLocks(): UsbLocks {
  let queue: Promise<unknown> = Promise.resolve()
  return { request(_name, { signal }, job) {
    let started = false
    const run = queue.then(() => { signal?.throwIfAborted(); started = true; return job({}) })
    queue = run.catch(() => {})
    return !signal ? run : Promise.race([run, new Promise<never>((_, reject) => signal.addEventListener('abort', () => { if (!started) reject(signal.reason) }, { once: true }))])
  } }
}
export const siteLocks = (): UsbLocks => (globalThis.navigator as Navigator & { locks?: UsbLocks } | undefined)?.locks ?? tabLocks()

export function webUsb(): LinkUsb | undefined {
  return typeof navigator !== 'undefined' && globalThis.isSecureContext ? (navigator as Navigator & { usb?: LinkUsb }).usb : undefined
}

export class OctatrackLink {
  private state: LinkState
  private readonly listeners = new Set<() => void>()
  private readonly diagnosticListeners = new Set<(event: LinkDiagnostic) => void>()
  private readonly usb?: LinkUsb | null
  private readonly connectSession: Connect
  private readonly stopWaitMs: number
  private device?: LinkDevice
  private index?: number
  private transport?: UsbVendorTransport
  private session?: LinkSession
  /** Where the load in progress stands, for a failure's diagnostic (DIAGNOSTIC_SYNC_STEPS); undefined outside one. */
  private step?: DiagnosticSyncStep
  /** Changes in the last load: how long its publication or restore may take (setBudget). */
  private rows = 1
  /** What the last load removes or replaces on the unit (SetChange.replaces), named after refusal 7. */
  private replaced: readonly Replaced[] = []
  /** What the last load sends, for refusal 4's text. */
  private changes: readonly SetChange[] = []
  private abort?: AbortController
  private keepalive?: ReturnType<typeof setInterval>
  private baseStep?: BaseUpdateStep
  /** SLOTS as the unit answered it at connect (undefined from a base before the two slots). */
  private slotsRead?: BaseSlots | null
  private users = 0
  /** Bumped when the unit goes away or the last view leaves: a reply or queued job from before must not change the link. */
  private connection = 0
  /** USB jobs run one at a time across every tab of the site: a read releasing the interface would cut off a load that
   * just claimed it, and two tabs claiming in turn collide. A sync holds the lock through readback. */
  private readonly locks: UsbLocks
  private serial<T>(job: () => Promise<T>): Promise<T> { return this.locks.request(LOCK, {}, job) }

  /** `usb` defaults to the browser's WebUSB; null stands for a browser without it. */
  constructor(usb: LinkUsb | null | undefined = webUsb(), connectSession: Connect = (transport, base, options) => UploadSession.connect(transport, base, options), stopWaitMs = 3000, locks: UsbLocks = siteLocks()) {
    this.usb = usb; this.connectSession = connectSession; this.stopWaitMs = stopWaitMs; this.locks = locks
    this.state = { status: usb ? 'idle' : 'unsupported' }
  }
  readonly subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  readonly getState = () => this.state
  readonly subscribeDiagnostics = (listener: (event: LinkDiagnostic) => void) => { this.diagnosticListeners.add(listener); return () => { this.diagnosticListeners.delete(listener) } }
  /** Every diagnostic event, kept in this page alone for Copy details, Save report and Report a problem (link-trail.ts),
   * also for a member who doesn't share. Shared diagnostics still go only to `subscribeDiagnostics`' listeners. */
  readonly trail = new LinkTrail()
  /** The trail's newest `count` events with the unit, for the member to copy, save or attach (support-report.ts). */
  readonly supportAttachment = (count?: number) => linkAttachment(this.state, this.trail, count)
  private diagnostic(event: LinkDiagnostic['event'], fields: Partial<LinkDiagnostic> = {}) {
    const {identity,active,status} = this.state
    const reading: LinkDiagnostic = {event,phase:status,...(identity ? {base:identity.base} : {}),...(active ? {active} : {}),...fields}
    try { this.trail.record(reading) } catch { /* Diagnostics never affect USB work. */ }
    for (const listener of this.diagnosticListeners) { try { listener(reading) } catch { /* Diagnostics never affect USB work. */ } }
  }
  private recordReconnectFailure(reconnect: NonNullable<LinkDiagnostic['reconnect']>, connection = this.connection) {
    if (connection === this.connection && this.state.reconnecting) this.diagnostic('sync_failed', { error: 'disconnected', step: 'trial', reconnect })
  }
  // Every state carries the base update's step, so the restarts in between (idle, then ready again) keep showing it.
  private set(state: LinkState) {
    this.state = { ...state, baseUpdate: this.baseStep, slots: this.slotsRead }
    if (state.notice?.tone === 'error') this.trail.noteError(state.notice.text)
    for (const listener of this.listeners) listener()
  }
  private setFor(connection: number, state: LinkState) { if (connection === this.connection) this.set(state) }
  private live(connection: number) { if (connection !== this.connection) throw new DOMException('The Octatrack connection changed.', 'AbortError') }
  private ready(notice?: LinkState['notice'], active = this.state.active) { this.set({ status: 'ready', identity: this.state.identity, active, notice }) }

  /** Listen for the unit coming and going, and reopen one this site was allowed before, without the picker.
   * The card and the install dialog share one link: each view starts it and calls the returned release. */
  start() {
    if (this.users++ === 0 && this.usb) {
      const connection = this.connection
      this.usb.addEventListener('connect', this.onConnect)
      this.usb.addEventListener('disconnect', this.onDisconnect)
      void this.usb.getDevices().then(devices => { const device = pickOctatrack(devices); if (device && connection === this.connection && this.state.status === 'idle') return this.open(device) }).catch(() => {})
    }
    let stopped = false
    return () => { if (!stopped && (stopped = true) && --this.users === 0) this.stop() }
  }
  private stop() {
    this.connection++
    this.usb?.removeEventListener('connect', this.onConnect)
    this.usb?.removeEventListener('disconnect', this.onDisconnect)
    this.stopKeepalive(); this.abort?.abort()
    this.audioChange = this.expectReconnect = false
    this.reconnectCandidate = undefined
    clearTimeout(this.reconnectTimer)
    // An unfinished upload expires once USB goes quiet.
    if (this.usb) this.set({ status: 'idle' })
    void this.serial(() => this.release(true))
  }
  /** Chrome's device picker; call from a click. A picker closed without an Octatrack is a pre-link diagnostic
   * (`no-device`), as is a browser without WebUSB (`no-webusb`). */
  async connect() {
    const connection = this.connection, resuming = this.state.reconnecting
    if (!this.usb) return this.noWebUsb()
    let device: LinkDevice
    try { device = await this.usb.requestDevice({ filters: OCTATRACK_FILTERS }) }
    catch (error) { // picker closed: 27 members in a week, four of whom never connected after it, and the page said nothing
      if (!resuming && errorName(error) === 'NotFoundError') { this.diagnostic('link_failed', { failure: 'no-device' }); if (connection === this.connection && this.state.status === 'idle') this.set({ status: 'idle', noDevice: true }) }
      return
    }
    if (connection !== this.connection) return
    if (resuming) {
      if (this.state.reconnecting && !this.device) await this.opening(device)
    } else await this.open(device)
  }
  /** The member asked for something that needs USB (connecting, the base install guide) in a browser without WebUSB:
   * reported as a pre-link diagnostic, nothing else happens. */
  noWebUsb() { if (!this.usb) this.diagnostic('link_failed', { failure: 'no-webusb' }) }
  /** After another tab or app let go of the unit. */
  retry() { const device = this.device; return device ? this.open(device) : this.connect() }
  // An Octatrack restarting after its OS upgrade comes back here, so the install guide's last step completes by itself.
  // Another Elektron device plugged in meanwhile is left alone, and so is a stock unit while one with the base is busy.
  private readonly onConnect: DeviceListener = ({ device }) => {
    const { status } = this.state, rank = octatrackRank(device)
    // Back after the base's own reconnect: this page's sync still holds the tab lock, so the reopen runs under it rather than queueing behind it.
    if (rank && this.state.reconnecting) { if (!this.device) void this.opening(device); return }
    if (rank && (status === 'idle' || ['stock', 'busy'].includes(status) && rank >= (this.device ? octatrackRank(this.device) : 0))) void this.open(device)
  }
  private readonly onDisconnect: DeviceListener = ({ device }) => {
    if (device !== this.device) return
    this.connection++
    const { status, module } = this.state
    this.diagnostic('disconnected')
    this.stopKeepalive(); this.abort?.abort()
    const candidate = this.session?.status
    this.device = this.index = this.transport = this.session = this.slotsRead = undefined
    // The base's own reconnect after a change that adds, removes or changes a module's USB function: the trial stays
    // open on the unit, and the page waits for it to come back (opening resumes it).
    if (this.audioChange && (status === 'finishing' || status === 'sending' && this.step === 'trial') && !this.state.reconnecting) {
      this.reconnectCandidate = candidate
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = setTimeout(() => {
        if (!this.state.reconnecting) return
        this.expectReconnect = false
        this.recordReconnectFailure('timeout')
        // A late picker or an in-flight HELLO must not revive the abandoned transfer.
        this.connection++
        const expired = this.device
        this.device = this.index = this.transport = this.session = this.slotsRead = undefined
        if (expired?.opened) void expired.close().catch(() => {})
        this.set({ status: 'idle', notice: { tone: 'error', text: `The Octatrack didn’t come back on USB after reconnecting. It undoes ${module} by itself as soon as playback is stopped.` } })
      }, RECONNECT_WAIT_MS)
      this.set({ ...this.state, status: 'finishing', reconnecting: true, notice: undefined })
      void this.findReturningUnit(this.connection)
      return
    }
    this.recordReconnectFailure('lost-again')
    this.set({ status: 'idle', notice: status === 'sending' ? { tone: 'error', text: 'USB disconnected. The Octatrack undoes the unfinished load as soon as playback is stopped.' }
      : status === 'testing' ? { tone: 'error', text: 'USB disconnected during the self-test. Reconnect and run the test again.' }
      : status === 'finishing' ? { tone: 'error', text: 'USB disconnected before the save was confirmed. Reconnect to read the Octatrack’s state.' }
      : undefined })
  }

  /** A connect event can be missed. Look only among devices already paired to this site, and let
   * the player grant access again if the new configuration doesn't appear. Neither path extends
   * the deadline or skips opening()'s session, transaction, generation and digest checks. */
  private async findReturningUnit(connection: number) {
    const waiting = () => connection === this.connection && this.state.reconnecting && !this.device
    // The picker must still be available if the browser never resolves getDevices().
    void wait(3000).then(() => { if (waiting()) this.set({ ...this.state, offerPairing: true }) })
    while (this.singleUnit && waiting()) {
      await wait(1000)
      if (!waiting()) return
      const devices = await this.usb!.getDevices().catch(() => [])
      if (!waiting()) return
      const matches = devices.filter(d => d.vendorId === ELEKTRON_VENDOR_ID && d.productId === OCTATRACK_PRODUCT_ID && octatrackRank(d) === 2)
      if (matches.length === 1) return this.opening(matches[0])
    }
  }
  private open(device: LinkDevice) {
    const connection = this.connection
    return this.serial(async () => { if (connection === this.connection) await this.opening(device) })
  }
  private async openDevice(device: LinkDevice, connection: number) {
    if (!device.opened) await device.open()
    this.live(connection)
    if (!device.configuration) await device.selectConfiguration(1)
  }
  private async opening(device: LinkDevice) {
    const connection = this.connection, resuming = !!this.state.reconnecting, module = this.state.module
    // Disconnect already cleared the old handle. Reserve the new one before the first await so
    // enumeration, a connect event and a picker can never claim it concurrently.
    if (!resuming) await this.release(true)
    if (connection !== this.connection) return
    // A retry while another page holds the unit stays 'busy' until it connects, or the card flickers every 3 s.
    if (this.state.status !== 'busy' && !resuming) this.setFor(connection, { status: 'connecting' })
    let resumed = false
    this.device = device
    if (resuming && this.state.offerPairing) this.set({ ...this.state, offerPairing: false })
    try {
      await this.openDevice(device, connection)
      this.live(connection)
      const index = findVendorInterface(device.configuration)
      if (index === undefined) {
        await device.close().catch(() => {})
        this.recordReconnectFailure('unreadable', connection)
        return this.setFor(connection, { status: 'stock' })
      }
      this.index = index; this.transport = new UsbVendorTransport(device, index)
      if (!await this.claim(resuming)) return
      try {
        const identity = await this.transport.identify()
        this.live(connection)
        const capabilities = await this.transport.capabilities()
        this.live(connection)
        if (capabilities) identity.capabilities = capabilities
        const slots = await this.transport.slots().catch(() => undefined)
        this.live(connection)
        this.slotsRead = slots
        // HELLO is read-only; a base that cannot answer it still counts as ready.
        const session = identity.canSubmit ? await this.connectSession(this.transport, identity.base).catch(() => undefined) : undefined
        this.live(connection)
        // The lock spans the whole sync. Resume only this page's exact transfer after USB Audio reconnects.
        // An abandoned transfer would otherwise stay open because background reads reset the loader's timer.
        const candidate = this.reconnectCandidate
        if (resuming && candidate?.active && session && session.status.active === candidate.active &&
            identity.base === candidate.base && session.status.session === candidate.session &&
            session.status.currentTransaction === candidate.currentTransaction &&
            session.status.generation === candidate.generation && ['pending', 'trial'].includes(session.status.phase)) {
          session.adopt()
          if (session.status.phase === 'pending') await session.startTrial()
          this.live(connection)
          clearTimeout(this.reconnectTimer); this.expectReconnect = false
          this.abort = new AbortController()
          this.session = session; resumed = true
        }
        let notice: LinkState['notice']
        if (resuming && !resumed) {
          this.recordReconnectFailure(!session ? 'unreadable' : session.status.phase === 'normal' ? 'closed' : 'mismatch', connection)
          clearTimeout(this.reconnectTimer); this.expectReconnect = false
          notice = { tone: 'error', text: `The Octatrack reconnected, but ${module ?? 'the sync'} was no longer open there, so nothing changed. Sync again and select your Octatrack if prompted.` }
        }
        if (!resumed && session && session.status.phase !== 'normal') {
          // A native client can own a trial across USB Audio's interface change. A browser tab lock only
          // covers this origin. Release the interface and give an abandoned trial its full idle timeout.
          const external = resuming || await this.transport.hasUsbFunctionChanges()
          this.live(connection)
          if (external) {
            this.set({ status: 'busy', identity })
            setTimeout(() => {
              if (connection === this.connection && this.state.status === 'busy') void this.open(device)
            }, 15000)
            return
          }
          const staged = session.status.phase !== 'ready', undone = await this.cleanUp(session).catch(() => false)
          this.live(connection)
          notice = !undone ? { tone: 'error', text: UNPLUG } : staged ? { tone: 'error', text: 'The last sync was interrupted. The Octatrack restored the previous set.' } : undefined
        }
        if (!notice && slots?.fellBack) notice = { tone: 'error', text: FELL_BACK }
        if (resumed) this.set({ status: 'finishing', identity, active: session!.status.active, module })
        else this.set({ status: 'ready', identity, active: session?.status.active, notice })
        this.diagnostic('connected')
      }
      catch {
        this.recordReconnectFailure('unreadable', connection)
        this.setFor(connection, { status: 'ready', identity: undefined }) // a Modwerk base this page does not speak
      }
      finally { if (!resumed && connection === this.connection) await this.release() } // a resumed transfer still needs the interface
      if (resumed) this.startKeepalive()
    } catch (error) {
      if (connection !== this.connection) { if (device.opened) await device.close().catch(() => {}); return }
      console.error(error)
      this.recordReconnectFailure('unreadable', connection)
      this.device = undefined
      // Refused by the browser or the system: that reason, standing in for the open failure the state shows next.
      if (['SecurityError', 'NotAllowedError'].includes(errorName(error))) this.diagnostic('link_failed', { failure: 'permission-denied' })
      this.set({ status: 'idle', notice: { tone: 'error', text: openFailure() } })
    }
  }
  /** Claimed only while talking, so other tabs and `npm run device` can use the unit in between. */
  private async claim(resuming = false): Promise<boolean> {
    const connection = this.connection, device = this.device, index = this.index
    if (!device || index === undefined) return false
    try {
      await device.claimInterface(index)
      if (connection !== this.connection || resuming && !this.state.reconnecting) { await device.releaseInterface(index).catch(() => {}); return false }
      return true
    } catch {
      // The trial still holds the tab lock. Retry under it until the existing reconnect deadline.
      if (resuming) {
        if (connection !== this.connection || this.device !== device || !this.state.reconnecting) return false
        this.diagnostic('link_failed', { failure: 'claim-failed' })
        await wait(BUSY_RETRY_MS)
        if (connection !== this.connection || this.device !== device || !this.state.reconnecting) return false
        return this.claim(true)
      }
      this.setFor(connection, { status: 'busy', identity: this.state.identity })
      setTimeout(() => { if (connection === this.connection && this.state.status === 'busy') void this.retry() }, BUSY_RETRY_MS)
      return false
    }
  }
  private async release(close = false) {
    const device = this.device, index = this.index
    if (device?.opened && index !== undefined) await device.releaseInterface(index).catch(() => {})
    if (close) { this.device = this.index = this.transport = this.session = undefined; if (device?.opened) await device.close().catch(() => {}) }
  }

  /** DIAG is optional. Close an unanswered control transfer before sending any further USB commands. */
  private async syncUsbCounters(signal?: AbortSignal, sequence?: number): Promise<Ep0Diagnostics | undefined> {
    const { device, transport, connection } = this
    if (!device || !transport || signal?.aborted) return undefined
    let abandon!: () => void
    const unanswered = new Promise<null>(resolve => { abandon = () => resolve(null) })
    const timer = setTimeout(abandon, EP0_DIAGNOSTIC_MS)
    signal?.addEventListener('abort', abandon, { once: true })
    const counters = await Promise.race([transport.ep0Diagnostics(sequence).catch(() => undefined), unanswered]).finally(() => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abandon)
    })
    if (counters !== null) return counters

    // WebUSB close cancels EP0 and releases the claim. A new transport starts
    // with the device's last sequence when Sync or recovery checks the session.
    if (connection === this.connection) this.index = this.transport = undefined
    await device.close()
    this.live(connection)
    await this.openDevice(device, connection)
    this.live(connection)
    const index = findVendorInterface(device.configuration)
    if (index === undefined) throw new DOMException('The Modwerk USB interface is unavailable.', 'NotFoundError')
    await device.claimInterface(index)
    this.live(connection)
    this.index = index
    this.transport = new UsbVendorTransport(device, index)
    return undefined
  }

  /** One tab owns the entire operation, including USB Audio reconnect and card verification. */
  installModules(module: string, changes: readonly SetChange[]) {
    return this.transfer(module, changes, 'install')
  }
  /** Hardware qualification only. Exercise the loader and restore the baseline in the same call. */
  verify(module: string, changes: readonly SetChange[], probe?: () => Promise<void>) {
    return this.transfer(module, changes, 'verify', probe)
  }
  private transfer(module: string, changes: readonly SetChange[], operation: 'install' | 'verify', probe?: () => Promise<void>) {
    const planned = this.state.active, connection = this.connection
    return this.serial(async () => {
      if (connection !== this.connection) return
      await this.load(module, changes, planned)
      if (this.state.status !== 'finishing') return
      if (this.audioChange && !await this.reconnected()) return
      if (probe) {
        const current = this.connection
        try { await probe() }
        finally { if (current === this.connection) await this.finish('verify') }
      } else await this.finish(operation)
    })
  }
  private async load(module: string, changes: readonly SetChange[], planned?: string | null) {
    const base = this.state.identity?.base, connection = this.connection
    if (!changes.length || this.state.status !== 'ready' || !this.state.identity?.canSubmit || !base || !await this.claim()) return
    // Before anything is sent: a module this sync changes that a track, Part or open page still uses, as the base's own
    // refusal check sees it (IN USE, base 0.8.5 on). Nothing found, or no answer, and the sync goes ahead as before.
    let inUse = await this.inUseOn(this.transport!, changes).catch(() => undefined)
    if (connection !== this.connection) return
    if (!inUse?.length && busyAfterRunningEffect(base)) {
      const running = await this.runningEffects(this.transport!, changes).catch(() => [])
      if (connection !== this.connection) return
      if (running.length === 1) changes = runningLast(changes, running[0].answer.module)
      else inUse = running.slice(1) // the first can stay
    }
    if (inUse?.length) {
      await this.release()
      if (connection === this.connection) this.ready({ tone: 'error', text: inUseBeforeSyncText(inUse) })
      return
    }
    const abort = this.abort = new AbortController(), total = changes.reduce((sum, change) => sum + change.data.length, 0)
    this.rows = changes.length
    this.changes = changes
    this.replaced = changes.filter(change => change.replaces).flatMap(({ module, heldAs, removes, holds, keeps }) => holds || keeps ?
      [...(holds ?? []).map(module => ({ module, heldAs, removes: true })), ...(keeps ?? []).map(module => ({ module, heldAs, removes: false }))] : [{ module, heldAs, removes }])
    this.audioChange = this.expectReconnect = changes.some(change => change.reconnects)
    // A different Octatrack can remain on the bus when this one drops off. In that case
    // only use a fresh connect event or an explicit selection, never the remaining unit.
    this.singleUnit = false
    if (this.audioChange && this.device) {
      const device = this.device
      void this.usb!.getDevices().then(paired => {
        if (connection === this.connection && this.abort === abort)
          this.singleUnit = paired.includes(device) && paired.every(d => d === device || !octatrackRank(d))
      }).catch(() => {})
    }
    this.set({ status: 'sending', identity: this.state.identity, active: this.state.active, module, progress: 0 })
    this.diagnostic('sync_started', {packages: changes.map(change => ({sha256:sha(change.data),bytes:change.data.length}))})
    let usb: Ep0Diagnostics | undefined, session: LinkSession | undefined
    this.step = 'session'
    this.frames = undefined
    // A restart in smaller pieces runs on a fresh session; the counters then cover its attempt alone.
    const restarted = async (fresh: LinkSession) => {
      session = this.session = fresh
      if (this.diagnosticListeners.size) usb = await this.syncUsbCounters(abort.signal).catch(() => undefined)
    }
    try {
      const wholeSet = !!(this.state.identity?.capabilities?.features && this.state.identity.capabilities.features & RuntimeFeature.moduleSets)
      if (changes.length > 1 && !wholeSet) throw new WholeSetBaseRequired()
      if (this.diagnosticListeners.size) usb = await this.syncUsbCounters(abort.signal)
      this.live(connection); abort.signal.throwIfAborted()
      session = this.session = await this.connectSession(this.transport!, base)
      this.live(connection); abort.signal.throwIfAborted()
      // Another tab loaded while this one waited for the unit: these changes were planned for what was on it before.
      if (planned && session.status.active && session.status.active !== planned) throw new StaleLoadError()
      if (wholeSet) {
        this.step = 'baseline'
        const baseline = await this.transport!.setIdentity(abort.signal)
        this.live(connection)
        this.step = 'encode'
        const costs = (this.state.identity?.capabilities?.features ?? 0) & RuntimeFeature.frameCosts ? frameCostTable() : undefined
        const data = encodeModuleSet(base, baseline, changes.map(change => change.data), costs)
        await this.install(session, data, abort.signal, received => this.set({ ...this.state, progress: received / data.length }), changes.length, restarted)
      } else {
        await this.install(session, changes[0].data, abort.signal, received => this.set({ ...this.state, progress: received / total }), 1, restarted)
      }
      this.step = 'trial'
      await session!.startTrial()
      this.live(connection)
      this.step = undefined
      if (this.audioChange) this.startKeepalive()
      this.set({ status: 'finishing', identity: this.state.identity, active: session!.status.active, module })
    } catch (error) {
      if (connection === this.connection) await this.failed(error, session, usb)
      this.step = undefined
    }
  }
  /** Stage and publish one package. shortcut: module files do not name their base yet (as in scripts/device.mjs), so
   * the connected base's loader validates the file; bind the package to its base once module files carry one.
   * `restarted`: the fresh session a restart in smaller pieces (STAGE_CHUNKS) continues on. */
  private async install(session: LinkSession, data: Uint8Array, signal?: AbortSignal, progress?: (received: number) => void, rows = 1,
    restarted?: (fresh: LinkSession) => Promise<void>) {
    const connection = this.connection
    this.step = 'stage'
    if (data.length > session.status.capacity) throw new UploadDeviceError({ ...session.status, result: 'limit' })
    for (let chunk = this.stageChunk, restarts = 0; ; ) {
      if (chunk !== UPLOAD_CHUNK || restarts) this.frames = { chunk, restarts }
      const smaller = STAGE_CHUNKS.find(size => size < chunk)
      try {
        // A publication the loader refused as busy (a resident controller quiescing before it can leave) drops the staged
        // package: stage it again. One refused as playing keeps it: publish it again.
        await this.whenStopped(async () => {
          this.step = 'stage'
          if (!['verified', 'publishing'].includes(session.status.phase)) {
            const transport = this.transport
            if (transport && restarted && smaller) transport.chunkTries = CHUNK_TRIES
            try { await session.stage({ base: session.status.base, data, sha256: sha(data) }, { signal, progress, chunk }) }
            finally { if (transport) transport.chunkTries = undefined }
            if (chunk !== this.stageChunk) this.rememberChunk(chunk)
          }
          signal?.throwIfAborted() // cancelled, unplugged or left while the last chunk's reply was on its way
          this.step = 'activate'
          await session.activate(setBudget(rows))
        })
        break
      } catch (error) {
        // A stalled CHUNK: undo the half-staged transaction on a fresh session (staging never touched the running set)
        // and send the set again from the start in smaller pieces. Anything else, or the smallest size, fails as before.
        if (this.step !== 'stage' || !stalledChunk(error) || smaller === undefined || !restarted || !this.transport ||
          connection !== this.connection || signal?.aborted) throw error
        const fresh = await this.connectSession(this.transport, session.status.base).catch(() => undefined)
        if (!fresh || connection !== this.connection) throw error
        // Not back to normal: the failure path below reads the counters and undoes it on another session, as before.
        if (!await this.cleanUp(fresh).catch(() => false) || connection !== this.connection) throw error
        await restarted(session = fresh)
        chunk = smaller; restarts++
      }
    }
    this.live(connection); signal?.throwIfAborted()
  }
  /** The piece size this browser stages in: the full frame until a smaller one got a set through. */
  private stageChunk = rememberedChunk()
  /** The last load's piece size and restarts, when not the full frame alone (the `frames` diagnostic). */
  private frames?: { chunk: number; restarts: number }
  private rememberChunk(chunk: number) {
    this.stageChunk = chunk
    try { globalThis.localStorage?.setItem(STAGE_CHUNK_KEY, String(chunk)) } catch { /* storage off: kept for this page */ }
  }
  cancel() { this.abort?.abort() }
  /** The base's self-test (test(), never an install): null when it passed, else why not; progress while it runs. */
  selftest(onRecord?: (record: SelftestRecord) => void): Promise<string | null> {
    if (!this.transport) return Promise.resolve('the Octatrack isn’t connected')
    return runSelftest(this.transport, { signal: this.abort?.signal, startMs: this.stopWaitMs, progress: (done, total) => this.set({ ...this.state, progress: total ? done / total : 0 }), record: record => { onRecord?.(record); this.diagnostic('selftest', {reading:diagnosticReading(record)}) } })
  }
  /** The base's self-test on its own, from Status (PROJ > MODWERK > SELF TEST over USB): it starts only with the
   * transport stopped and nothing loading. Null when it ran (its record, which Status reads, says how it went), else
   * why it couldn’t run; progress while it runs. */
  test(): Promise<string | null> {
    return this.serial(async () => {
      const { identity, active } = this.state, connection = this.connection
      if (this.state.status !== 'ready' || !identity?.canSubmit) return 'the Octatrack isn’t ready'
      if (!await this.claim()) return 'another app is using the Octatrack'
      this.abort = new AbortController()
      this.set({ status: 'testing', identity, active, progress: 0 })
      let ran = false
      try { const why = await this.selftest(record => { ran = record.state === 2 || record.state === 3 }); return ran ? null : why } catch { return 'the Octatrack stopped answering it' }
      finally { await this.release(); if (connection === this.connection) this.set({ status: 'ready', identity, active }) }
    })
  }
  /** Only the Status view requests the live card flags. Keep the consented diagnostic reading unchanged. */
  health(signal?: AbortSignal, allowed: () => boolean = () => true, withCard = false): Promise<UnitHealth | undefined> {
    return this.read('diagnostic status', async transport => {
      const record = await transport.selftest(false, signal)
      if (!record) return undefined
      const reading: UnitHealth = diagnosticReading(record)
      if (withCard && allowed()) {
        const flags = await transport.cardWrite(signal).catch(() => undefined)
        if (flags?.saving || record.saved === 7) reading.card = cardWriteVerdict(record, flags, record.saved)
      }
      return reading
    }, signal, allowed)
  }
  /** The existing meter windows, without running a self-test or starting DSP work. */
  liveLoad(signal?: AbortSignal, allowed: () => boolean = () => true) { return this.read('load', transport => transport.load(signal), signal, allowed) }
  screen(signal: AbortSignal) {
    if (!((this.state.identity?.capabilities?.features ?? 0) & RuntimeFeature.screen))
      return Promise.reject(new Error('Screen preview needs a newer Modwerk base.'))
    return this.read('screen', transport => transport.screen(signal), signal)
  }
  /** The unit's own diagnostics log (diag.c); background diagnostics call this only after explicit consent. */
  deviceLog(signal?: AbortSignal, allowed: () => boolean = () => true) { return this.read('diagnostics log', transport => transport.deviceLog(signal), signal, allowed) }
  /** The frame guard's renders dropped since the start and their tracks, in one transfer. */
  sheds(signal?: AbortSignal, allowed: () => boolean = () => true) { return this.read('dropped sound count', transport => transport.sheds(signal), signal, allowed) }
  /** Private recovery export: holds one link lock for both fixed saved files, with no card writes. */
  savedBackup(signal?: AbortSignal) { return this.read('saved module files', transport => transport.savedBackup(signal), signal) }
  /** The modules the unit's project names that are not installed, while it is idle ([] from a base without MISSING);
   * undefined when it couldn't ask this round, so a poll keeps what it had. */
  async missing(): Promise<MissingModule[] | undefined> { return this.read('missing modules', transport => transport.missing()).then(list => list ?? [], () => undefined) }
  /** Where the unit would refuse these changes because a module they change or remove is in use (IN USE, capability
   * feature bit 14, base 0.8.5 on), while it is idle: a finding per module in use, [] when none is, undefined when the
   * base can't say (no capability, BUSY, a failed read). */
  whereInUse(changes: readonly SetChange[], signal?: AbortSignal): Promise<InUseFinding[] | undefined> {
    return this.read('modules in use', transport => this.inUseOn(transport, changes, signal), signal).catch(() => undefined)
  }
  /** The effects these changes update while a track runs them, the one on the most slots first. The base says so only when
   * asked about their removal, whose other reasons (a page, a Part) keep no update out. */
  private async runningEffects(transport: UsbVendorTransport, changes: readonly SetChange[]): Promise<InUseFinding[]> {
    const slots = ({ answer }: InUseFinding) => answer.slots.toString(2).replaceAll('0', '').length
    const found = await this.inUseOn(transport, changes.filter(change => changesEffect(change) && !change.removes), undefined, InUseHow.removed)
    return (found ?? []).filter(slots).map(finding => ({ ...finding, how: InUseHow.replaced })).sort((a, b) => slots(b) - slots(a))
  }
  private async inUseOn(transport: UsbVendorTransport, changes: readonly SetChange[], signal?: AbortSignal, ask?: number): Promise<InUseFinding[] | undefined> {
    if (!((this.state.identity?.capabilities?.features ?? 0) & RuntimeFeature.inUse)) return undefined
    // Only a change that removes or replaces a module on the unit can meet one in use; a new module is in use nowhere.
    const targets = changes.flatMap(change => {
      const target = change.replaces ? packageTarget(change.data) : undefined
      return target ? [{ name: change.module, module: target.module, how: ask ?? target.how }] : []
    })
    if (!targets.length) return []
    const installed = await transport.inventory(signal)
    if (!installed) return undefined
    const findings: InUseFinding[] = []
    for (const target of targets) {
      const entry = installed.findIndex(item => item.module === target.module)
      if (entry < 0) continue // not running (switched off, or gone): nothing on the unit holds it
      const answer = await transport.inUse(entry, target.how, signal)
      // Busy, unanswered or another module at that entry (the inventory moved): not known, so the unit decides as before.
      if (typeof answer !== 'object' || answer.module !== target.module) continue
      if (answer.refusal === IN_USE_REFUSAL || answer.refusal === UI_OPEN_REFUSAL) findings.push({ name: target.name, how: target.how, answer })
    }
    return findings
  }
  /** The modules installed on the unit, while it is idle; undefined from a base before INVENTORY (it stalls the request).
   * Rejects with LinkBusyError when it couldn't ask just now. */
  settingPresets() { return this.read('setting presets', transport => transport.settingPresets()) }
  inventory(): Promise<MissingModule[] | undefined> { return this.read('modules', transport => transport.inventory()) }
  /** The modules switched off on the unit (PROJ > MODWERK > MODULES): installed and saved, not running. Undefined from
   * a base before that page. Rejects with LinkBusyError when it couldn't ask just now. */
  off(): Promise<OffModule[] | undefined> { return this.read('switched-off modules', transport => transport.off()) }
  /** What this start's restore did with each saved module (request 43): loaded, or left out and why. Undefined from a
   * base before it, which says only SOME MODULES FAILED. Rejects with LinkBusyError when it couldn't ask just now. */
  restoreOutcomes(signal?: AbortSignal, allowed: () => boolean = () => true): Promise<RestoreReport | undefined> {
    return this.read('restored modules', transport => transport.restore(signal), signal, allowed)
  }
  /** The identity of the modules that run now (request 38), which changes when one is switched on the unit itself;
   * undefined from a base without whole sets, or when it couldn't ask this round. */
  async liveSet(): Promise<string | undefined> {
    if (!((this.state.identity?.capabilities?.features ?? 0) & RuntimeFeature.moduleSets)) return undefined
    return this.read('module set', transport => transport.setIdentity()).catch(() => undefined)
  }
  /** A read-only request while the unit is idle: WebUSB sends an interface's requests only while it is claimed. It
   * skips the round (LinkBusyError) rather than wait long when another tab or a load holds the unit. */
  private read<T>(what: string, request: (transport: UsbVendorTransport) => Promise<T>, signal?: AbortSignal, allowed: () => boolean = () => true): Promise<T | undefined> {
    const busy = (why: string, cause?: unknown) => {
      const error = new LinkBusyError(`Couldn’t read the Octatrack’s ${what} just now: ${why}.`, { cause })
      if (cause) console.warn(error.message, cause); else console.debug(error.message)
      return error
    }
    const permitted = () => { signal?.throwIfAborted(); if (!allowed()) throw new DOMException('The diagnostic read was cancelled.', 'AbortError') }
    return this.locks.request(LOCK, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(READ_WAIT_MS)]) : AbortSignal.timeout(READ_WAIT_MS) }, async () => {
      permitted()
      if (!this.transport || this.state.status !== 'ready') throw busy('it isn’t idle (' + this.state.status + ')')
      const connection = this.connection
      if (!await this.claim()) throw busy('another app holds it', 'claim failed')
      try { permitted(); const result = await request(this.transport); this.live(connection); return result } catch (error) { throw busy('the transfer failed', error) } finally { await this.release() }
    }).catch(error => { throw error instanceof LinkBusyError ? error : busy('another tab of the site or a load is using it') })
  }
  /** A USB Audio change can take ten seconds to disconnect. Never save during that switch. */
  private reconnected(): Promise<boolean> {
    return new Promise(resolve => {
      let began = false
      const done = (value: boolean) => { stop(); clearTimeout(timer); resolve(value) }
      const check = () => {
        const { status, reconnecting } = this.state
        if (reconnecting) { began = true; clearTimeout(timer); return }
        if (status !== 'finishing') done(false)
        else if (began) done(true)
      }
      const stop = this.subscribe(check)
      const timer = setTimeout(() => { if (!began) done(this.state.status === 'finishing') }, 15000)
      if (!this.expectReconnect && !this.state.reconnecting) done(this.state.status === 'finishing')
      else check()
    })
  }

  /** The connected base writes its own container to NOR over USB (flash.c; capability feature bit 8). */
  canUpdateBase() { return ((this.state.identity?.capabilities?.features ?? 0) & RuntimeFeature.baseUpdate) !== 0 }
  /**
   * Update the base over USB, the card being for the first install only. `bin` is the kit's card file (buildBase)
   * and `expected` its identity. First the trial: the new base is staged and RAM-booted, and the unit must come back
   * on it (a power cycle returns to the flashed base when it does not). Then the write: that base, running, is given
   * its own container; it refuses any other base's, writes NOR with stock's OS UPGRADE routines, verifies it and
   * restarts on NOR once accepted. Only a power cut during the write itself needs the card or MIDI recovery.
   * Every base since the beta RAM-boots, so the trial starts from any of them; only the base that writes needs
   * the capability, and it is the new one.
   * A base takes only an image its own stage holds: a larger one is refused as BaseTooBigError before anything is
   * sent, and the caller installs the step base first (base-step.ts). `afterStep` is that second update: the unit
   * still runs the step base from RAM, so its first arming only restarts it on the same base from flash.
   */
  async updateBase(bin: Uint8Array, expected: string, report: BaseUpdateReport = () => {}, signal?: AbortSignal, afterStep = false) {
    try {
      await this.writeBase(bin, expected, afterStep, (step, fraction, slow) => {
        const shown = step === 'done' ? undefined : step
        if (shown !== this.baseStep) { this.baseStep = shown; this.set(this.state) }
        report(step, fraction, slow)
      }, signal)
    } finally { if (this.baseStep) { this.baseStep = undefined; this.set(this.state) } }
  }
  private async writeBase(bin: Uint8Array, expected: string, afterStep: boolean, report: BaseUpdateReport, signal?: AbortSignal) {
    const file = formats.parse(bin, OCTATRACK) as ElekFile, container = file.container, image = file.section(3)
    if (this.state.status !== 'ready' || !this.state.identity?.canSubmit) throw new Error('Connect the Octatrack first.')
    // The new base starts from RAM first (the trial, the update's one restart: owner, 25 October 2026) and writes itself
    // while it runs on, on two slots into the spare one; a unit with one copy is converted to the two slots. Never the
    // running base writing the new one: that write quiesces stock, and the DSP stall that followed hung units at the
    // restart (30 October 2026).
    const late = this.slotsRead?.layout === 'two' ? UNCONFIRMED_TWO : UNCONFIRMED
    let current = this.state.identity.base
    const armedFrom: string[] = []
    let cycled = false // asked for a power cycle, and the unit came back on the base it was armed from: armed once more
    // Only the flashed base's gate reads the mailbox: armed from a RAM-booted base, the unit comes back on the flashed one, which arms it properly.
    while (current !== expected) {
      if (armedFrom.filter(base => base === current).length > (afterStep && current === armedFrom[0] ? 1 : 0) + (cycled ? 1 : 0)) throw new Error(`The Octatrack came back on base ${describeBase(current, expected)}, not the new one. A power cycle returns to the flashed base.`)
      armedFrom.push(current)
      report('staging', 0)
      const connection = this.connection
      await this.sendBase(current, image, 60000, fraction => report('staging', fraction), signal, session => session.activate().then(() => {}))
      report('starting')
      let slow = false
      current = await this.returned(connection, signal, undefined, NOT_BACK, () => { slow = true; report('starting', undefined, true) })
      if (slow && current !== expected) cycled = true
    }
    report('started')
    if (!this.canUpdateBase()) throw new Error('The new base can’t write itself over USB, so install it from the card. A power cycle returns the Octatrack to its current base.')
    // Once a write may have started, an error is no verdict: a power-off then can leave NOR without a base. The
    // write runs on the unit whatever USB does and a repeat is harmless (flash.c compares NOR first), so the unit is
    // reopened, which rolls back what the lost session left (a verified write then restarts it on NOR), and written again.
    let wrote = false, saved = false // an activation was sent that may have written NOR; the unit confirmed it saved
    for (let attempt = 1; ; attempt++) {
      report('writing', 0)
      const connection = this.connection, writer = this.state.identity?.base ?? expected
      try {
        await this.sendBase(writer, container, 180000, fraction => report('writing', fraction), signal, async session => {
          const earlier = wrote
          wrote = true
          report('saving') // the container is on the unit: from here it writes, with no figure to report until it answers
          await session.activate().catch(async error => {
            const why = await this.writeRefused(error)
            if (why instanceof NothingWritten) wrote = earlier
            // A refusal leaves upload mode; a write that failed its verify stays for another try (flash.c).
            if (error instanceof UploadDeviceError && error.status.result === 'backend') await session.cancel().catch(() => {})
            throw why
          })
          await session.accept()
        })
        saved = true
        // A base that answers SLOTS saved itself while it runs on: the trial was the update's one restart.
        if (this.slotsRead !== undefined) {
          const slots = await this.read('base slots', transport => transport.slots()).catch(() => undefined)
          if (slots !== undefined) { this.slotsRead = slots; this.set(this.state) }
          return report('done')
        }
        report('restarting')
        const back = await this.returned(connection, signal, 90000, NOT_BACK_SAVED, () => report('restarting', undefined, true))
        if (back !== expected) throw new Error(`After the write the Octatrack came back on base ${describeBase(back, expected)}, not the new one.`)
        return report('done')
      } catch (error) {
        // Saved and checked, then not back from the restart (a base before the two slots restarts on NOR): nothing is
        // left to write. A reply lost before the write began wrote nothing: the trial base holds or refuses frames
        // for its first seconds (ep0.c settled), so it is sent again, as after a lost write.
        if (saved || signal?.aborted || !wrote && !(error instanceof UploadUnconfirmedError)) throw error
        console.warn('Base write not confirmed, attempt ' + attempt, error)
        if (attempt >= BASE_WRITE_ATTEMPTS) throw wrote ? new Error(late, { cause: error }) : error
        report(wrote ? 'reconnecting' : 'started')
        const back = await this.steady(connection, late, signal)
        // After the trial, back on another base means the unit booted NOR, which still holds that base whole: the
        // write never landed.
        if (back !== expected) throw new Error(`The Octatrack restarted on its current base (${describeBase(back, expected)}) before the new one was saved, so nothing changed. Try again.`, { cause: error })
      }
    }
  }
  /** A write the running base refused (flash.c, "backend") or could not verify ("needs-recovery"), in words: the
   * self-test record names its reason as 100 + flash.h's flash_refusal. Refusals wrote nothing; a failed verify is
   * written again (writeBase). */
  private async writeRefused(error: unknown) {
    if (!(error instanceof UploadDeviceError) || !['backend', 'needs-recovery'].includes(error.status.result)) return error
    const refusal = (await this.transport?.selftest(false).catch(() => undefined))?.refusal ?? 0
    // 101-106 the container is not this base; 108 flash holds neither one base nor the two slots (flash.h)
    if (refusal > 100 && refusal < 107 || refusal === 108) return new NothingWritten(`The new base refused to write itself (reason ${refusal}), so nothing was written. A power cycle returns the Octatrack to its current base and modules.`, { cause: error })
    return error
  }
  /** The unit reopened after a write step ended without a verdict, once it has stayed connected for a moment: its
   * connect undoes the lost session (cleanUp), which restarts it half a second on when its write had verified. */
  private async steady(connection: number, late: string, signal?: AbortSignal) {
    const device = this.device
    if (connection === this.connection && device) { this.connection++; this.set({ status: 'connecting' }); void this.open(device) }
    for (let since = connection; ; ) {
      const base = await this.returned(since, signal, RECONNECT_MS, late)
      since = this.connection
      await wait(STEADY_MS)
      signal?.throwIfAborted()
      if (since === this.connection && this.state.status === 'ready') return base
    }
  }
  /** One upload to the idle unit, then `then` on its session: a RAM boot's image, or the container the base writes. */
  private sendBase(base: string, data: Uint8Array, timeoutMs: number, progress: (fraction: number) => void, signal: AbortSignal | undefined, then: (session: LinkSession) => Promise<void>) {
    const connection = this.connection
    return this.serial(async () => {
      this.live(connection)
      if (!this.transport || this.state.status !== 'ready') throw new Error('The Octatrack isn’t idle (' + this.state.status + ').')
      if (!await this.claim()) throw new Error(LINK_BUSY)
      try {
        const session = await this.connectSession(this.transport, base, { timeoutMs })
        this.live(connection)
        if (data.length > session.status.capacity) throw new BaseTooBigError(data.length, session.status.capacity)
        await this.whenStopped(() => session.stage({ base, data, sha256: sha(data) }, { signal, progress: (done, total) => progress(done / total), chunk: this.stageChunk }))
        await then(session)
        // A publication makes what it sent the unit's active digest (upload.c mu_publish), a base's container as well.
        // A base that saves itself runs on without the restart whose HELLO would read it again, so take it from this
        // session: else the first sync after the update, planned against the old digest, is refused as another tab's.
        if (connection === this.connection && session.status.activeKnown && session.status.active !== this.state.active) this.set({ ...this.state, active: session.status.active })
      } finally { await this.release() }
    })
  }
  /** The unit going away (the connection counter moves on) and coming back after a restart: the base it reports then.
   * `slow` runs once it is not back after POWER_CYCLE_MS; the wait goes on. */
  private returned(connection: number, signal?: AbortSignal, timeoutMs = 90000, late = `The Octatrack did not come back within ${timeoutMs / 1000} s. A power cycle boots its flashed base.`, slow?: () => void) {
    return new Promise<string>((resolve, reject) => {
      let over = false
      const done = (settle: () => void) => { over = true; stop(); clearTimeout(timer); clearTimeout(hint); signal?.removeEventListener('abort', aborted); settle() }
      const aborted = () => done(() => reject(new DOMException('The base update was cancelled.', 'AbortError')))
      const timer = setTimeout(() => done(() => reject(new Error(late))), timeoutMs)
      const hint = slow ? setTimeout(() => { if (!over) slow() }, POWER_CYCLE_MS) : undefined
      const check = () => {
        const { status, identity } = this.state
        if (this.connection === connection) return
        if (status === 'ready') done(() => identity ? resolve(identity.base) : reject(new Error('The Octatrack came back on a base this page can’t talk to.')))
        else if (status === 'stock') done(() => reject(new Error('The Octatrack came back on the stock OS.')))
      }
      const stop = this.subscribe(check)
      signal?.addEventListener('abort', aborted)
      check()
    })
  }

  private async finish(operation: 'install' | 'verify') {
    const session = this.session, module = this.state.module, connection = this.connection
    if (this.state.status !== 'finishing' || !session || this.state.reconnecting) return
    this.audioChange = false
    this.stopKeepalive()
    try {
      await this.whenStopped(() => session.holdTrial())
      this.live(connection)
      const transport = this.transport!
      const checkOnly = operation === 'verify'
      const before = checkOnly ? undefined : (await transport.selftest(false).catch(() => undefined))?.saved
      this.live(connection)
      if (checkOnly) await this.whenStopped(() => session.rollback(), Math.max(this.stopWaitMs, setBudget(this.rows)))
      else await session.accept()
      this.live(connection)
      const saved = checkOnly || await waitUntilSaved(transport, { before, signal: this.abort?.signal }).catch(() => 'unknown' as const)
      this.live(connection)
      await session.leaveUploadMode()
      this.live(connection)
      await this.release()
      this.live(connection)
      this.stageDrops = 0
      this.ready(checkOnly ? { tone: 'success', text: 'Loader check completed. The previous set is running.' }
        : saved === true ? { tone: 'success', text: `Synced. ${module} stays on your Octatrack, also after a restart.` }
        : saved === 'too-big' ? { tone: 'error', text: `${module} is too large to save to the card. Sync a smaller set before switching off.` }
        : saved === false ? { tone: 'error', text: `The Octatrack couldn’t save ${module} to the card yet. It keeps trying while stopped. Leave it on and check Status. If the card is full, make room and sync again.` }
        : { tone: 'error', text: `${module} is running, but the card save is ${saved === 'pending' ? 'still pending' : 'unconfirmed'}. Press STOP and leave the Octatrack on until Status shows “Saved and checked”.` },
        session.status.active)
      if (checkOnly) this.diagnostic('undone')
      else if (saved === true) this.diagnostic('kept', this.frames ? { frames: this.frames } : {})
      else this.diagnostic('sync_failed', { error: 'save' })
    } catch (error) {
      if (connection === this.connection) await this.failed(error, session)
    }
  }

  /** Undo what this session left behind. When a reply went missing (the session no longer trusts its
   * connection), a fresh session reads where the base stands and undoes it from there; only when that fails
   * too does the user get the unplug advice. */
  private async failed(error: unknown, session?: LinkSession, usb?: Ep0Diagnostics) {
    const connection = this.connection
    if (!(error instanceof UploadDeviceError) && !(error instanceof DOMException) && !(error instanceof StaleLoadError) && !(error instanceof WholeSetBaseRequired)) console.error(error)
    this.stopKeepalive()
    this.audioChange = false
    // Read before the recovery below sends anything, so the counters cover the failed sync alone.
    const failed = this.step === 'stage' && (error instanceof UploadUnconfirmedError || error instanceof UploadDeviceError) ? error.upload : undefined
    const sequence = usb?.supportsRemaining ? failed?.sequence : undefined
    const after = usb && error instanceof UploadUnconfirmedError ? await this.syncUsbCounters(this.abort?.signal, sequence).catch(() => undefined) : undefined
    // The six counters over the sync, then the last descriptor's status byte as it stands (#1596: a short stage or an error).
    const counts = after && usb ? [...after.counts.map((count, i) => (count - usb.counts[i]) >>> 0), after.token] : undefined
    const remaining = counts && counts[2] === 0 && counts[3] > 0 ? after?.remainingBytes : undefined
    // A publication left unconfirmed (December 2026: sets of 11-23 modules ran out of time at `activate` on four units, while
    // smaller sets went through) keeps the loader's last refusal, 0 for none, read before the rollback below changes it.
    const publishing = this.step === 'activate' && error instanceof UploadUnconfirmedError ?
      await this.transport?.selftest(false).catch(() => undefined) : undefined
    if (connection !== this.connection) return
    let clean = !session, settled = session?.connectionTrusted ? session : undefined, recovered = false
    if (session && !session.connectionTrusted && error instanceof UploadUnconfirmedError && this.transport && this.state.identity?.base) {
      try { settled = await this.connectSession(this.transport, this.state.identity.base); recovered = true } catch { settled = undefined }
    }
    if (settled) {
      try { clean = await this.cleanUp(settled) } catch { clean = false }
    }
    if (connection !== this.connection) return
    // After `unsafe` the record says what kept the change from beginning (base 0.8.2 on): a stopped unit was refused
    // until a power cycle with nothing in the log to say why (#2211).
    const refusedAs = error instanceof UploadDeviceError ? error.status.result : undefined
    const record = refusedAs && ['rejected', 'backend', 'unsafe'].includes(refusedAs) ?
      await this.transport?.selftest(false).catch(() => undefined) : undefined
    const told = refusedAs === 'unsafe' ? undefined : record ?? publishing, why = told?.refusal, busy = refusedAs === 'unsafe' ? record?.busy : undefined
    // The change a base after 0.8.10 refused; an older one never says which it was.
    const refused = told?.refusedPlace ? this.changes[told.refusedPlace - 1] : undefined
    const named = (text: string) => (refused ? `${refused.module} couldn’t be ${refused.removes ? 'removed' : refused.replaces ? 'updated' : 'added'}. ` : '') + text
    // Only a card save the base reports pending (MWVS) is one STOP lets finish.
    const flags = why === 5 ? await this.transport?.cardWrite().catch(() => undefined) : undefined
    const cardWrite = !flags ? 'unknown' : flags.failed ? 'failed' : flags.saving ? 'pending' : 'idle'
    if (connection !== this.connection) return
    const taken = why === RUNTIME_FULL ? takenNumberText(refused ? [refused] : this.changes, await this.transport?.inventory().catch(() => undefined),
      await this.transport?.missing().catch(() => undefined)) : undefined
    if (connection !== this.connection) return
    const label = error instanceof UploadDeviceError ? 'device' : error instanceof UploadUnconfirmedError ? 'transport' : error instanceof StaleLoadError ? 'stale' : error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'unknown'
    // An unclassified failure names its error type (never the message), so the diagnostics can tell a bug from a refusal;
    // a transport failure names what stopped it (the browser's USB error, a timeout, a dropped submission, else a reply
    // that did not confirm the step): in November 2026 four units failed every sync at `stage` and the record could not say why.
    // `kind` then said only VendorTransportError (the unit stalled the submission), so the base's EP0 counters over the sync
    // come too: they tell a submission refused at its SETUP from a data stage that stopped part way or a bus reset.
    const step = this.step
    const cause = error instanceof UploadUnconfirmedError ? error.cause : error
    const detail = cause instanceof VendorTransportError ? cause.cause ?? cause : cause
    this.diagnostic('sync_failed', {error: label, ...(step ? {step} : {}), ...(label === 'unknown' || label === 'transport' ? {kind: diagnosticErrorKind(detail)} : {}), ...(error instanceof UploadDeviceError && error.status.result !== 'progress' ? {result:error.status.result} : {}), ...(why !== undefined ? {refusal:why} : {}),
      ...(why === 5 && (refusedAs === 'rejected' || refusedAs === 'backend') ? {cardWrite} : {}),
      ...(busy !== undefined ? {busy} : {}), ...(counts ? {usb: counts} : {}),
      ...(failed && isStagingCommand(failed.command) ? {upload: { command: failed.command,
        ...(failed.chunkOffset !== undefined ? {chunkOffset: failed.chunkOffset} : {}), ...(remaining !== undefined ? {remainingBytes: remaining} : {}) }} : {}),
      ...(this.frames ? {frames: this.frames} : {})})
    this.session = undefined
    await this.release()
    const card = label === 'transport' && step === 'stage' ? ++this.stageDrops > 1 : (this.stageDrops = 0, false)
    // A reply saying "still publishing" right up to the deadline isn't a lost reply: the loader cannot switch a change of
    // the set in. Up to 0.8.10 that is always refusal 5 (#2990); a later base gives its real reason and the change (with 7
    // the slot instead). A timeout of the USB command itself carries error.upload instead.
    const stuck = step === 'activate' && (why === 5 || why === RUNTIME_IN_USE || !!refused) && error instanceof UploadUnconfirmedError &&
      !error.upload && error.lastConfirmed?.result === 'progress' && error.lastConfirmed.phase === 'publishing' &&
      cause instanceof DOMException && cause.name === 'TimeoutError'
    // Before CHUNK, changing the size of the set or its pieces cannot help. Only advise a replug after recovery.
    const early = failed?.command === 'enter' || failed?.command === 'begin'
    const saveUnconfirmed = error instanceof UploadUnconfirmedError &&
      (error.upload?.command === 'accept' || (error.upload?.command === 'leave' && error.lastConfirmed?.command === 'accept'))
    const refusedText = why === RUNTIME_IN_USE ? inUseText(told?.inUseSlot ?? 0, this.replaced) :
      taken ?? named(REJECTED[why ?? 0] ?? (stuck ? REFUSED.rejected! : explainLinkError(error)))
    const recoveredText = saveUnconfirmed
      ? 'USB stopped during the save. Check the installed modules and card status before syncing again.'
      : stuck ? why !== 5 ? refusedText
        : named('The Octatrack ran out of time starting this set. Press STOP and try a smaller set. If that works, add the other modules one at a time.')
      : early ? 'USB stopped before any module data was sent. Nothing changed. Reconnect the USB cable directly to your computer and try again.'
      : card && failed?.command === 'chunk' ? 'USB stopped again while sending the modules. Nothing changed. Try a different cable or USB port.'
      : RECOVERED
    const reason = recovered && clean ? recoveredText : stuck ? 'The Octatrack couldn’t confirm which set is running.' :
      refusedAs === 'unsafe' ? unsafeText(busy) : why === 0 && record?.saved === 0 ? NOT_RESTORED :
      why === 0 && record && [1, ...PARTLY_RESTORED].includes(record.saved) && record.live > 0 && this.state.active === this.state.identity?.base ? RESTORED_MEANWHILE :
      why === 0 && record?.saved === 8 ? refusesWhileSaving(this.state.identity?.base) ? NOT_SAVED : NOT_TAKEN :
      why === 5 ? named(busyAdvice[flags?.saving && !refusesWhileSaving(this.state.identity?.base) ? 'unsaved' : cardWrite]) : refusedText
    const text = reason + (clean ? '' : ' ' + UNPLUG) + (card ? CARD_INSTEAD : '')
    if (this.device && connection === this.connection) {
      const notice = { tone: 'error', text, ...(card ? { card } : {}) } as const
      if (this.transport) this.ready(notice, session ? settled?.status.active : this.state.active)
      else this.set({ status: 'idle', notice })
    }
  }
  /** Cancel, roll back or leave upload mode from whatever phase `session` reports; true once back to normal. */
  private async cleanUp(session: LinkSession) {
    const phase = session.status.phase
    if (phase === 'receiving' || phase === 'verified') { session.adopt(); await session.cancel() } // a fresh session adopts what the lost one staged
    else if (phase === 'pending' || phase === 'trial' || phase === 'recovery' || phase === 'publishing') { session.adopt(); await this.whenStopped(() => session.rollback(), Math.max(this.stopWaitMs, setBudget(this.rows))); await session.leaveUploadMode() }
    else if (phase === 'ready') await session.leaveUploadMode()
    return session.status.phase === 'normal'
  }
  /** Repeat a step the base refused only because the unit plays or records, or because its loader was busy for a
   * moment (refusal 5: DSP code loading or moving), for `stopWaitMs` from the first refusal: a large set's upload alone
   * outlasts that, and its verify is the first to say busy. A rollback the loader could not switch yet (an
   * effect's code still being published just after it went in, emulator 12 October 2026) leaves the controller in
   * recovery, from where it rolls back again. */
  private async whenStopped<T>(step: () => Promise<T>, waitMs = this.stopWaitMs): Promise<T> {
    const connection = this.connection
    for (let refusedAt = 0; ; await wait(STOP_RETRY_MS)) {
      this.live(connection)
      try { const result = await step(); this.live(connection); return result } catch (error) {
        const again = unsafe(error) || error instanceof UploadDeviceError && error.status.result === 'needs-recovery'
        if (Date.now() - (refusedAt ||= Date.now()) >= waitMs || !(again || await this.loaderBusy(error))) throw error
        // Refused until the card has the last set: another upload before that only learns it again.
        while (!again && refusesWhileSaving(this.state.identity?.base) && (await this.transport?.cardWrite().catch(() => undefined))?.saving) {
          if (Date.now() - refusedAt >= waitMs) throw error
          await wait(STOP_RETRY_MS)
          this.live(connection)
        }
      }
    }
  }
  private async loaderBusy(error: unknown) {
    return error instanceof UploadDeviceError && ['rejected', 'backend'].includes(error.status.result) &&
      (await this.transport?.selftest(false).catch(() => undefined))?.refusal === 5
  }
  private expectReconnect = false
  private singleUnit = false
  private stageDrops = 0
  private audioChange = false
  private reconnectCandidate?: LinkSession['status']
  private reconnectTimer?: ReturnType<typeof setTimeout>
  private startKeepalive() {
    this.stopKeepalive()
    this.keepalive = setInterval(() => { void this.transport?.identify().catch(() => {}) }, KEEPALIVE_MS)
  }
  private stopKeepalive() { clearInterval(this.keepalive); this.keepalive = undefined }
}
