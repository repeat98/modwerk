// SPDX-License-Identifier: GPL-3.0-or-later
// The site's one link to a Digitakt II, as octatrack-link.ts is to the Octatrack: the same state machine (ready →
// sending → trial → finishing → ready) and the members the shared pages call (connect, update and keep, liveSet), over
// the Modwerk base's USB MIDI SysEx link (dt2-link.ts) instead of WebUSB. A Keep writes the module to the +Drive
// (setstore.c), so a kept set survives a power cycle and a base update. One change is one trial on this base: a sync of
// several keeps all but the last at once and leaves the last on trial for keep() (or undo()).
import type { LinkState, SetChange } from '../elekloader/octatrack-link'
import { UploadDeviceError, UploadUnconfirmedError } from '../elekloader/upload-session'
import type { UploadStatus } from '../elekloader/upload-wire'
import { rememberInventory } from '../../config/inventory'
import { dt2Inventory } from './dt2-module-set'
import { sha } from './bytes'
import { localInstall, localInstallProblem } from './dt2-local-install'
import { dt2BaseHasFx, dt2Build, dt2CanSyncFx } from './dt2-base'
import { DT2_PORT, readDt2Identity, Dt2Refused, dt2Modules, dt2Set, dt2SyncDisplay, parseDt2Ident, readDt2LinkLog, withDt2, type Dt2Identity, type Dt2SetModule } from './dt2-link'
import { McRefused, McTrialChanged, mcFinish, mcSameTrial, mcTry, mcUploadBase, mcUploadSession, type McCall, parseMcLoad, type McLoad, type McModules } from './mc-link'
import { findUnit, type MidiAccessLike } from './os-upgrade-midi'
import { browserMidi } from './usb-upgrade'

const IDENT = 0x01, LOAD = 0x23, BAD_REQUEST = 2, HISTORY = 150
/** The first base with `set` (link.c CMD_SET): the site can tell what is kept, so it can sync. */
const FIRST_SYNCING = [0, 2, 0]
const POLL_MS = 2000, PING_MS = 3000, TIMEOUT_MS = 2000
/** The set and the live modules are read again at least this often; between, only when the identity says they changed. */
const SET_MS = 30000
class OtherTab extends Error {
  constructor() { super('Another Modwerk tab is using your Digitakt II. Finish there and try again.') }
}
class OtherTransfer extends Error {
  constructor() { super('Finish the other module transfer or trial, then try again.') }
}
const UNCONFIRMED = 'The live modules differ from the saved list. Finish any trial or sync, then check again.'
const RECONNECT_UNDO = { tone: 'error', text: 'Reconnect to check which modules are running.' } as const
const MISSED_UNDO_READ = { tone: 'error', text: 'Reconnect reply unconfirmed. Try again to check which modules are running.' } as const
type Dt2TrialSet = { before: Dt2SetModule[]; after: Dt2SetModule[]; base: Dt2Identity }

// Keep the MIDI line through the decision and the final inventory read. Ordinary reads
// take a short turn so two visible tabs cannot overwrite each other's pending request.
function midiTurn() {
  const locks = globalThis.window?.navigator?.locks
  if (!locks) return
  return new Promise<() => void>((resolve, reject) => {
    void locks.request('modwerk-digitakt-ii-midi', { signal: AbortSignal.timeout(1000) },
      () => new Promise<void>(release => resolve(release))).catch(() => reject(new OtherTab()))
  })
}

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

/** What changes in the identity when the set does: a module tried, kept, undone or switched on or off on the unit
 * changes the loader's live count or refusal, the running set's identity, or the kept set's state and generation. */
const setKey = (identity: Dt2Identity) => JSON.stringify([identity.baseVersion, identity.loader, identity.set, identity.stored, identity.fx?.pending, identity.fx?.failed])
export function dt2RestoreState(identity: Pick<Dt2Identity, 'stored' | 'fx'>) {
  if (identity.fx?.failed) return 'incomplete' as const
  if (identity.stored?.result === 'waiting' || identity.fx?.pending) return 'waiting' as const
  if (identity.stored && !['saved', 'empty', 'restored'].includes(identity.stored.result)) return 'incomplete' as const
}
// The live list can be empty, partial or newer than the +Drive after a failed restore or save.
export function dt2RestoreMessage(identity: Pick<Dt2Identity, 'stored' | 'fx'>) {
  if (identity.fx?.failed) return 'The sound chip could not load every effect. Check the installed modules before syncing.'
  switch (identity.stored?.result) {
    case 'skipped (SETTINGS held)': return 'The Digitakt II skipped its saved modules. Restart without holding SETTINGS to load them.'
    case 'partly restored': return 'The Digitakt II couldn’t load every saved module. Check the +Drive and restart before syncing.'
    case 'damaged': return 'The Digitakt II couldn’t read the module index. Back up your work and check the +Drive.'
    case 'foreign /MODWERK': return 'The Digitakt II couldn’t verify the MODWERK folder or a file inside it. Leave it intact and contact support.'
    case 'full (64 MB reserve)': return 'The set didn’t fit. Check the module size and leave at least 64 MB free on the +Drive after saving.'
    case 'I/O error': return 'A +Drive I/O error interrupted the save. Back up your work and check the installed modules after restart.'
    case 'not saved': return 'The +Drive hasn’t confirmed the save. Keep your Digitakt II on and check again.'
    case 'lost': return 'The +Drive is missing a module package. Check the installed modules after restart.'
    case 'stop playback first': return 'Stop playback and check that the +Drive is ready, then try again.'
    case 'busy': return 'The Digitakt II is still saving changes. Wait a moment and check again.'
    default: return 'The Digitakt II couldn’t confirm its saved modules. Check the +Drive before syncing.'
  }
}

const STATUS_TEXT: Record<number, string> = {
  3: 'The Digitakt II is busy. Try again in a moment.',
  5: 'Someone is using the Digitakt II’s keys. Let go of them, then try again.',
}

/** The base's version as numbers; null before 0.2.0 (the released 0.1 sends none). */
const versionOf = (identity: Dt2Identity) => identity.baseVersion?.split('.').map(Number) ?? null
const atLeast = (version: number[] | null, wanted: number[]) => {
  if (!version) return false
  const i = wanted.findIndex((n, k) => (version[k] ?? 0) !== n)
  return i < 0 || (version[i] ?? 0) > wanted[i]
}

/** The base as the shared pages name it: `digitakt-ii@0.2.0`; `digitakt-ii@0.1` for the released one. */
export const dt2BaseName = (identity: Dt2Identity) => 'digitakt-ii@' + (identity.baseVersion ?? '0.1')

export type Dt2Reading = { identity: Dt2Identity; set: Dt2SetModule[] | null; modules: McModules | null; load: McLoad | null }

// The sound chip acknowledges every block. A live controller module on its own
// says nothing about whether the audio processor finished receiving the image.
export async function awaitDt2Fx(call: McCall, signal?: AbortSignal, phase: 'trial' | 'restore' = 'trial') {
  // At startup the base streams every kept slot in turn. A full restore can
  // outlast an individual transfer. There is no open trial during that wait.
  const end = Date.now() + (phase === 'restore' ? 16000 : 7000)
  do {
    signal?.throwIfAborted()
    const reply = await call(IDENT)
    const identity = reply && parseDt2Ident(reply)
    const fx = identity?.fx
    if (!fx) throw new Error('The Digitakt II stopped reporting its effects.')
    if (fx.failed) throw new Error('The sound chip could not load an effect. Check audio and restart your Digitakt II if it has stopped.')
    if (!fx.pending) return identity
    await new Promise(resolve => setTimeout(resolve, 70))
  } while (Date.now() < end)
  throw new Error('The sound chip did not finish loading the effect.')
}

/** SET returns the first half of each kept package's digest, in runtime slot order.
 * Slot order can change during a replacement. Identity, contents and switches cannot. */
export function dt2Matches(actual: readonly Dt2SetModule[] | null | undefined, expected: readonly Dt2SetModule[]) {
  return !!actual && actual.length === expected.length && expected.every(before => actual.some(now =>
    now.id === before.id && !!now.sha && now.sha === before.sha && now.on === before.on && now.live === before.live))
}

// During a removal trial SET can return a shorter list with valid hashes, even an empty list.
// Development controllers predating the effect loader can also include unsaved test modules.
function unconfirmed(identity: Dt2Identity, set: readonly Dt2SetModule[] | null) {
  return !!set && (set.some(module => !module.sha) ||
    (!!identity.stored && (identity.release || !!identity.fx) && identity.stored.modules !== set.length))
}

async function idleUpload(call: McCall, crc: number) {
  const session = await mcUploadSession(call)
  if (!session || session.status.base !== mcUploadBase(crc))
    throw new Error('The Digitakt II connection changed. Reconnect before sending.')
  if (session.status.phase !== 'normal') throw new OtherTransfer()
  return session
}

function afterChange(before: readonly Dt2SetModule[], { data, removes }: SetChange) {
  const id = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(28).toString(16).padStart(8, '0')
  const after = before.filter(module => module.id !== id)
  if (!removes) after.push({ id, on: true, live: true, sha: sha(data).slice(0, 32) })
  return after
}

// Keep acknowledges the running copy. setstore.c uses that same upload buffer
// on a later tick to write to the +Drive. Verify it before reusing the buffer.
export async function awaitDt2Saved(call: McCall, expected: readonly Dt2SetModule[], base: Dt2Identity, keep: boolean) {
  const end = Date.now() + 5000
  do {
    const raw = await call(IDENT), read = raw && parseDt2Ident(raw)
    if (!read?.stored || read.set?.crc !== base.set?.crc || read.set?.bytes !== base.set?.bytes ||
        dt2Build(read) !== dt2Build(base)) throw new Error('Lost contact with the Digitakt II during verification. Reconnect and check the installed modules.')
    const { result, modules } = read.stored
    if (read.fx?.failed) throw new Error('The sound chip could not restore the effects. Check the installed modules.')
    if (!read.fx?.pending && result !== 'waiting' && result !== 'not saved') {
      if (dt2RestoreState(read)) throw new Error(dt2RestoreMessage(read))
      if ((keep && result !== 'saved') || modules !== expected.length || !dt2Matches(await dt2Set(call), expected))
        throw new Error('The modules on your Digitakt II don’t match the expected set. Check the installed list before syncing again.')
      return
    }
    await new Promise(resolve => setTimeout(resolve, 70))
  } while (Date.now() < end)
  throw new Error('Couldn’t confirm the +Drive save. Check the set on your unit before switching it off.')
}

export type Dt2Observation = Dt2Reading | 'disconnected' | 'missing'

export class Dt2Link {
  private readonly observers = new Set<(value: Dt2Observation) => void>()
  subscribeReadings(listener: (value: Dt2Observation) => void) {
    this.observers.add(listener)
    return () => { this.observers.delete(listener) }
  }
  private observe(value: Dt2Observation) {
    for (const listener of this.observers) {
      try { listener(value) } catch { /* Optional reporting must never interrupt the link. */ }
    }
  }
  private state: LinkState
  private readonly listeners = new Set<() => void>()
  private access?: MidiAccessLike & Partial<Pick<EventTarget, 'addEventListener' | 'removeEventListener'>>
  private users = 0
  private held = 0
  private displayOpen = false
  private releaseSync?: () => void
  private releaseInstall?: () => void
  private timer?: ReturnType<typeof setTimeout>
  private ping?: ReturnType<typeof setInterval>
  private trial?: { status: UploadStatus; paused?: boolean; resume?: (saved?: Dt2SetModule[]) => Promise<void> }
  /** Requests go out one at a time: the base answers one line. */
  private queue: Promise<unknown> = Promise.resolve()
  private abort?: AbortController
  /** The last read: what liveSet, the inventory and Status answer from. */
  private last?: Dt2Reading
  private pending?: Dt2TrialSet
  private undoRecovery?: Dt2TrialSet
  /** The load windows read, oldest first, while the link polls (Status's chart): null where a reading was missed. */
  private history: { at: number; load: McLoad | null }[] = []
  /** When the set and the live modules were last read, and the identity they were read under. */
  private setRead?: { at: number; key: string }

  /** `request` asks the browser for MIDI with SysEx; null where it has none. `granted` says whether this site already
   * has that permission, so the link connects by itself without a prompt, as the Octatrack's does. */
  private readonly request: (() => Promise<MidiAccessLike>) | null
  private readonly granted: () => Promise<boolean>
  constructor(request: (() => Promise<MidiAccessLike>) | null = browserMidi(), granted: () => Promise<boolean> = midiGranted) {
    this.request = request
    this.granted = granted
    this.state = { status: request ? 'idle' : 'unsupported' }
  }
  /** Connects without asking when MIDI is already allowed: on a page's first use, when an install hands the line back,
   * and once the browser allows it. Nothing happens otherwise; Connect asks. */
  private autoConnect() {
    if (hidden() || !this.request || this.access || this.state.status === 'connecting') return
    void this.granted().then(ok => { if (ok && !hidden() && !this.access && this.users > 0 && this.state.status !== 'connecting') void this.connect() })
  }

  readonly subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  readonly getState = () => this.state
  private set(state: LinkState) { this.state = state; for (const listener of this.listeners) listener() }
  private serial<T>(job: () => Promise<T>): Promise<T> { const run = this.queue.then(job); this.queue = run.catch(() => {}); return run }
  private call<T>(work: Parameters<typeof withDt2<T>>[2]): Promise<T | null> {
    return this.serial(async () => {
      if (!this.access) return null
      const turn = this.releaseSync ? undefined : midiTurn()
      const release = turn && await turn
      try { return await withDt2(this.access, TIMEOUT_MS, work) }
      finally { release?.() }
    })
  }

  // A transfer spans several queued exchanges. A fresh port can have the
  // same build, inventory and even a trial of its own. Never adopt that trial.
  private reviewed?: { version: number; pair: NonNullable<ReturnType<typeof findUnit>> }
  private reviewedAccess() {
    const pair = this.access && findUnit(this.access, DT2_PORT)
    if (!this.access || !pair || this.reviewed?.version !== this.portVersion ||
        this.reviewed.pair.input !== pair.input || this.reviewed.pair.output !== pair.output)
      throw new Error('The Digitakt II connection changed. Check the installed modules.')
    return this.access
  }
  private syncCall<T>(work: Parameters<typeof withDt2<T>>[2], begin = false): Promise<T | null> {
    return this.serial(async () => {
      if (begin) this.releaseSync = await midiTurn()
      return withDt2(this.reviewedAccess(), TIMEOUT_MS, work)
    })
  }
  private endSync() {
    this.displayOpen = false
    this.releaseSync?.()
    this.releaseSync = undefined
  }

  // A second tab can otherwise poll the same MIDI port during a transfer. Pause only
  // background reads. Sync, the trial heartbeat and explicit checks have their own lifetimes.
  private readonly visibilityChanged = () => {
    clearTimeout(this.timer)
    if (hidden() || !this.users) return
    this.setRead = undefined
    if (this.access) void this.read()
    else this.autoConnect()
  }
  // Web MIDI also fires statechange when an unrelated port opens. Only a
  // different Digitakt pair warrants another read. Drop the inventory cache
  // even when a replacement has the very same base and +Drive generation.
  private unwatch?: () => void
  private portVersion = 0
  private watchPorts() {
    this.unwatch?.()
    const access = this.access
    if (!access || !this.users) return
    let pair = findUnit(access, DT2_PORT)
    const changed = () => {
      const next = findUnit(access, DT2_PORT)
      if (pair?.input === next?.input && pair?.output === next?.output) return
      pair = next
      this.portVersion++
      this.setRead = undefined
      if (this.users && !this.held && !hidden()) {
        clearTimeout(this.timer)
        void this.read()
      }
    }
    access.addEventListener?.('statechange', changed)
    this.unwatch = () => {
      access.removeEventListener?.('statechange', changed)
      this.unwatch = undefined
    }
  }
  start() {
    if (++this.users === 1) {
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.visibilityChanged)
      this.watchPorts()
      this.visibilityChanged()
    }
    return () => {
      if (--this.users) return
      this.unwatch?.()
      clearTimeout(this.timer)
      // Without a view to decide, let the trial expire and give the MIDI line back.
      if (this.state.status === 'trial') {
        clearInterval(this.ping)
        this.endSync()
        this.trial = undefined
        this.pending = undefined
        this.reviewed = undefined
        this.setRead = undefined
        this.set({ status: 'idle' })
      }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibilityChanged)
    }
  }
  async connect() {
    if (!this.request || ['connecting', 'sending', 'trial', 'finishing'].includes(this.state.status)) return
    const mounted = this.users > 0
    this.set({ status: 'connecting' })
    let access: MidiAccessLike
    try { access = await this.request() }
    catch (error) { this.set({ status: 'idle', notice: { tone: 'error', text: 'MIDI wasn’t allowed: ' + (error as Error).message } }); return }
    // A permission prompt can outlive the last view with beta access.
    if (mounted && !this.users) { this.set({ status: 'idle' }); return }
    this.access = access
    this.portVersion++
    this.watchPorts()
    clearTimeout(this.timer)
    this.setRead = undefined
    await this.read()
  }
  retry() { this.setRead = undefined; return this.access ? this.read() : this.connect() }
  /** Probe the actual port again immediately before an OS send, while polling is held. */
  async checkInstall(access: MidiAccessLike, update: boolean) {
    if (['sending', 'trial', 'finishing'].includes(this.state.status)) throw new Error('Finish the current sync before installing the base.')
    await this.queue
    const release = this.releaseInstall ?? await midiTurn()
    try { await this.checkInstallOnLine(access, update) }
    catch (error) {
      release?.()
      this.releaseInstall = undefined
      throw error
    }
    if (this.held) this.releaseInstall = release
    else release?.()
  }
  private async checkInstallOnLine(access: MidiAccessLike, update: boolean) {
    const pair = findUnit(access, DT2_PORT)
    if (!pair) throw new Error('Connect one Digitakt II over USB, close Elektron Transfer and try again.')
    const previous = this.last, reviewed = this.reviewed
    const changed = 'The Digitakt II connection changed. Close this guide and reconnect before sending.'
    // A fresh permission request can return new objects for the same port IDs.
    // Within a single access object, both original ports must stay connected.
    const checkPorts = () => {
      const current = findUnit(access, DT2_PORT)
      if (current?.input !== pair.input || current.output !== pair.output) throw new Error(changed)
      if (!reviewed) return
      this.reviewedAccess()
      if (this.reviewed !== reviewed || pair.input.id !== reviewed.pair.input.id || pair.output.id !== reviewed.pair.output.id)
        throw new Error(changed)
    }
    checkPorts()
    const read = await readDt2Identity(access)
    checkPorts()
    if (!read && update) throw new Error('The Digitakt II no longer answers. Reconnect before updating.')
    if (localInstall) {
      const problem = localInstallProblem(localInstall, update, this.state.status === 'stock', read)
      if (problem) throw new Error(problem)
    } else if (read?.fx && !dt2BaseHasFx()) throw new Error('This installer has no effects support. Use the matching Digitakt II development base.')
    const restore = read && dt2RestoreState(read)
    if (read && restore === 'incomplete') throw new Error(dt2RestoreMessage(read))
    if (restore) throw new Error('Wait for your saved modules to load and check the installed list before updating.')
    if (read && dt2Build(read) === 'newer') throw new Error('This Digitakt II runs a newer base. Reload Modwerk before updating.')
    if (read && (!previous || !update))
      throw new Error('This Digitakt II already runs Modwerk. Close this guide and reconnect in Setup to check your modules before updating.')
    if (!previous) return
    const before = previous.identity
    if (!read || read.baseVersion !== before.baseVersion || read.release !== before.release ||
        read.set?.crc !== before.set?.crc || read.set?.bytes !== before.set?.bytes)
      throw new Error('The Digitakt II base changed. Close this guide and check Setup before sending.')
    // Compare the same package hashes and switches the guide will check again
    // after restart. A matching module count or generation alone is insufficient.
    if (previous.set) {
      const installed = await withDt2(access, TIMEOUT_MS, dt2Set)
      checkPorts()
      if (!dt2Matches(installed, previous.set))
        throw new Error('The installed modules changed. Close this guide and check the module list before updating.')
      if (unconfirmed(read, installed)) throw new Error(UNCONFIRMED)
      // A trial of a version still on the +Drive can have a complete SET with valid hashes.
      // Ask once on an explicit FX base update. Polling HELLO would keep another trial alive.
      if (read.release && read.fx && read.set) {
        const { crc } = read.set
        if (!await withDt2(access, TIMEOUT_MS, call => idleUpload(call, crc))) throw new Error(changed)
        checkPorts()
      }
    }
    // The guide may have been open since boot. Use this newer tick count
    // when it later compares a reinstall of the very same controller.
    this.last = { ...previous, identity: read }
  }
  /** Leaves the MIDI line to an OS update (Dt2BaseDialog): no reads until the returned release, once the one under way ends. */
  async hold() {
    this.held++
    this.setRead = undefined
    await this.queue
    let released = false
    // The install's send dialog asked for MIDI: once it hands the line back, the link takes it without another prompt.
    return () => {
      if (released) return
      released = true
      if (--this.held) return
      this.releaseInstall?.()
      this.releaseInstall = undefined
      this.autoConnect()
    }
  }
  /** The base's own log (base/diag.c), read on the line's queue between syncs, for a member who shares diagnostics
   * (Dt2Hub): null without a unit or an answer, while an OS update holds the line or a sync runs, and from a base
   * without the log. */
  async readLog() {
    if (hidden() || !this.access || this.held || ['sending', 'trial', 'finishing'].includes(this.state.status)) return null
    try { return await this.call(call => readDt2LinkLog(call)) }
    catch (error) { if (error instanceof McRefused && error.status === BAD_REQUEST) return null; throw error }
  }
  /** The Octatrack's no-WebUSB report; MIDI has nothing to report. */
  noWebUsb() {}

  private poll() {
    clearTimeout(this.timer)
    if (!hidden()) this.timer = setTimeout(() => { if (!hidden()) void this.read() }, POLL_MS)
  }
  /** Identity and load every poll, between syncs only (a sync's own requests keep the unit's trial alive meanwhile).
   * The set and the live modules only when the identity changed or SET_MS has passed: Status reads lightly, two short
   * requests the base answers from memory. */
  private async read(result?: { notice: NonNullable<LinkState['notice']>; keep?: boolean; skipDisplay?: boolean; expected?: readonly Dt2SetModule[]; undo?: Dt2TrialSet }) {
    // A lost rollback can leave both ports open. Verify even the first reply as an Undo readback.
    if (result?.undo) this.undoRecovery = result.undo
    // Only the sync itself may refresh the inventory before returning to ready.
    // Publish the result and that inventory together, never a success over an old set.
    const syncing = () => ['sending', 'trial', 'finishing'].includes(this.state.status)
    if (!this.access || this.held || (!result && syncing())) {
      if (result) {
        this.endSync()
        this.set({ status: 'busy', notice: { tone: 'error', text: 'Reconnect to check the modules on your Digitakt II.' } })
      }
      if (this.users > 0) this.poll()
      return
    }
    if (result) this.setRead = undefined
    const version = this.portVersion, undo = this.undoRecovery
    try {
      if (result) this.reviewedAccess()
      const pair = findUnit(this.access, DT2_PORT)
      if (!pair) {
        if (result) throw new Error('Reconnect to check the modules on your Digitakt II.')
        this.observe('disconnected')
        if (!undo) this.last = undefined
        this.clearLoadHistory()
        this.reviewed = undefined
        if (this.state.status !== 'idle') this.set({ status: 'idle', noDevice: true,
          ...(undo && { dt2Undo: 'unconfirmed', notice: RECONNECT_UNDO }) })
        return
      }
      const previous = this.last?.identity.set
      const read = await this.call(async call => {
        if (version !== this.portVersion) return null
        const payload = await call(IDENT)
        if (!payload) return null
        const identity = parseDt2Ident(payload)
        const optional = async <T>(read: () => Promise<T | null>) => { try { return await read() } catch (error) { if (error instanceof McRefused && error.status === BAD_REQUEST) return null; throw error } }
        const load = await optional(async () => { const p = await call(LOAD); return p && parseMcLoad(p) })
        const key = setKey(identity), last = this.last, now = Date.now()
        if (!result && !undo && last && identity.counts.ticks >= last.identity.counts.ticks &&
            this.setRead?.key === key && now - this.setRead.at < SET_MS)
          return { identity, set: last.set, modules: last.modules, load, notice: undefined }
        const supportsSet = atLeast(versionOf(identity), FIRST_SYNCING)
        const set = supportsSet ? await dt2Set(call) : null
        if (supportsSet && !set) throw new Error('Lost contact while reading the Digitakt II module list. Reconnect and check which modules were saved.')
        const modules = await optional(() => dt2Modules(call, set))
        if (undo) {
          // The live set can change as an abandoned trial expires. Match it to the surrounding identity reads.
          const raw = await call(IDENT), after = raw && parseDt2Ident(raw)
          if (!after || !set || dt2RestoreState(identity) || after.counts.ticks < identity.counts.ticks ||
              setKey(after) !== key || set.filter(module => module.live).length !== identity.loader.live) return null
        }
        let notice = result?.notice
        if (notice?.tone === 'success' && (!set || dt2RestoreState(identity) || unconfirmed(identity, set) ||
            (result?.expected && (previous?.crc !== identity.set?.crc || previous?.bytes !== identity.set?.bytes ||
              !dt2Matches(set, result.expected))) ||
            (result?.keep && identity.stored && !['saved', 'restored'].includes(identity.stored.result))))
          notice = { tone: 'error', text: 'Couldn’t confirm the +Drive save. Check the set on your unit before switching it off.' }
        if (result && !result.skipDisplay && this.displayOpen && identity.syncDisplay && this.state.syncItem) {
          const saved = result.keep && notice?.tone === 'success'
          // A lost display acknowledgement cannot undo or invalidate a confirmed save.
          try {
            if (result.undo) this.reviewedAccess()
            await dt2SyncDisplay(call, 0, saved ? this.state.syncItem.total : 0)
          } catch { /* the display expires */ }
        }
        if (version === this.portVersion) this.setRead = unconfirmed(identity, set) ? undefined : { at: now, key }
        return { identity, set, modules, load, notice }
      })
      if (!result && (syncing() || version !== this.portVersion || (undo && undo !== this.undoRecovery))) return
      if (version !== this.portVersion) throw new Error('The Digitakt II connection changed. Check the installed modules.')
      // A missed reply after a known Modwerk connection is not proof of stock OS.
      // Keep the last reading until a fresh inventory arrives, and never sync from it.
      if (!read) {
        if (this.last || this.undoRecovery) {
          this.observe('missing')
          this.setRead = undefined
          this.set(this.undoRecovery ? { status: 'busy', dt2Undo: 'unconfirmed', notice: MISSED_UNDO_READ }
            : { status: 'busy', notice: { tone: 'error', text: 'Lost contact with your Digitakt II. Reconnect to check which modules were saved.' } })
          return
        }
      }
      const transient = read && unconfirmed(read.identity, read.set), previousSet = this.last?.set
      // A reinstall can return the exact same public state. Wake subscribers
      // on the reset, without repainting Status at every ordinary poll.
      const restarted = read && this.last && read.identity.counts.ticks < this.last.identity.counts.ticks
      const resetLoad = restarted || !read || this.reviewed?.version !== version ||
        previous?.crc !== read.identity.set?.crc || previous?.bytes !== read.identity.set?.bytes ||
        this.last?.identity.baseVersion !== read.identity.baseVersion
      if (resetLoad) this.clearLoadHistory()
      // Polls and retries can read one completed audio window several times. Only a
      // new window advances the graph, even if the controller still answers MIDI.
      if (read && (resetLoad || read.load?.windows !== this.last?.load?.windows)) {
        const at = Date.now()
        this.history = [...this.history.filter(point => point.at < at), { at, load: read.load }].slice(-HISTORY)
      }
      const previousUndo = this.state.status === 'ready' && !resetLoad && !result ? this.state.dt2Undo : undefined
      this.last = read ?? undefined
      // Stock has no IDENT reply, but the first-install guide still knows
      // which USB ports were present when it offered the installation.
      this.reviewed = { version, pair }
      if (!read) { this.set({ status: 'stock' }); return }
      this.observe(read)
      const canSubmit = !!read.set
      let dt2Undo = previousUndo
      let notice = read.notice ?? (this.state.status === 'ready' && (!this.state.dt2Undo || previousUndo) ? this.state.notice : undefined)
      if (undo && read.set) {
        const sameBase = !!undo.base.set && undo.base.set.crc === read.identity.set?.crc &&
          undo.base.set.bytes === read.identity.set?.bytes && undo.base.baseVersion === read.identity.baseVersion
        const live = read.set.filter(module => module.live)
        const tried = undo.after.filter(module => module.live)
        if (sameBase && !transient && dt2Matches(read.set, undo.before)) {
          dt2Undo = 'restored'
          // A restored inventory does not acknowledge the missing reply. Keep the sync dialog’s warning.
          notice = result?.notice ?? { tone: 'success', text: 'Previous set restored.' }
        } else if (sameBase && read.identity.stored?.generation === undo.base.stored?.generation &&
            (dt2Matches(read.set, undo.after) || (transient && live.length === tried.length &&
              live.every(module => tried.some(candidate => candidate.id === module.id))))) {
          dt2Undo = 'trial'
          notice = { tone: 'error', text: 'Trial still active. Check again after the trial ends.' }
        } else {
          dt2Undo = 'checked'
          notice = { tone: 'error', text: 'Current modules read. Check the set on your Digitakt II.' }
        }
        // Keep checking a visible trial so Status can show the set that returns when it expires.
        if (dt2Undo !== 'trial') this.undoRecovery = undefined
      }
      const restore = dt2RestoreState(read.identity)
      const unsettled = transient || dt2Undo === 'trial'
      // A visible trial is not the last confirmed set, even if SET had a hash for every live module.
      if (read.set && read.set !== previousSet && !unsettled && !restore && dt2Build(read.identity) !== 'newer')
        rememberInventory(dt2BaseName(read.identity), dt2Inventory(read.set))
      const dt2Restore = restore ?? (unsettled ? 'incomplete' as const : undefined)
      const identity = { canSubmit, dt2Build: dt2Build(read.identity), dt2Restore, base: dt2BaseName(read.identity), model: 'Digitakt II',
        dt2RestoreMessage: restore === 'incomplete' ? dt2RestoreMessage(read.identity) : unsettled ? UNCONFIRMED : undefined }
      const next: LinkState = { status: 'ready', identity, active: this.liveKey(), notice, dt2Undo }
      if (restarted || JSON.stringify(next) !== JSON.stringify(this.state)) this.set(next)
    } catch (error) {
      if (!result && (version !== this.portVersion || (undo && undo !== this.undoRecovery))) return
      if (!result && !syncing() && !(error instanceof OtherTab) && !hidden() && !this.held) this.observe('missing')
      this.setRead = undefined
      if (result || !syncing())
        this.set(this.undoRecovery ? { status: 'busy', dt2Undo: 'unconfirmed', notice: result ? RECONNECT_UNDO : MISSED_UNDO_READ }
          : { status: 'busy', notice: { tone: 'error', text: explain(error) } })
    } finally {
      if (result) this.endSync()
      if (this.users > 0) this.poll()
    }
  }
  /** What runs and is kept, as one key: a module switched on or off on the unit, kept or undone, changes it. */
  private liveKey() {
    return this.last?.set ? this.last.set.map(module => module.id + (module.on ? '+' : '-') + (module.live ? 'l' : '') + module.sha).join(',') : null
  }
  async liveSet() { return this.liveKey() ?? undefined }
  /** The live and kept modules with their kept packages' hashes, from the last read; undefined before one. */
  kept(): readonly Dt2SetModule[] | undefined { return this.last?.set ?? undefined }
  /** The confirmed set before the trial, even if a later read saw the trial running. */
  undoPreviousSet(): readonly Dt2SetModule[] | undefined { return this.undoRecovery?.before }
  /** The last reading (identity, kept set, live modules, load), and the load history; undefined before one. */
  reading(): Dt2Reading | undefined { return this.last }
  clearLoadHistory() { this.history = [] }
  loadHistory(): readonly { at: number; load: McLoad | null }[] { return this.history }

  /** Sends a sync: every change but the last tried and kept at once, the last left on trial until keep() or undo().
   * Resolves once the last runs on trial, or the sync failed (the notice says why). */
  async update(module: string, changes: readonly SetChange[]) {
    if (this.held || !changes.length || this.state.status !== 'ready' || !this.state.identity?.canSubmit) return
    if (this.state.identity.dt2Restore === 'incomplete') {
      this.set({ ...this.state, notice: { tone: 'error', text: this.state.identity.dt2RestoreMessage ?? 'Check the installed modules before syncing.' } })
      return
    }
    const { dt2Build } = this.state.identity
    const expected = dt2CanSyncFx(dt2Build) || dt2Build === 'current' ? this.last?.set : undefined
    this.abort = new AbortController()
    this.setRead = undefined
    return this.sendBatch(module, changes, this.abort, 0, expected)
  }
  private async sendBatch(module: string, changes: readonly SetChange[], abort: AbortController, start: number, expected?: Dt2SetModule[] | null) {
    const identity = this.state.identity!
    const total = changes.length
    const sound = !!this.last?.identity.fx
    const effects = dt2CanSyncFx(identity.dt2Build)
    let saved = start
    this.pending = undefined
    try {
      if (identity.dt2Build === 'newer') throw new Error('This Digitakt II runs a newer base. Reload Modwerk before syncing.')
      if (!sound && changes.some(change => change.data.length >= 80 && (change.data[76] & 0x80)))
        throw new Error('The selected effects require a base with a sound loader. Your set has not changed.')
      if (sound && !effects) throw new Error('This effect loader does not match the site.')
      for (let i = start; i < total; i++) {
        const change = changes[i]
        abort.signal.throwIfAborted()
        // Two steps per package. Acknowledged bytes fill the first half, a verified save the second.
        const syncItem = { id: change.module, position: i + 1, total }
        this.set({ status: 'sending', identity, module: change.module, syncItem, progress: i / total })
        const tried = await this.syncCall(async call => {
          const before = this.last?.identity
          // Do not open a trial on top of a boot restore. Check the identity
          // from the final reply in case the device changed during the wait.
          const read = sound ? await awaitDt2Fx(call, abort.signal, 'restore')
            : await call(IDENT).then(raw => raw && parseDt2Ident(raw))
          abort.signal.throwIfAborted()
          if (!read || read.set?.crc !== before?.set?.crc || read.set?.bytes !== before?.set?.bytes ||
              dt2Build(read) !== identity.dt2Build) throw new Error('The connected base changed. Read the unit again before syncing.')
          const restore = dt2RestoreState(read)
          if (restore === 'incomplete') throw new Error(dt2RestoreMessage(read))
          if (expected) {
            const installed = await dt2Set(call)
            if (restore || unconfirmed(read, installed) || !dt2Matches(installed, expected))
              throw new Error('The installed modules changed or are still loading. Check the list and try again.')
            // Each earlier Keep can advance the saved generation within this batch.
            this.pending = { before: expected, after: afterChange(expected, change), base: read }
          }
          abort.signal.throwIfAborted()
          // The FX release shares its display across saves. Check ownership before opening it.
          const source = read.release && read.fx && read.syncDisplay && read.set ? await idleUpload(call, read.set.crc) : call
          abort.signal.throwIfAborted()
          if (read.syncDisplay) {
            await dt2SyncDisplay(call, i + 1, total)
            this.displayOpen = true
            abort.signal.throwIfAborted()
          }
          const result = await mcTry(source, change.data, (received, length) => {
            const progress = (i + received / length / 2) / total
            if (progress - (this.state.progress ?? 0) >= 0.01) this.set({ ...this.state, progress })
          }, undefined, abort.signal)
          this.trial = result ? { status: result } : undefined
          if (result && sound) await awaitDt2Fx(call, abort.signal)
          abort.signal.throwIfAborted()
          return result
        }, i === 0)
        if (!tried) throw new Error('The Digitakt II stopped answering.')
        if (i < total - 1) {
          this.set({ status: 'finishing', identity, module: change.module, syncItem, progress: (i + 0.5) / total })
          try { await this.endTrial(true, sound) }
          catch (error) {
            if (this.pauseTrial(error, next => this.sendBatch(module, changes, abort, i + 1, next))) return
            throw error
          }
          expected = await this.verifyTrial(true)
          saved++
        }
      }
      this.waitForDecision({ ...this.state, status: 'trial', module, progress: (total - 0.5) / total })
    } catch (cause) {
      let error = cause
      let undo: Dt2TrialSet | undefined
      if (this.trial && !(error instanceof McTrialChanged)) {
        const trial = this.pending
        try { await this.endTrial(false, sound); await this.verifyTrial(false) }
        catch (rollback) {
          undo = trial
          error = rollback instanceof McTrialChanged ? rollback : new Error('Couldn’t confirm Undo. Reconnect and check the modules on your Digitakt II.')
        }
      }
      await this.failedTrial(error, saved, undo)
    }
  }
  private async failedTrial(error: unknown, saved = 0, undo?: Dt2TrialSet) {
    this.trial = undefined
    this.pending = undefined
    if (error instanceof OtherTab) {
      this.setRead = undefined
      this.set({ status: 'busy', notice: { tone: 'error', text: error.message } })
      return
    }
    const cancelled = (this.abort?.signal.aborted && error === this.abort.signal.reason) || (error instanceof DOMException && error.name === 'AbortError')
    const progress = saved ? ' ' + saved + (saved === 1 ? ' change was' : ' changes were') + ' saved. Review the remaining changes before trying again.' : ''
    // Another sync can now own the progress display too.
    await this.read({ undo, skipDisplay: error instanceof McTrialChanged || error instanceof OtherTransfer, notice: { tone: 'error', text: (cancelled ? 'Cancelled.' : explain(error)) + progress } })
  }
  cancel() { this.abort?.abort() }
  /** The Octatrack's wait for its own USB reconnect: the Digitakt II never reconnects during a sync. */
  async reconnected() { return true }
  keep() { return this.finish(true) }
  undo() { return this.finish(false) }
  private waitForDecision(state: LinkState) {
    // The unit undoes a trial after ten seconds without a request. Keep it alive while the musician decides.
    const trial = this.trial
    this.ping = setInterval(() => {
      void this.syncCall(call => mcUploadSession(call)).then(session => {
        if (!session || !trial || this.trial !== trial || this.state.status !== 'trial' || mcSameTrial(session.status, trial.status)) return
        clearInterval(this.ping)
        this.set({ ...this.state, status: 'finishing' })
        return this.failedTrial(new McTrialChanged())
      }).catch(() => { /* Keep and Undo check the trial again after a missed ping. */ })
    }, PING_MS)
    this.set(state)
  }
  // Only an explicit refusal to hold the trial proves it's still running and safe to retry.
  private pauseTrial(error: unknown, resume?: (saved?: Dt2SetModule[]) => Promise<void>) {
    if (!(error instanceof UploadDeviceError) || error.status.command !== 'enter' ||
        error.status.result !== 'unsafe' || error.status.phase !== 'trial') return false
    this.trial = { status: error.status, paused: true, resume }
    this.waitForDecision({ ...this.state, status: 'trial', notice: { tone: 'error', text: explain(error) } })
    return true
  }
  private async endTrial(keep: boolean, sound: boolean) {
    const trial = this.trial
    if (!trial) throw new McTrialChanged()
    const result = await this.syncCall(async call => {
      if (sound && keep) await awaitDt2Fx(call)
      const finished = await mcFinish(call, keep, trial.status)
      if (finished) this.trial = undefined
      if (sound && !keep && finished) await awaitDt2Fx(call)
      return finished
    })
    if (!result) throw new Error('The Digitakt II stopped answering. Check the set on the unit.')
  }
  private async verifyTrial(keep: boolean) {
    const trial = this.pending
    this.pending = undefined
    if (!trial) return
    const expected = keep ? trial.after : trial.before
    if (!await this.syncCall(async call => { await awaitDt2Saved(call, expected, trial.base, keep); return true }))
      throw new Error('Reconnect to check the modules on your Digitakt II.')
    return expected
  }
  private async finish(keep: boolean) {
    if (this.state.status !== 'trial') return
    clearInterval(this.ping)
    const resume = this.trial?.resume, undo = keep ? undefined : this.pending
    this.set({ ...this.state, status: 'finishing', notice: undefined })
    let expected
    try {
      await this.endTrial(keep, !!this.last?.identity.fx)
      expected = await this.verifyTrial(keep)
    } catch (error) {
      if (this.pauseTrial(error, resume)) return
      await this.failedTrial(error, 0, undo)
      return
    }
    if (keep && resume) {
      await resume(expected)
      if (this.state.status === 'trial' && !this.trial?.paused) await this.finish(true)
      return
    }
    await this.read({ keep, expected, notice: { tone: 'success', text: keep ? 'Saved on your Digitakt II. These modules load at startup.' : 'Undone. Your Digitakt II runs what it ran before.' } })
  }
}

function explain(error: unknown) {
  // A full USB ring can lose the reply after the unit processed the command.
  // Retrying immediately can keep the abandoned upload alive with another HELLO.
  if (error instanceof UploadUnconfirmedError) {
    const command = error.upload?.command === 'leave' ? error.lastConfirmed?.command : error.upload?.command
    const action = command === 'accept' ? 'the save' : command === 'rollback' ? 'Undo' : 'the transfer'
    return 'Your Digitakt II didn’t confirm ' + action + '. Stop playback or finish recording, wait at least 10 seconds, then check the installed modules before retrying.'
  }
  if (error instanceof UploadDeviceError && error.status.command === 'enter' && error.status.result === 'unsafe')
    return 'Stop playback or finish recording on your Digitakt II, then try again. You can leave your effects assigned.'
  if (error instanceof Dt2Refused) return STATUS_TEXT[error.status] ?? 'The Digitakt II refused this step: ' + error.message
  return (error as Error)?.message || 'Something went wrong talking to the Digitakt II.'
}

/** Whether this site may already use MIDI with SysEx, asked without a prompt; false where the browser can't say. */
async function midiGranted() {
  try {
    const status = await navigator.permissions?.query({ name: 'midi', sysex: true } as unknown as PermissionDescriptor)
    return status?.state === 'granted'
  } catch { return false }
}
