import { expect, it } from 'vitest'
import { sha } from '../src/engine/elektron/bytes.ts'
import { UploadSession, UploadUnconfirmedError } from '../src/engine/elekloader/upload-session.ts'
import { base, controller, old } from '../src/engine/test-fixtures/upload-controller.ts'
import { recover, recoverUnconfirmed } from './upload-recovery.mjs'

/** A trial whose hold (`enter`) the unit did not confirm: the base had already rolled the candidate back, as on the
 * MKI on 7 December 2026, so the reply named the old set and the session stopped sending, leaving upload mode on. */
async function unconfirmedHold() {
  const unit = controller(0), data = new Uint8Array(100).fill(5)
  const session = await UploadSession.connect(unit.transport, base)
  await session.stage({ base, data, sha256: sha(data) }); await session.activate(); await session.startTrial()
  Object.assign(unit.state, { phase: 'ready', active: old, generation: unit.state.generation + 1 })
  await expect(session.holdTrial()).rejects.toBeInstanceOf(UploadUnconfirmedError)
  expect(session.connectionTrusted).toBe(false)
  return unit
}

it('leaves upload mode on a fresh session after the trial hold was not confirmed', async () => {
  const unit = await unconfirmedHold(), lines = []
  expect(unit.state.phase).toBe('ready')
  const status = await recoverUnconfirmed(() => UploadSession.connect(unit.transport, base), undefined, line => lines.push(line))
  expect(status).toMatchObject({ phase: 'normal', active: old })
  expect(unit.state.phase).toBe('normal')
  expect(lines.join('\n')).toMatch(/found ready on a fresh connection, now normal/)
})

it('rolls a trial still running back before it leaves, and says so when recovery fails', async () => {
  const unit = controller(0), data = new Uint8Array(100).fill(6)
  const first = await UploadSession.connect(unit.transport, base)
  await first.stage({ base, data, sha256: sha(data) }); await first.activate(); await first.startTrial()
  const next = await UploadSession.connect(unit.transport, base)
  expect(await recover(next)).toBe('trial')
  expect(unit.state).toMatchObject({ phase: 'normal', active: old })

  const lines = []
  expect(await recoverUnconfirmed(async () => { throw new Error('no reply') }, undefined, line => lines.push(line))).toBeUndefined()
  expect(lines[0]).toMatch(/recovery failed too \(no reply\): run device.mjs recover/)
})
