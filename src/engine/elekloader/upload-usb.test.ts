import { describe, expect, it, vi } from 'vitest'
import { encodeUploadRequest, ZERO_DIGEST } from './upload-wire'
import {
  findVendorInterface, parseInventory, parseMissing, parseOff, parseRestore, RESTORE_GUARD, parseRuntimeCapabilities, parseVendorIdentity, parseVendorResult, UsbVendorTransport, VendorTransportError, type ControlDevice,
  VENDOR_CLASS, VENDOR_PROTOCOL, VENDOR_RESULT_BYTES, VENDOR_SUBCLASS,
} from './upload-usb'

const alt = (c: number, s: number, p: number, endpoints: unknown[] = []) =>
  ({ interfaceClass: c, interfaceSubclass: s, interfaceProtocol: p, endpoints })
const config = (...interfaces: [number, ...ReturnType<typeof alt>[]][]) =>
  ({ interfaces: interfaces.map(([interfaceNumber, ...alternates]) => ({ interfaceNumber, alternates })) })
const ours = alt(VENDOR_CLASS, VENDOR_SUBCLASS, VENDOR_PROTOCOL)

describe('runtime capabilities', () => {
  // MWCP v1, ABI 8, sites/copies/fills/tables/groups, 128 sites and 32 copies.
  const bytes = () => Uint8Array.from(Buffer.from('4d5743500108001f00800020', 'hex'))
  it('reads the independently specified wire record and retains unknown feature bits', () => {
    const data = bytes()
    expect(parseRuntimeCapabilities(new DataView(data.buffer))).toEqual({ abi: 8, features: 31, maxSites: 128, maxCopies: 32 })
    data[6] = 0x80
    expect(parseRuntimeCapabilities(new DataView(data.buffer)).features).toBe(0x801f)
  })
  it('refuses truncated, extended, unknown-version and malformed records', () => {
    for (const length of [0, 4, 11, 13]) expect(() => parseRuntimeCapabilities(new DataView(new ArrayBuffer(length)))).toThrow(VendorTransportError)
    for (const [offset, value] of [[0, 0], [4, 2], [5, 0]]) {
      const data = bytes(); data[offset] = value
      expect(() => parseRuntimeCapabilities(new DataView(data.buffer))).toThrow(VendorTransportError)
    }
  })
  it('distinguishes an old base from a missing or damaged reply without writing to the unit', async () => {
    let reply: Awaited<ReturnType<ControlDevice['controlTransferIn']>> = { status: 'stall' }
    const transport = new UsbVendorTransport({
      async controlTransferOut() { throw new Error('Capabilities must be read-only') },
      async controlTransferIn(setup, length) {
        expect(setup).toMatchObject({ request: 29, value: 0, index: 6 }); expect(length).toBe(12)
        return reply
      },
    }, 6)
    expect(await transport.capabilities()).toBeUndefined()
    reply = { status: 'ok' }
    await expect(transport.capabilities()).rejects.toThrow(VendorTransportError)
    reply = { status: 'ok', data: new DataView(bytes().buffer) }
    expect((await transport.capabilities())?.abi).toBe(8)
  })
})

describe('vendor interface selection', () => {
  it('finds exactly one endpoint-free Modwerk interface beside the stock ones', () => {
    expect(findVendorInterface(config([0, alt(8, 6, 0x50, [1, 2])], [1, alt(1, 1, 0)], [6, ours]))).toBe(6)
  })
  it('refuses duplicates, endpoints, other protocols, alternates and missing configurations', () => {
    for (const bad of [config([6, ours], [7, ours]), config([6, alt(VENDOR_CLASS, VENDOR_SUBCLASS, VENDOR_PROTOCOL, [1])]),
      config([6, alt(VENDOR_CLASS, VENDOR_SUBCLASS, 2)]), config([6, ours, ours]), config(), null])
      expect(findVendorInterface(bad)).toBeUndefined()
  })
})

// Independently specified IDENTIFY: big-endian, base 0x31 * 32, model "OCTATRACK".
const identity = (capabilities = 1) => Uint8Array.from(Buffer.from('4d575549' + '0101' +
  capabilities.toString(16).padStart(4, '0') + '1034' + '0098' + '00000000' + '31'.repeat(32) +
  Buffer.from('OCTATRACK').toString('hex').padEnd(32, '0') + '00'.repeat(8), 'hex'))

describe('vendor identity', () => {
  it('reads the base, model and whether frames can be submitted', () => {
    expect(parseVendorIdentity(identity())).toEqual({ canSubmit: true, base: '31'.repeat(32), model: 'OCTATRACK' })
    expect(parseVendorIdentity(identity(0)).canSubmit).toBe(false)
  })
  it('refuses any field this client does not speak', () => {
    const cases: [number, number][] = [[0, 0], [4, 2], [5, 2], [7, 2], [9, 0x35], [11, 0x99], [15, 1], [48, 0], [48, 9], [63, 0x41], [70, 1]]
    for (const [offset, value] of cases) {
      const bytes = identity(); bytes[offset] = value
      expect(() => parseVendorIdentity(bytes), String(offset)).toThrow(VendorTransportError)
    }
    expect(() => parseVendorIdentity(identity().subarray(0, 64))).toThrow(VendorTransportError)
  })
})

const header = (status: number, sequence: number) => [0x4d, 0x57, 0x55, 0x54, 1, status, sequence >> 8, sequence & 0xff]
const ready = (sequence: number, fill = 7) => Uint8Array.from([...header(2, sequence), ...new Array(144).fill(fill)])

describe('vendor result framing', () => {
  it('reads short status replies and full ready replies', () => {
    expect(parseVendorResult(Uint8Array.from(header(1, 0x1234)))).toEqual({ status: 'pending', sequence: 0x1234, response: undefined })
    const parsed = parseVendorResult(ready(9))
    expect(parsed.status).toBe('ready'); expect(parsed.response).toEqual(new Uint8Array(144).fill(7))
  })
  it('refuses wrong magic, version, status and lengths', () => {
    for (const mutate of [(b: Uint8Array) => { b[0] = 0 }, (b: Uint8Array) => { b[4] = 2 }, (b: Uint8Array) => { b[5] = 4 }, (b: Uint8Array) => { b[5] = 1 }]) {
      const bytes = ready(1); mutate(bytes)
      expect(() => parseVendorResult(bytes)).toThrow(VendorTransportError)
    }
    for (const bytes of [ready(1).subarray(0, 8), ready(1).subarray(0, VENDOR_RESULT_BYTES - 1), Uint8Array.from(header(0, 0).slice(0, 7)),
      Uint8Array.from([...header(1, 0), 0])])
      expect(() => parseVendorResult(bytes)).toThrow(VendorTransportError)
  })
})

/** A scripted device: OUT outcomes in order, then RESULT replies computed from what it saw. */
function device(outs: ('ok' | 'stall' | 'throw')[], results: (sent: number[]) => Uint8Array[]) {
  const sent: number[] = [], replies: Uint8Array[] = []
  let initial = true
  const fake: ControlDevice & { sent: number[] } = {
    sent,
    async controlTransferOut(setup, data) {
      expect(setup).toMatchObject({ requestType: 'vendor', recipient: 'interface', request: 1, index: 6 })
      sent.push(setup.value)
      const outcome = outs.shift() ?? 'ok'
      if (outcome === 'throw') throw new DOMException('transfer error', 'NetworkError')
      return outcome === 'ok' ? { status: 'ok', bytesWritten: data.length } : { status: 'stall', bytesWritten: 0 }
    },
    async controlTransferIn(setup, length) {
      expect(setup).toMatchObject({ request: 2, value: 0, index: 6 }); expect(length).toBe(VENDOR_RESULT_BYTES)
      if (initial) { initial = false; return { status: 'ok', data: new DataView(Uint8Array.from(header(3, 0xfffe)).buffer) } }
      if (!replies.length) replies.push(...results(sent))
      const bytes = replies.shift()!
      return { status: 'ok', data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) }
    },
  }
  return fake
}
const frame = new Uint8Array(48)
const exchange = (d: ControlDevice, signal = new AbortController().signal) =>
  new UsbVendorTransport(d, 6, { pollMs: 0 }).exchange(frame, signal)

describe('vendor transport', () => {
  it('resumes a retained trial from the current sequence after a status client used the interface', async () => {
    let sequence = 15, responseTag = 0
    const accepted: number[] = []
    const unit: ControlDevice = {
      async controlTransferIn() {
        return { status: 'ok', data: new DataView(ready(sequence, responseTag).buffer) }
      },
      async controlTransferOut(setup, data) {
        if (setup.value === sequence) return { status: 'stall', bytesWritten: 0 }
        sequence = setup.value
        responseTag = data[7]
        accepted.push(sequence)
        return { status: 'ok', bytesWritten: data.length }
      },
    }
    const trial = new UsbVendorTransport(unit, 6), status = new UsbVendorTransport(unit, 6)
    const signal = new AbortController().signal
    const enter = frame.slice()
    enter[7] = 1
    await trial.exchange(enter, signal)
    await status.exchange(frame, signal) // HELLO while the trial owner is idle
    expect((await trial.exchange(enter, signal))[0]).toBe(1)
    expect(accepted).toEqual([16, 17, 18])
  })
  it('continues from the device sequence, wraps through zero and polls until ready', async () => {
    const d = device(['ok'], sent => [Uint8Array.from(header(1, sent[0])), ready(sent[0])])
    expect(await exchange(d)).toEqual(new Uint8Array(144).fill(7))
    expect(d.sent).toEqual([0xffff])
  })
  it('reconciles a lost status stage by reading, without resubmitting', async () => {
    const d = device(['throw'], sent => [Uint8Array.from(header(1, sent[0])), ready(sent[0])])
    await exchange(d); expect(d.sent).toEqual([0xffff])
  })
  it('retries only positive refusals, each under a new sequence', async () => {
    const d = device(['stall', 'stall', 'ok'], sent => sent.length === 1 ? [Uint8Array.from(header(3, sent[0]))]
      : sent.length === 2 ? [Uint8Array.from(header(0, 0xfffe))] : [ready(sent[2])])
    await exchange(d); expect(d.sent).toEqual([0xffff, 0, 1])
  })
  const binding = { session: '11'.repeat(32), transaction: 1 }
  const chunk = encodeUploadRequest({ ...binding, command: 'chunk', offset: 1024, data: new Uint8Array(256).fill(11) })
  const begin = encodeUploadRequest({ ...binding, command: 'begin', length: 2048, generation: 1, base: ZERO_DIGEST, digest: '22'.repeat(32) })
  it.each([['BEGIN', begin], ['CHUNK', chunk]] as const)('retries the same %s after NetworkError only when RESULT refused this sequence', async (_, bytes) => {
    const d = device(['throw', 'ok'], sent => sent.length === 1 ? [Uint8Array.from(header(3, sent[0]))] : [ready(sent[1])])
    const out = vi.spyOn(d, 'controlTransferOut')
    await new UsbVendorTransport(d, 6).exchange(bytes, new AbortController().signal)
    expect(d.sent).toEqual([65535, 0])
    expect(out.mock.calls.map(([, data]) => data)).toEqual([bytes, bytes])
  })
  it('never retries a NetworkError with a stale refusal, no verdict, or a command that publishes a set', async () => {
    for (const [bytes, status, sequence] of [[chunk, 3, 0xfffe], [chunk, 0, 0xffff],
      [encodeUploadRequest({ ...binding, command: 'commit' }), 3, 0xffff]] as const) {
      const d = device(['throw'], () => [Uint8Array.from(header(status, sequence))])
      await expect(new UsbVendorTransport(d, 6).exchange(bytes, new AbortController().signal))
        .rejects.toMatchObject({ cause: { name: 'NetworkError' } })
      expect(d.sent).toEqual([65535])
    }
  })
  it('bounds retries of short OUTs and keeps the original network failure for smaller pieces', async () => {
    const d = device(['throw', 'throw', 'throw'], sent => [Uint8Array.from(header(3, sent.at(-1)!))])
    await expect(new UsbVendorTransport(d, 6, { retries: 2 }).exchange(chunk, new AbortController().signal))
      .rejects.toMatchObject({ cause: { name: 'NetworkError' } })
    expect(d.sent).toEqual([65535, 0, 1])
  })
  it('takes a CHUNK the unit ends in its data stage for a broken transfer, and gives up early when smaller pieces can follow', async () => {
    const stalls = (bytes: Uint8Array, own: boolean, chunkTries?: number) => {
      const d = device(new Array(20).fill('stall'), sent => [Uint8Array.from(header(3, own ? sent.at(-1)! : 0xfffe))]), transport = new UsbVendorTransport(d, 6)
      transport.chunkTries = chunkTries
      return { d, done: transport.exchange(bytes, new AbortController().signal).catch(error => error) }
    }
    const early = stalls(chunk, true, 3)
    expect(await early.done).toMatchObject({ notExecuted: true, cause: { name: 'NetworkError' } }); expect(early.d.sent).toHaveLength(3)
    const last = stalls(chunk, true)
    expect(await last.done).toMatchObject({ notExecuted: true, cause: { name: 'NetworkError' } }); expect(last.d.sent).toHaveLength(9)
    const setup = stalls(chunk, false, 3) // refused at SETUP: no data stage began, and no piece size changes that
    expect(await setup.done).toMatchObject({ notExecuted: true, cause: undefined }); expect(setup.d.sent).toHaveLength(9)
    const other = stalls(begin, true, 3)
    await other.done; expect(other.d.sent).toHaveLength(9)
  })
  it('treats a stalled transfer the device reports as accepted as accepted', async () => {
    const d = device(['stall'], sent => [Uint8Array.from(header(1, sent[0])), ready(sent[0])])
    await exchange(d); expect(d.sent).toEqual([0xffff])
  })
  it('stops when a failed transfer has no positive refusal', async () => {
    const d = device(['throw'], () => [Uint8Array.from(header(3, 0x1234))])
    await expect(exchange(d)).rejects.toMatchObject({ name: 'VendorTransportError', notExecuted: false, cause: { name: 'NetworkError' } })
    expect(d.sent).toEqual([0xffff])
  })
  it('stops on another submission, a dropped frame or repeated refusals', async () => {
    await expect(exchange(device(['ok'], sent => [Uint8Array.from(header(1, sent[0] + 3))]))).rejects.toThrow(/different submission/)
    await expect(exchange(device(['ok'], sent => [Uint8Array.from(header(3, sent[0]))]))).rejects.toMatchObject({ notExecuted: true })
    const d = device(new Array(20).fill('stall'), sent => [Uint8Array.from(header(3, sent.at(-1)!))])
    const attempts: number[] = []
    await expect(new UsbVendorTransport(d, 6, { retries: 2 }).exchange(frame, new AbortController().signal, seq => attempts.push(seq)))
      .rejects.toMatchObject({ notExecuted: true })
    expect(attempts).toEqual([65535, 0, 1])
    expect(attempts).toEqual(d.sent)
  })
  it('stops polling when aborted and refuses overlapping or out-of-bounds frames', async () => {
    const abort = new AbortController()
    const d = device(['ok'], sent => { abort.abort(); return [Uint8Array.from(header(1, sent[0]))] })
    await expect(exchange(d, abort.signal)).rejects.toThrow()
    const t = new UsbVendorTransport(device([], () => []), 6)
    await expect(t.exchange(new Uint8Array(47), new AbortController().signal)).rejects.toThrow(RangeError)
    await expect(t.exchange(new Uint8Array(4149), new AbortController().signal)).rejects.toThrow(RangeError)
    expect(() => new UsbVendorTransport(d, 256)).toThrow(RangeError)
  })
})

describe('the modules a project names that are not installed', () => {
  it('reads MISSING: "MWM", a count, 24 bytes a module', () => {
    const view = new DataView(new ArrayBuffer(4 + 24))
    ;[0x4d, 0x57, 0x4d, 1, 27].forEach((b, i) => view.setUint8(i < 4 ? i : 4, b))
    view.setUint16(6, 1); view.setUint32(8, 0x873d83cc); [...'E-Verb'].forEach((ch, i) => view.setUint8(12 + i, ch.charCodeAt(0)))
    expect(parseMissing(view)).toEqual([{ handle: 27, layout: 1, module: '873d83cc', name: 'E-Verb' }])
    expect(parseMissing(new DataView(new Uint8Array([0x4d, 0x57, 0x4d, 0]).buffer))).toEqual([])
    expect(() => parseMissing(new DataView(new Uint8Array([0x4d, 0x57, 0x4d, 1]).buffer))).toThrow(VendorTransportError)
  })
  it('reads MISSING a page of 13 at a time, and stops at a base without pages', async () => {
    const page = (first: number, n: number) => {
      const view = new DataView(new ArrayBuffer(4 + 24 * n))
      ;[0x4d, 0x57, 0x4d, n].forEach((b, i) => view.setUint8(i, b))
      for (let i = 0; i < n; i++) view.setUint8(4 + 24 * i, first + i)
      return view
    }
    const asked: number[] = []
    const unit = (pages: boolean): ControlDevice => ({
      async controlTransferOut() { throw new Error('read-only') },
      async controlTransferIn(setup, length) {
        expect(setup).toMatchObject({ request: 14 }); expect(length).toBe(316); asked.push(setup.value)
        if (setup.value && !pages) return { status: 'stall' }
        return { status: 'ok', data: page(setup.value, setup.value ? 2 : 13) }
      },
    })
    expect((await new UsbVendorTransport(unit(true), 6).missing())!.map(m => m.handle)).toEqual([...Array(15).keys()])
    expect(asked).toEqual([0, 13])
    expect((await new UsbVendorTransport(unit(false), 6).missing())!.length).toBe(13)
  })
  it('reads INVENTORY, the installed modules, in the same form and pages ("MWI"; 0xff: no DSP code)', async () => {
    const view = new DataView(new ArrayBuffer(4 + 24))
    ;[0x4d, 0x57, 0x49, 1, 0xff].forEach((b, i) => view.setUint8(i, b))
    view.setUint32(8, 0x0000002a)
    expect(parseInventory(view)).toEqual([{ handle: 0xff, layout: 0, module: '0000002a', name: '' }])
    expect(() => parseMissing(view)).toThrow(VendorTransportError)
    const unit = (stall: boolean): ControlDevice => ({
      async controlTransferOut() { throw new Error('read-only') },
      async controlTransferIn(setup, length) { expect(setup).toMatchObject({ request: 27 }); expect(length).toBe(316); return stall ? { status: 'stall' } : { status: 'ok', data: view } },
    })
    expect(await new UsbVendorTransport(unit(false), 6).inventory()).toEqual([{ handle: 0xff, layout: 0, module: '0000002a', name: '' }])
    expect(await new UsbVendorTransport(unit(true), 6).inventory()).toBeUndefined() // a base from before INVENTORY
  })
  it('reads OFF, the modules switched off on the unit, in pages of 5 ("MWO"), asking again while the list moves', async () => {
    const reply = (ids: number[], count: number) => {
      const view = new DataView(new ArrayBuffer(8 + 56 * ids.length))
      ;[0x4d, 0x57, 0x4f, ids.length, count >> 8, count & 255].forEach((b, i) => view.setUint8(i, b))
      ids.forEach((id, i) => { const at = 8 + 56 * i
        view.setUint8(at, 0xff); view.setUint16(at + 2, 3); view.setUint32(at + 4, id)
        ;[...'Tape Echo'].forEach((c, k) => view.setUint8(at + 8 + k, c.charCodeAt(0)))
        for (let k = 0; k < 32; k++) view.setUint8(at + 24 + k, id + k & 255) })
      return view
    }
    expect(parseOff(reply([0x2a], 1))).toEqual({ count: 1, modules: [{ handle: 0xff, layout: 3, module: '0000002a', name: 'Tape Echo',
      sha256: Array.from({ length: 32 }, (_, k) => (0x2a + k).toString(16).padStart(2, '0')).join('') }] })
    expect(() => parseOff(new DataView(new ArrayBuffer(8)))).toThrow(VendorTransportError)
    expect(() => parseInventory(reply([0x2a], 1))).toThrow(VendorTransportError)
    const asked: number[] = []
    let stalls = 2
    const unit = (older: boolean): ControlDevice => ({
      async controlTransferOut() { throw new Error('read-only') },
      async controlTransferIn(setup, length) {
        expect(setup).toMatchObject({ request: 40 }); expect(length).toBe(288)
        if (older || stalls-- > 0) return { status: 'stall' }
        asked.push(setup.value)
        return { status: 'ok', data: setup.value ? reply([6, 7], 7) : reply([1, 2, 3, 4, 5], 7) }
      },
    })
    expect((await new UsbVendorTransport(unit(false), 6).off())!.map(module => module.module)).toEqual([1, 2, 3, 4, 5, 6, 7].map(id => id.toString(16).padStart(8, '0')))
    expect(asked).toEqual([0, 5])
    expect(await new UsbVendorTransport(unit(true), 6).off()).toBeUndefined() // a base from before the MODULES page
  })
  it('reads RESTORE, what the start’s restore did with every saved module, in pages of 5 ("MWR"), and nothing from an older base', async () => {
    // Each package: state (1 loaded, 2 left out), check, refusal u16, id, bytes, largest free run, name 16 (modset.c).
    const reply = (ids: number[], count: number) => {
      const view = new DataView(new ArrayBuffer(8 + 32 * ids.length))
      ;[0x4d, 0x57, 0x52, ids.length, count >> 8, count & 255, 10, 1].forEach((b, i) => view.setUint8(i, b))
      ids.forEach((id, i) => { const at = 8 + 32 * i
        view.setUint8(at, id % 2 ? 2 : 1); view.setUint8(at + 1, id % 2 ? 1 : 0); view.setUint16(at + 2, id === 1 ? 0x100 : id % 2 ? 2 : 0)
        view.setUint32(at + 4, id); view.setUint32(at + 8, 1000 * id); view.setUint32(at + 12, id % 2 ? 512 : 0)
        ;[...'Supercalifragil'].forEach((c, k) => view.setUint8(at + 16 + k, c.charCodeAt(0))) })
      return view
    }
    expect(parseRestore(reply([1, 2, 3], 3))).toEqual({ result: 10, count: 3, modules: [
      { module: '00000001', name: 'Supercalifragil', loaded: false, refusal: RESTORE_GUARD, check: 1, bytes: 1000, largestFree: 512 },
      { module: '00000002', name: 'Supercalifragil', loaded: true, refusal: 0, check: 0, bytes: 2000, largestFree: 0 },
      { module: '00000003', name: 'Supercalifragil', loaded: false, refusal: 2, check: 1, bytes: 3000, largestFree: 512 }] })
    const wrongVersion = reply([], 0); wrongVersion.setUint8(7, 2)
    for (const bad of [new DataView(new ArrayBuffer(8)), wrongVersion, new DataView(reply([1], 1).buffer, 0, 39)])
      expect(() => parseRestore(bad)).toThrow(VendorTransportError)
    const state = reply([2], 1); state.setUint8(8, 3); expect(() => parseRestore(state)).toThrow(VendorTransportError)
    expect(() => parseOff(reply([1], 1))).toThrow(VendorTransportError)
    const asked: number[] = []
    const unit = (older: boolean, count: number): ControlDevice => ({
      async controlTransferOut() { throw new Error('read-only') },
      async controlTransferIn(setup, length) {
        expect(setup).toMatchObject({ request: 43 }); expect(length).toBe(168)
        if (older) return { status: 'stall' }
        asked.push(setup.value)
        const ids = Array.from({ length: Math.max(0, Math.min(5, count - setup.value)) }, (_, i) => setup.value + i + 1)
        return { status: 'ok', data: reply(ids, count) }
      },
    })
    const seven = await new UsbVendorTransport(unit(false, 7), 6).restore()
    expect(seven!.modules.map(module => module.module)).toEqual([1, 2, 3, 4, 5, 6, 7].map(id => id.toString(16).padStart(8, '0')))
    expect([seven!.count, seven!.result, asked]).toEqual([7, 10, [0, 5]])
    asked.length = 0
    expect((await new UsbVendorTransport(unit(false, 5), 6).restore())!.modules).toHaveLength(5)
    expect(asked).toEqual([0]) // a full page that holds the whole set: no second ask
    expect(await new UsbVendorTransport(unit(true, 0), 6).restore()).toBeUndefined() // a base from before RESTORE
  })
})
