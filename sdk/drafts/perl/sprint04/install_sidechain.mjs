// Use the normal upload protocol on a local ot_emu Unix socket.
import process from 'node:process'
import console from 'node:console'
import { setTimeout } from 'node:timers'
import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'

const [repo, socket, packagePath] = process.argv.slice(2)
if (!socket || !isAbsolute(socket) || !packagePath) {
  throw Error('Expected repository, absolute emulator socket and Sidechain package')
}
const load = path => import(pathToFileURL(repo + '/' + path))
const { Bench, device, enumerate } = await load('scripts/usb-bench.mjs')
const { findVendorInterface, UsbVendorTransport } = await load('src/engine/elekloader/upload-usb.ts')
const { UploadSession } = await load('src/engine/elekloader/upload-session.ts')
const { diagnostics } = await load('src/dev/octatrack-usb-lifecycle.ts')
const { sha } = await load('src/engine/elektron/bytes.ts')
const bench = new Bench(socket, { timeoutMs: 30000 })
try {
  await bench.ready()
  const index = findVendorInterface(await enumerate(bench, false))
  const port = device(bench)
  const transport = new UsbVendorTransport(port, index, { pollMs: 5 })
  // ep0 holds submissions during the base's boot restore window.
  for (let attempt = 0; ; attempt++) {
    if ((await diagnostics(port, index)).ticks >= 900) break
    if (attempt >= 1200) throw Error('Boot tick gate timed out')
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  const base = (await transport.identify()).base
  const session = await UploadSession.connect(transport, base, { timeoutMs: 60000 })
  const data = new Uint8Array(await readFile(packagePath))
  await session.stage({ base, data, sha256: sha(data) })
  await session.activate()
  await session.startTrial()
  await session.holdTrial()
  await session.accept()
  await session.leaveUploadMode()
  console.log(JSON.stringify({ base, inventory: await transport.inventory() }))
} finally {
  bench.socket.end()
}
