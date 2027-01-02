// SPDX-License-Identifier: GPL-3.0-or-later
// A sync holds the USB MIDI line until each change has been saved on the +Drive
// and the installed modules have been read back. The base accepts one change at a time.
import type { LinkState, SetChange } from '../elekloader/octatrack-link'
import { UploadDeviceError, UploadUnconfirmedError } from '../elekloader/upload-session'
import type { UploadStatus } from '../elekloader/upload-wire'
import { rememberInventory } from '../../config/inventory'
import { dt2Inventory } from './dt2-module-set'
import { sha } from './bytes'
import { localInstall, localInstallProblem } from './dt2-local-install'
import { dt2BaseHasFx, dt2Build, dt2CanSyncFx, dt2CanSyncMachines } from './dt2-base'
import { machineReadyLayout, DT2_PORT, readDt2Identity, Dt2Refused, dt2Modules, dt2Set, dt2SyncDisplay, parseDt2Ident, readDt2LinkLog, withDt2, type Dt2Identity, type Dt2SetModule } from './dt2-link'
import { McRefused, McTransferChanged, mcFinish, mcPublish, mcSameTransaction, mcUploadBase, mcUploadSession, mcUploadSessionForBase, type McCall, parseMcLoad, type McLoad, type McModules } from './mc-link'
import { findUnit, type MidiAccessLike } from './os-upgrade-midi'
import { browserMidi } from './usb-upgrade'

const IDENT = 0x01, LOAD = 0x23, BAD_REQUEST = 2, HISTORY = 150
/** The first base with `set` (link.c CMD_SET): the site can tell what is kept, so it can sync. */
const FIRST_SYNCING = [0, 2, 0]
const POLL_MS = 2000, TIMEOUT_MS = 2000, TRIAL_PING_MS = 3000
// The device expires a quiet trial in about ten seconds. Leave time for transfer latency.
const TRIAL_LEASE_MS = 8000
/** The set and the live modules are read again at least this often; between, only when the identity says they changed. */
const SET_MS = 30000
class OtherTab extends Error {
  constructor() { super('Another Modwerk tab is using your Digitakt II. Finish there and try again.') }
}
class OtherTransfer extends Error {
  constructor() { super('Finish the other module transfer, then try again.') }
}
const UNCONFIRMED = 'The live modules differ from the saved list. Finish the sync, then check again.'

const RECONNECT = { tone: 'error', text: 'Reconnect to check which modules are running.' } as const
const MISSED_READ = { tone: 'error', text: 'Reconnect reply unconfirmed. Try again to check which modules are running.' } as const
type Dt2Change = { before: Dt2SetModule[]; after: Dt2SetModule[]; base: Dt2Identity; trial: boolean; ended?: boolean; undo?: true }

// Keep the MIDI line through the save and the final inventory read. Ordinary reads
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

/** What changes in the identity when the set does: a module installed, removed or switched on or off on the unit
 * changes the loader's live count or refusal, the running set's identity, or the kept set's state and generation. */
const setKey = (identity: Dt2Identity) => JSON.stringify([identity.baseVersion, identity.loader, identity.set, identity.stored, identity.fx?.machines, identity.fx?.pending, identity.fx?.failed])
export function dt2RestoreState(identity: Pick<Dt2Identity, 'stored' | 'fx'>) {
  if (identity.fx?.failed) return 'incomplete' as const
  if (identity.stored?.result === 'waiting' || identity.fx?.pending) return 'waiting' as const
  if (identity.stored && !['saved', 'empty', 'restored'].includes(identity.stored.result)) return 'incomplete' as const
}
// The live list can be empty, partial or newer than the +Drive after a failed restore or save.
export function dt2RestoreMessage(identity: Pick<Dt2Identity, 'stored' | 'fx'>) {
  if (identity.fx?.machines && identity.fx.failed) return 'The sound chip could not load a machine. Check the installed modules before syncing.'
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
export async function awaitDt2Fx(call: McCall, signal?: AbortSignal, phase: 'transfer' | 'restore' = 'transfer', machine = false) {
  // At startup the base streams every kept slot in turn. A full restore can
  // outlast an individual transfer.
  const end = Date.now() + (phase === 'restore' ? 16000 : 7000)
  do {
    signal?.throwIfAborted()
    const reply = await call(IDENT)
    const identity = reply && parseDt2Ident(reply)
    const fx = identity?.fx
    if (fx?.machines) {
      machine = true
      if (fx.failed) throw new Error('The sound chip could not load a machine. Check the installed modules.')
    }
    // A send cursor can show every byte while the DSP is still loading.
    if (machine && !fx?.machines && (!reply || !machineReadyLayout(reply)))
      throw new Error('The sound chip did not confirm the machine transfer.')
    if (!fx) throw new Error('The Digitakt II stopped reporting its effects.')
    if (fx.failed) throw new Error('The sound chip could not load an effect. Check audio and restart your Digitakt II if it has stopped.')
    if (!fx.pending) return identity
    await new Promise(resolve => setTimeout(resolve, 70))
  } while (Date.now() < end)
  if (machine) throw new Error('The sound chip did not finish loading the machine.')
  throw new Error('The sound chip did not finish loading the effect.')
}

/** SET returns the first half of each kept package's digest, in runtime slot order.
 * Slot order can change during a replacement. Identity, contents and switches cannot. */
export function dt2Matches(actual: readonly Dt2SetModule[] | null | undefined, expected: readonly Dt2SetModule[]) {
  return !!actual && actual.length === expected.length && expected.every(before => actual.some(now =>
    now.id === before.id && !!now.sha && now.sha === before.sha && now.on === before.on && now.live === before.live))
}

// During a removal SET can return a shorter list with valid hashes, even an empty list.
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

// ACCEPT acknowledges the running copy. setstore.c uses that same upload buffer
// on a later tick to write to the +Drive. Verify it before reusing the buffer.
export async function awaitDt2Saved(call: McCall, expected: readonly Dt2SetModule[], base: Dt2Identity, save: boolean) {
  // The controller can save its own modules without a sound loader. Once
  // a machine receiver participates, never accept a missing final status.
  let machine = !!base.fx && dt2CanSyncMachines(dt2Build(base))
  const end = Date.now() + 5000
  do {
    const raw = await call(IDENT), read = raw && parseDt2Ident(raw)
    if (!read?.stored || read.set?.crc !== base.set?.crc || read.set?.bytes !== base.set?.bytes ||
        dt2Build(read) !== dt2Build(base)) throw new Error('Lost contact with the Digitakt II during verification. Reconnect and check the installed modules.')
    const { result, modules, generation } = read.stored
    if (read.fx?.machines) {
      machine = true
      if (read.fx.failed) throw new Error(dt2RestoreMessage(read))
    }
    if (machine && !read.fx?.machines && (!raw || !machineReadyLayout(raw)))
      throw new Error('The sound chip did not confirm the machine transfer.')
    if (read.fx?.failed) throw new Error('The sound chip could not restore the effects. Check the installed modules.')
    if (!read.fx?.pending && result !== 'waiting' && result !== 'not saved') {
      if (dt2RestoreState(read)) throw new Error(dt2RestoreMessage(read))
      if ((save ? result !== 'saved' : generation !== base.stored?.generation) ||
          modules !== expected.length || !dt2Matches(await dt2Set(call, save ? undefined : generation), expected))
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
  private candidate?: UploadStatus
  private trialTimer?: ReturnType<typeof setTimeout>
  private trialPingAt = 0
  /** Requests go out one at a time: the base answers one line. */
  private queue: Promise<unknown> = Promise.resolve()
  private abort?: AbortController
  /** The last read: what liveSet, the inventory and Status answer from. */
  private last?: Dt2Reading
  private pending?: Dt2Change
  private interrupted?: Dt2Change
  /** The load windows read, oldest first, while the link polls (Status's chart): null where a reading was missed. */
  private history: { at: number; load: McLoad | null }[] = []
  /** When the set and the live modules were last read, and the identity they were read under. */
  private setRead?: { at: number; key: string }

  /** `request` asks the browser for MIDI with SysEx; null where it has none. `granted` says whether this site already
   * has that permission, so the link connects by itself without a prompt, as the Octatrack's does. */
  private readonly request: (() => Promise<MidiAccessLike>) | null
  private readonly granted: () => Promise<boolean>
  private readonly recordInventory: typeof rememberInventory
  constructor(request: (() => Promise<MidiAccessLike>) | null = browserMidi(), granted: () => Promise<boolean> = midiGranted,
    recordInventory = rememberInventory) {
    this.request = request
    this.granted = granted
    this.recordInventory = recordInventory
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
  // same build, inventory and its own transfer. Never adopt it.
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
  // background reads. Sync and explicit checks have their own lifetimes.
  private readonly visibilityChanged = () => {
    clearTimeout(this.timer)
    if (hidden() || !this.users) return
    this.setRead = undefined
    if (this.state.dt2Trial) {
      clearTimeout(this.trialTimer)
      void this.checkModuleTrial(true)
    }
    else if (this.access) void this.read()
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
      if (this.state.dt2Trial) { void this.abandonModuleTrial(); return }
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
      if (this.state.dt2Trial) void this.abandonModuleTrial()
      if (this.state.status === 'sending') this.cancel()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibilityChanged)
    }
  }
  async connect() {
    if (!this.request || ['connecting', 'sending', 'finishing'].includes(this.state.status)) return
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
    if (['sending', 'finishing'].includes(this.state.status)) throw new Error('Finish the current sync before installing the base.')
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
      // An upload of a version still on the +Drive can have a complete SET with valid hashes.
      // Ask once on an explicit FX base update. Polling HELLO would extend another upload.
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
    if (hidden() || !this.access || this.held || ['sending', 'finishing'].includes(this.state.status)) return null
    try { return await this.call(call => readDt2LinkLog(call)) }
    catch (error) { if (error instanceof McRefused && error.status === BAD_REQUEST) return null; throw error }
  }
  /** The Octatrack's no-WebUSB report; MIDI has nothing to report. */
  noWebUsb() {}

  private poll() {
    clearTimeout(this.timer)
    if (!hidden()) this.timer = setTimeout(() => { if (!hidden()) void this.read() }, POLL_MS)
  }
  /** Identity and load every poll, between syncs only.
   * The set and the live modules only when the identity changed or SET_MS has passed: Status reads lightly, two short
   * requests the base answers from memory. */
  private async read(result?: { notice?: NonNullable<LinkState['notice']>; skipDisplay?: boolean; expected?: readonly Dt2SetModule[]; recovery?: Dt2Change }) {
    // A missed reply can leave both MIDI ports connected. Verify even the first read.
    if (result?.recovery) this.interrupted = result.recovery
    const recovery = this.interrupted, dt2Undo = recovery?.undo
    const unconfirmedRead = (notice: LinkState['notice']) => ({ dt2Recovery: 'unconfirmed' as const, dt2Undo, notice })
    // Only the sync itself may refresh the inventory before returning to ready.
    // Publish the result and that inventory together, never a success over an old set.
    const syncing = () => ['sending', 'finishing'].includes(this.state.status)
    if (!this.access || this.held || (!result && syncing())) {
      if (result) {
        this.endSync()
        this.set({ status: 'busy', ...(recovery ? unconfirmedRead(RECONNECT)
          : { notice: { tone: 'error', text: 'Reconnect to check the modules on your Digitakt II.' } }) })
      }
      if (this.users > 0) this.poll()
      return
    }
    if (result) this.setRead = undefined
    const version = this.portVersion
    try {
      if (result) this.reviewedAccess()
      const pair = findUnit(this.access, DT2_PORT)
      if (!pair) {
        if (result) throw new Error('Reconnect to check the modules on your Digitakt II.')
        this.observe('disconnected')
        if (!recovery) this.last = undefined
        this.clearLoadHistory()
        this.reviewed = undefined
        if (this.state.status !== 'idle') this.set({ status: 'idle', noDevice: true,
          ...(recovery && unconfirmedRead(RECONNECT)) })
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
        if (!result && !recovery && last && identity.counts.ticks >= last.identity.counts.ticks &&
            this.setRead?.key === key && now - this.setRead.at < SET_MS)
          return { identity, set: last.set, modules: last.modules, load, notice: undefined }
        const supportsSet = atLeast(versionOf(identity), FIRST_SYNCING)
        const set = supportsSet ? await dt2Set(call, recovery ? identity.stored?.generation : undefined) : null
        if (recovery && !set) return null
        if (supportsSet && !set) throw new Error('Lost contact while reading the Digitakt II module list. Reconnect and check which modules were saved.')
        const modules = await optional(() => dt2Modules(call, set))
        if (recovery) {
          // The live set can change as an interrupted transfer times out. Match it to the surrounding identity reads.
          const raw = await call(IDENT), after = raw && parseDt2Ident(raw)
          if (!after || !set || dt2RestoreState(identity) || after.counts.ticks < identity.counts.ticks ||
              setKey(after) !== key || set.filter(module => module.live).length !== identity.loader.live) return null
        }
        let notice = result?.notice
        if (notice?.tone === 'success' && (!set || dt2RestoreState(identity) || unconfirmed(identity, set) ||
            (result?.expected && (previous?.crc !== identity.set?.crc || previous?.bytes !== identity.set?.bytes ||
              !dt2Matches(set, result.expected))) ||
            identity.stored?.result !== 'saved'))
          notice = { tone: 'error', text: 'Couldn’t confirm the +Drive save. Check the set on your unit before switching it off.' }
        if (result && !result.skipDisplay && this.displayOpen && identity.syncDisplay && this.state.syncItem) {
          const saved = notice?.tone === 'success'
          // A lost display acknowledgement cannot reverse or invalidate a confirmed save.
          try {
            this.reviewedAccess()
            await dt2SyncDisplay(call, 0, saved ? this.state.syncItem.total : 0)
          } catch { /* the display expires */ }
        }
        if (version === this.portVersion) this.setRead = unconfirmed(identity, set) ? undefined : { at: now, key }
        return { identity, set, modules, load, notice }
      })
      if (!result && (syncing() || version !== this.portVersion || (recovery && recovery !== this.interrupted))) return
      if (version !== this.portVersion) throw new Error('The Digitakt II connection changed. Check the installed modules.')
      // A missed reply after a known Modwerk connection is not proof of stock OS.
      // Keep the last reading until a fresh inventory arrives, and never sync from it.
      if (!read) {
        if (this.last || this.interrupted) {
          this.observe('missing')
          this.setRead = undefined
          this.set(recovery ? { status: 'busy', ...unconfirmedRead(MISSED_READ) }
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
      const previousRecovery = this.state.status === 'ready' && !resetLoad && !result ? this.state.dt2Recovery : undefined
      this.last = read ?? undefined
      // Stock has no IDENT reply, but the first-install guide still knows
      // which USB ports were present when it offered the installation.
      this.reviewed = { version, pair }
      if (!read) { this.set({ status: 'stock' }); return }
      this.observe(read)
      const canSubmit = !!read.set
      let dt2Recovery = previousRecovery
      let notice = read.notice ?? (this.state.status === 'ready' && (!this.state.dt2Recovery || previousRecovery) ? this.state.notice : undefined)
      if (recovery && read.set) {
        const sameBase = !!recovery.base.set && recovery.base.set.crc === read.identity.set?.crc &&
          recovery.base.set.bytes === read.identity.set?.bytes && recovery.base.baseVersion === read.identity.baseVersion
        const live = read.set.filter(module => module.live)
        const proposed = recovery.after.filter(module => module.live)
        const sameGeneration = read.identity.stored?.generation === recovery.base.stored?.generation
        if (sameBase && (!recovery.trial || sameGeneration) && !transient && dt2Matches(read.set, recovery.before)) {
          dt2Recovery = 'restored'
          notice = recovery.ended ? { tone: 'success', text: 'The trial ended. Previous set restored.' }
            : recovery.trial ? { tone: 'success', text: 'Previous set restored.' }
            : result?.notice ?? { tone: 'error', text: 'Previous set restored.' }
        } else if (sameBase && sameGeneration &&
            (dt2Matches(read.set, recovery.after) || (transient && live.length === proposed.length &&
              live.every(module => proposed.some(candidate => candidate.id === module.id))))) {
          dt2Recovery = 'unsaved'
          notice = { tone: 'error', text: recovery.trial
            ? 'The trial set is still running. Stop playback and check again in ten seconds.'
            : 'The running modules haven’t been saved. Stop playback and check again in ten seconds.' }
        } else {
          dt2Recovery = 'checked'
          notice = result?.notice ?? { tone: 'error', text: 'Current modules read. Check the set on your Digitakt II.' }
        }
        // Poll until the unit has saved or restored the set.
        if (dt2Recovery !== 'unsaved') this.interrupted = undefined
      }
      const restore = dt2RestoreState(read.identity)
      const unsettled = transient || dt2Recovery === 'unsaved'
      // Only record confirmed sets, even if SET had a hash for every live module.
      if (read.set && read.set !== previousSet && !unsettled && !restore && dt2Build(read.identity) !== 'newer')
        this.recordInventory(dt2BaseName(read.identity), dt2Inventory(read.set))
      const dt2Restore = restore ?? (unsettled ? 'incomplete' as const : undefined)
      const identity = { canSubmit, dt2Build: dt2Build(read.identity), dt2Restore, base: dt2BaseName(read.identity), model: 'Digitakt II',
        dt2RestoreMessage: restore === 'incomplete' ? dt2RestoreMessage(read.identity) : unsettled ? UNCONFIRMED : undefined }
      const next: LinkState = { status: 'ready', identity, active: this.liveKey(), notice, dt2Recovery,
        dt2Undo: dt2Recovery === 'unsaved' ? dt2Undo : undefined }
      if (restarted || JSON.stringify(next) !== JSON.stringify(this.state)) this.set(next)
    } catch (error) {
      if (!result && (version !== this.portVersion || (recovery && recovery !== this.interrupted))) return
      if (!result && !syncing() && !(error instanceof OtherTab) && !hidden() && !this.held) this.observe('missing')
      this.setRead = undefined
      if (result || !syncing())
        this.set(recovery ? { status: 'busy', ...unconfirmedRead(result ? RECONNECT : MISSED_READ) }
          : { status: 'busy', notice: { tone: 'error', text: explain(error) } })
    } finally {
      if (result) this.endSync()
      if (this.users > 0) this.poll()
    }
  }
  /** What runs and is kept, as one key: a module switched on or off on the unit, installed or removed, changes it. */
  private liveKey() {
    return this.last?.set ? this.last.set.map(module => module.id + (module.on ? '+' : '-') + (module.live ? 'l' : '') + module.sha).join(',') : null
  }
  async liveSet() { return this.liveKey() ?? undefined }
  /** The live and kept modules with their kept packages' hashes, from the last read; undefined before one. */
  kept(): readonly Dt2SetModule[] | undefined { return this.last?.set ?? undefined }
  /** Never replace this with an unconfirmed live set during recovery. */
  lastConfirmedSet(): readonly Dt2SetModule[] | undefined { return this.interrupted?.before }
  /** The last reading (identity, kept set, live modules, load), and the load history; undefined before one. */
  reading(): Dt2Reading | undefined { return this.last }
  clearLoadHistory() { this.history = [] }
  loadHistory(): readonly { at: number; load: McLoad | null }[] { return this.history }

  /** A batch stops on the first failure. Earlier confirmed saves remain installed. */
  installModules(module: string, changes: readonly SetChange[], reviewed?: UploadStatus) {
    return this.transferModules(module, changes, reviewed)
  }

  tryModule(change: SetChange, canTry: () => boolean = () => true) {
    if (change.removes) throw new Error('Choose a module to try.')
    if (hidden() || !canTry()) return
    return this.transferModules(change.module, [change], undefined, canTry)
  }

  private async transferModules(module: string, changes: readonly SetChange[], reviewed?: UploadStatus, canTry?: () => boolean) {
    const trial = !!canTry
    if (this.held || !changes.length || this.state.status !== 'ready' || !this.state.identity?.canSubmit) return
    if (this.state.identity.dt2Restore === 'incomplete') {
      this.set({ ...this.state, notice: { tone: 'error', text: this.state.identity.dt2RestoreMessage ?? 'Check the installed modules before syncing.' } })
      return
    }
    const identity = this.state.identity
    let expected = this.last?.set
    const abort = this.abort = new AbortController()
    this.setRead = undefined
    const total = changes.length
    const sound = !!this.last?.identity.fx
    const base = this.last?.identity
    const machines = dt2CanSyncMachines(identity.dt2Build)
    const effects = dt2CanSyncFx(identity.dt2Build)
    let saved = 0
    this.pending = undefined
    try {
      if (!base?.stored || !expected) throw new Error('This base cannot confirm a +Drive save. Update the Digitakt II base before syncing.')
      if (identity.dt2Build === 'newer') throw new Error('This Digitakt II runs a newer base. Reload Modwerk before syncing.')
      if ((!sound || !machines) && changes.some(change => change.data.length >= 80 && (change.data[76] & 0x40)))
        throw new Error('The selected machines require a matching Digitakt II base. Your set has not changed.')
      if (!sound && changes.some(change => change.data.length >= 80 && (change.data[76] & 0x80)))
        throw new Error('The selected effects require a base with a sound loader. Your set has not changed.')
      if (sound && !effects) throw new Error('This effect loader does not match the site.')
      for (let i = 0; i < total; i++) {
        const change = changes[i]
        abort.signal.throwIfAborted()
        // Two steps per package. Acknowledged bytes fill the first half, a verified save the second.
        const syncItem = { id: change.module, position: i + 1, total }
        this.set({ status: 'sending', identity, module: change.module, syncItem, progress: i / total })
        const previous = expected
        const staged = await this.syncCall(async call => {
          const before = this.last?.identity
          // Wait for boot restore before uploading. Check the identity
          // from the final reply in case the device changed during the wait.
          const read = sound ? await awaitDt2Fx(call, abort.signal, 'restore', machines)
            : await call(IDENT).then(raw => raw && parseDt2Ident(raw))
          abort.signal.throwIfAborted()
          if (!read || read.set?.crc !== before?.set?.crc || read.set?.bytes !== before?.set?.bytes ||
              dt2Build(read) !== identity.dt2Build) throw new Error('The connected base changed. Read the unit again before syncing.')
          const restore = dt2RestoreState(read)
          if (restore === 'incomplete') throw new Error(dt2RestoreMessage(read))
          if (trial && (read.stored?.generation !== base.stored?.generation || read.counts.ticks < base.counts.ticks))
            throw new Error('The Digitakt II changed. Check the installed set before trying a module.')
          const installed = await dt2Set(call, trial ? read.stored?.generation : undefined)
          if (restore || unconfirmed(read, installed) || !dt2Matches(installed, previous))
            throw new Error('The installed modules changed or are still loading. Check the list and try again.')
          // The previous package may have advanced the +Drive generation within this sync.
          this.pending = { before: previous, after: afterChange(previous, change), base: read, trial }
          abort.signal.throwIfAborted()
          // The FX release shares its display across saves. Check ownership before opening it.
          const source = (trial || read.release && read.fx && read.syncDisplay) && read.set ? await idleUpload(call, read.set.crc) : call
          abort.signal.throwIfAborted()
          if (!trial && read.syncDisplay) {
            await dt2SyncDisplay(call, i + 1, total)
            this.displayOpen = true
            abort.signal.throwIfAborted()
          }
          abort.signal.throwIfAborted()
          if (canTry && (hidden() || !canTry())) throw new Error('Return to the trial with beta access before trying a module.')
          const result = await mcPublish(source, change.data, (received, length) => {
            const progress = (i + received / length / 2) / total
            if (progress - (this.state.progress ?? 0) >= 0.01) this.set({ ...this.state, progress })
          }, i === 0 ? reviewed : undefined, abort.signal)
          this.candidate = result ?? undefined
          if (trial && result) this.trialPingAt = Date.now() - TIMEOUT_MS
          if (result && sound) await awaitDt2Fx(call, abort.signal, 'transfer', machines)
          abort.signal.throwIfAborted()
          return result
        }, i === 0)
        if (!staged) throw new Error('The Digitakt II stopped answering.')
        if (trial) {
          this.reviewedAccess()
          this.set({ status: 'finishing', identity, module, dt2Trial: change.module })
          this.keepModuleTrialAlive()
          return
        }
        this.set({ status: 'finishing', identity, module, syncItem, progress: (i + 0.5) / total })
        await this.completeChange(true, sound, machines)
        expected = await this.verifyChange(true)
        saved++
      }
      await this.read({ expected, notice: { tone: 'success', text: 'Saved on your Digitakt II. These modules load at startup.' } })
    } catch (cause) {
      let error = cause
      const change = this.pending
      let recovery = cause instanceof UploadUnconfirmedError ? change : undefined
      if (this.candidate && !(error instanceof McTransferChanged) && !(error instanceof UploadUnconfirmedError)) {
        try { await this.completeChange(false, sound, machines); await this.verifyChange(false) }
        catch (failure) {
          if (!(failure instanceof McTransferChanged)) recovery = change
          error = failure instanceof McTransferChanged || failure instanceof UploadUnconfirmedError ? failure : new Error(explain(cause) + ' Stop playback, wait ten seconds and check the installed modules.')
        }
      }
      this.candidate = undefined
      this.pending = undefined
      await this.failed(error, saved, recovery)
    }
  }
  private keepModuleTrialAlive() {
    clearTimeout(this.trialTimer)
    this.trialTimer = setTimeout(() => void this.checkModuleTrial(false), TRIAL_PING_MS)
  }

  private trialLeaseOpen() {
    const quiet = Date.now() - this.trialPingAt
    return quiet >= 0 && quiet < TRIAL_LEASE_MS
  }

  private async checkModuleTrial(resuming: boolean) {
    const candidate = this.candidate, change = this.pending
    if (!candidate || !change || !this.state.dt2Trial || this.state.dt2TrialChecking) return
    if (resuming) this.set({ ...this.state, dt2TrialChecking: true })
    const ownsTrial = () => !!this.state.dt2Trial && this.candidate === candidate
    try {
      const phase = await this.syncCall(async call => {
        if (!ownsTrial() || (!resuming && this.state.dt2TrialChecking)) return 'deferred'
        // HELLO itself refreshes the device timeout. After a long browser pause,
        // reconcile with read-only commands without extending an uncertain trial.
        if (!this.trialLeaseOpen()) return 'expired'
        const raw = await call(IDENT), identity = raw && parseDt2Ident(raw)
        const generation = change.base.stored?.generation
        if (!identity?.set || dt2RestoreState(identity) || identity.set.crc !== change.base.set?.crc ||
            identity.set.bytes !== change.base.set?.bytes || identity.baseVersion !== change.base.baseVersion ||
            identity.stored?.generation !== generation || identity.counts.ticks < change.base.counts.ticks) throw new McTransferChanged()
        const rows = await dt2Set(call, generation)
        if (dt2Matches(rows, change.before)) return 'ended'
        const live = rows?.filter(row => row.live), expected = change.after.filter(row => row.live)
        if (!live || live.length !== expected.length || live.length !== identity.loader.live ||
            !live.every(row => row.on && expected.some(module => row.id === module.id))) throw new McTransferChanged()
        if (!ownsTrial() || (!resuming && this.state.dt2TrialChecking)) return 'deferred'
        if (!this.trialLeaseOpen()) return 'expired'
        this.reviewedAccess()
        const pingedAt = Date.now()
        const current = (await mcUploadSessionForBase(call, identity.set.crc))?.status
        if (!current || current.session !== candidate.session || current.base !== candidate.base) throw new McTransferChanged()
        if (current.phase === 'normal') return 'ended'
        if (current.phase !== 'trial' || !mcSameTransaction(current, candidate) ||
            current.active !== candidate.active || current.generation !== candidate.generation) throw new McTransferChanged()
        if (ownsTrial()) this.trialPingAt = pingedAt
        return 'active'
      })
      if (!ownsTrial() || phase === 'deferred') return
      if (!phase) throw new McTransferChanged()
      if (phase === 'expired' && hidden()) return
      if (phase === 'ended' || phase === 'expired') await this.abandonModuleTrial(true)
      else if (!this.state.dt2TrialChecking || resuming) this.keepModuleTrialAlive()
    } catch {
      if (ownsTrial()) await this.abandonModuleTrial()
    } finally {
      if (resuming && ownsTrial() && this.state.dt2TrialChecking)
        this.set({ ...this.state, dt2TrialChecking: undefined })
    }
  }

  async abandonModuleTrial(ended = false) {
    if (!this.state.dt2Trial) return
    clearTimeout(this.trialTimer)
    const recovery = this.pending
    this.pending = this.candidate = undefined
    this.set({ status: 'finishing', identity: this.state.identity })
    await this.failed(new Error('Trial result unknown. Reconnect to check what’s running.'), 0,
      recovery && { ...recovery, ended })
  }

  async undoModuleTrial() {
    if (!this.state.dt2Trial || this.state.dt2TrialChecking || hidden() || !this.pending) return
    if (!this.trialLeaseOpen()) return this.checkModuleTrial(true)
    clearTimeout(this.trialTimer)
    const recovery: Dt2Change = { ...this.pending, undo: true }
    const sound = !!this.last?.identity.fx, machines = dt2CanSyncMachines(this.state.identity?.dt2Build)
    const active = this.state, version = this.portVersion
    this.set({ status: 'finishing', identity: active.identity, dt2Undo: true })
    try {
      await this.completeChange(false, sound, machines, true)
      await this.verifyChange(false)
    } catch (error) {
      if (version === this.portVersion && error instanceof UploadDeviceError && error.status.command === 'enter' &&
          error.status.result === 'unsafe' && error.status.phase === 'trial') {
        this.set({ ...active, notice: { tone: 'error', text: 'Stop playback, then try again.' } })
        this.keepModuleTrialAlive()
        return
      }
      this.pending = this.candidate = undefined
    }
    // Keep the Undo snapshot until the dialog's own inventory read confirms it.
    await this.read({ recovery, skipDisplay: true })
  }

  private async failed(error: unknown, saved: number, recovery?: Dt2Change) {
    if (error instanceof OtherTab) {
      this.setRead = undefined
      this.set({ status: 'busy', notice: { tone: 'error', text: error.message } })
      return
    }
    const cancelled = (this.abort?.signal.aborted && error === this.abort.signal.reason) || (error instanceof DOMException && error.name === 'AbortError')
    const progress = saved ? ' ' + saved + (saved === 1 ? ' change was' : ' changes were') + ' saved. Review the remaining changes before trying again.' : ''
    // Another sync can now own the progress display too.
    await this.read({ recovery, skipDisplay: error instanceof McTransferChanged || error instanceof OtherTransfer, notice: { tone: 'error', text: (cancelled ? 'Cancelled.' : explain(error)) + progress } })
  }
  cancel() { this.abort?.abort() }
  private async completeChange(save: boolean, sound: boolean, machines: boolean, undo = false) {
    const candidate = this.candidate
    if (!candidate) throw new McTransferChanged()
    const result = await this.syncCall(async call => {
      if (undo && !this.trialLeaseOpen()) throw new McTransferChanged()
      if (sound && save) await awaitDt2Fx(call, undefined, 'transfer', machines)
      const finished = await mcFinish(call, save, candidate)
      if (finished) this.candidate = undefined
      if (sound && !save && finished) await awaitDt2Fx(call, undefined, 'transfer', machines)
      return finished
    })
    if (!result) throw new Error('The Digitakt II stopped answering. Check the set on the unit.')
  }
  private async verifyChange(save: boolean): Promise<Dt2SetModule[]> {
    const change = this.pending!
    const expected = save ? change.after : change.before
    if (!await this.syncCall(async call => { await awaitDt2Saved(call, expected, change.base, save); return true }))
      throw new Error('Reconnect to check the modules on your Digitakt II.')
    this.pending = undefined
    return expected
  }
}

function explain(error: unknown) {
  // A full USB ring can lose the reply after the unit processed the command.
  // Retrying immediately can keep the abandoned upload alive with another HELLO.
  if (error instanceof UploadUnconfirmedError) {
    const command = error.upload?.command === 'leave' ? error.lastConfirmed?.command : error.upload?.command
    const action = command === 'accept' ? 'the save' : command === 'rollback' ? 'recovery' : 'the transfer'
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
