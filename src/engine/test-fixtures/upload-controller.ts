// SPDX-License-Identifier: GPL-3.0-or-later
import { UploadCommand, UploadPhase, UploadResult, digestBytes, type UploadPhaseName, type UploadResultName } from '../elekloader/upload-wire'

export const base = '31'.repeat(32), session = '52'.repeat(32), old = '41'.repeat(32)
const names = Object.fromEntries(Object.entries(UploadCommand).map(([name, code]) => [code, name]))

/** The controller (sdk/runtime/upload/upload.c) as far as these tests reach it, with a publication the backend refuses
 * `refusals` times: as upload.c's commit does on MU_UNCHANGED, the staged package is discarded (phase ready). */
export function controller(refusals: number, progress = 0) {
  const state = { phase: 'normal' as UploadPhaseName, generation: 0, last: 0, current: 0, received: 0, length: 0, active: old, digest: old, commits: 0 }
  const reply = (command: number, transaction: number, result: UploadResultName = 'ok') => {
    const out = new Uint8Array(144), view = new DataView(out.buffer)
    view.setUint32(0, 0x4d575552); view.setUint16(4, 1); view.setUint16(6, command); view.setUint32(8, transaction); view.setUint32(12, 128)
    ;[UploadResult.indexOf(result), UploadPhase.indexOf(state.phase), state.phase === 'publishing' ? 0 : 1, state.generation, state.last, state.current, state.received, 8192]
      .forEach((value, i) => view.setUint32(16 + 4 * i, value))
    out.set(digestBytes(base), 48); out.set(digestBytes(session), 80)
    if (state.phase !== 'publishing') out.set(digestBytes(state.active), 112)
    return out
  }
  const exchange = async (frame: Uint8Array) => {
    const view = new DataView(frame.buffer, frame.byteOffset), command = view.getUint16(6), transaction = view.getUint32(8)
    switch (names[command]) {
      case 'enter': state.phase = state.phase === 'trial' ? 'pending' : 'ready'; break // a trial is held, stopped
      case 'leave': state.phase = state.phase === 'pending' ? 'trial' : 'normal'; break
      case 'rollback':
        if (!['pending', 'publishing'].includes(state.phase) || transaction !== state.current) return reply(command, transaction, 'state')
        state.phase = 'ready'; state.active = old; state.generation++; break
      case 'begin':
        if (state.phase !== 'ready' || transaction !== state.last + 1) return reply(command, transaction, 'state')
        state.last = state.current = transaction; state.phase = 'receiving'; state.received = 0
        state.length = view.getUint32(48 + 68); state.digest = Array.from(frame.subarray(80, 112), byte => byte.toString(16).padStart(2, '0')).join(''); break
      case 'chunk': state.received += frame.length - 52; break
      case 'verify': state.phase = 'verified'; break
      case 'commit':
        if (!['verified', 'publishing'].includes(state.phase)) return reply(command, transaction, 'state')
        if (progress-- > 0) { state.phase = 'publishing'; return reply(command, transaction, 'progress') }
        if (state.commits++ < refusals) { state.phase = 'ready'; state.received = 0; return reply(command, transaction, 'backend') }
        state.phase = 'pending'; state.active = state.digest; state.generation++; break
      case 'abort': state.phase = 'ready'; state.received = 0; break
    }
    return reply(command, transaction)
  }
  return { state, transport: { exchange } }
}

