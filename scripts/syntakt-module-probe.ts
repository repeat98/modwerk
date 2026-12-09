// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { UploadSession, type UploadTransport } from '../src/engine/elekloader/upload-session.ts'
import { UPLOAD_RESPONSE } from '../src/engine/elekloader/upload-wire.ts'
import { encodeModuleSet, parseSetIdentity } from '../src/engine/elekloader/set-package.ts'
import { askLink, pack7, u32, unpack7 } from '../src/engine/elektron/link-wire.ts'
import { findUnit, midiLine } from '../src/engine/elektron/os-upgrade-midi.ts'
import { nodeMidiAccess } from './zoom-device.ts'

const usage = 'Usage: node scripts/syntakt-module-probe.ts <status|trial|keep|undo|clear> PRIVATE_BUILD_DIR'
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function main() {
  const [action, folder, extra] = process.argv.slice(2)
  if (action === '--help') { console.log(usage); return }
  if (!folder || extra || !['status', 'trial', 'keep', 'undo', 'clear'].includes(action)) throw new Error(usage)
  const report: { moduleBaseSha256?: string; probePackageSha256?: string } =
    JSON.parse(await readFile(join(folder, 'syntakt-base.json'), 'utf8'))
  const expectedBase = report.moduleBaseSha256
  const smoke = await readFile(join(folder, 'syntakt-module-probe.mwrm'))
  if (!expectedBase || !/^[0-9a-f]{64}$/.test(expectedBase) || hash(smoke) !== report.probePackageSha256)
    throw new Error('The probe package and build report must come from the same private build.')
  const access = await nodeMidiAccess()
  try {
    const unit = findUnit(access, 'Syntakt')
    if (!unit) throw new Error('Connect exactly one Syntakt USB MIDI input and output.')
    const line = midiLine(unit.input, unit.output)
    const send = (command: number, body: number[] = []) => askLink(line, command, body, { timeoutMs: 3000 })
    try {
      const ident = await send(1)
      if (ident.length !== 7 || ident[0] !== 0x16 || ident[1] !== 1 || ident[2] !== 42 ||
          new TextDecoder().decode(ident.subarray(3)) !== 'MWT1') throw new Error('The unit must run the MWT1 development probe.')
      const diagnose = async () => {
        const bytes = unpack7(await send(0x22))
        if (bytes.length !== 16) throw new Error('Invalid Syntakt probe diagnostics.')
        const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        return { build: 'MWT1', restore: data.getUint32(0), keptGeneration: data.getUint32(4),
          ticks: data.getUint32(8), keepPending: data.getUint32(12) !== 0 }
      }
      const transport: UploadTransport = {
        async exchange(frame, signal) {
          for (let at = 0; at < frame.length; at += 96) {
            signal.throwIfAborted()
            await send(0x31, [...u32(at), ...pack7(frame.subarray(at, at + 96))])
          }
          signal.throwIfAborted()
          const bytes = unpack7(await send(0x32, u32(frame.length)))
          if (bytes.length !== UPLOAD_RESPONSE) throw new Error('Invalid Syntakt upload response length.')
          return bytes
        },
      }
      const before = await diagnose()
      if (action === 'status') {
        const current = before.restore <= 1 ? await UploadSession.connect(transport, expectedBase) : undefined
        console.log(JSON.stringify({ ...before, phase: current?.status.phase }, null, 2))
        return
      }
      const session = await UploadSession.connect(transport, expectedBase)
      if (action === 'undo') {
        if (!session.adopt()) throw new Error('There is no retained upload to undo.')
        if (['receiving', 'verified'].includes(session.status.phase)) await session.cancel()
        else await session.rollback()
      } else {
        const record = unpack7(await send(0x34))
        const baseline = parseSetIdentity(new DataView(record.buffer, record.byteOffset, record.byteLength))
        const removal = new Uint8Array(32)
        removal.set(smoke.subarray(0, 8))
        removal.set(smoke.subarray(28, 32), 28)
        const bundle = encodeModuleSet(expectedBase, baseline, [action === 'clear' ? removal : smoke])
        await session.stage({ base: expectedBase, sha256: hash(bundle), data: bundle })
        await session.activate()
        if (action === 'trial') {
          await session.startTrial()
          const first = (await diagnose()).ticks
          await wait(450)
          const last = (await diagnose()).ticks
          await session.rollback()
          if (first === last) {
            await session.leaveUploadMode()
            throw new Error('The probe did not advance its tick counter.')
          }
          console.log('Trial ran for ' + ((last - first) >>> 0) + ' UI ticks and was undone.')
        } else await session.accept()
      }
      if (session.status.phase !== 'normal') await session.leaveUploadMode()
      const after = await diagnose()
      if ((action === 'trial' || action === 'undo') && before.keptGeneration !== after.keptGeneration)
        throw new Error('The kept generation changed during Undo.')
      console.log(JSON.stringify(after, null, 2))
    } finally { line.close() }
  } finally { access.close() }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
