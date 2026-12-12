// SPDX-License-Identifier: GPL-3.0-or-later
// The site's one link to a Digitakt II, as octatrack-link.ts is to the Octatrack: the same state machine (ready →
// sending → trial → finishing → ready) and the members the shared pages call (connect, update and keep, liveSet), over
// the Modwerk base's USB MIDI SysEx link (dt2-link.ts) instead of WebUSB. A Keep writes the module to the +Drive
// (setstore.c), so a kept set survives a power cycle and a base update. One change is one trial on this base: a sync of
// several keeps all but the last at once and leaves the last on trial for keep() (or undo()).
import type { LinkState, SetChange } from '../elekloader/octatrack-link'
import { rememberInventory } from '../../config/inventory'
import { dt2Inventory } from './dt2-module-set'
import { dt2Build } from './dt2-base'
import { DT2_PORT, readDt2Identity, Dt2Refused, dt2Set, parseDt2Ident, readDt2LinkLog, withDt2, type Dt2Identity, type Dt2SetModule } from './dt2-link'
import { McRefused, mcFinish, mcModules, mcTry, mcUploadSession, type McCall, parseMcLoad, type McLoad, type McModules } from './mc-link'
import { findUnit, type MidiAccessLike } from './os-upgrade-midi'
import { browserMidi } from './usb-upgrade'

const IDENT = 0x01, LOAD = 0x23, BAD_REQUEST = 2, HISTORY = 150
/** The first base with `set` (link.c CMD_SET): the site can tell what is kept, so it can sync. */
const FIRST_SYNCING = [0, 2, 0]
const POLL_MS = 2000, PING_MS = 3000, TIMEOUT_MS = 2000
/** The set and the live modules are read again at least this often; between, only when the identity says they changed. */
const SET_MS = 30000

/** What changes in the identity when the set does: a module tried, kept, undone or switched on or off on the unit
 * changes the loader's live count or refusal, the running set's identity, or the kept set's state and generation. */
const setKey = (identity: Dt2Identity) => JSON.stringify([identity.baseVersion, identity.loader, identity.set, identity.stored])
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

export class Dt2Link {
  private state: LinkState
  private readonly listeners = new Set<() => void>()
  private access?: MidiAccessLike
  private users = 0
  private held = 0
  private timer?: ReturnType<typeof setTimeout>
  private ping?: ReturnType<typeof setInterval>
  /** Requests go out one at a time: the base answers one line. */
  private queue: Promise<unknown> = Promise.resolve()
  private abort?: AbortController
  /** The last read: what liveSet, the inventory and Status answer from. */
  private last?: Dt2Reading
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
    if (!this.request || this.access || this.state.status === 'connecting') return
    void this.granted().then(ok => { if (ok && !this.access && this.users > 0 && this.state.status !== 'connecting') void this.connect() })
  }

  readonly subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  readonly getState = () => this.state
  private set(state: LinkState) { this.state = state; for (const listener of this.listeners) listener() }
  private serial<T>(job: () => Promise<T>): Promise<T> { const run = this.queue.then(job); this.queue = run.catch(() => {}); return run }
  private call<T>(work: Parameters<typeof withDt2<T>>[2]): Promise<T | null> {
    return this.serial(() => this.access ? withDt2(this.access, TIMEOUT_MS, work) : Promise.resolve(null))
  }

  /** Reads the unit every two seconds while any view uses the link and MIDI is allowed. */
  start() {
    this.users++
    if (this.users === 1) { if (this.access) this.poll(); else this.autoConnect() }
    return () => { if (--this.users === 0) clearTimeout(this.timer) }
  }
  async connect() {
    if (!this.request) return
    this.set({ status: 'connecting' })
    try { this.access = await this.request() }
    catch (error) { this.set({ status: 'idle', notice: { tone: 'error', text: 'MIDI wasn’t allowed: ' + (error as Error).message } }); return }
    // The unit's ports come back after a restart (an OS update, a power cycle): read at once rather than at the next poll.
    const access = this.access as MidiAccessLike & { addEventListener?: (type: 'statechange', listener: () => void) => void }
    access.addEventListener?.('statechange', () => { if (this.users > 0 && !this.held) { clearTimeout(this.timer); void this.read() } })
    clearTimeout(this.timer)
    this.setRead = undefined
    await this.read()
  }
  retry() { this.setRead = undefined; return this.access ? this.read() : this.connect() }
  /** Probe the actual port again immediately before an OS send, while polling is held. */
  async checkInstall(access: MidiAccessLike, update: boolean) {
    const read = await readDt2Identity(access)
    if (!read && update) throw new Error('The Digitakt II no longer answers. Reconnect before updating.')
    if (read && dt2Build(read) === 'newer') throw new Error('This Digitakt II runs a newer base. Reload Modwerk before updating.')
  }
  /** Leaves the MIDI line to an OS update (Dt2BaseDialog): no reads until the returned release, once the one under way ends. */
  async hold() {
    this.held++
    this.setRead = undefined
    await this.queue
    let released = false
    // The install's send dialog asked for MIDI: once it hands the line back, the link takes it without another prompt.
    return () => { if (!released) { released = true; this.held--; if (!this.held) this.autoConnect() } }
  }
  /** The base's own log (base/diag.c), read on the line's queue between syncs, for a member who shares diagnostics
   * (Dt2Hub): null without a unit or an answer, while an OS update holds the line or a sync runs, and from a base
   * without the log. */
  async readLog() {
    if (!this.access || this.held || ['sending', 'trial', 'finishing'].includes(this.state.status)) return null
    try { return await this.call(call => readDt2LinkLog(call)) }
    catch (error) { if (error instanceof McRefused && error.status === BAD_REQUEST) return null; throw error }
  }
  /** The Octatrack's no-WebUSB report; MIDI has nothing to report. */
  noWebUsb() {}

  private poll() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.read().finally(() => { if (this.users > 0) this.poll() }), POLL_MS)
  }
  /** Identity and load every poll, between syncs only (a sync's own requests keep the unit's trial alive meanwhile).
   * The set and the live modules only when the identity changed or SET_MS has passed: Status reads lightly, two short
   * requests the base answers from memory. */
  private async read() {
    if (!this.access || this.held || ['sending', 'trial', 'finishing'].includes(this.state.status)) { if (this.users > 0) this.poll(); return }
    try {
      if (!findUnit(this.access, DT2_PORT)) { this.last = undefined; if (this.state.status !== 'idle') this.set({ status: 'idle', noDevice: true }); return }
      const read = await this.call(async call => {
        const payload = await call(IDENT)
        if (!payload) return null
        const identity = parseDt2Ident(payload)
        const optional = async <T>(read: () => Promise<T | null>) => { try { return await read() } catch (error) { if (error instanceof McRefused && error.status === BAD_REQUEST) return null; throw error } }
        const load = await optional(async () => { const p = await call(LOAD); return p && parseMcLoad(p) })
        const key = setKey(identity), last = this.last, now = Date.now()
        if (last && this.setRead?.key === key && now - this.setRead.at < SET_MS) return { identity, set: last.set, modules: last.modules, load }
        const set = atLeast(versionOf(identity), FIRST_SYNCING) ? await dt2Set(call) : null
        const modules = await optional(() => mcModules(call))
        this.setRead = { at: now, key }
        return { identity, set, modules, load }
      })
      if (['sending', 'trial', 'finishing'].includes(this.state.status)) return
      if (read?.set && read.set !== this.last?.set && read.set.every(module => module.sha))
        rememberInventory(dt2BaseName(read.identity), dt2Inventory(read.set))
      this.last = read ?? undefined
      if (read) this.history = [...this.history, { at: Date.now(), load: read.load }].slice(-HISTORY)
      if (!read) { this.set({ status: 'stock' }); return }
      const canSubmit = !!read.set
      const next: LinkState = { status: 'ready', identity: { canSubmit, dt2Build: dt2Build(read.identity), base: dt2BaseName(read.identity), model: 'Digitakt II' }, active: this.liveKey(), notice: this.state.status === 'ready' ? this.state.notice : undefined }
      if (JSON.stringify(next) !== JSON.stringify(this.state)) this.set(next)
    } catch (error) {
      if (error instanceof Dt2Refused) this.set({ status: 'busy', notice: { tone: 'error', text: STATUS_TEXT[error.status] ?? error.message } })
    } finally { if (this.users > 0) this.poll() }
  }
  /** What runs and is kept, as one key: a module switched on or off on the unit, kept or undone, changes it. */
  private liveKey() {
    return this.last?.set ? this.last.set.map(module => module.id + (module.on ? '+' : '-') + (module.live ? 'l' : '') + module.sha).join(',') : null
  }
  async liveSet() { return this.liveKey() ?? undefined }
  /** The live and kept modules with their kept packages' hashes, from the last read; undefined before one. */
  kept(): readonly Dt2SetModule[] | undefined { return this.last?.set ?? undefined }
  /** The last reading (identity, kept set, live modules, load), and the load history; undefined before one. */
  reading(): Dt2Reading | undefined { return this.last }
  loadHistory(): readonly { at: number; load: McLoad | null }[] { return this.history }

  /** Sends a sync: every change but the last tried and kept at once, the last left on trial until keep() or undo().
   * Resolves once the last runs on trial, or the sync failed (the notice says why). */
  async update(module: string, changes: readonly SetChange[]) {
    if (!changes.length || this.state.status !== 'ready' || !this.state.identity?.canSubmit) return
    const identity = this.state.identity, abort = this.abort = new AbortController()
    this.setRead = undefined
    const total = changes.length
    const sound = !!this.last?.identity.fx
    let trialOpen = false
    try {
      if (identity.dt2Build === 'newer') throw new Error('This Digitakt II runs a newer base. Reload Modwerk before syncing.')
      if (!sound && changes.some(change => change.data.length >= 80 && (change.data[76] & 0x80)))
        throw new Error('The selected effects require a base with a sound loader. Your set has not changed.')
      if (sound && identity.dt2Build !== 'preview' && identity.dt2Build !== 'current') throw new Error('This effect loader does not match the site.')
      for (const [i, change] of changes.entries()) {
        abort.signal.throwIfAborted()
        this.set({ status: 'sending', identity, module: change.module, progress: i / total })
        const tried = await this.call(async call => {
          const before = this.last?.identity
          // Do not open a trial on top of a boot restore. Check the identity
          // from the final reply in case the device changed during the wait.
          const read = sound ? await awaitDt2Fx(call, abort.signal, 'restore')
            : await call(IDENT).then(raw => raw && parseDt2Ident(raw))
          abort.signal.throwIfAborted()
          if (!read || read.set?.crc !== before?.set?.crc || read.set?.bytes !== before?.set?.bytes ||
              dt2Build(read) !== identity.dt2Build) throw new Error('The connected base changed. Read the unit again before syncing.')
          const result = await mcTry(call, change.data)
          trialOpen = !!result
          if (result && sound) await awaitDt2Fx(call, abort.signal)
          abort.signal.throwIfAborted()
          return result
        })
        if (!tried) throw new Error('The Digitakt II stopped answering.')
        if (i < total - 1) { this.set({ status: 'finishing', identity, module: change.module }); await this.endTrial(true, sound); trialOpen = false }
      }
      this.set({ status: 'trial', identity, module, progress: 1 })
      // The unit undoes a trial after ten seconds without a request: one every three while it waits.
      this.ping = setInterval(() => void this.call(call => mcUploadSession(call)).catch(() => {}), PING_MS)
    } catch (cause) {
      let error = cause
      if (trialOpen) {
        try { await this.endTrial(false, sound) } catch { error = new Error('Couldn’t confirm Undo. Reconnect and check the modules on your Digitakt II.') }
      }
      this.set({ status: 'ready', identity })
      const cancelled = error instanceof DOMException && error.name === 'AbortError'
      await this.read()
      this.set({ ...this.state, notice: { tone: 'error', text: cancelled ? 'Cancelled. The changes before it stay on your Digitakt II.' : explain(error) } })
    }
  }
  cancel() { this.abort?.abort() }
  /** The Octatrack's wait for its own USB reconnect: the Digitakt II never reconnects during a sync. */
  async reconnected() { return true }
  keep() { return this.finish(true) }
  undo() { return this.finish(false) }
  private async endTrial(keep: boolean, sound: boolean) {
    const result = await this.call(async call => {
      if (sound && keep) await awaitDt2Fx(call)
      const finished = await mcFinish(call, keep)
      if (sound && !keep && finished) await awaitDt2Fx(call)
      return finished
    })
    if (!result) throw new Error('The Digitakt II stopped answering. Check the set on the unit.')
  }
  private async finish(keep: boolean) {
    if (this.state.status !== 'trial') return
    clearInterval(this.ping)
    const identity = this.state.identity
    this.set({ status: 'finishing', identity, module: this.state.module })
    try {
      await this.endTrial(keep, !!this.last?.identity.fx)
      this.set({ status: 'ready', identity, notice: { tone: 'success', text: keep ? 'Kept on your Digitakt II. It starts with these modules after a power cycle.' : 'Undone. Your Digitakt II runs what it ran before.' } })
    } catch (error) { this.set({ status: 'ready', identity, notice: { tone: 'error', text: explain(error) } }) }
    let notice = this.state.notice
    await this.read()
    if (keep && notice?.tone === 'success' && this.last?.identity.stored && !['saved', 'restored'].includes(this.last.identity.stored.result))
      notice = { tone: 'error', text: 'Couldn’t confirm the +Drive save. Check the set on your unit before switching it off.' }
    this.set({ ...this.state, notice })
  }
}

function explain(error: unknown) {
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
