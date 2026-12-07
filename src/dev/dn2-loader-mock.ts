import { digestBytes, encodeUploadRequest, UploadCommand, UploadPhase, UPLOAD_RESPONSE, UPLOAD_VERSION, ZERO_DIGEST } from '../engine/elekloader/upload-wire'
import { LINK_COMMANDS, LINK_HEADER, pack7, u32, unpack7, type LinkLine } from '../engine/elektron/dn2-link'
import type { TrialHello } from '../engine/elektron/elektron-trial-client'

function helloResponse(status: TrialHello) {
  const bytes = new Uint8Array(UPLOAD_RESPONSE)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 0x4d575552) // MWUR
  view.setUint16(4, UPLOAD_VERSION)
  view.setUint16(6, UploadCommand.hello)
  view.setUint32(12, UPLOAD_RESPONSE - 16)
  view.setUint32(20, UploadPhase.indexOf(status.phase))
  view.setUint32(24, Number(status.activeKnown))
  view.setUint32(28, status.generation)
  if (status.phase === 'trial') {
    view.setUint32(32, 1) // last transaction
    view.setUint32(36, 1) // current transaction
    view.setUint32(40, 1024) // bytes received
  }
  view.setUint32(44, 262144) // capacity
  bytes.set(digestBytes(status.base), 48)
  bytes.set(digestBytes(status.session), 80)
  bytes.set(digestBytes(status.active ?? ZERO_DIGEST), 112)
  return bytes
}

export type MockIdentReply = 'complete' | 'missing' | 'short'

/** A simulated Digitone II line for IDENT and loader HELLO. The mock inventory is separate. */
export function mockDn2LoaderLine(checkLink: () => Promise<void>, readHello: () => Promise<TrialHello>,
  identReply: MockIdentReply): LinkLine {
  const ident = [1, 0, 0, 0].flatMap(u32) // Link version, received, dropped, ticks.
  const hello = encodeUploadRequest({ command: 'hello' })
  const reply = (seq: number, command: number, payload: number[]) =>
    Uint8Array.from([...LINK_HEADER, seq, command | 0x40, 0, ...payload, 0xf7])
  let request: Uint8Array | undefined
  return {
    send(frame) { request = frame },
    async next() {
      const frame = request
      request = undefined
      if (!frame) return null
      const seq = frame[6], command = frame[7]
      if (command === LINK_COMMANDS.ident) {
        if (frame.length !== LINK_HEADER.length + 3) throw new Error('Expected IDENT without a payload')
        await checkLink()
        if (identReply === 'missing') return null
        // Keep the valid frame and status, but omit the last five-byte counter.
        return reply(seq, command, identReply === 'short' ? ident.slice(0, -5) : ident)
      }
      if (command !== LINK_COMMANDS.upload) throw new Error('Unexpected mock loader command')
      const body = unpack7(frame.subarray(8, -1))
      if (body.length !== hello.length || body.some((byte, i) => byte !== hello[i]))
        throw new Error('Expected a read-only HELLO')
      return reply(seq, command, pack7(helloResponse(await readHello())))
    },
  }
}
