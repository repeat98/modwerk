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

const usage = 'Usage: node scripts/syntakt-module-probe.ts <status|trial|try-ui|keep|undo|clear> PRIVATE_BUILD_DIR'
const uiFlags = ['draw', 'key', 'encoder', 'settingsBuilt', 'settingsSelected']
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function main() {
  const [action, folder, extra] = process.argv.slice(2)
  if (action === '--help') { console.log(usage); return }
  if (!folder || extra || !['status', 'trial', 'try-ui', 'keep', 'undo', 'clear'].includes(action)) throw new Error(usage)
  const report: { moduleBaseSha256?: string; probePackageSha256?: string; moduleProbeBuild?: string } =
    JSON.parse(await readFile(join(folder, 'syntakt-base.json'), 'utf8'))
  const expectedBase = report.moduleBaseSha256
  const expectedBuild = report.moduleProbeBuild ?? 'MWT1'
  const isPanelActivity = ['MWP1', 'MWP2'].includes(expectedBuild)
  const isUiProbe = ['MWH1', 'MWH2', 'MWH3', 'MWH4', 'MWH5'].includes(expectedBuild) || isPanelActivity
  const requiredHooks = isPanelActivity ? uiFlags.slice(0, 3) : uiFlags
  if ((!isUiProbe && expectedBuild !== 'MWT1') || (action === 'try-ui' && !isUiProbe))
    throw new Error('Use a MAIN hooks build directory for try-ui.')
  const smoke = await readFile(join(folder, isPanelActivity ? 'panel-activity.mwrm' : 'syntakt-module-probe.mwrm'))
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
          new TextDecoder().decode(ident.subarray(3)) !== expectedBuild) throw new Error('The unit must run the ' + expectedBuild + ' development probe.')
      const diagnose = async () => {
        const bytes = unpack7(await send(0x22))
        if (bytes.length !== 16) throw new Error('Invalid Syntakt probe diagnostics.')
        const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        const value = data.getUint32(8)
        const hooks = isUiProbe
          ? Object.fromEntries(requiredHooks.map((name, bit) => [name, Boolean(value & (1 << (16 + bit)))]))
          : undefined
        return { build: expectedBuild, restore: data.getUint32(0), keptGeneration: data.getUint32(4),
          ticks: isUiProbe ? value & 0xffff : value, keepPending: data.getUint32(12) !== 0, hooks }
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
      let missingHooks: string[] = []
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
        if (action === 'trial' || action === 'try-ui') {
          await session.startTrial()
          let first: Awaited<ReturnType<typeof diagnose>>
          let last: typeof first
          try {
            first = await diagnose()
            last = first
            if (action === 'try-ui') {
              console.log(isPanelActivity
                ? 'For the next 20 seconds, press a key and turn an encoder. Look for the square and bar at the bottom right.'
                : 'For the next 20 seconds, press a key, turn an encoder, open SETTINGS and select MODWERK.')
              for (let second = 0; second < 20; second += 1) {
                await wait(1000)
                last = await diagnose()
              }
            } else {
              await wait(450)
              last = await diagnose()
            }
          } finally {
            await session.rollback()
          }
          if (first.ticks === last.ticks) {
            await session.leaveUploadMode()
            throw new Error('The probe did not advance its tick counter.')
          }
          const ticks = isUiProbe ? (last.ticks - first.ticks) & 0xffff : (last.ticks - first.ticks) >>> 0
          console.log('Trial ran for ' + ticks + ' UI ticks and was undone.')
          if (action === 'try-ui') {
            console.log(JSON.stringify(last.hooks, null, 2))
            missingHooks = requiredHooks.filter(name => !last.hooks?.[name])
          }
        } else await session.accept()
      }
      if (session.status.phase !== 'normal') await session.leaveUploadMode()
      const after = await diagnose()
      if (['trial', 'try-ui', 'undo'].includes(action) && before.keptGeneration !== after.keptGeneration)
        throw new Error('The kept generation changed during Undo.')
      console.log(JSON.stringify(after, null, 2))
      if (missingHooks.length) throw new Error('Hooks not observed: ' + missingHooks.join(', '))
    } finally { line.close() }
  } finally { access.close() }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
