// SPDX-License-Identifier: GPL-3.0-or-later
import { UploadSession, UploadUnconfirmedError, type UploadPackage } from '../elekloader/upload-session'
import type { UploadStatus } from '../elekloader/upload-wire'
import { ident, LinkError, uploadTransport, type LinkIdent, type LinkLine } from './dn2-link'
import { findUnit, midiLine, type MidiAccessLike } from './os-upgrade-midi'

const LOCK_NAME = 'modwerk-digitone-ii-midi'
type MidiAccess = MidiAccessLike & Partial<Pick<EventTarget, 'addEventListener' | 'removeEventListener'>>
type MidiLocks = { request<T>(name: string, options: LockOptions, run: () => Promise<T>): Promise<T> }
type PortPair = NonNullable<ReturnType<typeof findUnit>>
type Connection = {
  ports: PortPair
  lost: AbortController
  turn?: { line: LinkLine; close(): void }
  identity?: LinkIdent
  upload?: UploadSession
  hello?: UploadStatus
}

export type Dn2UnconfirmedAction = {
  action: 'keep' | 'undo'
  lastConfirmed: UploadStatus | undefined
}

export class Dn2ConnectionChangedError extends Error {
  constructor() {
    super('The Digitone II MIDI connection changed. Reconnect to read the unit again.')
    this.name = 'Dn2ConnectionChangedError'
  }
}

export class Dn2MidiBusyError extends Error {
  constructor(cause: unknown) {
    super('The Digitone II MIDI connection is busy. Try again when the other operation finishes.', { cause })
    this.name = 'Dn2MidiBusyError'
  }
}

/** Owns the already granted Web MIDI access, the selected pair, and its loader session. */
export class Dn2UnitLink {
  private readonly access: MidiAccess
  private readonly locks?: MidiLocks
  private connection?: Connection
  private closed = false
  private queue: Promise<unknown> = Promise.resolve()
  private unconfirmed?: Dn2UnconfirmedAction

  constructor(access: MidiAccess, locks: MidiLocks | undefined = globalThis.navigator?.locks) {
    this.access = access
    this.locks = locks
    access.addEventListener?.('statechange', this.portsChanged)
  }

  /** Historical only. A later successful operation does not establish the outcome of this one. */
  get lastUnconfirmedAction() { return this.unconfirmed }

  private readonly portsChanged = () => { this.currentConnection() }

  private forgetConnection() {
    const connection = this.connection
    this.connection = undefined
    connection?.lost.abort(new Dn2ConnectionChangedError())
    connection?.turn?.close()
  }

  private currentConnection() {
    const ports = this.closed ? null : findUnit(this.access, 'Digitone II')
    if (ports && this.connection?.ports.input === ports.input && this.connection.ports.output === ports.output) return this.connection
    this.forgetConnection()
    if (ports) this.connection = { ports, lost: new AbortController() }
    return this.connection
  }

  private assertCurrent(connection: Connection) {
    if (this.currentConnection() !== connection) throw new Dn2ConnectionChangedError()
  }

  private turn<T>(connection: Connection, work: (line: LinkLine) => Promise<T>): Promise<T> {
    const run = async () => {
      this.assertCurrent(connection)
      const wire = midiLine(connection.ports.input, connection.ports.output)
      const line: LinkLine = {
        send: data => {
          this.assertCurrent(connection)
          wire.send(data)
        },
        next: async ms => {
          const reply = await wire.next(ms)
          this.assertCurrent(connection)
          return reply
        },
      }
      connection.turn = { line, close: wire.close }
      try {
        return await work(line)
      } finally {
        wire.close()
        connection.turn = undefined
      }
    }
    const pending = this.queue.then(async () => {
      this.assertCurrent(connection)
      if (!this.locks) return run()
      const deadline = AbortSignal.timeout(1000)
      const signal = AbortSignal.any([connection.lost.signal, deadline])
      try {
        return await this.locks.request(LOCK_NAME, { signal }, run)
      } catch (error) {
        if (deadline.aborted && error === deadline.reason) throw new Dn2MidiBusyError(error)
        throw error
      }
    })
    this.queue = pending.catch(() => {})
    return pending
  }

  private async readIdentity(connection: Connection, line: LinkLine) {
    const identity = await ident(line)
    this.assertCurrent(connection)
    if (!identity.version || ![identity.received, identity.dropped, identity.ticks].every(Number.isInteger)) {
      throw new LinkError('ident: incomplete or unsupported Digitone II identity reply')
    }
    const previous = connection.identity
    if (previous && (identity.version !== previous.version || identity.bootStatus !== previous.bootStatus ||
      identity.ticks < previous.ticks || identity.received < previous.received)) {
      connection.upload = undefined
      connection.hello = undefined
    }
    connection.identity = identity
    return identity
  }

  async diagnose() {
    const connection = this.currentConnection()
    if (!connection) throw new Dn2ConnectionChangedError()
    return this.turn(connection, async line => {
      const identity = await this.readIdentity(connection, line)
      const { upload, hello } = connection
      const confirmedHello = upload?.connectionTrusted && upload.status === hello ? hello : undefined
      return { identity, confirmedHello }
    })
  }

  /** A fresh connection starts with IDENT. The previous upload outcome remains historical. */
  reconnect() {
    this.forgetConnection()
    return this.diagnose()
  }

  /** The caller must explicitly open the upload session against a reviewed layout digest. */
  async openUpload(expectedLayoutDigest: string) {
    const connection = this.currentConnection()
    if (!connection) throw new Dn2ConnectionChangedError()
    return this.turn(connection, async line => {
      await this.readIdentity(connection, line)
      if (connection.upload?.connectionTrusted) throw new Error('A Digitone II upload session is already open.')
      const upload = await UploadSession.connect({
        exchange: (frame, signal) => {
          this.assertCurrent(connection)
          if (!connection.turn) throw new Error('Digitone II upload requires a MIDI turn.')
          return uploadTransport(connection.turn.line).exchange(frame, signal)
        },
      }, expectedLayoutDigest)
      this.assertCurrent(connection)
      connection.upload = upload
      connection.hello = upload.status
      return upload.status
    })
  }

  private async useUpload(work: (upload: UploadSession) => Promise<UploadStatus>, action?: Dn2UnconfirmedAction['action']) {
    const connection = this.currentConnection()
    const upload = connection?.upload
    if (!connection || !upload) throw new Error('Open a Digitone II upload session first.')
    return this.turn(connection, async () => {
      if (connection.upload !== upload || !upload.connectionTrusted) throw new Error('The Digitone II upload session is no longer trusted.')
      const lastConfirmed = upload.status
      try {
        const status = await work(upload)
        this.assertCurrent(connection)
        return status
      } catch (error) {
        const uncertain = error instanceof Dn2ConnectionChangedError
          ? new UploadUnconfirmedError('The Digitone II action was not confirmed before the connection changed.', lastConfirmed, error)
          : error
        if (action && uncertain instanceof UploadUnconfirmedError) {
          this.unconfirmed = { action, lastConfirmed: uncertain.lastConfirmed }
        }
        throw uncertain
      }
    })
  }

  startTrial(pkg: UploadPackage, signal?: AbortSignal) {
    return this.useUpload(async upload => {
      await upload.stage(pkg, { signal })
      await upload.activate()
      return upload.startTrial()
    })
  }

  keep() {
    return this.useUpload(async upload => {
      if (upload.status.phase === 'trial') await upload.holdTrial()
      return upload.accept()
    }, 'keep')
  }

  undo() { return this.useUpload(upload => upload.rollback(), 'undo') }

  close() {
    this.closed = true
    this.access.removeEventListener?.('statechange', this.portsChanged)
    this.forgetConnection()
  }
}
