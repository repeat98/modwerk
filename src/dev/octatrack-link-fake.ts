// SPDX-License-Identifier: GPL-3.0-or-later
// A pretend Octatrack for the link's tests and the dev previews
// (`?preview=usb-link`, `?preview=base-install`): enumerates like the base, answers IDENTIFY with
// real bytes, and runs the upload session's phases with no device behind them.
import type { Inventory, InventoryTarget } from '../config/inventory.ts'
import { sha } from '../engine/elektron/bytes.ts'
import { depackSection } from '../engine/elektron/codec/depack.ts'
import { ELEKTRON_VENDOR_ID, OCTATRACK_PRODUCT_ID, OctatrackLink, type LinkDevice, type LinkSession, type LinkUsb } from '../engine/elekloader/octatrack-link.ts'
import { UPLOAD_TIMEOUT_MAX_MS, UploadDeviceError, UploadUnconfirmedError } from '../engine/elekloader/upload-session.ts'
import { MWVS_STATUS_BYTES, MWVS_STATUS_REQUEST } from '../engine/elekloader/card-write.ts'
import { SELFTEST_BYTES, VENDOR_CLASS, VENDOR_PROTOCOL, VENDOR_SUBCLASS, VendorTransportError } from '../engine/elekloader/upload-usb.ts'
import { UPLOAD_CHUNK, type UploadPhaseName, type UploadResultName, type UploadStatus } from '../engine/elekloader/upload-wire.ts'
import { publishedBinding as baseBinding } from '../engine/elekloader/octatrack-publication.ts'
import { runtimeId } from '../engine/elekloader/module-set.ts'

/** The published base, so the pretend unit is a tester who is up to date (older bases are told to update). */
export const FAKE_BASE: string = baseBinding.identity
const ascii = (text: string) => Array.from(text, char => char.charCodeAt(0))
/** IDENTIFY as sdk/runtime/upload/vendor.c sends it: version 1, can submit, limits, base, model. */
const identityBytes = (base: string) => Uint8Array.from([...ascii('MWUI'), 1, 1, 0, 1, 0x10, 0x34, 0, 0x98, 0, 0, 0, 0,
  ...Array.from({ length: 32 }, (_, i) => parseInt(base.slice(2 * i, 2 * i + 2), 16)), ...ascii('OCTATRACK MKII'), 0, 0, ...new Array(8).fill(0)])
/** The base a RAM boot image stands for here: its hash (a real base's identity is its build's). */
export const fakeBaseOf = (image: Uint8Array) => sha(image)

type Listener = (event: { device: LinkDevice }) => void
export interface FakeUnit {
  usb: LinkUsb
  plug(kind?: 'base' | 'stock'): void
  unplug(): void
  /** Another tab or app holds the interface. */
  taken: boolean
  playing: boolean
  /** The kept set's digest; the base's own while nothing is loaded. */
  active: string
  /** The base the unit runs (IDENTIFY), and the one in its NOR: a RAM boot changes the first, a USB base update both. */
  base: string
  flashed: string
  /** The base runs out of RAM although NOR holds the same one (just after it saved itself on two slots): its gate
   * does not read the mailbox either, so an armed trial restarts it from NOR first. */
  fromRam?: boolean
  /** What the base stages (HELLO's capacity); 262144 when unset. */
  capacity?: number
  /** The base writes its own container to NOR over USB (capability feature bit 8, flash.c). */
  updatesBase: boolean
  /** Whole-set transaction capability (512), opt in in lifecycle tests. */
  moduleSets: boolean
  /** What the unit has, and what a staged load would make it (taken on Keep). */
  installed: Inventory
  pending?: Inventory
  /** Project references for the missing-module preview; resolved modules disappear after Keep. */
  project?: { id: string; name: string }[]
  /** A transaction a session left staged when its reply went missing: only a session that adopts it can cancel it. */
  staged?: boolean
  /** A published candidate whose page closed during its trial (its digest): only a session that adopts it can roll it back. */
  orphan?: string
  orphanTransaction?: number
  bootSession?: string
  /** Previews only: a passed self-test with the set saved on the card, and live meters (requests 21 and 30). */
  status?: boolean
  /** Optional LCD frames for the local Screen preview. */
  screen?: () => Promise<DataView>
  /** The loader refuses the next load with this reason (loader.h runtime_refusal), as the base's record reports it. */
  refusal?: number
  /** With refusal 7, the effect slot that runs the module, as base 0.8.2 reports it (1-8 FX1 of T1-T8, 9-16 FX2). */
  inUseSlot?: number
  /** With any other refusal, the change of the set it is about, as bases after 0.8.10 report it (from 1). */
  refusedPlace?: number
  /** What its record says keeps a change from beginning (runtime.h MACHINE_BUSY_*, the track above), as base 0.8.2
   * reports it beside an `unsafe` (set `playing` too). */
  busy?: number
  /** This start's restore has not run: the base rejects every change with no loader refusal, its record's `saved` 0
   * (modset.c modwerk_modset_check_set). */
  restoring?: boolean
  /** The last Keep's card write failed and is retried: the base rejects every change with no loader refusal, its
   * record's `saved` 8 (modset.c modwerk_modset_check_set). */
  saveFailed?: boolean
  /** The restore ran while the set was on its way: the record's `saved` says how it went (1 all, 6 or 10 part of it), with
   * modules live by the time it is read. */
  restoredMeanwhile?: number
  /** The last Keep's card save is still pending: MWVS status (request 36) answers with bit 4 set. */
  saving?: boolean
  /** The loader refuses the next publications with this reason, after staging (a resident controller quiescing: 5);
   * the base then drops the staged package. */
  publishRefusal?: number
  /** The running base refuses to write its own container with this reason (flash.h flash_refusal); its record reports
   * 100 + it, as dsp.c does. */
  writeRefusal?: number
  /** Writes of its own container that fail their verify (flash.h FLASH_WRITE, record 107): NOR is left without a
   * base ('') and the unit stays up from RAM for another try. */
  writeFails?: number
  /** Writes during which USB drops: the write finishes on the unit, the reply is lost, and the replugged unit's
   * reset rolls the lost session back, which restarts it on NOR (flash.c f_restore). */
  writeDropouts?: number
  /** Stagings of its own container whose reply is lost before the write: nothing is written, the unit runs on. */
  stageLosses?: number
  /** The restart after a saved write hangs at the logo (a DSP stalled while the base was sent does not park): the unit
   * goes away and comes back only when plugged again, as after a power cycle. */
  restartHangs?: boolean
  /** RAM boots whose restart loses USB: the unit runs the new base but stays away until plugged again, as only a power
   * cycle (which starts the flashed base) brings it back. */
  bootHangs?: number
  /** SLOTS (request 39, flash.h): the base's two-slot record; absent, the base stalls it as one before the two slots.
   * A base that answers it writes another base's container into its spare slot and restarts once onto it, and its own
   * (after the trial) while it runs on, without a restart (flash.c); one that does not restarts after writing itself. */
  slots?: Uint8Array
  /** Rollbacks the loader cannot switch yet (an effect's code still being published): the controller stays in recovery. */
  stuck?: number
  /** The runtime ids (hex) of the modules the kept runtime packages installed, as INVENTORY lists them, and each kept
   * package in order: + installed, - removed. */
  modules: string[]
  kept: string[]
  /** DIAG version 3 (request 4): frames, refusals, resets, primes, completions and abandons; absent, it stalls. */
  ep0?: number[]
  /** The computer or cable fails every CHUNK transfer carrying more payload bytes than this: the first CHUNK's data
   * stage never arrives, the browser reports a transfer error and the transaction stays staged (`staged`). */
  stallAbove?: number
  /** Each staging's CHUNK payload size and the bytes it got through, in order. */
  stagings: { chunk: number; data: Uint8Array }[]
  /** IN USE (request 44, capability feature bit 14, base 0.8.5 on, elekloader/in_use.h): what the base answers for each
   * installed module (its runtime id, hex) after one PENDING; a module not listed is in use nowhere. Absent: a base
   * before it (no capability bit, the request stalls). `held` is byte 13 (1 effect, 2 Parts, 4 page, 8 elsewhere). */
  inUse?: Record<string, { refusal: number; held: number; slots?: number; parts?: number[] }>
  /** IN USE reads fail in transfer, or BUSY: the sync goes ahead as without them. */
  inUseFails?: 'transfer' | 'busy'
  /** IN USE requests the unit received (wValue each), for tests. */
  inUseAsked?: number[]
}

export function fakeUnit(kind: 'base' | 'stock' | 'none' = 'base'): FakeUnit {
  const listeners = { connect: new Set<Listener>(), disconnect: new Set<Listener>() }
  const make = (base: boolean): LinkDevice => {
    const alternates = (interfaceClass: number, interfaceSubclass: number, interfaceProtocol: number, endpoints: unknown[] = []) =>
      [{ interfaceClass, interfaceSubclass, interfaceProtocol, endpoints }]
    const interfaces = [{ interfaceNumber: 0, alternates: alternates(8, 6, 0x50, [1, 2]) },
      ...base ? [{ interfaceNumber: 5, alternates: alternates(VENDOR_CLASS, VENDOR_SUBCLASS, VENDOR_PROTOCOL) }] : []]
    const device = {
      opened: false, configuration: { interfaces }, vendorId: ELEKTRON_VENDOR_ID, productId: OCTATRACK_PRODUCT_ID,
      async open() { device.opened = true }, async close() { device.opened = false },
      async selectConfiguration() {},
      async claimInterface() { if (unit.taken) throw new DOMException('Unable to claim interface.', 'NetworkError') },
      async releaseInterface() {},
      async controlTransferOut() { return { status: 'stall', bytesWritten: 0 } },
      async controlTransferIn(setup: { request: number; value: number }) {
        if (setup.request === 3) return { status: 'ok', data: new DataView(identityBytes(unit.base).buffer) }
        if (setup.request === 29) { // CAPABILITIES, MWCP v1 as the published base answers (loader.c, ep0.c): ABI 10, its feature bits, 128 sites and copies
          const caps = new DataView(new ArrayBuffer(12)); caps.setUint32(0, 0x4d574350); caps.setUint8(4, 1); caps.setUint8(5, 10)
          caps.setUint16(6, 7 | 128 | (unit.updatesBase ? 256 : 0) | (unit.moduleSets ? 512 : 0) | 1024 | 2048 | 4096 | (unit.screen ? 8192 : 0) | (unit.inUse ? 16384 : 0)); caps.setUint16(8, 128); caps.setUint16(10, 128)
          return { status: 'ok', data: caps }
        }
        if (setup.request === 7 && unit.screen) return { status: 'ok', data: await unit.screen() }
        if (setup.request === 38 && unit.moduleSets) {
          const bytes = new Uint8Array(40), view = new DataView(bytes.buffer)
          view.setUint32(0, 0x4d575344); view.setUint8(4, 1); view.setUint8(5, 1); view.setUint16(6, unit.modules.length)
          const digest = sha(new TextEncoder().encode(JSON.stringify([...unit.modules].sort())))
          bytes.set(Uint8Array.from({ length: 32 }, (_, i) => parseInt(digest.slice(2 * i, 2 * i + 2), 16)), 8)
          return { status: 'ok', data: view }
        }
        if (setup.request === 14 && unit.project) {
          const page = unit.project.filter(item => !unit.installed.moduleIds.includes(item.id)).slice(setup.value, setup.value + 13)
          const data = new Uint8Array(4 + 24 * page.length), view = new DataView(data.buffer)
          data.set([0x4d, 0x57, 0x4d, page.length])
          page.forEach((item, i) => {
            view.setUint32(8 + 24 * i, Number.parseInt(sha(new TextEncoder().encode(item.id)).slice(0, 8), 16))
            data.set(new TextEncoder().encode(item.name).subarray(0, 16), 12 + 24 * i)
          })
          return { status: 'ok', data: view }
        }
        if (setup.request === 39 && unit.slots) return { status: 'ok', data: new DataView(unit.slots.slice().buffer) }
        if (setup.request === 4 && unit.ep0) {
          const diag = new DataView(new ArrayBuffer(68)); diag.setUint32(0, 0x4d575544); diag.setUint8(4, 3)
          ;[3, 4, 5, 6, 7, 14, 9].forEach((word, i) => diag.setUint32(8 + 4 * word, unit.ep0![i] ?? 0))
          return { status: 'ok', data: diag }
        }
        if (setup.request === 27) { // INVENTORY, 13 a page from wValue: no DSP code, no name
          const page = unit.modules.slice(setup.value, setup.value + 13), list = new DataView(new ArrayBuffer(4 + 24 * page.length))
          ;[0x4d, 0x57, 0x49, page.length].forEach((byte, i) => list.setUint8(i, byte))
          page.forEach((id, i) => { list.setUint8(4 + 24 * i, 0xff); list.setUint32(8 + 24 * i, Number.parseInt(id, 16)) })
          return { status: 'ok', data: list }
        }
        if (setup.request === 44 && unit.inUse) { // IN USE: PENDING once, then the answer (in_use.h's MWIU reply)
          if (unit.inUseFails === 'transfer') return { status: 'babble' }
          const reply = new DataView(new ArrayBuffer(24)), entry = setup.value & 0xff, how = setup.value >> 8, id = unit.modules[entry]
          ;(unit.inUseAsked ??= []).push(setup.value)
          const first = unit.inUseAsked.filter(value => value === setup.value).length % 2 === 1
          reply.setUint32(0, 0x4d574955); reply.setUint8(4, 1); reply.setUint8(6, how); reply.setUint8(7, entry)
          reply.setUint8(5, unit.inUseFails === 'busy' ? 3 : first ? 0 : id === undefined ? 2 : 1)
          if (!first && id !== undefined && unit.inUseFails !== 'busy') {
            const held = unit.inUse[id] ?? { refusal: 0, held: 0 }
            reply.setUint32(8, Number.parseInt(id, 16)); reply.setUint8(12, held.refusal); reply.setUint8(13, held.held)
            reply.setUint16(14, held.slots ?? 0); (held.parts ?? []).forEach((byte, i) => reply.setUint8(16 + i, byte))
          }
          return { status: 'ok', data: reply }
        }
        if (setup.request === MWVS_STATUS_REQUEST && (unit.status || unit.saving)) { // the preview saves immediately unless the card write failed
          const status = new DataView(new ArrayBuffer(MWVS_STATUS_BYTES))
          status.setUint32(0, 0x4d575653); status.setUint8(4, 1)
          if (unit.saveFailed) status.setUint8(7, 16 | 32) // still pending after the failed write
          else if (unit.saving) status.setUint8(7, 16)
          return { status: 'ok', data: status }
        }
        if (setup.request === 30 && unit.status) { // MWLD v1: CPU, tracks 5-8 and its peak, tracks 1-4 and its peak, per mille
          const load = new DataView(new ArrayBuffer(48)), ticks = Math.floor(Date.now() / 20) >>> 0, wave = (phase: number) => Math.round(80 * Math.sin(Date.now() / 9000 + phase))
          load.setUint32(0, 0x4d574c44); load.setUint8(4, 1); load.setUint8(5, 7); load.setUint16(6, 48); load.setUint32(8, ticks); load.setUint32(12, ticks * 3)
          ;[16, 20, 24].forEach(offset => load.setUint32(offset, ticks))
          ;[380 + wave(0), 520 + wave(2), 640, 260 + wave(4), 410].forEach((value, i) => load.setUint32(28 + 4 * i, value))
          return { status: 'ok', data: load }
        }
        const refusal = unit.refusal ?? unit.publishRefusal ?? (unit.restoring || unit.saveFailed || unit.busy !== undefined ? 0 : undefined) ?? (unit.writeRefusal ? 100 + unit.writeRefusal : unit.flashed === '' ? 107 : undefined)
        if (setup.request === 21 && unit.status && refusal === undefined) { // passed, peaks, saved on the card and read back
          const record = new DataView(new ArrayBuffer(SELFTEST_BYTES)), count = unit.installed.moduleIds.length
          ;[[0, 2], [3, count], [7, 410], [8, 655], [9, 470], [14, 47900], [15, 7], [16, count], [17, count]].forEach(([at, value]) => record.setUint32(4 * at, value))
          return { status: 'ok', data: record }
        }
        if (setup.request !== 21 || refusal === undefined) return { status: 'stall' }
        const record = new DataView(new ArrayBuffer(SELFTEST_BYTES)) // the base's record, idle, with its last refusal
        record.setUint32(92, (refusal | (unit.inUseSlot ?? unit.refusedPlace ?? 0) << 16 | (unit.busy ?? 0) << 24) >>> 0)
        if (unit.saveFailed) record.setUint32(60, 8) // saved: the last write failed
        if (unit.restoredMeanwhile) { record.setUint32(60, unit.restoredMeanwhile); record.setUint32(68, 40) } // saved, live
        return { status: 'ok', data: record }
      },
    }
    return device
  }
  let device: LinkDevice | undefined = kind === 'none' ? undefined : make(kind === 'base')
  const unit: FakeUnit = {
    taken: false, playing: false, installed: { moduleIds: [], removedStockFx: [] }, active: FAKE_BASE, modules: [], kept: [], stagings: [],
    base: FAKE_BASE, flashed: FAKE_BASE, updatesBase: true, moduleSets: false,
    usb: {
      async requestDevice() { if (!device) throw new DOMException('No device selected.', 'NotFoundError'); return device },
      async getDevices() { return device ? [device] : [] },
      addEventListener(type, listener) { listeners[type].add(listener) },
      removeEventListener(type, listener) { listeners[type].delete(listener) },
    },
    plug(next = 'base') { device = make(next === 'base'); for (const listener of listeners.connect) listener({ device }) },
    unplug() { const gone = device; device = undefined; if (gone) for (const listener of listeners.disconnect) listener({ device: gone }) },
  }
  return unit
}

/** The upload session's phases without frames. `delay` paces each step for the preview; tests use 0. */
export function fakeSession(unit: FakeUnit, delay = 0) {
  const wait = () => new Promise(resolve => setTimeout(resolve, delay))
  return async (_transport?: unknown, _base?: string, options: { timeoutMs?: number } = {}): Promise<LinkSession> => {
    if ((options.timeoutMs ?? 0) > UPLOAD_TIMEOUT_MAX_MS) throw new Error('Upload timeout must be at most ' + UPLOAD_TIMEOUT_MAX_MS + ' ms.') // as UploadSession.connect
    let status: UploadStatus = { command: 'hello', transaction: 0, result: 'ok', phase: unit.staged ? 'receiving' : unit.orphan ? 'trial' : 'normal', activeKnown: true, generation: unit.orphan ? 1 : 0,
      lastTransaction: unit.orphan ? unit.orphanTransaction ?? 7 : 0, currentTransaction: unit.orphan ? unit.orphanTransaction ?? 7 : 0, received: 0, capacity: unit.capacity ?? 262144, base: unit.base, session: unit.bootSession ?? '00'.repeat(32),
      active: unit.orphan ?? unit.active }
    let staged = unit.active, owned = false, trusted = true, data: Uint8Array | undefined
    // The base a staged container holds: its section's image. A base before the two slots writes only itself.
    const written = () => unit.slots ? fakeBaseOf(depackSection(data!.subarray(0x12))) : unit.base
    const step = async (phase: UploadPhaseName, refuse?: UploadResultName) => {
      await wait()
      if (refuse) throw new UploadDeviceError(status = { ...status, result: refuse })
      status = { ...status, phase, result: 'ok' }
      return status
    }
    await wait()
    return {
      get status() { return status }, get connectionTrusted() { return trusted },
      async stage(pkg, { signal, progress, chunk = UPLOAD_CHUNK } = {}) {
        if (unit.playing) return step('normal', 'unsafe')
        if (unit.refusal || unit.restoring || unit.saveFailed) return step('normal', 'rejected')
        if (unit.stageLosses && String.fromCharCode(...pkg.data.subarray(0, 4)) === 'ELEK' && unit.stageLosses-- > 0) { await wait(); throw new UploadUnconfirmedError('hello was not confirmed', status) }
        if (unit.stallAbove !== undefined && chunk > unit.stallAbove) { // ENTER and BEGIN went through; the first CHUNK did not
          await wait(); unit.staged = true; trusted = false
          status = { ...status, phase: 'receiving', received: 0, currentTransaction: status.lastTransaction + 1, lastTransaction: status.lastTransaction + 1 }
          throw new UploadUnconfirmedError('chunk was not confirmed; no further commands will be sent on this connection.', status,
            new VendorTransportError('The submission failed without a device refusal.'), { command: 'chunk', chunkOffset: 0 })
        }
        staged = pkg.sha256; data = pkg.data
        for (let sent = 0; sent < pkg.data.length;) {
          if (signal?.aborted) { status = { ...status, phase: 'normal' }; throw new DOMException('Module staging cancelled.', 'AbortError') }
          await wait()
          sent = Math.min(pkg.data.length, sent + chunk); progress?.(sent, pkg.data.length)
        }
        unit.stagings.push({ chunk, data: pkg.data.slice() })
        return step('verified')
      },
      activate: async () => {
        const container = !!data && String.fromCharCode(...data.subarray(0, 4)) === 'ELEK'
        if (unit.publishRefusal || container && unit.writeRefusal) { await wait(); throw new UploadDeviceError(status = { ...status, phase: 'ready', result: 'backend' }) } // the package dropped
        if (container && unit.writeFails && unit.writeFails-- > 0) { unit.flashed = ''; await wait(); throw new UploadDeviceError(status = { ...status, phase: 'recovery', result: 'needs-recovery', activeKnown: false }) }
        if (container && unit.writeDropouts && unit.writeDropouts-- > 0) {
          const target = written(), restarts = !unit.slots || target !== unit.base
          unit.flashed = target; unit.unplug()
          setTimeout(() => { unit.plug('base'); if (restarts) setTimeout(() => { unit.base = unit.active = target; unit.unplug(); unit.plug('base') }, delay + 500) }, delay + 100)
          throw new UploadUnconfirmedError('The activation reply was lost.', status)
        }
        // Publication makes the staged package the active one (upload.c mu_publish), a base's container as well.
        const published = status = { ...await step('pending'), active: staged, generation: status.generation + 1, currentTransaction: 7, lastTransaction: 7 }
        // A RAM boot image (boot.c): the unit restarts half a second on. Only the flashed base's gate reads the mailbox, so
        // armed from a base running out of RAM it comes back on the flashed one; from that one, on the image's base.
        if (data && data.length >= 4 && new DataView(data.buffer, data.byteOffset).getUint32(0) === 0x4fefffe4) {
          const next = unit.base === unit.flashed && !unit.fromRam ? fakeBaseOf(data) : unit.flashed
          setTimeout(() => { unit.base = unit.active = next; unit.fromRam = false; unit.unplug(); if (!(unit.bootHangs && unit.bootHangs-- > 0)) unit.plug('base') }, delay)
        }
        return published
      },
      startTrial: async () => status = { ...await step('trial'), active: staged },
      holdTrial: () => step('pending', unit.playing ? 'unsafe' : undefined),
      accept: async () => {
        await step('ready'); unit.active = status.active!; unit.orphan = undefined; unit.installed = unit.pending ?? unit.installed; unit.pending = undefined
        if (data && String.fromCharCode(...data.subarray(0, 4)) === 'ELEK') { // a base written to NOR (flash.c)
          const target = written()
          unit.flashed = target
          if (unit.slots) { unit.slots = unit.slots.slice(); unit.slots[4] = 1 } // two slots now
          if (unit.restartHangs) setTimeout(() => { unit.base = unit.active = target; unit.unplug() }, delay)
          else if (!unit.slots || target !== unit.base) setTimeout(() => { unit.base = unit.active = target; unit.unplug(); unit.plug('base') }, delay)
          return status
        }
        const apply = (pkg: Uint8Array) => {
          const view = new DataView(pkg.buffer, pkg.byteOffset), id = view.getUint32(28).toString(16).padStart(8, '0')
          const removes = !view.getUint32(8) && !view.getUint32(20) && !view.getUint32(24) && (view.getUint16(4) < 5 || !view.getUint32(32))
          unit.modules = unit.modules.filter(item => item !== id).concat(removes ? [] : [id]); unit.kept.push((removes ? '-' : '+') + id)
        }
        unit.status ??= true
        if (data && String.fromCharCode(...data.subarray(0, 4)) === 'MWRM') apply(data)
        else if (data && String.fromCharCode(...data.subarray(0, 4)) === 'MWMS') {
          const view = new DataView(data.buffer, data.byteOffset)
          for (let i = 0, at = 80; i < view.getUint16(6); i++) {
            const length = view.getUint32(at); apply(data.subarray(at + 4, at + 4 + length)); at += 4 + Math.ceil(length / 4) * 4
          }
        }
        return status
      },
      rollback: async () => {
        if (unit.stuck && unit.stuck-- > 0) return step('recovery', 'needs-recovery')
        if (unit.orphan && !owned) throw new Error('This client does not own a staged transaction.')
        unit.orphan = undefined; unit.pending = undefined; return status = { ...await step('ready'), active: unit.active }
      },
      adopt: () => owned ||= ['receiving', 'pending', 'trial', 'recovery', 'publishing'].includes(status.phase),
      cancel: async () => {
        if (unit.staged && !owned) throw new Error('This client does not own a staged transaction.')
        unit.staged = false; return step('normal')
      },
      leaveUploadMode: () => step('normal'),
    }
  }
}

/**
 * Dev previews (`?preview=usb-link|base-install&unit=base|stock|none|unsupported`): the link against a pretend
 * unit, driven from the console through `modwerkUsbPreview`: plug('base' | 'stock'), unplug(),
 * playing = true, taken = true. Add `inventory=empty` for a freshly installed base and `missing=project` for
 * a project needing E-Verb, Euclid, Air Chorus and TapeHead, `status=old` for a base without a self-test record or live load,
 * and `refusal=7` for a sync the loader refuses (a module in use).
 * There is no pretend base build: a preview must never save a file
 * that looks like firmware.
 */
/** Feed existing documentation captures through the same USB decoder, pop-out and recorder as a real unit. */
function sampleScreens() {
  const urls = [
    new URL('../../sdk/octatrack/modules/synth/media/ot-location.png', import.meta.url),
    new URL('../../sdk/octatrack/modules/synth/media/ot-controls.png', import.meta.url),
    new URL('../../sdk/octatrack/modules/synth/media/ot-voices.png', import.meta.url),
  ]
  const frames = new Map<number, DataView>()
  return async () => {
    const index = Math.floor(performance.now() / 2000) % urls.length
    const cached = frames.get(index)
    if (cached) return cached
    const source = new Image()
    source.src = urls[index].href
    await source.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 128; canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(source, 0, 0, 128, 64)
    const pixels = ctx.getImageData(0, 0, 128, 64).data, frame = new Uint8Array(1028)
    frame.set(ascii('MWLC'))
    for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
      if (pixels[4 * (128 * y + x)] > 127) frame[4 + 8 * x + 7 - (y >> 3)] |= 1 << (y & 7)
    }
    const view = new DataView(frame.buffer)
    frames.set(index, view)
    return view
  }
}
export function previewKit() {
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
  const params = new URLSearchParams(window.location.search), kind = params.get('unit')
  if (kind === 'unsupported') return { link: new OctatrackLink(null) }
  const unit = fakeUnit(kind === 'stock' || kind === 'none' ? kind : 'base')
  unit.installed = { moduleIds: params.get('inventory') === 'empty' ? [] : ['everb', 'airwindows-chorus', 'poly8'], removedStockFx: [] }
  unit.status = params.get('status') !== 'old'
  unit.moduleSets = true // the published base syncs a whole set at once; without it a set adding two modules asks for a base update
  if (params.get('preview') === 'screen') unit.screen = sampleScreens()
  // &base=older: a unit on an older base, so the base dialog offers the update over USB; &slots=one|two: what the
  // base's SLOTS says (one copy: Send, Restart, Save; two slots: Send, Save, Restart), absent for a base before them.
  if (params.get('base') === 'older') unit.base = unit.flashed = unit.active = 'aa'.repeat(32)
  const slots = params.get('slots')
  if (slots === 'one' || slots === 'two') {
    unit.slots = new Uint8Array(24)
    unit.slots.set([0x4d, 0x57, 0x53, 0x53, slots === 'two' ? 1 : 0, slots === 'two' ? 0 : 0xff])
  }
  // &refusal=7: the loader refuses every sync with this reason (loader.h runtime_refusal), so a failed sync and its
  // Copy details, Save report and Report a problem can be looked at; `modwerkUsbPreview.refusal = 0` lets syncs through.
  const refusal = Number(params.get('refusal'))
  if (Number.isInteger(refusal) && refusal > 0) unit.refusal = refusal
  if (params.get('missing') === 'project') unit.project = [{ id: 'everb', name: 'E-Verb' }, { id: 'euclid', name: 'Euclid' }, { id: 'airwindows-chorus', name: 'Air Chorus' }, { id: 'tapehead', name: 'TapeHead' }]
  Object.assign(window, { modwerkUsbPreview: unit })
  return {
    link: new OctatrackLink(unit.usb, fakeSession(unit, 60)),
    // A pretend load and inventory, so the whole flow can be clicked through.
    prepareUpdate: async (target: InventoryTarget) => {
      await wait(400)
      const before = unit.installed.moduleIds
      unit.pending = { moduleIds: target.moduleIds, removedStockFx: target.removedStockFx ?? [] }
      // One pretend package per module that comes or goes, as the base takes a whole set: an MWRM header with an image
      // size (none for a removal) and the module's runtime id. Each load stages different bytes, so the unit's active
      // digest (and the inventory read after Keep) changes.
      const changed = [...target.moduleIds.filter(id => !before.includes(id)), ...before.filter(id => !target.moduleIds.includes(id))]
      const ids = changed.length ? changed : target.moduleIds.slice(0, 1), text = new TextEncoder().encode(JSON.stringify(unit.pending))
      return { name: target.name, changes: ids.map(id => {
        const data = new Uint8Array(32 + Math.ceil(160 * 1024 / ids.length / 4) * 4), view = new DataView(data.buffer)
        view.setUint32(0, 0x4d57524d); view.setUint16(4, 4); view.setUint32(28, Number.parseInt(runtimeId(id), 16))
        if (target.moduleIds.includes(id)) view.setUint32(8, data.length - 32)
        data.set(text.subarray(0, data.length - 32), 32)
        return { module: id, data }
      }) }
    },
    readInventory: async () => { await wait(150); return structuredClone(unit.installed) },
  }
}
