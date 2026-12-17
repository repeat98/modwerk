// SPDX-License-Identifier: GPL-3.0-or-later
import { decodeUploadResponse, encodeUploadRequest, ZERO_DIGEST } from '../elekloader/upload-wire'
import { ident, uploadTransport } from './dn2-link'
import { dt2Set, parseDt2Ident } from './dt2-link'
import type { LinkLine } from './link-wire'
import type { McCall } from './mc-link'

export type ElektronDiagnosticIdentity = {
  machine: 'digitakt-ii' | 'digitone-ii'
  linkVersion: number
  build: {
    version: string | null
    /** Only set for a match against an independently pinned DN2 layout. */
    layoutDigest: string | null
    /** DT2's CRC and size at boot, independent of both the base build and the live modules. */
    bootSet: { crc: number; bytes: number } | null
  }
  /** What HELLO reports, even if the value is a legacy controller identifier. */
  loaderBaseDigest: string | null
  /** The boot token and the upload controller's generation. Generation can advance within one boot. */
  session: { id: string; generation: number } | null
  activeSet: {
    /** null means unknown or unavailable; [] is a confirmed empty list. */
    modules: readonly { id: string; keptPackageShaPrefix: string | null }[] | null
    /** DN2's reported active digest, including the controller's initial baseline. */
    digest: string | null
  }
  writeCapability: {
    /** The upload protocol answered HELLO. null means this read did not establish support. */
    uploadController: true | null
    /** The remote-control arm reported by IDENT, which does not authorize a write. */
    remoteArmed: boolean | null
  }
}

type MidiTurn = <T>(work: () => Promise<T>) => Promise<T>
const DT2_IDENT = 0x01

/** A diagnostic read can be unavailable on older builds or lose its reply. Keep any separately confirmed fields. */
async function confirmed<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch {
    return null
  }
}

/** Use the caller's existing DT2 line lease for IDENT and the paged SET read. */
export async function readDt2DiagnosticIdentity(call: McCall): Promise<ElektronDiagnosticIdentity | null> {
  const identity = await confirmed(async () => {
    const payload = await call(DT2_IDENT)
    return payload && parseDt2Ident(payload)
  })
  if (!identity) return null

  const set = await confirmed(() => dt2Set(call))
  return {
    machine: 'digitakt-ii',
    linkVersion: identity.linkVersion,
    build: { version: identity.baseVersion, layoutDigest: null, bootSet: identity.set },
    loaderBaseDigest: null,
    session: null,
    activeSet: {
      modules: set?.filter(row => row.live).map(row => ({ id: row.id, keptPackageShaPrefix: row.sha || null })) ?? null,
      digest: null,
    },
    writeCapability: { uploadController: null, remoteArmed: identity.release ? null : identity.armed },
  }
}

/** Both queries take turns on the caller's existing MIDI line. The optional pin must come from the
 * reviewed DN2 build's .identity file. A HELLO digest alone cannot distinguish a layout from a legacy ID.
 * IDENT has no session token, so only HELLO fields are bound to the returned session. */
export async function readDn2DiagnosticIdentity(
  line: LinkLine,
  turn: MidiTurn,
  signal: AbortSignal,
  expectedLayoutDigest?: string,
): Promise<ElektronDiagnosticIdentity | null> {
  const read = <T>(work: () => Promise<T>) => turn(async () => {
    signal.throwIfAborted()
    const result = await confirmed(work)
    signal.throwIfAborted()
    return result
  })
  const identity = await read(() => ident(line))
  if (!identity?.version) return null

  const hello = await read(async () => {
    const request = { command: 'hello' } as const
    const bytes = await uploadTransport(line).exchange(encodeUploadRequest(request), signal)
    return decodeUploadResponse(bytes, request)
  })
  const status = hello?.result === 'ok' && hello.base !== ZERO_DIGEST ? hello : null
  const loaderBaseDigest = status?.base ?? null
  return {
    machine: 'digitone-ii',
    linkVersion: identity.version,
    build: {
      version: null,
      layoutDigest: loaderBaseDigest === expectedLayoutDigest ? loaderBaseDigest : null,
      bootSet: null,
    },
    loaderBaseDigest,
    session: status && { id: status.session, generation: status.generation },
    activeSet: { modules: null, digest: status?.active ?? null },
    writeCapability: { uploadController: status ? true : null, remoteArmed: identity.armed ?? null },
  }
}
