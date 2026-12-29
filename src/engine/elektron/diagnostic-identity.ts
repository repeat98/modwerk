// SPDX-License-Identifier: GPL-3.0-or-later
import type { UploadSession } from '../elekloader/upload-session'
import { ZERO_DIGEST, type UploadStatus } from '../elekloader/upload-wire'
import { ident, type LinkIdent } from './dn2-link'
import { dt2Set, parseDt2Ident, type Dt2Identity, type Dt2SetModule } from './dt2-link'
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

type ConfirmedDn2Hello = {
  line: LinkLine
  session: UploadSession
  reply: UploadStatus
  /** The IDENT that accompanied this observation on the same open line. */
  identity: Pick<LinkIdent, 'version' | 'ticks' | 'received' | 'bootStatus'>
}

type Dn2DiagnosticOptions = {
  /** From the reviewed build's .identity file. */
  expectedLayoutDigest?: string
  /** Read an existing observation synchronously inside the MIDI turn. The owner must clear it on
   * reconnect or other loss of session continuity. IDENT alone cannot establish that continuity. */
  confirmedHello?: () => ConfirmedDn2Hello | undefined
}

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

  return dt2DiagnosticFromReading(identity, await confirmed(() => dt2Set(call, identity.stored?.generation)))
}

/** Project an existing link read without issuing any MIDI requests. */
export function dt2DiagnosticFromReading(identity: Dt2Identity, set: readonly Dt2SetModule[] | null): ElektronDiagnosticIdentity {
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

/** Only reuse the HELLO the upload owner last confirmed on this connection. */
function currentDn2Hello(line: LinkLine, identity: LinkIdent, observation?: ConfirmedDn2Hello) {
  if (!observation || observation.line !== line || !observation.session.connectionTrusted) return null
  const { reply, identity: earlier } = observation
  if (identity.version !== earlier.version || identity.ticks < earlier.ticks || identity.received < earlier.received ||
      identity.bootStatus !== earlier.bootStatus || observation.session.status !== reply ||
      reply.command !== 'hello' || reply.result !== 'ok' || reply.base === ZERO_DIGEST) return null
  return reply
}

/** Diagnostic reads send IDENT only. An upload owner may supply an existing HELLO observation,
 * but discovery here must never send HELLO and reset a trial's host-silence timer. */
export async function readDn2DiagnosticIdentity(
  line: LinkLine,
  turn: MidiTurn,
  signal: AbortSignal,
  { expectedLayoutDigest, confirmedHello }: Dn2DiagnosticOptions = {},
): Promise<ElektronDiagnosticIdentity | null> {
  signal.throwIfAborted()
  return turn(async () => {
    signal.throwIfAborted()
    const identity = await confirmed(() => ident(line))
    signal.throwIfAborted()
    if (!identity?.version) return null

    const status = currentDn2Hello(line, identity, confirmedHello?.())
    signal.throwIfAborted()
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
  })
}
