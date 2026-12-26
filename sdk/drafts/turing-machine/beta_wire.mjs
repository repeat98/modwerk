// Emulator-only persistent bench: same UsbVendorTransport and UploadSession as device.mjs try.
// Keeping the socket open lets the Python panel gate inspect the actual post-Undo state.
import assert from 'node:assert/strict'
import console from 'node:console'
import process from 'node:process'
import { setTimeout } from 'node:timers'
import { readFileSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { createInterface } from 'node:readline'
import { Bench, device, enumerate } from '../../../scripts/usb-bench.mjs'
import { sha } from '../../../src/engine/elektron/bytes.ts'
import { UploadSession } from '../../../src/engine/elekloader/upload-session.ts'
import { findVendorInterface, RuntimeFeature, UsbVendorTransport } from '../../../src/engine/elekloader/upload-usb.ts'
import { encodeModuleSet, frameCostTable } from '../../../src/engine/elekloader/set-package.ts'
import { diagnostics, removal } from '../../../src/dev/octatrack-usb-lifecycle.ts'

const [socket, filename, expectedBase] = process.argv.slice(2)
assert(process.env.MODWERK_UNIT === 'emulator' && isAbsolute(socket) && statSync(socket).isSocket(),
  'Only a private Unix emulator bench socket is permitted')
const bench = new Bench(socket)
const emit = value => console.log(JSON.stringify(value))
try {
  await bench.ready()
  const unit = device(bench), index = findVendorInterface(await enumerate(bench, false))
  const transport = new UsbVendorTransport(unit, index, { pollMs: 5 })
  const identity = await transport.identify()
  assert.equal(identity.base, expectedBase)
  const bytes = new Uint8Array(readFileSync(filename)), id = new DataView(bytes.buffer).getUint32(28)
  const pkg = { base: expectedBase, data: bytes, sha256: sha(bytes) }
  const inventory = async () => (await transport.inventory()).map(row => row.module)
  emit({ ready: true, base: identity.base })
  let trial
  const moduleId = id.toString(16).padStart(8,'0')
  const refusal = async () => (await transport.selftest(false).catch(() => undefined))?.refusal
  for await (const verb of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (verb === 'close') break
    if (verb === 'trial-poll') {
      assert(trial)
      await diagnostics(unit,index)
      emit({ verb, phase: 'trial' })
      continue
    }
    if (verb === 'trial-rollback') {
      assert(trial)
      const { session, before, previousSet } = trial
      const attempts = []
      const started = Date.now()
      let refused = false
      for (;;) {
        try {
          await session.rollback() // holds/stops the trial first
          break
        } catch (error) {
          const result = error.status?.result
          assert(['unsafe','needs-recovery'].includes(result), error.message)
          attempts.push({ result, phase: session.status.phase, refusal: await refusal() })
          if (Date.now() - started >= (result === 'unsafe' ? 3000 : 20000)) {
            refused = true
            break
          }
          await new Promise(resolve => setTimeout(resolve, 200))
        }
      }
      if (!refused) {
        await session.leaveUploadMode()
        assert.deepEqual(await inventory(), before)
        assert.equal(await transport.setIdentity(), previousSet)
      }
      emit({ verb, before, refused, attempts, phase: session.status.phase,
        activeKnown: session.status.activeKnown, result: session.status.result,
        after: await inventory().catch(() => null) })
      trial = undefined
      continue
    }
    assert(!trial && ['install','trial-start','replace','replace-used','remove','remove-used'].includes(verb))
    const before = await inventory(), previousSet = await transport.setIdentity()
    assert.deepEqual(before, ['install','trial-start'].includes(verb) ? [] : [moduleId])
    let session = await UploadSession.connect(transport, identity.base, { timeoutMs: 60000 })
    let offer = verb.startsWith('remove') ? removal(identity.base,id) : pkg
    const sync = verb === 'remove-used'
    if (sync) {
      // Same whole-set envelope, frame costs and one-row activation budget
      // that OctatrackLink.sync uses (device -- set -FILE).
      const features = (await transport.capabilities())?.features ?? 0
      assert(features & RuntimeFeature.moduleSets)
      const data = encodeModuleSet(identity.base, previousSet, [offer.data],
        features & RuntimeFeature.frameCosts ? frameCostTable() : undefined)
      offer = { base: identity.base, data, sha256: sha(data) }
    }
    // Same bounded busy retry as device.mjs. A rejected commit leaves the
    // previous set intact; retry after the current engine/UI call returns.
    const started = Date.now()
    let refused = false
    const attempts = []
    for (;;) {
      await session.stage(offer)
      try {
        await session.activate(sync ? 10000 : undefined)
        break
      } catch (error) {
        const code = await refusal()
        // The whole-set loader can stay in publishing when BUSY. Like the
        // site, reconnect to the session and roll back the uncompleted set.
        if (sync && error.name === 'UploadUnconfirmedError' && session.status.phase === 'publishing') {
          attempts.push({ result: 'publication-timeout', phase: session.status.phase, refusal: code })
          assert.equal(code,5)
          session = await UploadSession.connect(transport, identity.base, { timeoutMs: 60000 })
          assert.equal(session.status.phase,'publishing')
          assert(session.adopt())
          await session.rollback()
          refused = true
          break
        }
        attempts.push({ result: error.status?.result, phase: session.status.phase, refusal: code })
        console.error('Loader activation refusal:', code, error.status?.result)
        if (code !== 5 && !(verb === 'remove-used' && code === 11)) throw error
        if (code !== 5 || Date.now() - started >= 5000) {
          if (!verb.endsWith('-used')) throw error
          refused = true
          break
        }
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    }
    if (!refused) {
      await session.startTrial()
      if (verb === 'trial-start') {
        trial = { session, before, previousSet }
        assert.deepEqual(await inventory(), [moduleId])
        emit({ verb, before, after: [moduleId], phase: 'trial' })
        continue
      }
      await new Promise(resolve => setTimeout(resolve, 1000))
      await session.holdTrial()
      if (verb.startsWith('replace')) await session.rollback()
      else await session.accept()
    }
    await session.leaveUploadMode()
    const after = await inventory()
    assert.deepEqual(after, verb.startsWith('remove') && !refused ? [] : [moduleId])
    if (verb.startsWith('replace') || refused) assert.equal(await transport.setIdentity(),previousSet,'Undo did not retain the previous set')
    emit({ verb, before, after, refused, attempts, phase: session.status.phase })
  }
} finally {
  bench.socket.end()
}
