// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { UploadSession, type UploadTransport } from '../elekloader/upload-session'
import { UploadCommand, UploadPhase, UploadResult, UPLOAD_RESPONSE, ZERO_DIGEST, digestBytes } from '../elekloader/upload-wire'
import { sha } from './bytes'
import { readDn2DiagnosticIdentity, readDt2DiagnosticIdentity } from './diagnostic-identity'
import { Dt2Refused } from './dt2-link'
import { LINK_HEADER, pack7, u32, type LinkLine } from './link-wire'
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
    const call = vi.fn<McCall>().mockResolvedValueOnce(dt2Ident).mockResolvedValueOnce(setPage(0, 0x70402, []))
    expect(await readDt2DiagnosticIdentity(call)).toMatchObject({ activeSet: { modules: [] } })
  })

  it('stops after an unconfirmed IDENT', async () => {
    const call = vi.fn<McCall>().mockResolvedValue(null)
    expect(await readDt2DiagnosticIdentity(call)).toBeNull()
    expect(call.mock.calls).toEqual([[0x01]])
  })

  it.each(['missing', 'unsupported', 'malformed', 'changed', 'stale first page'] as const)('preserves IDENT when SET is %s', async fault => {
    const call = vi.fn<McCall>().mockResolvedValueOnce(dt2Ident)
    switch (fault) {
      case 'missing': call.mockResolvedValueOnce(null); break
      case 'unsupported': call.mockRejectedValueOnce(new Dt2Refused(2)); break
      case 'malformed': call.mockResolvedValueOnce(Uint8Array.of(0)); break
      case 'stale first page':
        call.mockResolvedValueOnce(setPage(2, 0x60402, [3, 4].map(id => ({ id, on: true, live: true }))))
        break
      case 'changed':
        call.mockResolvedValueOnce(setPage(4, 0x70402, [1, 2, 3].map(id => ({ id, on: true, live: true }))))
        call.mockResolvedValueOnce(setPage(4, 0x80402, [{ id: 4, on: true, live: true }]))
    }
    expect(await readDt2DiagnosticIdentity(call)).toMatchObject({
      build: { version: '0.2.4' },
      activeSet: { modules: null, digest: null },
    })
  })

  it.each(['missing', 'duplicate', 'malformed'] as const)('discards a confirmed first page when a later page is %s', async fault => {
    const call = vi.fn<McCall>().mockResolvedValueOnce(dt2Ident)
      .mockResolvedValueOnce(setPage(4, 0x70402, [1, 2, 3].map(id => ({ id, on: true, live: true, kept: true }))))
      .mockResolvedValueOnce(fault === 'missing' ? null : fault === 'malformed' ? setPage(4, 0x70402, []) :
        setPage(4, 0x70402, [{ id: 1, on: true, live: true }]))
    expect(await readDt2DiagnosticIdentity(call)).toMatchObject({ activeSet: { modules: null } })
    expect(call.mock.calls).toEqual([[0x01], [0x35, u32(0)], [0x35, u32(3)]])
  })
})

type HelloFixture = {
  base?: string
  sessionId?: string
  digest?: string
  phase?: 'normal' | 'recovery' | 'trial'
  command?: number
  result?: number
}

function helloReply({
  base = layout,
  sessionId = session,
  digest = active,
  phase = 'normal',
  command = UploadCommand.hello,
  result = UploadResult.indexOf('ok'),
}: HelloFixture = {}) {
  const bytes = new Uint8Array(UPLOAD_RESPONSE), view = new DataView(bytes.buffer)
  view.setUint32(0, 0x4d575552)
  view.setUint16(4, 1)
  view.setUint16(6, command)
  view.setUint32(12, UPLOAD_RESPONSE - 16)
  view.setUint32(16, result)
  view.setUint32(20, UploadPhase.indexOf(phase))
  view.setUint32(24, Number(phase !== 'recovery'))
  view.setUint32(28, 9)
  if (phase === 'trial') {
    view.setUint32(32, 1)
    view.setUint32(36, 1)
    view.setUint32(40, 64)
  }
  view.setUint32(44, 4096)
  bytes.set(digestBytes(base), 48)
  bytes.set(digestBytes(sessionId), 80)
  bytes.set(digestBytes(phase === 'recovery' ? ZERO_DIGEST : digest), 112)
  return bytes
}

/** Model an upload owner that explicitly opens its own session on a fake transport. */
async function openLoader(fixture: HelloFixture = {}, nextReply?: Uint8Array) {
  const exchange = vi.fn<UploadTransport['exchange']>()
    .mockResolvedValueOnce(helloReply(fixture))
    .mockImplementation(async () => {
      if (!nextReply) throw new Error('No acknowledgement')
      return nextReply
    })
  return { upload: await UploadSession.connect({ exchange }, fixture.base ?? layout), exchange }
}

function dn2Line({
  identWords = [1, 7, 0, 300, 1, 0, 3, 40, 0, 1, 0x1bf3c432, 0x47feffbc] as number[] | null,
  onIdent = () => {},
  staleReply = false,
} = {}) {
  const commands: number[] = [], queued: Uint8Array[] = []
  let tail = Promise.resolve(), leased = false
  const line: LinkLine = {
    send(request) {
      expect(leased).toBe(true)
      expect(queued).toHaveLength(0)
      const seq = request[6], command = request[7]
      commands.push(command)
      expect(command).toBe(0x01)
      onIdent()
      if (staleReply) queued.push(Uint8Array.from([...LINK_HEADER, seq - 1 & 0x7f, 0x41, 0, ...[1, 7, 0, 300].flatMap(u32), 0xf7]))
      if (identWords) queued.push(Uint8Array.from([...LINK_HEADER, seq, 0x41, 0, ...identWords.flatMap(u32), 0xf7]))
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
  return { line, turn, commands, isLeased: () => leased }
}

const earlierIdent = { version: 1, received: 6, ticks: 270, bootStatus: 1 }
const unknownLoader = {
  build: { layoutDigest: null }, loaderBaseDigest: null, session: null,
  activeSet: { modules: null, digest: null }, writeCapability: { uploadController: null },
}

describe('passive Digitone II diagnostic identity', () => {
  it('defaults to IDENT even with an independently pinned layout', async () => {
    const { line, turn, commands } = dn2Line()
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, { expectedLayoutDigest: layout }))
      .toMatchObject({ ...unknownLoader, machine: 'digitone-ii', linkVersion: 1,
        writeCapability: { uploadController: null, remoteArmed: true } })
    expect(commands).toEqual([0x01])
  })

  it('reuses a confirmed owner HELLO inside the lock without sending another frame', async () => {
    const { line, turn, commands, isLeased } = dn2Line()
    const { upload, exchange } = await openLoader({ phase: 'trial' })
    const result = await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, {
      expectedLayoutDigest: layout,
      confirmedHello() {
        expect(isLeased()).toBe(true)
        expect(commands).toEqual([0x01])
        return { line, session: upload, reply: upload.status, identity: earlierIdent }
      },
    })
    expect(result).toEqual({
      machine: 'digitone-ii', linkVersion: 1,
      build: { version: null, bootSet: null, layoutDigest: layout },
      loaderBaseDigest: layout, session: { id: session, generation: 9 },
      activeSet: { modules: null, digest: active },
      writeCapability: { uploadController: true, remoteArmed: true },
    })
    expect(commands).toEqual([0x01])
    expect(exchange).toHaveBeenCalledTimes(1)
  })

  it.each([
    [undefined, layout, null],
    ['12'.repeat(32), layout, null],
    [layout, layout, layout],
    [layout, sha(new TextEncoder().encode('Modwerk Digitone II OS 1.12 development base, link upload v1')), null],
  ])('only confirms a layout when the pin matches the observed base', async (pin, base, confirmedLayout) => {
    const { line, turn } = dn2Line()
    const { upload } = await openLoader({ base, sessionId: '12'.repeat(32) })
    const result = await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, {
      expectedLayoutDigest: pin,
      confirmedHello: () => ({ line, session: upload, reply: upload.status, identity: earlierIdent }),
    })
    expect(result).toMatchObject({
      build: { layoutDigest: confirmedLayout }, loaderBaseDigest: base, session: { id: '12'.repeat(32) },
    })
  })

  it('reports a confirmed recovery session without an active-set digest', async () => {
    const { line, turn } = dn2Line()
    const { upload } = await openLoader({ phase: 'recovery' })
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, {
      confirmedHello: () => ({ line, session: upload, reply: upload.status, identity: earlierIdent }),
    })).toMatchObject({ session: { id: session }, activeSet: { digest: null, modules: null } })
  })

  it.each([
    ['new line', { line: dn2Line().line }],
    ['restarted ticks', { identity: { ...earlierIdent, ticks: 301 } }],
    ['reset counters', { identity: { ...earlierIdent, received: 8 } }],
    ['different boot', { identity: { ...earlierIdent, bootStatus: 0 } }],
  ] as const)('ignores a valid HELLO from before a %s', async (_case, override) => {
    const { line, turn, commands } = dn2Line()
    const { upload } = await openLoader()
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, {
      expectedLayoutDigest: layout,
      confirmedHello: () => ({ line, session: upload, reply: upload.status, identity: earlierIdent, ...override }),
    })).toMatchObject(unknownLoader)
    expect(commands).toEqual([0x01])
  })

  it('rejects cached replies from another session or from before a later acknowledgement', async () => {
    const { line, turn, commands } = dn2Line()
    const { upload } = await openLoader({}, helloReply({ command: UploadCommand.leave }))
    const previous = upload.status
    const other = await openLoader({ sessionId: '12'.repeat(32) })
    await upload.leaveUploadMode()
    for (const reply of [other.upload.status, previous, upload.status]) {
      expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, {
        confirmedHello: () => ({ line, session: upload, reply, identity: earlierIdent }),
      })).toMatchObject(unknownLoader)
    }
    expect(commands).toEqual([0x01, 0x01, 0x01])
  })

  it('does not let an old HELLO revive an upload session after a missed acknowledgement', async () => {
    const { line, turn, commands } = dn2Line()
    const { upload, exchange } = await openLoader()
    await expect(upload.leaveUploadMode()).rejects.toThrow('leave was not confirmed')
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, {
      confirmedHello: () => ({ line, session: upload, reply: upload.status, identity: earlierIdent }),
    })).toMatchObject(unknownLoader)
    expect(commands).toEqual([0x01])
    expect(exchange).toHaveBeenCalledTimes(2)
  })

  it('never exposes an all-zero base as a confirmed loader', async () => {
    const { line, turn } = dn2Line()
    const { upload } = await openLoader({ base: ZERO_DIGEST })
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, {
      confirmedHello: () => ({ line, session: upload, reply: upload.status, identity: earlierIdent }),
    })).toMatchObject(unknownLoader)
  })

  it.each([{ identWords: null }, { identWords: [1, 7, 0] }])('ignores stale IDENT and stops after missing or incomplete current reply (%j)', async ({ identWords }) => {
    const { line, turn, commands } = dn2Line({ identWords, staleReply: true })
    const confirmedHello = vi.fn()
    expect(await readDn2DiagnosticIdentity(line, turn, new AbortController().signal, { confirmedHello })).toBeNull()
    expect(confirmedHello).not.toHaveBeenCalled()
    expect(commands).toEqual([0x01])
  })

  it('takes one serialized MIDI turn per read', async () => {
    const { line, turn, commands } = dn2Line()
    const signal = new AbortController().signal
    const read = () => readDn2DiagnosticIdentity(line, turn, signal)
    expect(await Promise.all([read(), read()])).toMatchObject([unknownLoader, unknownLoader])
    expect(commands).toEqual([0x01, 0x01])
  })

  it('never sends a cancelled request while waiting for the MIDI turn', async () => {
    const { line, turn, commands } = dn2Line()
    let unblock = () => {}
    const blocked = new Promise<void>(resolve => { unblock = resolve })
    const owner = turn(() => blocked)
    const controller = new AbortController()
    const pending = readDn2DiagnosticIdentity(line, turn, controller.signal)
    controller.abort()
    unblock()
    await owner
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(commands).toEqual([])
  })

  it('ignores cached HELLO if cancelled while IDENT is in flight', async () => {
    const controller = new AbortController()
    const { line, turn, commands } = dn2Line({ onIdent: () => controller.abort() })
    const confirmedHello = vi.fn()
    await expect(readDn2DiagnosticIdentity(line, turn, controller.signal, { confirmedHello }))
      .rejects.toMatchObject({ name: 'AbortError' })
    expect(confirmedHello).not.toHaveBeenCalled()
    expect(commands).toEqual([0x01])
  })
})
