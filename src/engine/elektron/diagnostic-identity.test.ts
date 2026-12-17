// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { UploadCommand, UploadPhase, UploadResult, UPLOAD_RESPONSE, ZERO_DIGEST, digestBytes, encodeUploadRequest } from '../elekloader/upload-wire'
import { sha } from './bytes'
import { readDn2DiagnosticIdentity, readDt2DiagnosticIdentity } from './diagnostic-identity'
import { Dt2Refused } from './dt2-link'
import { LINK_HEADER, pack7, u32, unpack7, type LinkLine } from './link-wire'
import type { McCall } from './mc-link'

const layout = 'ab'.repeat(32)
const session = 'cd'.repeat(32)
const active = 'ef'.repeat(32)
const dt2Ident = Uint8Array.from([
  1, 10, 0, 100, 1, 0, 0, 0, 0, 1, 0xabcd1234, 1, 2, 0, 0, 0, 0x1234abcd, 4096, 0x70402, 0x000204,
].flatMap(u32))

type SetRow = { id: number; on: boolean; live: boolean; kept?: boolean }
function setPage(total: number, state: number, rows: SetRow[]): Uint8Array {
  const raw = new Uint8Array(8 + rows.length * 24), view = new DataView(raw.buffer)
  view.setUint32(0, total)
  view.setUint32(4, state)
  rows.forEach((row, i) => {
    const offset = 8 + 24 * i
    view.setUint32(offset, row.id)
    raw[offset + 4] = Number(row.on)
    raw[offset + 5] = Number(row.live)
    if (row.kept) raw.fill(0xae, offset + 8, offset + 24)
  })
  return Uint8Array.from(pack7(raw))
}

describe('read-only Digitakt II identity', () => {
  it('reads the paged SET over the supplied call and reports only live rows', async () => {
    const call = vi.fn<McCall>()
      .mockResolvedValueOnce(dt2Ident)
      .mockResolvedValueOnce(setPage(4, 0x70402, [
        { id: 0x111, on: false, live: false, kept: true },
        { id: 0x222, on: true, live: false, kept: true },
        { id: 0x333, on: true, live: true, kept: true },
      ]))
      .mockResolvedValueOnce(setPage(4, 0x70402, [{ id: 0x444, on: true, live: true, kept: true }]))

    expect(await readDt2DiagnosticIdentity(call)).toEqual({
      machine: 'digitakt-ii',
      linkVersion: 1,
      build: { version: '0.2.4', bootSet: { crc: 0x1234abcd, bytes: 4096 }, layoutDigest: null },
      loaderBaseDigest: null,
      session: null,
      activeSet: {
        modules: [
          { id: '00000333', keptPackageShaPrefix: 'ae'.repeat(16) },
          { id: '00000444', keptPackageShaPrefix: 'ae'.repeat(16) },
        ],
        digest: null,
      },
      writeCapability: { uploadController: null, remoteArmed: true },
    })
    expect(call.mock.calls).toEqual([[0x01], [0x35, u32(0)], [0x35, u32(3)]])
  })

  it('preserves live module IDs when SET lists an unsaved trial with zeroed hashes', async () => {
    const call = vi.fn<McCall>().mockResolvedValueOnce(dt2Ident).mockResolvedValueOnce(setPage(2, 0x70402, [
      { id: 0x333, on: true, live: true },
      { id: 0x444, on: true, live: true },
    ]))
    expect(await readDt2DiagnosticIdentity(call)).toMatchObject({
      activeSet: { modules: [
        { id: '00000333', keptPackageShaPrefix: null },
        { id: '00000444', keptPackageShaPrefix: null },
      ] },
    })
  })

  it('reports a confirmed empty inventory separately from an unavailable one', async () => {
    const call = vi.fn<McCall>().mockResolvedValueOnce(dt2Ident).mockResolvedValueOnce(setPage(0, 0, []))
    expect(await readDt2DiagnosticIdentity(call)).toMatchObject({ activeSet: { modules: [] } })
  })

  it('stops after an unconfirmed IDENT', async () => {
    const call = vi.fn<McCall>().mockResolvedValue(null)
    expect(await readDt2DiagnosticIdentity(call)).toBeNull()
    expect(call.mock.calls).toEqual([[0x01]])
  })

  it.each(['missing', 'unsupported', 'malformed', 'changed'] as const)('preserves IDENT when SET is %s', async fault => {
    const call = vi.fn<McCall>().mockResolvedValueOnce(dt2Ident)
    switch (fault) {
      case 'missing': call.mockResolvedValueOnce(null); break
      case 'unsupported': call.mockRejectedValueOnce(new Dt2Refused(2)); break
      case 'malformed': call.mockResolvedValueOnce(Uint8Array.of(0)); break
      case 'changed':
        call.mockResolvedValueOnce(setPage(4, 6, [1, 2, 3].map(id => ({ id, on: true, live: true }))))
        call.mockResolvedValueOnce(setPage(4, 7, [{ id: 4, on: true, live: true }]))
    }
    expect(await readDt2DiagnosticIdentity(call)).toMatchObject({
      build: { version: '0.2.4' },
      activeSet: { modules: null, digest: null },
    })
  })
})

function helloReply({
  base = layout,
  sessionId = session,
  digest = active,
  known = true,
  command = UploadCommand.hello,
  result = UploadResult.indexOf('ok'),
}: { base?: string; sessionId?: string; digest?: string; known?: boolean; command?: number; result?: number } = {}) {
  const bytes = new Uint8Array(UPLOAD_RESPONSE), view = new DataView(bytes.buffer)
  view.setUint32(0, 0x4d575552)
  view.setUint16(4, 1)
  view.setUint16(6, command)
  view.setUint32(12, UPLOAD_RESPONSE - 16)
  view.setUint32(16, result)
  view.setUint32(20, UploadPhase.indexOf(known ? 'normal' : 'recovery'))
  view.setUint32(24, Number(known))
  view.setUint32(28, 9)
  view.setUint32(44, 4096)
  bytes.set(digestBytes(base), 48)
  bytes.set(digestBytes(sessionId), 80)
  bytes.set(digestBytes(known ? digest : ZERO_DIGEST), 112)
  return bytes
}

function dn2Line(hello: Uint8Array | 'missing' | 'refused', { missingIdent = false, onHello = () => {} } = {}) {
  const commands: number[] = [], queued: Uint8Array[] = []
  let tail = Promise.resolve(), leased = false
  const line: LinkLine = {
    send(request) {
      expect(leased).toBe(true)
      expect(queued).toHaveLength(0)
      const seq = request[6], command = request[7]
      commands.push(command)
      const respond = (status: number, payload: number[]) =>
        queued.push(Uint8Array.from([...LINK_HEADER, seq, command | 0x40, status, ...payload, 0xf7]))
      if (command === 0x01) {
        if (!missingIdent) respond(0, [1, 7, 0, 300, 1, 0, 3, 40, 0, 1, 0x1bf3c432, 0x47feffbc].flatMap(u32))
      } else {
        expect(command).toBe(0x30)
        expect(unpack7(request.subarray(8, -1))).toEqual(encodeUploadRequest({ command: 'hello' }))
        onHello()
        if (hello === 'refused') respond(1, [])
        else if (hello !== 'missing') respond(0, pack7(hello))
      }
    },
    async next() {
      expect(leased).toBe(true)
      return queued.shift() ?? null
    },
  }
  function turn<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(async () => {
      leased = true
      try { return await work() } finally { leased = false }
    })
    tail = next.then(() => {}, () => {})
    return next
  }
  return { line, turn, commands }
}

describe('read-only Digitone II loader identity', () => {
  it('binds HELLO to a reviewed layout and returns the session and digest without inventing a list', async () => {
    const { line, turn, commands } = dn2Line(helloReply())
    const result = await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, layout)
    expect(result).toEqual({
      machine: 'digitone-ii',
      linkVersion: 1,
      build: { version: null, bootSet: null, layoutDigest: layout },
      loaderBaseDigest: layout,
      session: { id: session, generation: 9 },
      activeSet: { modules: null, digest: active },
      writeCapability: { uploadController: true, remoteArmed: true },
    })
    expect(commands).toEqual([0x01, 0x30])
  })

  it('keeps the layout identity separate from a new boot token', async () => {
    const nextSession = '12'.repeat(32)
    const first = dn2Line(helloReply()), second = dn2Line(helloReply({ sessionId: nextSession }))
    const signal = new AbortController().signal
    expect(await readDn2DiagnosticIdentity(first.line, first.turn, signal, layout)).toMatchObject({
      build: { layoutDigest: layout }, session: { id: session },
    })
    expect(await readDn2DiagnosticIdentity(second.line, second.turn, signal, layout)).toMatchObject({
      build: { layoutDigest: layout }, session: { id: nextSession },
    })
  })

  it('exposes legacy and unpinned base digests as reported identities only', async () => {
    const legacy = sha(new TextEncoder().encode('Modwerk Digitone II OS 1.12 development base, link upload v1'))
    for (const pin of [undefined, layout]) {
      const { line, turn } = dn2Line(helloReply({ base: legacy }))
      expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, pin)).toMatchObject({
        build: { layoutDigest: null }, loaderBaseDigest: legacy, session: { id: session },
      })
    }
  })

  it('preserves a confirmed session when the controller says the active set is unknown', async () => {
    const { line, turn } = dn2Line(helloReply({ known: false }))
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal)).toMatchObject({
      session: { id: session }, activeSet: { digest: null, modules: null },
    })
  })

  it('stops after an unconfirmed IDENT', async () => {
    const { line, turn, commands } = dn2Line(helloReply(), { missingIdent: true })
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal)).toBeNull()
    expect(commands).toEqual([0x01])
  })

  it.each([
    ['missing reply', 'missing' as const],
    ['link refusal', 'refused' as const],
    ['short reply', new Uint8Array(16)],
    ['reply to a different command', helloReply({ command: UploadCommand.enter })],
    ['controller refusal', helloReply({ result: UploadResult.indexOf('unsafe') })],
    ['zero base', helloReply({ base: ZERO_DIGEST })],
    ['zero session', helloReply({ sessionId: ZERO_DIGEST })],
  ])('preserves IDENT without claiming HELLO fields after %s', async (_label, reply) => {
    const { line, turn, commands } = dn2Line(reply)
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, layout)).toMatchObject({
      linkVersion: 1,
      build: { layoutDigest: null },
      loaderBaseDigest: null,
      session: null,
      activeSet: { modules: null, digest: null },
      writeCapability: { uploadController: null, remoteArmed: true },
    })
    expect(commands).toEqual([0x01, 0x30])
  })

  it('gives concurrent reads separate MIDI turns for each request', async () => {
    const { line, turn, commands } = dn2Line(helloReply())
    const signal = new AbortController().signal
    const read = () => readDn2DiagnosticIdentity(line, turn, signal)
    expect(await Promise.all([read(), read()])).toMatchObject([{ session: { id: session } }, { session: { id: session } }])
    expect(commands).toEqual([0x01, 0x01, 0x30, 0x30])
  })

  it('rejects a cancelled read even if HELLO replies', async () => {
    const controller = new AbortController()
    const { line, turn, commands } = dn2Line(helloReply(), { onHello: () => controller.abort() })
    await expect(readDn2DiagnosticIdentity(line, turn, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(commands).toEqual([0x01, 0x30])
  })
})
