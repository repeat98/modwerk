import { createHash } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { packSection } from '../src/engine/aplib'
import { contentChecksum, encodeSyx } from '../src/engine/elektron/sysex'
import { ELE3_DEVICES } from '../src/engine/elektron/ele3'
import { createFrontendTools } from './frontend-mcp.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
// A generated Digitakt II container, no firmware bytes: its image ends with a stand-in .run block.
function syx(seed, lock = null) {
  const body = Uint8Array.from({ length: 512 }, (_, i) => (i * seed) % 251)
  const tail = lock ? new TextEncoder().encode(lock) : new Uint8Array()
  const image = new Uint8Array(body.length + (lock ? 12 + tail.length : 0))
  image.set(body)
  if (lock) { image.set(new TextEncoder().encode('ELKSTORE'), body.length); new DataView(image.buffer).setUint32(body.length + 8, tail.length); image.set(tail, body.length + 12) }
  const packed = packSection(image)
  const container = new Uint8Array(64 + packed.length + (-packed.length & 15)), view = new DataView(container.buffer)
  container.set([0x45, 0x4c, 0x45, 0x33])
  view.setUint32(0x1c, 1); view.setUint32(0x20, 3); view.setUint32(0x24, 64); view.setUint32(0x28, packed.length); view.setUint32(0x2c, 0x40000400)
  container.set(packed, 64)
  const stream = new Uint8Array(8 + container.length), streamView = new DataView(stream.buffer)
  streamView.setUint32(0, container.length); streamView.setUint32(4, contentChecksum(container)); stream.set(container, 8)
  const id = ELE3_DEVICES['digitakt-ii'].sysexId, framing = Uint8Array.from([0xf0, 0, 0x20, 0x3c, id, 0, 0x7d, 0, 0x10, 1, 2, 3, 0, 0, 0, 0xf7])
  return encodeSyx(stream, id, framing, framing)
}
const put32 = v => [0, 1, 2, 3, 4].map(i => v >>> 7 * i & 0x7f)
const get32 = (p, at) => (p[at] | p[at + 1] << 7 | p[at + 2] << 14 | p[at + 3] << 21 | (p[at + 4] & 0x0f) << 28) >>> 0
const pack7 = data => { const out = []; for (let i = 0; i < data.length; i += 7) { const c = data.subarray(i, i + 7); out.push(c.reduce((t, b, k) => t | (b & 0x80 ? 0x40 >> k : 0), 0), ...Array.from(c, b => b & 0x7f)) } return out }
// diag.h's log, big-endian: START and BASE, one load record (a made-up log, no unit's).
function logBytes() {
  const bytes = new Uint8Array(6148), v = new DataView(bytes.buffer)
  ;[0x4d574447, 2, 0xabcd, 1, 3, 1, 2].forEach((x, i) => v.setUint32(4 * i, x))
  const load = 40 + 92, incident = load + 32 * 96
  ;[3, 1, 5].forEach((x, i) => v.setUint32(load + 4 * i, x)); ;[623, 765, 0, 0, 0, 0, 600, 10, 742, 371].forEach((x, i) => v.setUint16(load + 12 + 2 * i, x))
  ;[[1, 1, 0], [2, 7, 0x91b73d51]].forEach(([seq, kind, a], n) => { const at = incident + 92 * n; v.setUint32(at, seq); v.setUint32(at + 4, 1); v.setUint32(at + 12, a); v.setUint16(at + 16, kind) })
  return bytes
}
// A Digitakt II with a Modwerk base (link.c): ident in its own layout (eighteen numbers: a release base sends zeros
// from armed to the boot record), load (0x23), diag (0x22) and log (0x24: the offset, the log's seq, then up to
// 128 bytes), or status 2 from a base without them. bumps: the log's seq moves before each of the first `bumps`
// closing reads of part 0. loader: the runtime loader compiled for the computer (hostLoader below): a whole upload
// frame (0x30) goes to it, mods (0x33) answers from it; without it, a base before the loader.
function fakeDt2({ set = null, release = true, load = null, log = null, name = 'Elektron Digitakt II', bumps = 0, loader = null, drive = null } = {}) {
  const input = { id: 'i', name, state: 'connected', onmidimessage: null }, requests = {}
  const dev = release ? new Array(11).fill(0) : [1, 0, 0, 0, 0, 0, 0, 0x47feffbc, 0, 0, 0]
  const ident = [1, 3, 0, 228, ...dev, 0, ...(set ? [set.crc, set.bytes] : [])].flatMap(put32)
  const answer = (data, status, reply) => input.onmidimessage?.({ data: Uint8Array.from([0xf0, 0x7d, 0x4d, 0x57, 0x4c, 1, data[6], data[7] | 0x40, status, ...reply, 0xf7]) })
  let closing = 0
  const output = { id: 'o', name, state: 'connected', send(data) {
    const body = data.slice(8, -1)
    requests[data[7]] = (requests[data[7]] ?? 0) + 1
    if (drive && data[7] === 0x35) {
      const row = drive.saved ? Buffer.concat([drive.pkg.subarray(28, 32), Buffer.from([1, 1, 0, 0]),
        createHash('sha256').update(drive.pkg).digest().subarray(0, 16)]) : Buffer.alloc(0)
      const list = Buffer.alloc(8)
      list.writeUInt32BE(drive.saved ? 1 : 0)
      list.writeUInt32BE(drive.saved ? 0x10106 : 1, 4)
      queueMicrotask(() => answer(data, 0, pack7(Buffer.concat([list, row]))))
      return
    }
    if ((data[7] === 0x30 || data[7] === 0x33) && loader) {
      if (data[7] === 0x33) { queueMicrotask(() => answer(data, 0, pack7(Uint8Array.from([0, 0, 0xfe, 0x60, 0, 0, 0xfe, 0x60, 0, 0, 0, 0, 0, 0, 0, 0, 0x4d, 0x57, 0x49, 0])))); return }
      const n = body.length - Math.ceil(body.length / 8)
      loader.ask('P 0 ' + Buffer.from(body).toString('hex')).then(() => loader.ask('R ' + n))
        .then(out => {
          const reply = Buffer.from(out, 'hex')
          if (drive && out && reply.readUInt16BE(6) === 6 && reply.readUInt32BE(16) === 0) drive.saved = true
          answer(data, out ? 0 : 4, pack7(reply))
        })
      return
    }
    const [status, reply] = data[7] === 0x01 ? [0, drive ? [...ident, ...put32(drive.saved ? 0x10106 : 1), ...put32(0x0200)] : ident]
      : data[7] === 0x23 ? (load ? [0, load.flatMap(put32)] : [2, []])
      : data[7] === 0x22 ? (log ? [0, [0x47f19828, log.length, 0, 0].flatMap(put32)] : [2, []])
      : data[7] === 0x24 ? (!log ? [2, []] : (() => {
        const at = get32(body, 0), view = new DataView(log.buffer)
        if (at >= log.length || at % 128) return [4, []]
        if (at === 0 && closing++ % 2 === 1 && bumps > 0) { bumps--; view.setUint32(16, view.getUint32(16) + 1) }
        return [0, [...put32(at), ...put32(view.getUint32(16)), ...pack7(log.subarray(at, at + 128))]]
      })())
      : [2, []]
    queueMicrotask(() => answer(data, status, reply))
  } }
  return { input, output, inputs: new Map([['i', input]]), outputs: new Map([['o', output]]), requests, onstatechange: null, close() {} }
}

describe('the developer MCP’s Digitakt II over its link', () => {
  let frontend, folder, images, service
  beforeAll(async () => {
    const bundled = await build({ root, configFile: false, logLevel: 'silent', define: {
      'import.meta.env.VITE_COMMUNITY_API_URL': JSON.stringify('http://127.0.0.1:8788/api'), 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': JSON.stringify('/'),
    }, build: { ssr: join(root, 'scripts/frontend-mcp-bridge.ts'), write: false, minify: false, sourcemap: false } })
    frontend = await import('data:text/javascript;base64,' + Buffer.from(bundled.output.find(entry => entry.type === 'chunk' && entry.isEntry).code).toString('base64'))
  }, 60000)
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'modwerk-mcp-dt2-test-')); images = await mkdtemp(join(tmpdir(), 'modwerk-dt2-images-'))
    await writeFile(join(images, 'a-other.syx'), syx(3)); await writeFile(join(images, 'b-built.syx'), syx(7))
  })
  afterEach(async () => { await service?.close(); service = undefined; await rm(folder, { recursive: true, force: true }); await rm(images, { recursive: true, force: true }) })
  const open = (access, options = {}) => createFrontendTools({ dataDir: folder, elektronMidi: true, elektronImages: images, ...options }, frontend, { elektronAccess: async () => access, now: () => 0 })

  it('reads a development base’s identity and names the image whose set the unit runs', async () => {
    const set = frontend.rytmSetIdentity(syx(7), 64, 'digitakt-ii')
    service = await open(fakeDt2({ set, release: false }))
    const status = await service.call('device_status')
    expect(status).toMatchObject({ machine: 'digitakt-ii', inventory: null,
      state: { status: 'ready', identity: { release: false, armed: true, set, loader: { live: 0, refusal: 'none' }, ramBoot: { status: 'none' } } } })
    expect(status.build).toMatchObject({ file: 'b-built.syx' })
  })
  it('reads a release base: no set identity, no loader', async () => {
    service = await open(fakeDt2())
    expect(await service.call('device_status')).toMatchObject({ machine: 'digitakt-ii', build: null, loader: 'unsupported',
      state: { identity: { release: true, armed: false, set: null } } })
  })
  it('reads the audio load and the log in parts, and reports a base without them as unsupported', async () => {
    service = await open(fakeDt2({ load: [463, 528, 528, 19, 14396], log: logBytes() }))
    expect(await service.call('device_load')).toEqual({ machine: 'digitakt-ii', supported: true,
      reading: { windowPercent: 46.3, windowPeakPercent: 52.8, peakPercent: 52.8, windows: 19, blocks: 14396 } })
    const { machine, supported, log } = await service.call('device_log')
    expect({ machine, supported, seq: log.seq }).toEqual({ machine: 'digitakt-ii', supported: true, seq: 3 })
    expect(log.incidents.map(i => [i.kind, i.a])).toEqual([['start', 0], ['base', 0x91b73d51]])
    await service.close(); service = await open(fakeDt2())
    expect(await service.call('device_load')).toEqual({ machine: 'digitakt-ii', supported: false, reading: null })
    expect(await service.call('device_log')).toEqual({ machine: 'digitakt-ii', supported: false, log: null })
  })
  it('reads the log again when a record is written during the read, and gives up after three passes', async () => {
    const access = fakeDt2({ log: logBytes(), bumps: 1 })
    service = await open(access)
    expect((await service.call('device_log')).log.seq).toBe(4)
    expect(access.requests[0x24]).toBe(2 * (Math.ceil(6148 / 128) + 1))
    await service.close(); service = await open(fakeDt2({ log: logBytes(), bumps: 3 }))
    await expect(service.call('device_log')).rejects.toThrow(/kept changing/)
  })
  // The runtime loader on the host, one request a line (the Model:Cycles' harness, test_modules.c, over the Analog
  // Rytm's modules.c and runtime.c: the same controller and loader the Digitakt II's link.c drives), and a package.
  const cc = spawnSync('cc', ['--version']).status === 0
  function hostLoader() {
    const base = join(root, 'sdk/machines/analog-rytm-mkii/elekloader/base'), rt = join(root, 'sdk/runtime')
    const exe = join(folder, 'loader')
    const built = spawnSync('cc', ['-std=c99', '-DMODWERK_HOST', '-DRUNTIME_MODULES=16u', '-DRUNTIME_POOL_BYTES=65536u', '-I', join(rt, 'loader'), '-I', join(rt, 'upload'),
      join(root, 'sdk/machines/model-cycles/elekloader/base/test_modules.c'), join(base, 'modules.c'), join(base, 'runtime.c'), join(rt, 'loader/loader.c'),
      join(rt, 'upload/upload.c'), join(rt, 'upload/wire.c'), join(rt, 'upload/sha256.c'), '-o', exe])
    expect(built.status, String(built.stderr)).toBe(0)
    const child = spawn(exe), lines = createInterface({ input: child.stdout }), waiting = []
    lines.on('line', line => waiting.shift()?.(line))
    let chain = Promise.resolve()
    const loader = { ask: line => (chain = chain.then(() => new Promise(resolve => { waiting.push(resolve); child.stdin.write(line + '\n') }))) }
    const pkg = Buffer.concat([Buffer.from('MWRM'), Buffer.from([0, 4, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0x10, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0x59, 0x4c, 0xfd, 0x26]),
      Buffer.alloc(4), Buffer.from([0x4e, 0x75, 0x4e, 0x71])])
    return { child, loader, pkg }
  }
  it('refuses a removal disguised as an install during review', async () => {
    const removal = Buffer.alloc(32)
    removal.write('MWRM')
    removal.writeUInt16BE(4, 4)
    removal.writeUInt32BE(0x594cfd26, 28)
    await writeFile(join(images, 'remove.mwrm'), removal)
    const access = fakeDt2({ set: { crc: 0x12345678, bytes: 64 } })
    service = await open(access, { allowDeviceWrites: true })
    await expect(service.call('device_review', { moduleIds: ['remove.mwrm'] })).rejects.toThrow('remove:NAME')
    expect(access.requests[0x30] ?? 0).toBe(0)
  })
  it.skipIf(!cc)('installs a reviewed package through the controller and checks the +Drive hash', async () => {
    const { child, loader, pkg } = hostLoader()
    try {
      await writeFile(join(images, 'hello.mwrm'), pkg)
      const access = fakeDt2({ set: { crc: 0x12345678, bytes: 64 }, loader, drive: { pkg } })
      service = await open(access, { allowDeviceWrites: true })
      const { review } = await service.call('device_review', { moduleIds: ['hello.mwrm'] })
      const result = await service.call('device_install', { review })
      expect(result).toMatchObject({ installed: true, inventory: [{ id: '594cfd26', sha: createHash('sha256').update(pkg).digest('hex').slice(0, 32) }] })
      expect(access.requests[0x35]).toBeGreaterThanOrEqual(3)
    } finally { child.stdin.end() }
  }, 30000)
  it.skipIf(!cc).each([['a development', false], ['a release', true]])('reviews a package on %s base, verifies it without saving and rejects RAM-only installation, a whole frame a request', async (_, release) => {
    const { child, loader, pkg } = hostLoader()
    try {
      await writeFile(join(images, 'hello.mwrm'), pkg)
      const access = fakeDt2({ set: { crc: 0x12345678, bytes: 64 }, release, loader })
      service = await open(access, { allowDeviceWrites: true })
      const review = await service.call('device_review', { moduleIds: ['hello.mwrm'] })
      expect(review).toMatchObject({ machine: 'digitakt-ii', changes: [{ module: 'hello.mwrm', bytes: pkg.length }] })
      expect(review.base).toBe(frontend.mcUploadBase(0x12345678))
      const result = await service.call('device_verify', { review: review.review })
      expect(result).toMatchObject({ machine: review.machine, verified: true, phase: 'normal', active: review.active })
      await expect(service.call('device_verify', { review: review.review })).rejects.toThrow(/expired/)
      const again = await service.call('device_review', { moduleIds: ['hello.mwrm'] })
      await expect(service.call('device_install', { review: again.review })).rejects.toThrow(/RAM|\+Drive/)
      expect(access.requests[0x31] ?? 0).toBe(0) // never in parts
    } finally { child.stdin.end() }
  }, 30000)
})
