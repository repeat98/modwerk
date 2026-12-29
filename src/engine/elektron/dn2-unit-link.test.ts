// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { sha, toHex } from '../../../vendor/elekloader/kit/src/bytes.ts'
import { UploadUnconfirmedError } from '../elekloader/upload-session'
import { digestBytes, UPLOAD_HEADER, UploadCommand, UploadPhase } from '../elekloader/upload-wire'
import { LINK_COMMANDS, LINK_HEADER, pack7, u32, unpack7 } from './dn2-link'
import { Dn2ConnectionChangedError, Dn2MidiBusyError, Dn2UnitLink } from './dn2-unit-link'
import type { MidiIn, MidiOut } from './os-upgrade-midi'

const base = '44'.repeat(32)
const oldSet = '65'.repeat(32)
const data = Uint8Array.of(1, 2, 3)
const pkg = { base, data, sha256: sha(data) }
const legacyIdent = [1, 40, 0, 70].flatMap(u32)

class MidiAccess extends EventTarget {
  inputs = new Map<string, MidiIn>()
  outputs = new Map<string, MidiOut>()

  use(unit?: ReturnType<typeof device>) {
    this.inputs.clear()
    this.outputs.clear()
    if (unit) {
      this.inputs.set(unit.input.id, unit.input)
      this.outputs.set(unit.output.id, unit.output)
    }
    this.dispatchEvent(new Event('statechange'))
  }
}

class MidiLocks {
  readonly names: string[] = []
  private readonly tails = new Map<string, Promise<unknown>>()

  request<T>(name: string, options: LockOptions, run: () => Promise<T>): Promise<T> {
    this.names.push(name)
    const pending = (this.tails.get(name) ?? Promise.resolve()).then(() => {
      options.signal?.throwIfAborted()
      return run()
    })
    this.tails.set(name, pending.catch(() => {}))
    return pending
  }
}

function reply(request: readonly number[], payload: readonly number[]) {
  return Uint8Array.from([...LINK_HEADER, request[6], request[7] | 0x40, 0, ...payload, 0xf7])
}

function device(identPayload = legacyIdent) {
  const sent: number[][] = []
  const uploadCalls: number[] = []
  const state = { phase: 'normal', generation: 0, transaction: 0, received: 0, active: oldSet, digest: '' }
  const input: MidiIn = { id: 'in', name: 'Elektron Digitone II', onmidimessage: null }
  const output: MidiOut = { id: 'out', name: 'Elektron Digitone II', send(request) {
    sent.push(request)
    const receive = input.onmidimessage
    const deliver = (bytes: Uint8Array) => receive?.({ data: bytes })
    if (request[7] === LINK_COMMANDS.ident) {
      if (!unit.onIdent) deliver(reply(request, unit.identPayload))
      else unit.onIdent(request, deliver)
      return
    }
    expect(request[7]).toBe(LINK_COMMANDS.upload)
    const frame = unpack7(Uint8Array.from(request.slice(8, -1)))
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
    const command = view.getUint16(6), transaction = view.getUint32(8)
    uploadCalls.push(command)
    if (unit.interrupt?.(command, 'before')) return
    switch (command) {
      case UploadCommand.enter: state.phase = state.phase === 'trial' ? 'pending' : 'ready'; break
      case UploadCommand.begin:
        state.transaction = transaction
        state.phase = 'receiving'
        state.digest = toHex(frame.subarray(80, 112))
        break
      case UploadCommand.chunk: state.received += frame.length - UPLOAD_HEADER - 4; break
      case UploadCommand.verify: state.phase = 'verified'; break
      case UploadCommand.commit: state.phase = 'pending'; state.active = state.digest; state.generation++; break
      case UploadCommand.leave: state.phase = 'trial'; break
      case UploadCommand.accept: state.phase = 'ready'; break
      case UploadCommand.rollback: state.phase = 'ready'; state.active = oldSet; state.generation++; break
    }
    const body = new Uint8Array(144), response = new DataView(body.buffer)
    response.setUint32(0, 0x4d575552)
    response.setUint16(4, 1)
    response.setUint16(6, command)
    response.setUint32(8, transaction)
    response.setUint32(12, 128)
    const phase = UploadPhase.findIndex(value => value === state.phase)
    ;[0, phase, 1, state.generation, state.transaction, state.transaction, state.received, 262144]
      .forEach((value, i) => response.setUint32(16 + 4 * i, value))
    body.set(digestBytes(base), 48)
    body.fill(0x53, 80, 112)
    body.set(digestBytes(state.active), 112)
    if (!unit.interrupt?.(command, 'after')) deliver(reply(request, pack7(body)))
  } }
  const unit: {
    input: MidiIn; output: MidiOut; identPayload: number[]; sent: number[][]; uploadCalls: number[]; state: typeof state
    onIdent?: (request: number[], deliver: (bytes: Uint8Array) => void) => void
    interrupt?: (command: number, when: 'before' | 'after') => boolean
  } = { input, output, identPayload, sent, uploadCalls, state }
  return unit
}

describe('the Digitone II MIDI owner', () => {
  it('serializes requests and takes the same DN2 Web Lock across owners', async () => {
    const access = new MidiAccess(), locks = new MidiLocks(), unit = device()
    access.use(unit)
    const first = new Dn2UnitLink(access, locks), second = new Dn2UnitLink(access, locks)
    const replyLater: Array<() => void> = []
    unit.onIdent = (request, deliver) => replyLater.push(() => deliver(reply(request, legacyIdent)))
    const a = first.diagnose(), b = first.diagnose(), c = second.diagnose()
    await vi.waitFor(() => expect(replyLater).toHaveLength(1))
    expect(unit.sent).toHaveLength(1)
    replyLater[0]()
    await a
    await vi.waitFor(() => expect(replyLater).toHaveLength(2))
    replyLater[1]()
    await vi.waitFor(() => expect(replyLater).toHaveLength(3))
    replyLater[2]()
    await Promise.all([b, c])
    expect(locks.names).toEqual(Array(3).fill('modwerk-digitone-ii-midi'))
    expect(unit.input.onmidimessage).toBeNull()
    first.close()
    second.close()
  })

  it('restores the queue after a timeout and ignores a wrong command or sequence', async () => {
    vi.useFakeTimers()
    try {
      const access = new MidiAccess(), locks = new MidiLocks(), unit = device(), owner = new Dn2UnitLink(access, locks)
      access.use(unit)
      let calls = 0
      unit.onIdent = (request, deliver) => {
        if (!calls++) return
        const wrongSequence = [...request], wrongCommand = [...request]
        wrongSequence[6] ^= 1
        wrongCommand[7] = LINK_COMMANDS.diag
        deliver(reply(wrongSequence, [9, 2, 3, 4].flatMap(u32)))
        deliver(reply(wrongCommand, [9, 2, 3, 4].flatMap(u32)))
        deliver(reply(request, legacyIdent))
      }
      const missed = expect(owner.diagnose()).rejects.toThrow('no answer')
      const next = owner.diagnose()
      await vi.advanceTimersByTimeAsync(2000)
      await missed
      await expect(next).resolves.toMatchObject({ identity: { version: 1, ticks: 70 } })
      owner.close()
    } finally { vi.useRealTimers() }
  })

  it('reports a busy MIDI lock separately and can diagnose after it becomes available', async () => {
    const access = new MidiAccess(), unit = device(), deadline = new AbortController()
    access.use(unit)
    let waiting = false
    const owner = new Dn2UnitLink(access, {
      request<T>(_name: string, { signal }: LockOptions, run: () => Promise<T>): Promise<T> {
        if (waiting) return run()
        waiting = true
        return new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(signal!.reason), { once: true }))
      },
    })
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal)
    try {
      const busy = expect(owner.diagnose()).rejects.toBeInstanceOf(Dn2MidiBusyError)
      await vi.waitFor(() => expect(waiting).toBe(true))
      deadline.abort(new DOMException('Lock acquisition timed out', 'TimeoutError'))
      await busy
      expect(timeout).toHaveBeenCalledWith(1000)
      expect(unit.sent).toHaveLength(0)
      await expect(owner.diagnose()).resolves.toMatchObject({ identity: { version: 1 } })
    } finally {
      timeout.mockRestore()
      owner.close()
    }
  })

  it('drops a pending and a queued call on A → B → A and ignores the detached listener', async () => {
    const access = new MidiAccess(), locks = new MidiLocks(), a = device(), b = device(), owner = new Dn2UnitLink(access, locks)
    access.use(a)
    let deliverFromOld: ((bytes: Uint8Array) => void) | undefined
    a.onIdent = (_request, deliver) => { deliverFromOld = deliver }
    const pending = expect(owner.diagnose()).rejects.toBeInstanceOf(Dn2ConnectionChangedError)
    const queued = expect(owner.diagnose()).rejects.toBeInstanceOf(Dn2ConnectionChangedError)
    await vi.waitFor(() => expect(deliverFromOld).toBeDefined())
    access.dispatchEvent(new Event('statechange'))
    expect(a.input.onmidimessage).not.toBeNull()
    access.use(b)
    expect(a.input.onmidimessage).toBeNull()
    access.use(a)
    a.onIdent = (request, deliver) => {
      deliverFromOld?.(reply(request, [9, 4, 0, 3].flatMap(u32)))
      deliver(reply(request, legacyIdent))
    }
    await Promise.all([pending, queued])
    await expect(owner.reconnect()).resolves.toMatchObject({ identity: { version: 1, ticks: 70 } })
    expect(b.sent).toHaveLength(0)
    expect(a.sent.map(request => request[7])).toEqual([1, 1])
    owner.close()
  })

  it('ignores a stale call that acquires the Web Lock after its port changed', async () => {
    const access = new MidiAccess(), locks = new MidiLocks(), a = device(), b = device(), owner = new Dn2UnitLink(access, locks)
    access.use(a)
    let release!: () => void
    const held = locks.request('modwerk-digitone-ii-midi', {}, () => new Promise<void>(done => { release = done }))
    const queued = expect(owner.diagnose()).rejects.toBeInstanceOf(Dn2ConnectionChangedError)
    await vi.waitFor(() => expect(locks.names).toHaveLength(2))
    access.use(b)
    release()
    await held
    await queued
    expect(a.sent).toHaveLength(0)
    expect(b.sent).toHaveLength(0)
    await owner.reconnect()
    expect(b.sent.map(request => request[7])).toEqual([1])
    owner.close()
  })

  it('uses IDENT alone for diagnostics and reconnect, and discards HELLO on reset or port change', async () => {
    const access = new MidiAccess(), unit = device(), owner = new Dn2UnitLink(access, new MidiLocks())
    access.use(unit)
    await expect(owner.diagnose()).resolves.toEqual({ identity: { version: 1, received: 40, dropped: 0, ticks: 70 }, confirmedHello: undefined })
    expect(unit.uploadCalls).toEqual([])
    const hello = await owner.openUpload(base)
    await expect(owner.diagnose()).resolves.toMatchObject({ confirmedHello: hello })
    unit.identPayload = [1, 2, 0, 3].flatMap(u32)
    await expect(owner.diagnose()).resolves.toMatchObject({ confirmedHello: undefined })
    await owner.openUpload(base)
    access.use()
    access.use(unit)
    await expect(owner.reconnect()).resolves.toMatchObject({ confirmedHello: undefined })
    unit.identPayload = [1].flatMap(u32)
    await expect(owner.reconnect()).rejects.toThrow('incomplete')
    expect(unit.sent.map(request => request[7])).toEqual([1, 1, 0x30, 1, 1, 1, 0x30, 1, 1])
    expect(unit.uploadCalls).toEqual([UploadCommand.hello, UploadCommand.hello])
    owner.close()
  })

  it('does not send HELLO if opening the session cannot confirm IDENT', async () => {
    const access = new MidiAccess(), unit = device([1].flatMap(u32)), owner = new Dn2UnitLink(access, new MidiLocks())
    access.use(unit)
    await expect(owner.openUpload(base)).rejects.toThrow('incomplete')
    expect(unit.sent.map(request => request[7])).toEqual([1])
    owner.close()
  })

  it.each([['keep', pkg.sha256], ['undo', oldSet]] as const)('confirms %s only on the current connection', async (action, active) => {
    const access = new MidiAccess(), unit = device(), owner = new Dn2UnitLink(access, new MidiLocks())
    access.use(unit)
    await owner.openUpload(base)
    await owner.startTrial(pkg)
    const sent = unit.sent.length
    await expect(owner.diagnose()).resolves.toMatchObject({ confirmedHello: undefined })
    expect(unit.sent.slice(sent).map(request => request[7])).toEqual([1])
    await expect(owner[action]()).resolves.toMatchObject({ phase: 'ready', active })
    expect(owner.lastUnconfirmedAction).toBeUndefined()
    expect(unit.uploadCalls.filter(command => command === UploadCommand.hello)).toHaveLength(1)
    owner.close()
  })

  it('keeps the earlier unconfirmed action as history after a later confirmed action', async () => {
    const access = new MidiAccess(), first = device(), replacement = device()
    const owner = new Dn2UnitLink(access, new MidiLocks())
    access.use(first)
    await owner.openUpload(base)
    await owner.startTrial(pkg)
    first.interrupt = (command, when) => {
      if (command !== UploadCommand.rollback || when !== 'after') return false
      access.use()
      return true
    }
    await expect(owner.undo()).rejects.toBeInstanceOf(UploadUnconfirmedError)
    const historical = owner.lastUnconfirmedAction
    expect(historical?.action).toBe('undo')
    access.use(replacement)
    await owner.openUpload(base)
    await owner.startTrial(pkg)
    await expect(owner.keep()).resolves.toMatchObject({ phase: 'ready', active: pkg.sha256 })
    expect(owner.lastUnconfirmedAction).toBe(historical)
    owner.close()
  })

  it.each([
    ['undo', 'before', UploadCommand.rollback, 'pending', pkg.sha256],
    ['undo', 'after', UploadCommand.rollback, 'ready', oldSet],
    ['keep', 'before', UploadCommand.accept, 'pending', pkg.sha256],
    ['keep', 'after', UploadCommand.accept, 'ready', pkg.sha256],
    ['undo', 'after', UploadCommand.enter, 'pending', pkg.sha256],
  ] as const)('leaves %s unconfirmed when USB drops %s controller command %i', async (action, moment, target, phase, active) => {
    const access = new MidiAccess(), unit = device(), owner = new Dn2UnitLink(access, new MidiLocks())
    access.use(unit)
    await owner.openUpload(base)
    await expect(owner.startTrial(pkg)).resolves.toMatchObject({ phase: 'trial', active: pkg.sha256 })
    unit.interrupt = (command, when) => {
      if (command !== target || when !== moment) return false
      access.use()
      return true
    }
    await expect(owner[action]()).rejects.toBeInstanceOf(UploadUnconfirmedError)
    expect(unit.state).toMatchObject({ active, phase })
    expect(owner.lastUnconfirmedAction).toMatchObject({ action, lastConfirmed: { active: pkg.sha256 } })
    const writes = [...unit.uploadCalls], frames = unit.sent.length
    access.use(unit)
    await expect(owner.reconnect()).resolves.toMatchObject({ confirmedHello: undefined })
    expect(unit.sent.slice(frames).map(request => request[7])).toEqual([1])
    expect(unit.uploadCalls).toEqual(writes)
    await expect(owner[action]()).rejects.toThrow('Open a Digitone II upload session first')
    expect(owner.lastUnconfirmedAction?.action).toBe(action)
    owner.close()
  })
})
