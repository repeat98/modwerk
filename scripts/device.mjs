// SPDX-License-Identifier: GPL-3.0-or-later
// Work directly on a unit running a Modwerk base, without a reboot: read its
// state, install or remove a runtime module. Speaks the USB bench
// protocol, so a real unit needs the bridge (Octatrack only so far):
//
//   ~/.cache/modwerk-upstream/venv/bin/python -B scripts/octatrack-usb-bridge.py /tmp/modwerk-ot.sock &
//   npm run device -- status
//   while [ -f scripts/device.mjs ]; do npm run device -- serve [--share /tmp/modwerk-share.sock]; sleep 1; done   # one long-lived link (starts the bridge
//       if needed; --share lets the frontend MCP use the unit through it, --device-socket that path); send it
//       scripts/device-send.py part2 pick:T1:FX2:E-Verb stats png:/tmp/s.png   # or 'install FILE', 'uninstall FILE', 'boot DIR'
//   npm run device -- install MODULE.mwrm     # save the module and check the card
//   npm run device -- uninstall MODULE.mwrm      # remove the module and check the card
//   npm run device -- install-set A.mwrm,B.mwrm,-C.mwrm  # one atomic change, -FILE removes that module
//   npm run device -- test MODULE.mwrm [--seconds 5] [--pick T1:FX2:NAME]  # hardware test, restores the baseline
//   npm run device -- test-set A.mwrm,B.mwrm [--split]   # split only for memory-limited hardware tests
//   npm run device -- recover                       # an interrupted transfer: roll it back, leave upload mode
//   npm run device -- lifecycle
//   npm run device -- boot BUILD_DIR [--chunk 4096]  # RAM boot: build_core.py's output, no flashing; serve: 'boot DIR 4096'
//   npm run device -- flash BUILD_DIR               # after `boot BUILD_DIR`: that base writes itself to NOR (two slots: it runs on)
//   npm run device -- key PLAY | FUNC+FX1 | 0x27    # development bases (build_core.py --dev)
//   npm run device -- screen [--png FILE] [--scale 1-4]  # the display, in block characters or as a PNG (4x unless --scale)
//   npm run device -- ui                            # tracks, effects and transport as text, read from RAM (MEM)
//   npm run device -- do 'T5 FX2 FUNC+FX2 DOWN*4 YES w300 encC+3 ui stats'  # a sequence in one connection
//   npm run device -- mem 0x80000ec4 16             # RAM, read-only (development bases)
//   npm run device -- state                         # stopped / playing, recording
//   npm run device -- usb                           # a module's USB function and the base's own reconnect for it (USB FUNCTION, usb_function.h)
//   npm run device -- loader                        # the DSP loader's counters (--dsp-loader bases)
//   npm run device -- report                        # its full report (dsp.c modwerk_dsp_report, version 11: 78 words; miss0-2 the first refused packet (dsp_receiver.asm))
//   npm run device -- stats                         # CPU and DSP load, DSP arena, delay buffers, module pool (status.c; the modal is CUE + PROJ)
//   npm run device -- probe 0|1                     # one no-op loader packet to a DSP core
//   npm run device -- meter 0|1                     # the DSP load meter's last 1024-frame window (core 0's idle iterations)
//   npm run device -- missing                       # the modules the project names that are not installed (MISSING request)
//   npm run device -- inuse                         # where each installed module is in use, as a removal and an update would be refused (IN USE)
//   npm run device -- enc A+3 | LEVEL-1 | fader 128 # encoders A-F and LEVEL, the crossfader
//
// --emulator drives ot_emu's USB bench socket instead (it enumerates the device
// first; ot_emu takes one connection, so one command per emulator run).
// A fault, missed pick or interruption before saving restores the previous set.
// Hardware tests never save a module, even when they pass.
import { choosePartRow, panelInput, panelKeys } from './device-panel.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { basename, join, resolve } from 'node:path'
import { createConnection } from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { chmodSync } from 'node:fs'
import { clearStaleSocket } from '../desktop/src/bridge.mjs'
import { parseArgs } from 'node:util'
import { sha } from '../src/engine/elektron/bytes.ts'
import * as formats from '../src/engine/elektron/firmware-formats.ts'
import { OCTATRACK } from '../src/engine/elektron/devices.ts'
import { setBudget, UploadSession, UploadUnconfirmedError } from '../src/engine/elekloader/upload-session.ts'
import { usbAudioInput } from './octatrack-usb-input.mjs'
import { readUsbFunction, reportInventory, reportUsbRecovery, usbFunctionNote } from './octatrack-usb-function.mjs'
import { confirmUsbRollback } from './usb-rollback-confirmation.mjs'
import { recover, recoverUnconfirmed } from './upload-recovery.mjs'
import { findVendorInterface, RuntimeFeature, UsbVendorTransport } from '../src/engine/elekloader/upload-usb.ts'
import { DEVICE_LOG_PAGE, DEVICE_LOG_PAGES, DEVICE_LOG_REQUEST, describeDetail, describeUsbGone, freezeSamples, freezeStack, parseDeviceLog, restartSeen } from '../src/engine/elekloader/device-log.ts'
import { DSP_REPORT_NAMES as REPORT_NAMES, describeSaveFailure, describeStallFrames, describeStallPackets } from '../src/community/octatrack-diagnostics-contract.ts'
import { encodeModuleSet, frameCostTable } from '../src/engine/elekloader/set-package.ts'
import { diagnostics, removal, runLifecycle, runtimePackage, ENTRY } from '../src/dev/octatrack-usb-lifecycle.ts'
import { describeRefusal } from './loader-refusals.mjs'
import { onTrialInterrupt, pickTimeout, transferDecision, testProgress } from './octatrack-device-transfer.mjs'
import { chooserIndex } from './chooser-name.mjs'
import { crashNames, keepSymbols, namesFor, withName } from '../src/dev/address-names.ts'
import { transferVerdict } from '../src/dev/transfer-verdict.ts'
import { Bench, benchEndpoint, device, enumerate, requestServer, shareBench } from './usb-bench.mjs'
import { sequenceDrives, takeUnitTurn } from './unit-queue.mjs'
import { bootOverPendingUpdate, stageRefusal } from './octatrack-step-base.mjs'
import { cardSetLine, cardWriteNote, cardWriteVerdict } from './octatrack-card-write.mjs'
import { describeDsp, describeStream, describeStreamRead, parseStreamReadReply, parseStreamReply, STREAM_DSP_BITS, STREAM_OPS, STREAM_READ_OPS,
  STREAM_READ_REPLY_BYTES, STREAM_READ_REQUEST, STREAM_REPLY_BYTES, STREAM_REQUEST } from './stream-probe.mjs'

const rawArgs = process.argv.slice(2)
let setSpec
const cliArgs = []
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--') { cliArgs.push(...rawArgs.slice(i)); break }
  if (['install-set', 'test-set'].includes(rawArgs[i]) && setSpec === undefined && i + 1 < rawArgs.length && /^-(?!-|h$)/.test(rawArgs[i + 1])) {
    cliArgs.push(rawArgs[i])
    setSpec = rawArgs[++i]
    continue
  }
  cliArgs.push(rawArgs[i])
}
const { values, positionals } = parseArgs({ args: cliArgs, allowPositionals: true, options: {
  help: { type: 'boolean', short: 'h' },
  socket: { type: 'string', default: '/tmp/modwerk-ot.sock' },
  seconds: { type: 'string' },
  pick: { type: 'string' }, // test: T1:FX2:NAME, picked once the module runs (module:dev --pick)
  split: { type: 'boolean', default: false },
  costs: { type: 'string' }, // set: the frame cost table to send, in frame-costs.json's shape (device:price's measuring table)
  emulator: { type: 'boolean', default: false },
  png: { type: 'string' },
  scale: { type: 'string', default: '2' },
  share: { type: 'string' }, // serve: a second bench socket for the frontend MCP (shareBench)
  chunk: { type: 'string' }, // boot: bytes a frame (4096 for the flashed usbtest9 on macOS; docs/OCTATRACK_HARDWARE_TRAPS.md)
  'spend-tries': { type: 'boolean', default: false }, // boot: even over a base update not yet confirmed (bootOverPendingUpdate)
} })
const [command, parsedFile] = positionals
const isSet = command === 'install-set' || command === 'test-set'
const testing = command === 'test' || command === 'test-set'
const file = isSet && setSpec !== undefined ? setSpec : parsedFile
const usage = `Usage: npm run device -- COMMAND [--socket PATH] [--emulator]

  serve [--share PATH]
  status | stats | usb | state | missing | inuse | ui | loader | report
  screen [--png FILE] [--scale 1-4]
  install MODULE.mwrm | install-set FILE,-FILE,… | uninstall MODULE.mwrm  (saves to the card)
  test MODULE.mwrm [--pick T1-8:FX1|FX2:NAME] | test-set FILE,-FILE,… [--split]  [--seconds 1-3600]  (never saves)
  recover | lifecycle
  boot BUILD_DIR [--chunk 1-4096] [--spend-tries] | flash BUILD_DIR
  key NAME[+NAME] | enc A+3 | fader 0-255 | do SEQUENCE
  do 'usb-input w500 usb-input'  read USB Audio input counters twice
  mem ADDR LENGTH | probe 0|1 | meter 0|1

  -h, --help   Show this help`
if (values.help) {
  console.log(usage)
  process.exit(0)
}
if (values.share !== undefined && command !== 'serve') {
  console.error(`--share is only for \`serve\` (to expose a shared bridge); pass \`--socket ${values.share}\` to connect through it.`)
  process.exit(2)
}
const seconds = Number(values.seconds ?? (testing ? 5 : 1))
if (!['serve', 'status', 'stats', 'usb', 'install', 'install-set', 'test', 'test-set', 'recover', 'uninstall', 'lifecycle', 'boot', 'flash', 'key', 'screen', 'state', 'enc', 'fader', 'loader', 'report', 'probe', 'meter', 'missing', 'inuse', 'ui', 'do', 'mem'].includes(command) || (['install', 'install-set', 'test', 'test-set', 'uninstall', 'boot', 'flash', 'key', 'enc', 'fader', 'probe', 'meter', 'do', 'mem'].includes(command) && !file) ||
  (['serve', 'status', 'stats', 'usb', 'recover', 'lifecycle', 'screen', 'state', 'loader', 'report', 'missing', 'inuse', 'ui'].includes(command) && file) ||
  ((isSet || ['install', 'test', 'uninstall'].includes(command)) && positionals.length !== (setSpec === undefined ? 2 : 1)) ||
  (values.seconds !== undefined && !testing) || (values.split && command !== 'test-set') || (values.costs && command !== 'test-set') ||
  (values.pick !== undefined && (command !== 'test' || !/^T[1-8]:FX[12]:.+$/i.test(values.pick))) ||
  !Number.isInteger(seconds) || seconds < 1 || seconds > 3600 || (values.chunk && !(Number(values.chunk) >= 1 && Number(values.chunk) <= 4096 && Number.isInteger(Number(values.chunk))))) {
  console.error(usage)
  process.exit(2)
}

// No --socket and no bridge on the default path, while a `serve --share` session holds the unit: say which socket to pass
// instead of a connection stack trace (12 December 2026: status and do failed so while the session served on a TCP bridge).
const answers = path => new Promise(resolve => { const c = createConnection(benchEndpoint(path), () => { c.end(); resolve(true) }); c.on('error', () => resolve(false)) })
if (command !== 'serve' && !values.emulator && !process.argv.some(a => a === '--socket' || a.startsWith('--socket=')) && !await answers(values.socket)) {
  const shared = process.env.MODWERK_SHARE_SOCKET ?? '/tmp/modwerk-share.sock'
  console.error(await answers(shared) ? `No bridge on ${values.socket}; a device session shares the unit on ${shared}: pass \`--socket ${shared}\`.`
    : `No bridge on ${values.socket} and no device session sharing the unit: start one (\`npm run device -- serve --share /tmp/modwerk-share.sock\` in its loop, docs/OCTATRACK_DRIVING.md) or pass --socket.`)
  process.exit(2)
}

// The unit's turn (scripts/unit-queue.mjs): a command that drives the unit waits in line for it and gives it back when it
// exits. `serve` is the shared link and takes none. Reads (IDENTIFY, RAM, the report, the screen, a read-only `do`) go
// beside another session's turn; `status` does not, since its HELLO moves on the upload session another process may be
// in the middle of (docs/OCTATRACK_DRIVING.md). An emulator needs no turn.
const DRIVES = ['status', 'install', 'install-set', 'test', 'test-set', 'recover', 'uninstall', 'lifecycle', 'boot', 'flash', 'key', 'enc', 'fader', 'probe', 'meter']
if (command !== 'serve' && !values.emulator && (DRIVES.includes(command) || command === 'do' && sequenceDrives(file)))
  await takeUnitTurn({ note: `device ${command}${command === 'do' ? ` '${file.slice(0, 80)}'` : file ? ' ' + basename(file) : ''}`,
    command: 'npm run device -- ' + process.argv.slice(2).join(' ').slice(0, 300),
    expectMs: ['install', 'install-set', 'test', 'test-set', 'uninstall'].includes(command) ? (seconds + 120) * 1000 : command === 'flash' ? 600000 : command === 'boot' ? 300000 : 120000 })

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
// Is a bridge already listening? Not asked of an emulator: ot_emu takes one connection and stops when it hangs up, so serve --emulator
// keeps its one link for the session (docs/TEST_PROCEDURE.md, the same steps on either target).
if (command === 'serve' && !values.emulator && !await new Promise(resolve => { const c = createConnection(benchEndpoint(values.socket), () => { c.end(); resolve(true) }); c.on('error', () => resolve(false)) })) {
  const bridge = spawn(process.env.MODWERK_PYTHON ?? join(homedir(), '.cache/modwerk-upstream/venv/bin/python'),
    ['-B', 'scripts/octatrack-usb-bridge.py', values.socket], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => { bridge.stdout.on('data', d => /ready/.test(d) && resolve()); bridge.once('exit', code => reject(new Error('bridge exited ' + code))) })
  process.once('exit', () => bridge.kill())
}
const bench = new Bench(values.socket)
await bench.ready()
const unit = device(bench), index = findVendorInterface(await enumerate(bench, !values.emulator))
const transport = new UsbVendorTransport(unit, index, { pollMs: 5 })
const identity = await transport.identify()
// DIAG is the Octatrack base's own request; other bases may not answer it.
const diag = () => diagnostics(unit, index).catch(() => undefined)
/** diag.c's log over LOG (any base with it): the parsed log, null before the unit wrote one; throws on a base without LOG. */
async function readLog(on = unit, at = index) {
  const data = new Uint8Array(DEVICE_LOG_PAGE * DEVICE_LOG_PAGES)
  for (let page = 0; page < DEVICE_LOG_PAGES; ++page) {
    const reply = await on.controlTransferIn({ requestType: 'vendor', recipient: 'interface', request: DEVICE_LOG_REQUEST, value: page, index: at }, DEVICE_LOG_PAGE)
    if (reply.status !== 'ok' || reply.data?.byteLength !== DEVICE_LOG_PAGE) throw new Error(`This base does not answer LOG (diag.c): page ${page} ${reply.status} ${reply.data?.byteLength}`)
    data.set(new Uint8Array(reply.data.buffer, reply.data.byteOffset, DEVICE_LOG_PAGE), page * DEVICE_LOG_PAGE)
  }
  return parseDeviceLog(data) ?? null
}

// Development bases (build_core.py --dev, dev.c): keys as the panel reports them, and the composed screen.
const KEYS = { DOWN: 0x20, RIGHT: 0x21, SRC: 0x22, AMP: 0x23, LFO: 0x24, FX1: 0x25, FX2: 0x26, STOP: 0x27, PLAY: 0x28,
  REC: 0x29, CUE: 0x2a, FUNC: 0x2d, PATTERN: 0x2e, BANK: 0x2f, YES: 0x31, NO: 0x32, UP: 0x33, LEFT: 0x34, MIDI: 0x35,
  TEMPO: 0x18, PAGE: 0x1b, PROJ: 0x1c, PART: 0x1d, AED: 0x1e, ARR: 0x1f, SCENEA: 0x19, SCENEB: 0x1a, LEVEL: 0x3e,
  ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => ['TRIG' + (i + 1), i])),
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['T' + (i + 1), 0x10 + i])),
  ...Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map((e, i) => ['PUSH' + e, 0x38 + i])) }
const NOT_DEV = 'This base does not answer development requests: build it with --dev.'
async function devIn(request, value, length) {
  const reply = await unit.controlTransferIn({ requestType: 'vendor', recipient: 'interface', request, value, index }, length)
  if (reply.status !== 'ok' || reply.data?.byteLength !== length) throw new Error(request === 16 ?
    'The base refused this MEM read: development bases read 0x40000400-0x40cfffff, 0x46000000-0x46ffffff, 0x80000000-0x8000ffff and 0x100f0000-0x100fffff only (dev.c).' :
    NOT_DEV)
  return new Uint8Array(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength)
}
/** FUNC+PLAY: hold every key but the last, tap the last, release the held ones. */
async function keys(spec) {
  const codes = spec.split('+').map(name => KEYS[name.toUpperCase()] ?? Number(name))
  if (codes.some(code => !Number.isInteger(code) || code < 0 || code > 63)) throw new Error('Unknown key in ' + spec + ': ' + Object.keys(KEYS).join(' '))
  await panelKeys(devIn, codes)
}
async function screen(png = values.png) {
  const frame = (await devIn(7, 0, 1028)).subarray(4)
  const on = (x, y) => (frame[x * 8 + ((63 - y) >> 3)] >> (7 - ((63 - y) & 7))) & 1
  const s = Math.max(1, Math.min(4, Number(values.scale) | 0))
  if (png) { // greyscale, each pixel s x s (2 unless --scale)
    const rows = Buffer.concat(Array.from({ length: 64 * s }, (_, y) =>
      Buffer.from([0, ...Array.from({ length: 128 * s }, (_, x) => on(Math.floor(x / s), Math.floor(y / s)) ? 255 : 24)])))
    const chunk = (type, data) => { const t = Buffer.from(type), l = Buffer.alloc(4), c = Buffer.alloc(4)
      l.writeUInt32BE(data.length); c.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]) }
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(128 * s, 0); ihdr.writeUInt32BE(64 * s, 4); ihdr[8] = 8; ihdr[9] = 0
    writeFileSync(png, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]))
    return console.log('screen saved to ' + png)
  }
  for (let y = 0; y < 64; y += 2)
    console.log(Array.from({ length: 128 }, (_, x) => ' ▄▀█'[on(x, y) * 2 + on(x, y + 1)]).join(''))
}
/** RAM, read-only (dev.c MEM): at most 511 bytes, never a whole number of 64-byte packets. */
async function mem(at, length) {
  if (length > 448) { // one reply holds at most 511 bytes: read in pieces
    const out = new Uint8Array(length)
    for (let done = 0; done < length; done += 448) out.set(await mem(at + done, Math.min(448, length - done)), done)
    return out
  }
  const n = length % 64 ? length : length + 1
  await devIn(15, at >>> 16, 1)
  return (await devIn(16, at & 0xffff, n)).subarray(0, length)
}
/** The effect id tables, wherever the base keeps them: stock names each only by lea operands, which a base
 * repoints at its own copies (dsp_loader.py choosers): FX1_IDS and FX2_IDS (id -> descriptor, its name at +9, then
 * a 0, which gives the id count) and FX1_ID2POS and ID2POS (id -> chooser row). */
async function effectTables() {
  const operand = async at => { const b = await mem(at, 4); return new DataView(b.buffer, b.byteOffset, 4).getUint32(0) }
  const [fx1, fx2, row1, row2] = [await operand(0x40052798), await operand(0x4005252a), await operand(0x40037aa8), await operand(0x4003770c)]
  const words = async (at, n) => { const b = await mem(at, 4 * n), v = new DataView(b.buffer, b.byteOffset, 4 * n); return Array.from({ length: n }, (_, i) => v.getUint32(4 * i)) }
  const first = await words(fx1, 129), count = first.indexOf(0) < 0 ? 128 : first.indexOf(0)
  return { count, ids: [first.slice(0, count), await words(fx2, count)], rows: [await words(row1, count), await words(row2, count)] }
}
/** MEMORY MAP (dev request 24): the module pool's free bytes and largest free run, the delay-buffer blocks in use, and
 * each core's code arena with the blocks the loader has placed there (committed), sorted by where they start. */
async function memoryMap() {
  const pages = [Buffer.from(await devIn(24, 0, 276))] // then 32 packages a page until the base stalls (fxids.h)
  for (;;) { try { pages.push(Buffer.from(await devIn(24, pages.length, 276))) } catch { break } }
  const b = pages[0]
  if (b.toString('latin1', 0, 4) !== 'MWMP') throw new Error('Not a memory map.')
  const cores = [0, 1].map(core => {
    const arena = b.readUInt16BE(12 + 2 * core), blocks = []
    pages.forEach((page, k) => {
      for (let i = 0; i < 32; i++) {
        const at = page.readUInt16BE(20 + 4 * (32 * core + i))
        if (at !== 0xffff) blocks.push({ p: 32 * k + i, at: at - 64, n: page.readUInt16BE(22 + 4 * (32 * core + i)) })
      }
    })
    blocks.sort((x, y) => x.at - y.at)
    // Holes: free words outside the largest free run (big blocks sit at the top, the rest at the bottom: dsp.c)
    let end = 0, largest = 0
    for (const k of [...blocks, { at: arena, n: 0 }]) { largest = Math.max(largest, k.at - end); end = Math.max(end, k.at + k.n) }
    const used = blocks.reduce((s, k) => s + k.n, 0)
    return { arena, blocks, used, largest, holes: arena - used - largest }
  })
  return { free: b.readUInt32BE(4), largest: b.readUInt32BE(8), buffers: b.readUInt32BE(16), cores }
}
/** The DSP code map (development bases): each core's arena as a bar of 64 cells, each placed block a letter and free
 * words '.', then each block's name, where it starts, its words and the slots that run it, else "preloaded" (code a Part
 * of the bank names, kept loaded so a Part change waits for no upload). watch:N redraws it whenever a block comes, goes
 * or moves (compaction, preloading, a pick) for N seconds, at most 15 (the session answers within 20). */
async function dspmap(seconds) {
  const tables = await effectTables(), names = new Map()
  const label = async d => d ? Buffer.from(await mem(d + 9, 13)).toString('latin1').replace(/\0.*$/s, '') : ''
  const name = async p => {
    if (!names.has(p)) { const n2 = await label(tables.ids[1][p]); names.set(p, (n2 && n2 !== 'NONE') || !p ? n2 : (await label(tables.ids[0][p])) || 'id ' + p) }
    return names.get(p)
  }
  const letter = i => String.fromCharCode(65 + i % 26)
  const t0 = Date.now()
  let last = ''
  do {
    const map = await memoryMap(), live = await mem(0x80000ec4, 16), key = JSON.stringify(map.cores) + live.join()
    if (key !== last) {
      const out = seconds ? [`${((Date.now() - t0) / 1000).toFixed(1)} s`] : []
      for (const core of [1, 0]) {
        const { arena, blocks, used, largest, holes } = map.cores[core], cells = Array(64).fill('.')
        blocks.forEach((k, i) => { for (let c = 0; c < 64; c++) { const mid = (c + 0.5) * arena / 64; if (mid >= k.at && mid < k.at + k.n) cells[c] = letter(i) } })
        blocks.forEach((k, i) => { if (!cells.includes(letter(i))) cells[Math.min(63, Math.floor(k.at * 64 / arena))] = letter(i) }) // smaller than a cell
        out.push(`core ${core} (${core ? 'T1-4' : 'T5-8'}) |${cells.join('')}| ${used}/${arena} words, largest free run ${largest}, holes ${holes}`)
        for (const [i, k] of blocks.entries()) {
          const slots = [...live].flatMap((p, s) => p === k.p && ((s & 7) < 4 ? 1 : 0) === core ? [`T${(s & 7) + 1} FX${s < 8 ? 1 : 2}`] : [])
          out.push(`  ${letter(i)} ${(await name(k.p)).padEnd(13)} @${String(k.at).padEnd(5)} +${String(k.n).padEnd(5)} ${slots.join(', ') || 'preloaded'}`)
        }
      }
      console.log(out.join('\n'))
      last = key
    }
    if (seconds) await wait(250)
  } while (Date.now() - t0 < Math.min(seconds, 15) * 1000)
}
/** A crash record's names on a line of their own (src/dev/address-names.ts), when a build of the running base was kept here. */
const lined = names => names ? '\n  ' + names : ''
/** The build `boot DIR` last started, whose symbols.json and proofs.json `profile` reads. */
const LAST_BOOT = join(homedir(), '.cache/modwerk-octatrack/last-boot')
/** The base's tick profile (development bases, diag.h modwerk_cost): what each hook of the UI tick costs, in µs a tick over
 * N seconds (at most 15), and the frame transfer's µs a frame. The build it reads the address from must be the base that
 * runs: `boot DIR` records DIR, and its proofs name the base. */
async function profile(seconds) {
  let dir = ''
  try { dir = readFileSync(LAST_BOOT, 'utf8').trim() } catch { /* below */ }
  const symbols = dir && JSON.parse(readFileSync(join(dir, 'symbols.json'), 'utf8'))
  const base = dir && JSON.parse(readFileSync(join(dir, 'proofs.json'), 'utf8')).configurationHash
  if (!symbols?.modwerk_cost || base !== identity.base) throw new Error('No symbols for the running base: RAM-boot a development build with `boot DIR` (its symbols.json names modwerk_cost).')
  const read = async () => { const b = await mem(symbols.modwerk_cost, 112), v = new DataView(b.buffer, b.byteOffset, 112); return Array.from({ length: 28 }, (_, i) => v.getUint32(4 * i)) }
  const a = await read(); await wait(1000 * Math.min(seconds, 15)); const b = await read()
  const ticks = (b[15] - a[15]) >>> 0 || 1, frames = (b[11] - a[11]) >>> 0, us = k => (((b[k] - a[k]) >>> 0) / ticks / 132).toFixed(1)
  const hooks = [[0, 'whole chain'], [1, 'runtime'], [2, 'USB'], [3, 'dsp'], [4, 'loader manager'], [5, 'status'], [6, 'controllers'], [7, 'crash'],
    [8, 'diagnostics'], [14, 'module UI ticks'], [24, 'MIDI generators']]
  console.log(`profile over ${ticks} UI ticks, µs a tick: ${hooks.map(([k, name]) => `${name} ${us(k)}`).join(', ')}` +
    (frames ? `; frame transfer ${(((b[10] - a[10]) >>> 0) / frames / 132).toFixed(1)} µs a frame` : ''))
}
/** What the unit shows, as text: each track's effects (their descriptors' names), the current track, transport. */
async function ui() {
  const track = (await mem(0x80000000, 1))[0], live = await mem(0x80000ec4, 16)
  const tables = await effectTables(), names = new Map()
  const name = async descriptor => {
    if (!names.has(descriptor)) names.set(descriptor, Buffer.from(await mem(descriptor + 9, 13)).toString('latin1').replace(/\0.*$/s, ''))
    return names.get(descriptor)
  }
  const [stopped, recording] = await devIn(6, 0, 2)
  const lines = []
  for (let t = 0; t < 8; t++)
    lines.push(`${t === track ? '>' : ' '}T${t + 1} ${(await name(tables.ids[0][live[t]])).padEnd(12)} ${await name(tables.ids[1][live[8 + t]])}`)
  console.log(lines.join('\n') + `\npart ${(await mem(0x80000003, 1))[0] + 1}, ${stopped ? 'stopped' : 'playing'}${recording ? ', recording' : ''}`)
}
/** Wait until test() holds, polling every 50 ms; false after ms. */
async function until(test, ms = 5000) {
  for (const start = Date.now(); Date.now() - start < ms; await wait(50)) if (await test()) return true
  return false
}
/** Is the unit an MKII? Stock's boot probe sets the flag at 0x46c8d18c on an MKII and clears it on an MKI. Read every
 * time: a share server outlives the unit it started with, and one started on an MKI drove an MKII's Part menu the
 * MKI's way (13 December 2026). */
async function mkii() {
  return (await mem(0x46c8d18c, 4)).some(b => b)
}
/** Select Part n (1 up, 2 right, 3 down, 4 left), then wait for the Part to change. An MKII holds PART and taps the arrow.
 * An MKI has no PART key, and stock checks FUNC there instead: FUNC + MIDI opens its Part window on the current Part, an
 * arrow moves the cursor, YES selects and closes it (#2099). */
async function part(n) {
  const arrow = ['UP', 'RIGHT', 'DOWN', 'LEFT'][n - 1]
  if (await mkii()) await keys('PART+' + arrow)
  else await run(`FUNC+MIDI w300 ${arrow} w150 YES`)
  if (!await until(async () => (await mem(0x80000003, 1))[0] === n - 1)) throw new Error('Part ' + n + ' did not become active.')
}
/** The Part menu (RENAME, RELOAD, SAVE, SAVE ALL), then YES on `row` (1 RELOAD, 2 SAVE), read back first (choosePartRow).
 * FUNC + PART on an MKII; on an MKI, FUNC + BANK in the Part window (FUNC + MIDI), which NO closes afterwards (#2099). */
async function partMenu(row) {
  const choose = () => choosePartRow(row, { run, until, read32: async at => { const b = await mem(at, 4); return new DataView(b.buffer, b.byteOffset, 4).getUint32(0) } })
  // With a module's Part Edit row (ot_part_menu) the base opens two columns and remembers the cursor, on BOUNCE say: LEFT,
  // UP past every row the table holds (PART and up to 8 modules) and RIGHT put it on PART's actions first. Stock's
  // one-column menu ignores LEFT and RIGHT (MKII, 3 Dec 2026).
  if (await mkii()) { await run('FUNC+PART w600 LEFT w200 ' + 'UP w150 '.repeat(8) + 'RIGHT w200'); await choose() }
  else { await run('FUNC+MIDI w300 FUNC+BANK w600'); try { await choose() } finally { await run('w300 NO w200') } }
}
/** Pick an effect by name through the stock chooser, then wait until the track runs it (effectTables: id -> descriptor
 * and id -> chooser row); what runs, 0x80000ec4 (FX1 T1-8, FX2). */
async function pick(track, slot, wanted) {
  const tables = await effectTables(), ids = tables.ids[slot - 1], rows = tables.rows[slot - 1]
  let id = typeof wanted === 'number' ? wanted : -1 // a number: that effect id, through its chooser row (pickid)
  if (id < 0) { // a name: the chooser's own, or shortened there to its 12 letters (chooser-name.mjs)
    const names = []
    for (let i = 0; i < tables.count; i++) {
      if (!ids[i]) { names.push(null); continue }
      if (ids[i] + 22 > 0x40d00000) { names.push(null); continue } // the development MEM window ends at 0x40cfffff
      try { names.push(Buffer.from(await mem(ids[i] + 9, 13)).toString('latin1').replace(/\0.*$/s, '')) }
      catch { names.push(null) } // names outside the twin's MEM window cannot identify a pick; numeric inventory picks still work
    }
    id = chooserIndex(names, wanted)
  }
  if (id < 0 || id >= tables.count || (typeof wanted === 'number' && id !== 0 && !rows[id])) throw new Error('No ' + wanted + ' in the FX' + slot + ' chooser.')
  // NO first: right after a pick on another track the next FUNC+FX can be lost, and the LEVEL turn below then changes that
  // track's level in the Part instead of scrolling (owner's MKII, 20 October 2026)
  await run(`NO w300 T${track + 1} FX${slot} FUNC+FX${slot} w150`)
  const cursor = await mem(slot === 1 ? 0x460d5c94 : 0x460d5ca8, 4)
  const move = rows[id] - new DataView(cursor.buffer, cursor.byteOffset, 4).getUint32(0) // the chooser's cursor (dsp.c)
  if (move) await run(`encLEVEL${move < 0 ? '-' : '+'}${Math.abs(move)} w100`) // LEVEL scrolls the chooser, a row a detent
  const refused = (await statusWords())(21), start = Date.now()
  await keys('YES')
  let no = false, running
  const ok = await until(async () => {
    running = (await mem(0x80000ec4 + 8 * (slot - 1) + track, 1))[0]
    return running === id || (no = (await statusWords())(21) !== refused)
  })
  if (no) { // the refusal's reason is on the screen (DSP MEMORY FULL, cycles, ...): keep it before NO clears it
    const shot = join(tmpdir(), `modwerk-refused-T${track + 1}-FX${slot}.png`)
    await screen(shot)
    await keys('NO'); throw new Error(wanted + ' refused on T' + (track + 1) + ' FX' + slot + ' (the loader said no; its screen: ' + shot + ')')
  }
  const took = Date.now() - start
  await keys('NO')
  if (!ok) throw new Error(pickTimeout(wanted, track, slot, running, move === 0))
  console.log(`T${track + 1} FX${slot} ${wanted} (running ${took} ms after YES)`)
}
const named = w => REPORT_NAMES.map((name, i) => name + '=' + (REPORT_HEX.has(name) ? '0x' + w(i).toString(16) : ['job0', 'job1', 'missCore', 'meterCore'].includes(name) ? w(i) | 0 : w(i))).join(' ')
/** The loader's report words printed in hex (the names: octatrack-diagnostics-contract.ts DSP_REPORT_NAMES). */
const REPORT_HEX = new Set(['buffers', 'arenas', 'hostFlags', 'manager', 'used', 'dry', 'intcIprl', 'intcImrl', 'eportPinFlagSelect', 'edmaIntErr', 'csr0csr1', 'edmaEs', 'edmaEsSeen', 'missCheck', 'miss0', 'miss1', 'miss2'])
/** The report, at the length the base sends: 78 words, or 81 past 32 effect ids (version 12: the used and dry
 * masks' second words and a pad at the end; fxids.h). The base answers only its own length. */
async function reportView() {
  for (const words of [78, 81, 83, 85]) { // 32, 64, 96 or 128 ids
    // Only a refusal means the other length; the unit away (USB Audio's reconnect) keeps its own message, which the test tools wait out.
    try { const bytes = await devIn(11, 0, 4 * words); return new DataView(bytes.buffer, bytes.byteOffset, 4 * words) } catch (error) { if (error.message !== NOT_DEV) throw error }
  }
  throw new Error(NOT_DEV)
}
/** status.c's tail of the report (version 11 and up): word i of the first 78. */
async function statusWords() {
  const view = await reportView(), w = i => view.getUint32(4 * i)
  if (w(0) < 11) throw new Error('This base has no status (report version ' + w(0) + ').')
  return w
}
/** MISSING (ep0.c, dsp.c): the modules the project names that are not installed. "MWM", a count, then 24 bytes a handle. */
async function missing() {
  const all = []
  for (let first = 0; ; first += 13) { // pages of 13 from wValue on: a full page means there may be more
    const reply = await unit.controlTransferIn({ requestType: 'vendor', recipient: 'interface', request: 14, value: first, index }, 316)
    if (reply.status !== 'ok' && first) break // a base from before pages: one page is all it has
    if (reply.status !== 'ok' || !reply.data) throw new Error('This base does not answer MISSING: build it with --dsp-loader.')
    const bytes = new Uint8Array(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength), view = new DataView(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength)
    const n = bytes[3], text = (at, length) => String.fromCharCode(...bytes.subarray(at, at + length)).replace(/\0.*$/, '')
    if (text(0, 3) !== 'MWM' || bytes.byteLength !== 4 + 24 * n) throw new Error('Not a MISSING reply.')
    all.push(...Array.from({ length: n }, (_, i) => ({ handle: bytes[4 + 24 * i], layout: view.getUint16(6 + 24 * i),
      module: view.getUint32(8 + 24 * i).toString(16).padStart(8, '0'), name: text(12 + 24 * i, 16) })))
    if (n < 13) break
  }
  return all.length ? JSON.stringify(all) : 'nothing missing'
}
/** IN USE (bRequest 44, elekloader/in_use.h): for each installed module, what a removal and an update in place would be
 * refused for (refusal 7 in use, 11 a window open), with its effect slots and a removed machine's Part copies. */
async function inUse() {
  if (!((await transport.capabilities())?.features & RuntimeFeature.inUse)) return 'this base does not answer IN USE (base 0.8.5 on)'
  const installed = await transport.inventory()
  if (!installed?.length) return 'nothing installed'
  const slots = mask => Array.from({ length: 16 }, (_, i) => i).filter(i => mask >> i & 1).map(i => `T${i % 8 + 1} FX${i < 8 ? 1 : 2}`)
  const parts = bytes => bytes.flatMap((byte, i) => Array.from({ length: 8 }, (_, t) => t).filter(t => byte >> t & 1)
    .map(t => `${i < 4 ? '' : 'saved '}PART ${i % 4 + 1} T${t + 1}`))
  const lines = []
  for (const [entry, item] of installed.entries()) {
    const ask = async how => {
      const a = await transport.inUse(entry, how)
      if (typeof a !== 'object') return a ?? 'no answer'
      if (a.module !== item.module) return 'the inventory moved: ask again'
      return a.refusal ? { refusal: a.refusal, ...(a.effect ? { slots: slots(a.slots) } : {}), ...(a.inParts ? { parts: parts(a.parts) } : {}),
        ...(a.page ? { page: true } : {}), ...(a.elsewhere ? { elsewhere: true } : {}) } : 'free'
    }
    lines.push(JSON.stringify({ module: item.module, name: item.name, removed: await ask(1), updated: await ask(2) }))
  }
  return lines.join('\n')
}

/** Stream probe A (dev request 47; sdk/machines/octatrack/module-adapters/stream_probe.py): `stream` prints the ColdFire's
 * counts and the block times since the last `stream`, `stream:on` starts sending, `stream:off` stops after one last block
 * that asks for a snapshot, `stream:dsp` asks the next block for one and reads the core-0 checker's counts (a few seconds;
 * after `stream:off`, the last snapshot's). */
async function streamProbe(op) {
  const ask = async code => parseStreamReply(await devIn(STREAM_REQUEST, code, STREAM_REPLY_BYTES))
  if (op === 'on' || op === 'off') {
    const r = await ask(op === 'on' ? STREAM_OPS.start : STREAM_OPS.stop)
    if (!r.taken) throw new Error(op === 'off' ? 'The stream probe was not sending.' :
      'The stream probe did not start: the watchdog stopped it after a transfer it gave up; RAM-boot the twin again.')
    console.log(describeStream(r))
    return
  }
  if (op !== 'dsp') return console.log(describeStream(await ask(STREAM_OPS.window)))
  let r = await ask(STREAM_OPS.snapshot)
  const busy = r => r.snapshotPending || r.snapshotWaiting || r.dspReadQueued
  if (!r.taken && !busy(r) && r.dspBits === 0) throw new Error('No snapshot to read: start the stream first (stream:on).')
  for (const until = Date.now() + 30000; busy(r) || r.dspBits < STREAM_DSP_BITS; r = await ask(STREAM_OPS.read)) {
    if (Date.now() > until) throw new Error(`The checker's counts were not read within 30 s (${r.dspBits} of ${STREAM_DSP_BITS} bits).`)
    await wait(250)
  }
  console.log(describeDsp(r))
}

/** Stream probe B (dev request 48; built with --stream-read N): `streamb` prints the reads' counts, the ColdFire's check of
 * the blocks and the times since the last `streamb`; `streamb:on` starts reading (counts and times restart), `streamb:off`
 * stops, `streamb:zero` zeroes the block counts. */
async function streamRead(op) {
  const code = op ? STREAM_READ_OPS[{ on: 'start', off: 'stop', zero: 'zero' }[op]] : STREAM_READ_OPS.window
  const r = parseStreamReadReply(await devIn(STREAM_READ_REQUEST, code, STREAM_READ_REPLY_BYTES))
  if (op && !r.taken) throw new Error(op === 'off' ? 'Stream probe B was not reading.' :
    'Stream probe B did not start: the watchdog stopped it when it recovered the frame chain; RAM-boot the twin again.')
  console.log(describeStreamRead(r))
}

/** One connection for a whole sequence: KEY or KEY+KEY (with *N to repeat), w300 (wait ms), encC+3, fader128, ui, screen, state,
 * stats (one line: CPU, each core's mean/peak per mille and idle passes a frame), png:FILE, mem:0xADDR:LEN, part1-4, pick:T1:FX2:NAME,
 * +KEY / -KEY (press, release), crash (the last crash's record), crashtest (development bases: crash on purpose),
 * stall (the last DSP stall's record), stalltest (development bases: write one now), guardtest / guardtest:0 (development
 * bases: the next start leaves the set's first module out, or holds every module, as after a crash in its restore),
 * saved (the card set's result, modset.c: 1 restored, 10 left out, 11 held; development bases), selftest (PROJ > MODWERK > SELF TEST, about 15 s)
 * hold:N (development bases: host frames wait N seconds, as after a boot), missing (modules the project names, not installed),
 * inuse (where each installed module is in use, as a removal and an update would be refused: IN USE),
 * inventory (the installed modules, INVENTORY), restore (what this start's restore did with each saved module, RESTORE),
 * adopt / adopt:off (development bases: from the next start, restore the card's set another base wrote, writing none),
 * reload (the current Part from its saved copy, through the Part menu), savepart (SAVE there), gap (the longest time between frames since the last gap),
 * late, late:off, late:on, late:US (development bases: the late-entry wait's counts since the last read; switch it; let a held entry go US late, 190 to 363, 363 the next frame's time),
 * stretch:US[:1|2[:TIMES]] (development bases: makes 1 or 2 frame entries in a row US late, TIMES about a second apart),
 * stream, stream:on, stream:off, stream:dsp (stream probe twins, build_core.py --stream-probe N through
 *   module-adapters/stream_probe.py: the block times since the last `stream`; start; stop; the core-0 checker's counts),
 * streamb, streamb:on, streamb:off, streamb:zero (stream probe B twins, --stream-read N: the reads' counts, the ColdFire's
 *   check of the blocks and the times since the last `streamb`; start; stop; zero the block counts),
 * memory (development bases: each memory's use, holes and largest free run), compact (pack each core's code now, timed),
 * dspmap (development bases: each core's code arena drawn, every block named with its slots), dspmap:watch:N (redrawn on change)
 * profile, profile:N (development bases: each UI tick hook's µs over N seconds, from the symbols of the build `boot` started)
 * health (development bases: one JSON line of DSP frames, loader stalls and errors, ticks, CPU, crash and stall record counts; scripts/octatrack-soak.mjs)
 * (spaces in NAME as _; it waits until the track runs it). */
/** Steps that only read: run() leaves out the 60 ms it puts after every other step (a health read cost 80 ms, 60 of
 * them this pause). Not `gap`, `guard` or `cpu`: their reads restart a window or can set a value. */
export const READ_ONLY = /^(health|state|stats|ui|loader|crash|stall|saved|usb-input|inventory|restore|missing|inuse|screen|png:\S+|mem:0x[0-9a-f]+:\d+)$/i
async function run(sequence, until = Infinity) { // serve: past its time limit a sequence stops before its next step
  for (const step of sequence.trim().split(/\s+/)) {
    if (Date.now() > until) throw new Error('stopped at the time limit before ' + step)
    let m
    if ((m = /^w(\d+)$/.exec(step))) await wait(Number(m[1]))
    else if ((m = /^enc([A-F]|LEVEL)([+-]\d+)$/i.exec(step))) await panelInput(devIn, 8, 0x30 | ('ABCDEF'.indexOf(m[1].toUpperCase()) >= 0 ? 'ABCDEF'.indexOf(m[1].toUpperCase()) : 6) | (Number(m[2]) & 0xff) << 8)
    else if ((m = /^fader(\d+)$/.exec(step))) await panelInput(devIn, 8, 0x40 | Number(m[1]) << 8)
    else if (step === 'ui') await ui()
    else if (step === 'screen') await screen()
    else if ((m = /^([+-])([A-Z0-9]+)$/i.exec(step))) { // +BANK holds, -BANK lets go
      const code = KEYS[m[2].toUpperCase()]
      if (code === undefined) throw new Error('Unknown key in ' + step + ': ' + Object.keys(KEYS).join(' ')) // not TRIG1 (undefined | 0x100)
      await panelInput(devIn, 5, code | (m[1] === '+' ? 0x100 : 0))
    }
    else if ((m = /^png:(\S+)$/.exec(step))) await screen(m[1])
    else if ((m = /^mem:(0x[0-9a-f]+):(\d+)$/i.exec(step))) { // RAM, read-only, hex; any length (500-byte reads)
      const at = Number(m[1]), length = Number(m[2]), parts = []
      for (let off = 0; off < length; off += 500) parts.push(Buffer.from(await mem(at + off, Math.min(500, length - off))).toString('hex'))
      console.log(parts.join(''))
    }
    else if (step === 'report') console.log(named(await statusWords())) // the loader's full report (dsp.c modwerk_dsp_report)
    else if (step === 'stalltest') await devIn(18, 0, 1) // development bases: write the stall record now, nothing recovered
    else if (step.startsWith('guardtest')) await devIn(40, step === 'guardtest:0' ? 0 : 1, 1) // development bases: the next start acts as after a crash in its restore
    else if ((m = /^storm([01])$/.exec(step))) await devIn(19, Number(m[1]), 1) // development bases: a finished PEEK goes again at once
    else if ((m = /^mask:(\d+)$/.exec(step))) await devIn(20, Math.min(Number(m[1]), 65535), 1) // development bases: interrupts off for N microseconds
    else if (step === 'missing') console.log(await missing())
    else if (step === 'inuse') console.log(await inUse())
    else if (step === 'usb-input') console.log(JSON.stringify(await usbAudioInput(bench)))
    else if (step === 'inventory') console.log(JSON.stringify(await transport.inventory() ?? 'this base does not answer INVENTORY'))
    else if (step === 'off') console.log(JSON.stringify(await transport.off() ?? 'this base does not answer OFF')) // switched off in PROJ > MODWERK > MODULES
    else if (step === 'restore') console.log(JSON.stringify(await transport.restore() ?? 'this base does not answer RESTORE')) // what this start's restore did with each saved module
    else if (step.startsWith('adopt')) await devIn(43, step === 'adopt:off' ? 0 : 1, 1) // development bases: from the next start, restore the card's set another base wrote, and write none
    else if (step === 'xwatch') { // probe X bases (dev request 26): does anything write X:$7a92-$7fff? per core
      for (const core of [1, 0]) {
        for (const until = Date.now() + 10000; !(await devIn(26, 0x100 | core, 1))[0]; await wait(100))
          if (Date.now() > until) throw new Error('An X watch read stayed queued for 10 s.')
        let v
        for (const until = Date.now() + 15000; ; await wait(200)) { // 96 PEEKs, a few seconds
          const b = Buffer.from(await devIn(26, core, 24)); v = [0, 1, 2, 3, 4, 5].map(i => b.readUInt32BE(4 * i))
          if (v[0] === core && v[1] >= 96) break
          if (Date.now() > until) throw new Error('The X watch was not read within 15 s.')
        }
        console.log(`core ${core} (${core ? 'T1-4' : 'T5-8'}): ${v[5]} passes over X:$7a92-$7fff, ${v[2]} words found changed` +
          (v[2] ? `, the first at X:$${v[3].toString(16)} holding $${v[4].toString(16).padStart(6, '0')} (expected $${(v[3] ^ 0xa5a5a5).toString(16).padStart(6, '0')})` : ''))
      }
    }
    else if (step === 'memory') { // MEMORY MAP (dev request 24): how full and how fragmented each memory is
      const map = await memoryMap(), pool = map.free + (await statusWords())(72) // the base's own size
      console.log(`pool: ${pool - map.free} of ${pool} bytes used; free ${map.free}, largest free run ${map.largest}${map.free ? ` (${Math.round(100 * map.largest / map.free)} % of free)` : ''}`)
      for (const [core, name] of [[1, 'core 1 (T1-4)'], [0, 'core 0 (T5-8)']]) {
        const { arena, blocks, used, largest, holes } = map.cores[core]
        console.log(`${name}: ${used} of ${arena} words in ${blocks.length} blocks [${blocks.map(k => `id ${k.p} @${k.at}+${k.n}`).join(', ')}]; ` +
          `holes ${holes} words, largest free run ${largest} of ${arena - used} free`)
      }
      console.log(`buffer blocks in use: 0x${map.buffers.toString(16)}`)
    }
    else if ((m = /^dspmap(?::watch:(\d+))?$/.exec(step))) await dspmap(Number(m[1] ?? 0))
    else if ((m = /^profile(?::(\d+))?$/.exec(step))) await profile(Number(m[1] ?? 3))
    else if (step === 'compact') { // COMPACT (dev request 25): pack each core's code now (transport stopped); how long it took
      const read = async go => { const b = Buffer.from(await devIn(25, go, 8)); return { step: b.readUInt32BE(0), counts: b.readUInt32BE(4) } }
      if (!(await read(1)).step) throw new Error('Compaction did not start: stop the transport and let the loader finish.')
      const start = Date.now()
      for (let r = await read(0); r.step && Date.now() - start < 15000; r = await read(0)) await wait(20)
      const r = await read(0)
      console.log(r.counts === 0xffffffff ? 'compaction gave up (playing again, or ten seconds)' : `compacted in ${(r.counts / 132000).toFixed(1)} ms (${Date.now() - start} ms seen from here)`)
    }
    else if (step === 'guard' || step.startsWith('guard:')) { // GUARD (dev request 29): guard:MILLE sets the frame guard's share
      const b = Buffer.from(await devIn(29, Number(step.slice(6)) || 0, 28)), pc = n => `${(n / 478.91).toFixed(1)} %`
      const [max, late, busy, frames, skips, tracks, share] = [0, 4, 8, 12, 16, 20, 24].map(at => b.readUInt32BE(at))
      console.log(`frame max ${pc(max)}, latest start ${pc(late)}, in the frame interrupt ${frames ? pc(busy * 256 / frames) : '-'} over ${frames} frames, skipped ${skips} on ${[...Array(8).keys()].filter(t => tracks >> t & 1).map(t => 'T' + (t + 1)).join(' ') || '-'}, share ${pc(share)}`)
    }
    else if ((m = /^late(?::(on|off|\d+))?$/.exec(step))) { // LATE (dev request 42): the late-entry wait's counts since the last read; late:off / late:on switch it
      const b = Buffer.from(await devIn(42, m[1] === 'off' ? 1 : m[1] === 'on' ? 2 : Number(m[1] ?? 0), 20)), us = n => `${(n / 132).toFixed(1)} us`
      const [latest, hits, waits, longest, on] = [0, 4, 8, 12, 16].map(at => b.readUInt32BE(at))
      console.log(`late-entry wait ${on ? 'on' : 'off'}: latest entry ${us(latest)} late, ${hits} in the window (80-190 us), ${waits} waited, longest wait ${us(longest)}`)
    }
    else if ((m = /^stretch:(\d+)(?::([12]))?(?::(\d+))?$/.exec(step))) { // STRETCH TEST (dev request 49): US late, 1 or 2 entries in a row, TIMES about a second apart
      const us = Number(m[1]), times = Number(m[3] ?? 1)
      if (us < 81 || us > 185) throw new Error('stretch: 81 to 185 us late, inside the late-entry window')
      let held = 0, latest = 0
      const frames = async () => { // since the last call; both reads restart their window
        const late = Buffer.from(await devIn(42, 0, 20))
        latest = Math.max(latest, late.readUInt32BE(0))
        held += late.readUInt32BE(8)
        return Buffer.from(await devIn(29, 0, 28)).readUInt32BE(12)
      }
      await frames()
      held = latest = 0
      for (let n = 1; n <= times; n++) {
        await devIn(49, us | Number(m[2] ?? 1) << 8, 1)
        await wait(920) // with the check below, not a whole number of steps, so it walks over the pattern
        await frames()
        await wait(50)
        if (!await frames()) throw new Error(`the frames stopped at stretch ${n} of ${times} (${us} us, ${held} entries held): read \`stall\` and save the memory before a restart`)
      }
      console.log(`stretch ${us} us x${m[2] ?? 1}, ${times} times: ${held} entries held, the latest ${(latest / 132).toFixed(1)} us late, frames still running`)
    }
    else if (step === 'cpu' || step.startsWith('cpu:')) { // CPU (dev request 30): cpu:PERCENT sets the CPU budget's allowance
      const b = Buffer.from(await devIn(30, Number(step.slice(4)) || 0, 76)), pc = n => (n / 478.91).toFixed(1)
      const tracks = [...Array(8).keys()].filter(t => b.readUInt32BE(8) >> t & 1).map(t => 'T' + (t + 1)).join(' ') || '-'
      console.log(`allowance ${b.readUInt32BE(0)} %, booked ${b.readUInt32BE(4)} %, refused ${tracks}`)
      // A machine's price is its track's two passes together, at its worst.
      console.log('guarded renders, longest since the last read (% of a frame, both passes): ' + [...Array(8).keys()].map(t => `T${t + 1} ${pc(b.readUInt32BE(12 + 4 * t) + b.readUInt32BE(44 + 4 * t))}`).join(', '))
    }
    else if ((m = /^stream(?::(on|off|dsp))?$/.exec(step))) await streamProbe(m[1])
    else if ((m = /^streamb(?::(on|off|zero))?$/.exec(step))) await streamRead(m[1])
    else if (step === 'gap') { const g = Buffer.from(await devIn(23, 0, 4)).readUInt32BE(0); console.log(`gap ${g} counts ${(g / 132).toFixed(0)} us`) } // since the last read
    // RELOAD from the Part menu, which keeps its cursor and stops at RENAME. Never PART+FUNC+PLAY: that is CLEAR.
    else if (step === 'reload') await partMenu(1)
    // SAVE from the same menu: only on a Part whose working copy equals its saved one (device:test, device:qualify).
    else if (step === 'savepart') await partMenu(2)
    else if ((m = /^hold:(\d)$/.exec(step))) await devIn(22, Number(m[1]), 1) // development bases: host frames wait N seconds, as after a boot
    else if (step === 'saved') { // the self-test record's card set, read without starting a test (modset.c's result)
      const b = Buffer.from(await devIn(21, 0, 96))
      const record = { saved: b.readUInt32BE(60), savedCount: b.readUInt32BE(64), live: b.readUInt32BE(68) }
      console.log(cardSetLine(record, await transport.cardWrite().catch(() => undefined)))
    }
    else if (step === 'selftest' || step === 'selftest:trace') { // dsp.c's self-test (PROJ > MODWERK > SELF TEST): started, then read until it is done
      // :trace prints each read beside the CPU meter's latest half-second window (development bases), to see what a peak was
      const trace = step.endsWith(':trace') && (async (r, t0) => { const w = await statusWords(); console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)} s phase ${r.phase} done ${r.done}/${r.total} ran ${r.ran} cpu now ${w(66)} recorded ${r.cpu} T1-4 ${w(70)} T5-8 ${w(68)}`) })
      const read = async go => { const b = Buffer.from(await devIn(21, go, 96)); return { state: b.readUInt32BE(0), phase: b.readUInt32BE(4), failed: b.readUInt32BE(8),
        modules: b.readUInt32BE(12), dsp: b.readUInt32BE(16), intact: b.readUInt32BE(20), ran: b.readUInt32BE(24), peak: [b.readUInt32BE(28), b.readUInt32BE(32)],
        cpu: b.readUInt32BE(36), done: b.readUInt32BE(40), total: b.readUInt32BE(44), track: [...b.subarray(48, 56)], gap: b.readUInt32BE(56),
        saved: b.readUInt32BE(60), savedCount: b.readUInt32BE(64), live: b.readUInt32BE(68), culprit: b.subarray(76, 92).toString('latin1').replace(/\0.*$/s, '') } }
      let r = await read(1)
      if (r.state !== 1) throw new Error('The self-test did not start: stop the transport, and let the loader finish.')
      for (const start = Date.now(); r.state === 1 && Date.now() - start < 120000; await wait(500)) { r = await read(0); if (trace) await trace(r, start) }
      const why = ['a module broken', 'refused under load', 'frames stopped', 'a core over 90 %', 'loader errors or a stall', 'tracks not back', 'stopped', 'a module did not run alone', 'the CPU over 90 %', 'a frame late', 'code damaged'].filter((_, i) => r.failed >> i & 1)
      console.log(`selftest ${['idle', 'running', 'passed', 'failed'][r.state]}${why.length ? ': ' + why.join(', ') : ''}${r.culprit ? ' (' + r.culprit + ')' : ''}; modules ${r.intact}/${r.modules} intact, ${r.dsp} with DSP effects; ` +
        `together ${r.ran}/${r.dsp} ran (last batch ${r.track.map(id => id ? '0x' + id.toString(16) : '-').join(' ')}), peaks CPU ${r.cpu / 10}% T1-4 ${r.peak[0] / 10}% T5-8 ${r.peak[1] / 10}%; longest frame ${(r.gap / 132).toFixed(0)} us; card set ${r.saved}, ${r.savedCount}/${r.live}`)
    }
    else if (step === 'stall') { // dsp.c's record in battery RAM: the loader as it stood when the last stall was seen
      const b = await mem(0x100ff900, 456), v = new DataView(b.buffer, b.byteOffset, 456), w = i => v.getUint32(4 * i)
      if (w(0) !== 0x4d575354) console.log('stall: none recorded')
      else {
        // diag.c's trace after the boot guard (diag.h): the frames before this stall, two 16-bit times each in DTIM3 counts / 64
        const t = await mem(0x100ffb30, 520), tv = new DataView(t.buffer, t.byteOffset, 520), us = i => Math.round(tv.getUint16(8 + 2 * i) * 64 / 132)
        const kept = tv.getUint32(0) === 0x4d574654 && tv.getUint32(4) === w(1)
        console.log(`stall ${w(1)}: ${['test', 'frames stopped', 'eDMA refused a transfer'][w(2)] ?? 'reason ' + w(2)} at tick ${w(3)}\n  ` +
        named(i => i < w(4) ? w(5 + i) : 0) + `\n  packets core 0 ${Buffer.from(b.subarray(404, 420)).toString('hex')} core 1 ${Buffer.from(b.subarray(420, 436)).toString('hex')}` +
        '\n  ' + describeStallPackets({ packets: [0, 1].map(c => Array.from({ length: 8 }, (_, i) => v.getUint16(404 + 16 * c + 2 * i))), report: Array.from({ length: Math.min(w(4), 96) }, (_, i) => w(5 + i)), host: [v.getUint16(452), v.getUint16(454)] }) +
        `\n  live FX ${Buffer.from(b.subarray(436, 452)).toString('hex')}\n  host ISR selected core 0x${v.getUint16(452).toString(16)} ` +
        `(RXDF ${v.getUint16(452) & 1}: a word the ColdFire never took), core 1 as last read 0x${v.getUint16(454).toString(16)}` +
        (kept ? '\n  ' + describeStallFrames(Array.from({ length: 256 }, (_, i) => us(i))) + '\n  gaps ' + Array.from({ length: 128 }, (_, i) => us(2 * i)).join(' ') + '\n  runs ' + Array.from({ length: 128 }, (_, i) => us(2 * i + 1)).join(' ') : '\n  no frames kept with it (a base before the trace)'))
      }
    }
    else if (step === 'crashtest') await devIn(17, 0, 1) // development bases: an illegal instruction on the next tick (crash.c)
    else if ((m = /^freezetest:(\d+)$/.exec(step))) await devIn(28, Number(m[1]), 1) // development bases: the UI tick stands still N s (diag.c)
    else if (step === 'diaglog') { // diag.c's log over LOG (any base with it): its incidents and the last loads
      const log = await readLog()
      if (!log) console.log('diaglog: no log yet')
      else {
        console.log(`diaglog boot ${log.boot} seq ${log.seq}: ${log.incidents.length} incidents, ${log.loads.length} loads`)
        const setIds = r => r.a + ' [' + [...r.machines, ...r.fx, ...r.keys].slice(0, 4 * r.a).map((b, i, all) => i % 4 ? '' : all.slice(i, i + 4).map(x => x.toString(16).padStart(2, '0')).join('')).filter(Boolean).join(' ') + ']'
        for (const r of log.incidents) if (r.kind === 'freeze_pc') console.log(`  #${r.seq} boot ${r.boot} +${r.second}s freeze_pc: ` +
          freezeSamples(r).map(s => `0x${s.pc.toString(16)}${withName(namesFor(identity.base), s.pc)} level ${s.level} in ${s.task}`).join('; ') +
          freezeStack(r).map((w, i) => `${i ? '' : '; its stack held'} 0x${w.toString(16)}${withName(namesFor(identity.base), w)}`).join(''))
        else if (r.kind === 'set' && r.tempo24 === 0x104) console.log(`  #${r.seq} boot ${r.boot} +${r.second}s set a=${setIds(r)} ${describeSaveFailure(r)}`)
        else if (r.kind === 'usb_gone') console.log(`  #${r.seq} boot ${r.boot} +${r.second}s usb_gone: ${describeUsbGone(r)}`)
        else if (r.kind === 'detail') console.log(`  #${r.seq} boot ${r.boot} +${r.second}s detail: ${describeDetail(r)}`)
        else console.log(`  #${r.seq} boot ${r.boot} +${r.second}s ${r.kind} a=${r.kind === 'base' ? r.a.toString(16).padStart(8, '0') : r.kind === 'set' ? setIds(r) : r.a} cpu ${r.cpu / 10}% T1-4 ${r.dsp1to4 / 10}% T5-8 ${r.dsp5to8 / 10}% ` +
          `${r.playing ? 'playing' : 'stopped'} tempo ${(r.tempo24 / 24).toFixed(1)} screen 0x${r.screen.toString(16)} keys ${r.keys.filter(k => k !== 255).map(k => k.toString(16)).join(',')} ` +
          `fx ${r.fx.map(f => f.toString(16)).join(',')} machines ${r.machines.join(',')}`)
        for (const r of log.loads.slice(-6)) console.log(`  #${r.seq} boot ${r.boot} min ${r.minute} cpu ${r.cpu.map(v => v / 10).join('/')}% T1-4 ${r.dsp1to4.map(v => v / 10).join('/')}% ` +
          `T5-8 ${r.dsp5to8.map(v => v / 10).join('/')}% playing ${r.playing}/${r.samples}` + (r.frameGap !== undefined ? ` frame gap ${r.frameGap} us, tick gap ${r.tickGap} frames` : ''))
        if (log.sheds) console.log(`  live: ${log.sheds.count} renders skipped since the start (MWSK)${log.sheds.lateOver !== undefined ? `, ${log.sheds.lateOver} frame entries later than the late-entry wait can hold` : ''}`)
        if (log.crash) console.log(`  crash record ${log.crash.count}: vector ${log.crash.vector} PC 0x${log.crash.pc.toString(16)} code ${log.crash.code.map(w => w.toString(16).padStart(8, '0')).join(' ')} uncached ${log.crash.memory.map(w => w.toString(16).padStart(8, '0')).join(' ')}` + lined(crashNames(namesFor(identity.base), log.crash.pc, log.crash.stack)))
        if (log.stall) console.log(`  stall record ${log.stall.count}: reason ${log.stall.reason} tick ${log.stall.ticks}, ${log.stall.report.length} report words` + [describeStallFrames(log.stall.frames, log.stall)].filter(Boolean).map(line => '\n    ' + line).join(''))
      }
    }
    else if (step === 'crash') { // crash.c's record in battery RAM: what the last error exception was, and where
      const b = await mem(0x100ff800, 180), v = new DataView(b.buffer, b.byteOffset, 180), w = i => v.getUint32(4 * i)
      if (w(0) !== 0x4d574352) console.log('crash: none recorded')
      else console.log(`crash ${w(1)} (shown ${w(28)}): vector ${w(2) >>> 18 & 0xff} PC 0x${w(3).toString(16)} SR 0x${(w(2) & 0xffff).toString(16)} ` +
        `FS ${(w(2) >>> 24 & 0xc) | (w(2) >>> 16 & 3)} SP 0x${w(19).toString(16)}\n  d ${[...Array(8)].map((_, i) => w(4 + i).toString(16)).join(' ')}\n` +
        `  a ${[...Array(7)].map((_, i) => w(12 + i).toString(16)).join(' ')}\n  stack ${[...Array(8)].map((_, i) => w(20 + i).toString(16)).join(' ')}\n` +
        `  code at PC ${[...Array(8)].map((_, i) => w(29 + i).toString(16).padStart(8, '0')).join(' ')}\n` +
        `  uncached   ${[...Array(8)].map((_, i) => w(37 + i).toString(16).padStart(8, '0')).join(' ')}` +
        lined(crashNames(namesFor(identity.base), w(3), [...Array(8)].map((_, i) => w(20 + i)))))
    }
    else if (step === 'loader') { // packets each core took, the jobs in flight, the manager's transactions (report words)
      const w = await statusWords()
      console.log(`loader accepted ${w(6)}/${w(7)} rejected ${w(8)}/${w(9)} errors ${w(10)} jobs ${w(3) | 0}/${w(4) | 0} selections ${w(20)}/${w(19)} commits ${w(23)} rollbacks ${w(25)} words ${w(26)}/${w(27)} dry 0x${w(33).toString(16)}`)
    }
    else if ((m = /^part([1-4])$/.exec(step))) await part(Number(m[1]))
    else if ((m = /^pick:T([1-8]):FX([12]):(\S+)$/i.exec(step))) await pick(Number(m[1]) - 1, Number(m[2]), m[3].replace(/_/g, ' '))
    else if ((m = /^pickid:T([1-8]):FX([12]):(\d+)$/i.exec(step))) await pick(Number(m[1]) - 1, Number(m[2]), Number(m[3])) // by effect id
    else if (step === 'state') { const [s, r] = await devIn(6, 0, 2); console.log(s ? 'stopped' : 'playing', r ? 'recording' : '') }
    else if (step === 'health') { // one JSON line for scripts/octatrack-soak.mjs: DSP frames, loader stalls and errors, the UI tick's watch count, CPU,
      // the crash and stall records' counts (battery RAM, 0 when none), the transport and the bank and pattern (development bases: MEM)
      const w = await statusWords(), [stopped] = await devIn(6, 0, 2)
      const record = async (at, magic) => { const b = await mem(at, 8), v = new DataView(b.buffer, b.byteOffset, 8); return v.getUint32(0) === magic ? v.getUint32(4) : 0 }
      console.log(JSON.stringify({ health: { frames: w(1), stalls: w(11), errors: w(10), ticks: w(15), cpu: w(66), crash: await record(0x100ff800, 0x4d574352),
        // Same report as the frame count. A later stall record may already show jobs queued after the stop (#2289).
        dsp: { phase: w(2), job0: w(3) | 0, job1: w(4) | 0, manager: w(14) & 255,
          frameState: w(34), frameBusy: w(35), edmaErrors: w(42) },
        stall: await record(0x100ff900, 0x4d575354), playing: !stopped, pattern: [...await mem(0x800065bd, 4)] } })) // bank, pattern, then the queued ones
    }
    else if (step === 'stats') { const w = await statusWords(); console.log(`stats cpu ${w(66)} T1-4 ${w(69)}/${w(70)} T5-8 ${w(67)}/${w(68)} passes ${(w(76) / 1024).toFixed(1)} ${(w(77) / 1024).toFixed(1)}`) }
    else { const [, spec, times] = /^(.+?)(?:\*(\d+))?$/.exec(step); for (let i = 0; i < Number(times ?? 1); i++) await keys(spec) }
    if (!READ_ONLY.test(step)) await wait(60) // room between presses and changes; a read changes nothing, so it needs none
  }
}
const state = s => `${s.phase}, generation ${s.generation}, active ${s.active?.slice(0, 16) ?? 'unknown'}…`
console.log(`${identity.model}, base ${identity.base.slice(0, 16)}…`)

const interrupt = new AbortController()
const stop = () => { console.log('interrupted: rolling back'); process.exitCode = 130; interrupt.abort() }
if (testing) onTrialInterrupt(process, stop)
else process.once('SIGINT', stop)

/** While the unit plays, the base presses STOP and refuses with `unsafe`; retry for 3 s as the site does. A rollback
 * the loader could not switch yet answers `needs-recovery` and stays in recovery, from where it rolls back again
 * (OctatrackLink.whenStopped); given up at once, it left the unit in recovery until the base's own timeout.
 * A set rolls back one engine turn a row: at 3 s a 24-module trial stopped 16 rows in (MKII, 17 November 2026).
 * A set's rollback gets the site's setBudget(rows), 20 s at least (OctatrackLink.rollback); its publication too (applyPackage). */
async function stopping(step, recoverMs = 20000) {
  for (const start = Date.now(); ; await wait(200)) {
    try { return await step() } catch (error) { if (!['unsafe', 'needs-recovery'].includes(error.status?.result) || Date.now() - start > (error.status.result === 'needs-recovery' ? recoverMs : 3000)) throw error }
  }
}

/** A step the loader refused as busy (refusal 5: DSP code moving, a resident controller quiescing before it leaves) is
 * tried again for 5 s, as the site does; any other refusal is named with its next step (loader-refusals.mjs). */
async function retried(step) {
  for (const start = Date.now(); ; await wait(300)) {
    try { return await step() } catch (error) {
      if (!bench.socket.writable) throw error
      const refusal = /rejected|backend/.test(error.message) ? (await transport.selftest(false).catch(() => undefined))?.refusal : undefined
      if (refusal === 5 && Date.now() - start < 5000) continue
      if (refusal !== undefined) error.message += ` (loader refusal ${describeRefusal(refusal)})`
      throw error
    }
  }
}
function readModule(file) {
  const data = new Uint8Array(readFileSync(file))
  if (data.length < 32 || new DataView(data.buffer).getUint32(0) !== 0x4d57524d) throw new Error(file + ' is not a runtime module.')
  if (data.length === 32) throw new Error('Specify a module package. Use uninstall or a minus sign in a set to request removal.')
  return data
}

function moduleChange(command, data) {
  // The connected base validates the package. An ABI 4 file names its module. ABI 3 modules are module 0.
  if (command !== 'uninstall') return { base: identity.base, data, sha256: sha(data) }
  const view = new DataView(data.buffer)
  return removal(identity.base, view.getUint16(4) >= 4 ? view.getUint32(28) : undefined)
}

/** The verdict comes from the unit's log before the transfer and again before saving (src/dev/transfer-verdict.ts): a change
 * that logged a crash, a stall, a frozen UI or a skipped track is rolled back before saving, and the command exits 1. */
async function transferPackage(session, pkg, rows = 1) {
  try { return await applyPackage(session, pkg, rows) } catch (error) {
    // An unconfirmed reply leaves this session silent and the unit perhaps in upload mode: recover on a fresh session.
    if (!session.connectionTrusted && bench.socket.writable) await recoverUnconfirmed(() => UploadSession.connect(transport, identity.base, { timeoutMs: 10000 }), stopping)
    throw error
  }
}
/** A change is live at once and on the card only once the unit's card gate opens (octatrack-card-write.mjs): watch the
 * self-test record and the MWVS pending bit for up to 20 s, as long as the site waits after a sync, and say what it saw. */
async function keptOnCard(before) {
  let verdict = 'unknown'
  // Keep watching through a read error or a failed write: the base retries a failed write within ten seconds.
  for (const start = Date.now(); Date.now() - start < 20_000 && !interrupt.signal.aborted; await wait(500)) {
    const record = await transport.selftest(false).catch(() => undefined)
    if (!record) continue
    verdict = cardWriteVerdict(record, await transport.cardWrite().catch(() => undefined), before)
    if (verdict === 'saved' || verdict === 'too-big' || verdict === 'unknown') break
  }
  if (interrupt.signal.aborted) verdict = 'unknown'
  console.log(cardWriteNote(verdict))
  return verdict === 'saved'
}
async function applyPackage(session, pkg, rows = 1) {
  const logged = () => readLog().catch(() => undefined), before = await logged()
  const original = session.status
  const baseline = ((await transport.capabilities())?.features ?? 0) & RuntimeFeature.moduleSets ? await transport.setIdentity() : undefined
  // A set publishes one row per engine turn: the site's budget, not the session's 10 s (58 rows ran past it, 7 December 2026).
  await stopping(() => session.stage(pkg, { signal: interrupt.signal })); await session.activate(setBudget(rows)); await session.startTrial()
  await usbSettled()
  console.log(`${testing ? "test" : "install"}: ${pkg.sha256.slice(0, 16)}… running`)
  // --pick: the effect on its slot now, as `pick:` does. One that does not take is said, and said again after the verdict, never
  // passed over: a slot left on its old effect or NONE sounds like a module that does nothing (#2550: until a Part RELOAD).
  const missed = values.pick && await run('pick:' + values.pick.replace(/ /g, '_')).then(() => '', error =>
    `pick ${values.pick} did not take: ${error.message} The previous set will be restored.`)
  if (missed) console.log(missed)
  for (let second = 1; second <= seconds && !interrupt.signal.aborted; second++) {
    await wait(1000)
    const d = await diag()
    if (d) console.log(testProgress(second, d))
  }
  await stopping(() => session.holdTrial())
  const verdict = transferVerdict(before, await logged(), namesFor(identity.base))
  console.log('verdict: ' + verdict.lines.join('\n  '))
  const decision = transferDecision({ install: !testing, aborted: interrupt.signal.aborted, failed: verdict.failed, missed })
  if (decision.failed && command !== 'serve') process.exitCode = 1
  if (missed) console.log(missed)
  let saved = false
  if (decision.save) {
    const before = (await transport.selftest(false).catch(() => undefined))?.saved
    await session.accept(); saved = await keptOnCard(before)
  }
  else {
    const mayReconnect = await transport.hasUsbFunctionChanges().catch(() => false)
    try { await stopping(() => session.rollback(), Math.max(20000, setBudget(rows))) }
    catch (error) {
      const last = session.status
      if (!mayReconnect || !baseline || !(error instanceof UploadUnconfirmedError) || error.upload?.command !== 'rollback' ||
          last.generation !== original.generation + 1 || !['pending', 'recovery'].includes(last.phase)) throw error
      bench.socket.end() // The failed connection stays closed and untrusted.
      const status = await confirmUsbRollback({ base: identity.base, capacity: original.capacity,
        previous: original.active, baseline, generation: last.generation + 1,
        transaction: last.currentTransaction, received: pkg.data.length }, async () => {
        const next = new Bench(values.socket, { timeoutMs: 2500 })
        try {
          await next.ready()
          const usb = device(next), at = findVendorInterface(await enumerate(next, true))
          const found = new UsbVendorTransport(usb, at, { pollMs: 5 })
          if ((await found.identify()).base !== identity.base) throw Object.assign(new Error('A different Base reconnected.'), { definitive: true })
          const fresh = await UploadSession.connect(found, identity.base)
          return {
            session: fresh, setIdentity: () => found.setIdentity(), close: () => next.socket.end(),
            async confirmed() {
              await reportUsbRecovery(usb, at, true)
              if (isSet) await reportInventory(found)
            },
          }
        } catch (openError) { next.socket.end(); throw openError }
      })
      console.log('rolled back: confirmed after USB reconnect by fresh HELLO, exact transaction/generation and original module-set digest')
      if (!testing) throw new Error(decision.reason || 'Installation cancelled.', { cause: error })
      return status
    }
    console.log('rolled back' + (decision.reason ? ': ' + decision.reason : ''))
  }
  const left = Date.now(), status = await session.leaveUploadMode()
  console.log(`left upload mode in ${Date.now() - left} ms`) // the card-set save runs first, in the same task
  await usbSettled()
  if (!testing && !saved) throw new Error(decision.reason || (decision.save ? 'The card save was not confirmed.' : 'Installation cancelled.'))
  return status
}
/** A package with a USB function (USB Audio) takes the unit off USB a second or so after its USB function starts or stops, and
 * up to UF_PATIENCE later while it plays (usb_function.c): wait until the base's USB function (request 41) has settled on
 * what the modules ask for, so the next reading or soak does not meet the reconnect. 40 s at most; a base without USB
 * functions answers at once. */
async function usbSettled() {
  const start = Date.now(), took = () => ((Date.now() - start) / 1000).toFixed(1) + ' s'
  for (; Date.now() - start < 40000; await wait(500)) {
    let status
    try { status = await readUsbFunction(unit, index) } catch { continue } // away during reconnect
    if (!status) return // no ot_usb_functions
    const { state, live, table } = status
    if (state === 0 && !live === !table) { if (Date.now() - start > 1000) console.log('USB function settled after ' + took()); return }
  }
  console.log('USB function not settled after ' + took())
}

/** After a RAM boot or flash: wait until the unit has gone away and come back far enough to answer HELLO, and has started again.
 * `before` is the log read before arming (readLog): the unit is back only on a larger boot number, so a USB drop of the same
 * running base is not taken for a restart. A base that answered no LOG falls back to "went away and came back", said so. */
let backBench
async function rebooted(before) {
  let gone = false, dropped = false
  for (const start = Date.now(); Date.now() - start < 60000; await wait(500)) {
    const again = backBench = new Bench(values.socket)
    try {
      await again.ready()
      const d = device(again), i = findVendorInterface(await enumerate(again, true))
      const t = new UsbVendorTransport(d, i, { pollMs: 5 }), base = (await t.identify()).base
      if (gone) {
        const log = await readLog(d, i).catch(() => undefined), seen = restartSeen(before, log)
        if (seen === 'same') {
          if (!dropped) console.log(`the link dropped but the unit did not restart (still boot ${log.boot}): waiting for the restart`)
          dropped = true; gone = false; again.socket.end(); continue
        }
        if (seen === 'unknown') console.log('note: the base did not answer LOG ' + (before === undefined ? 'before arming' : 'once back') + ', so a restart is taken from the link going away and coming back')
        return { base, log, session: await UploadSession.connect(t, base, { timeoutMs: 60000 }) } // the engine refuses until it runs
      }
      again.socket.end()
    } catch { gone = true; again.socket.end() }
  }
  throw new Error('The unit did not come back within 60 s; a power cycle boots the flashed base.')
}

if (command === 'serve') {
  // One request per connection: a line in (a do sequence, or install/uninstall FILE), its output back, then close.
  const path = process.env.MODWERK_DEV_SOCKET ?? '/tmp/modwerk-dev.sock'
  let queue = Promise.resolve()
  const serial = task => (queue = queue.then(task, task))
  // A RAM boot or a flash done by another client leaves this session bound to the base it read at its start: every install then
  // fails with "The device base or session identity changed" while reads still work (12 December 2026). Read it again first.
  const reidentify = async () => {
    const now = await transport.identify()
    if (now.base !== identity.base) console.log(`the unit now runs base ${now.base.slice(0, 16)}…, not ${identity.base.slice(0, 16)}… as when this session started`)
    Object.assign(identity, now)
  }
  const capture = async (line, until) => {
    const out = [], log = console.log
    console.log = (...a) => out.push(a.join(' '))
    try {
      const [verb, arg, chunk] = line.trim().split(/\s+/)
      if (verb === 'boot' || verb === 'flash') { // the unit reboots and this link goes with it: hand the bridge to a one-shot boot or flash, then exit (run serve in a loop)
        bench.socket.end(); await wait(300)
        // MODWERK_UNIT=served: whoever sent this line took the unit's turn for it (device-send.py), so the boot waits for none
        const r = spawnSync(process.execPath, [process.argv[1], verb, arg, '--socket', values.socket, ...(chunk ? ['--chunk', chunk] : [])], { encoding: 'utf8', timeout: 400000, env: { ...process.env, MODWERK_UNIT: 'served' } })
        out.push(r.stdout, r.stderr)
        if (r.status !== 0) out.push('error: ' + verb + ' failed (' + (r.error?.message ?? r.signal ?? 'exit ' + r.status) + ')')
        out.push('serve exits; the loop restarts it'); setTimeout(() => process.exit(0), 200)
      } else if (verb === 'recover') { // a transaction left behind (an install whose reply went missing): recover it, as the site does
        await reidentify()
        const session = await UploadSession.connect(transport, identity.base, { timeoutMs: 10000 })
        const phase = session.status.phase
        console.log(`found ${state(session.status)}`)
        // A published candidate (pending, trial, recovery, publishing) is rolled back, a staged one cancelled, as the site's cleanUp does.
        if (['pending', 'trial', 'recovery', 'publishing'].includes(phase) && session.adopt()) { await stopping(() => session.rollback()); await session.leaveUploadMode() }
        else if (session.adopt()) await session.cancel() // staged by the session that lost its reply
        else if (phase === 'ready') await session.leaveUploadMode() // a published candidate: the base rolls it back after 10 s of quiet
        console.log(`now ${state(session.status)}`)
        if (session.status.phase === 'normal') await reportUsbRecovery(unit, index, phase !== 'normal')
      } else if (verb === 'install' || verb === 'uninstall') {
        if (!arg || chunk) throw new Error('Name one module package.')
        const data = readModule(arg)
        await reidentify()
        const session = await UploadSession.connect(transport, identity.base, { timeoutMs: 10000 })
        console.log(state(await retried(() => transferPackage(session, moduleChange(verb, data)))))
      } else await run(line, until)
    } catch (error) { out.push('error: ' + error.message + (error.cause ? ' (cause: ' + (error.cause.message ?? error.cause) + ')' : '')) } finally { console.log = log }
    return out.join('\n') + '\n'
  }
  await clearStaleSocket(path)
  requestServer((request, reply) => {
    const waits = [...request.matchAll(/\bw(\d+)\b/g)].reduce((sum, m) => sum + Number(m[1]), 0)
    // 20 s beyond the waits the sequence asks for: a hung request answers at once. An install or removal also waits for its USB function (usbSettled).
    const limit = 20000 + waits + (/^(?:install|uninstall)\b/.test(request) ? 60000 : 0) // 20 s of it watch the card write
    serial(() => {
      const work = capture(request, Date.now() + limit)
      Promise.race([work, wait(limit).then(() => `error: no answer from the unit within ${Math.round(limit / 1000)} s\n`)]).then(reply)
      // The next request waits until this sequence has stopped: two sequences pressing keys at once retired
      // and reloaded an effect under a knob sweep (11 October 2026). A step stuck 30 s more is a dead link.
      return Promise.race([work, wait(limit + 30000)])
    })
  }).listen(path, () => { chmodSync(path, 0o600); console.log('serving on ' + path) })
  // --share PATH: the bench for one more client, such as the frontend MCP (--device-socket PATH), its transfers between
  // this session's (test plan T1). Only one of them may stage or install modules at a time; the session reads and presses keys.
  if (values.share) { if (!/^\d+$/.test(values.share)) await clearStaleSocket(values.share); shareBench(bench, values.share).on('listening', () => console.log('sharing the unit on ' + values.share)) }
  setInterval(() => serial(() => devIn(6, 0, 2).catch(() => {})), 4000) // a request every 4 s: MODWERK CONNECTED shows once
} else try {
  if (command === 'key') { await keys(file); process.exit(0) }
  if (command === 'screen') { await screen(); process.exit(0) }
  if (command === 'ui') { await ui(); process.exit(0) }
  if (command === 'do') { await run(file); process.exit(0) }
  if (command === 'mem') {
    const [, length] = process.argv.slice(process.argv.indexOf('mem') + 1)
    console.log(Buffer.from(await mem(Number(file), Number(length) || 16)).toString('hex').replace(/(.{8})/g, '$1 ').trim()); process.exit(0)
  }
  if (command === 'enc') {
    const [, name, delta] = /^([A-F]|LEVEL)([+-]\d+)$/i.exec(file) ?? []
    const encoder = 'ABCDEF'.indexOf(name?.toUpperCase()) >= 0 ? 'ABCDEF'.indexOf(name.toUpperCase()) : name?.toUpperCase() === 'LEVEL' ? 6 : -1
    if (encoder < 0 || !Number(delta) || Math.abs(delta) > 127) throw new Error('Use enc A+3, enc F-1 or enc LEVEL+2.')
    await panelInput(devIn, 8, 0x30 | encoder | (Number(delta) & 0xff) << 8); process.exit(0)
  }
  if (command === 'fader') {
    const position = Number(file)
    if (!Number.isInteger(position) || position < 0 || position > 255) throw new Error('Use fader 0-255.')
    await panelInput(devIn, 8, 0x40 | position << 8); process.exit(0)
  }
  if (command === 'loader') {
    const bytes = await devIn(9, 0, 60), view = new DataView(bytes.buffer, bytes.byteOffset, 60)
    const names = ['frames', 'accepted0', 'accepted1', 'rejected0', 'rejected1', 'errors', 'probe', 'stage', 'job0', 'job1',
      'pool0', 'pool1', 'refused', 'missing', 'used']
    console.log(Object.fromEntries(names.map((name, i) => [name, name.startsWith('job') ? view.getInt32(4 * i) : view.getUint32(4 * i)])))
    process.exit(0)
  }
  if (command === 'report') {
    const view = await reportView(), hex = new Set([...REPORT_HEX, 'used1', 'dry1'])
    const names = view.byteLength > 4 * REPORT_NAMES.length ? [...REPORT_NAMES, 'used1', 'dry1', 'pad'] : REPORT_NAMES
    console.log(Object.fromEntries(names.map((name, i) => [name, ['job0', 'job1', 'missCore', 'meterCore'].includes(name) ? view.getInt32(4 * i)
      : hex.has(name) ? '0x' + view.getUint32(4 * i).toString(16) : view.getUint32(4 * i)])))
    process.exit(0)
  }
  if (command === 'stats') { // status.c's tail of the report: per mille, block masks, bytes
    const w = await statusWords(), pc = permille => Math.round(permille / 10) + '%', blocks = mask => [0, 1, 2, 3].filter(b => mask >> b & 1).length + '/4'
    const [buf, arena] = [w(71), w(75)]
    console.log(`CPU ${pc(w(66))}\nDSP T1-4 ${pc(w(69))} (peak ${pc(w(70))})  T5-8 ${pc(w(67))} (peak ${pc(w(68))})\n` +
      `arena T1-4 ${w(27)}/${arena >>> 16} words  T5-8 ${w(26)}/${arena & 0xffff} words\n` +
      `buffers FX1 T1-4 ${blocks(buf >> 8)} T5-8 ${blocks(buf)}  FX2 T1-4 ${blocks(buf >> 12)} T5-8 ${blocks(buf >> 4)}\n` +
      `modules ${w(73)}, pool ${Math.round(w(72) / 1024)} KiB of ${Math.round((w(72) + Buffer.from(await devIn(24, 0, 276)).readUInt32BE(4)) / 1024)}\n` +
      `idle passes a frame (last window): core 0 ${(w(76) / 1024).toFixed(1)}, core 1 ${(w(77) / 1024).toFixed(1)}`)
    process.exit(0)
  }
  if (command === 'missing') { console.log(await missing()); process.exit(0) }
  if (command === 'inuse') { console.log(await inUse()); process.exit(0) }
  if (command === 'meter') { // dsp_receiver.asm's load meter, read back a bit a frame (report words 53-59)
    if (!['0', '1'].includes(file)) throw new Error('Use meter 0 or meter 1.')
    if (!(await devIn(13, Number(file), 1))[0]) throw new Error('A meter read is already waiting.')
    for (const until = Date.now() + 15000; Date.now() < until; await new Promise(r => setTimeout(r, 200))) {
      const view = await reportView(), w = i => view.getUint32(4 * i)
      if (view.getInt32(4 * 53) !== Number(file) || w(54) !== 120) continue
      console.log({ core: Number(file), window: w(55), idleLeast: w(56), idleMost: w(57), idleMean: +(w(58) / 1024).toFixed(1), missed: w(59) })
      process.exit(0)
    }
    throw new Error('The meter was not read within 15 s (the loader busy?).')
  }
  if (command === 'probe') {
    if (!['0', '1'].includes(file)) throw new Error('Use probe 0 or probe 1.')
    console.log('probe core', file, (await devIn(12, Number(file), 1))[0] ? 'sent' : 'not sent (busy or not idle)'); process.exit(0)
  }
  if (command === 'usb') { // USB FUNCTION (0xC1, bRequest 41; usb_function.h): any base with ot_usb_functions, not only development ones
    const status = await readUsbFunction(unit, index)
    if (!status) throw new Error('This base did not answer the USB function request.')
    console.log(usbFunctionNote(status))
    process.exit(0)
  }
  if (command === 'state') { const [stopped, recording] = await devIn(6, 0, 2); console.log(stopped ? 'stopped' : 'playing', recording ? '(recording)' : ''); process.exit(0) }
  // A whole OS image takes the unit (and far longer the emulator) a while to hash.
  const session = await UploadSession.connect(transport, identity.base, { timeoutMs: command === 'flash' ? 180000 : command === 'boot' ? 60000 : 10000 })
  if (command === 'status') console.log(state(session.status), '\nDIAG', await diag() ?? 'not answered',
    '\nSLOTS', JSON.stringify(await transport.slots().catch(() => undefined) ?? 'not answered (a base before the two slots)'))
  if (command === 'lifecycle') await runLifecycle(unit, index, console.log)
  if (command === 'install' || command === 'test' || command === 'uninstall') {
    const data = readModule(file)
    console.log(state(await retried(() => transferPackage(session, moduleChange(command, data)))))
  }
  if (command === 'recover') {
    const phase = await recover(session, stopping)
    console.log(phase === 'normal' ? 'nothing to recover' : 'recovered from ' + phase, '\n' + state(session.status))
    await reportUsbRecovery(unit, index, phase !== 'normal')
  }
  if (isSet) {
    const id = data => { const view = new DataView(data.buffer); if (view.getUint16(4) < 4) throw new Error('Not an ABI 4+ runtime module.'); return view.getUint32(28) }
    const tick = [0x20, 0x6f, 0x00, 0x04, 0x20, 0xbc, 0, 0, 0, 0x50, 0x4e, 0x75]
    if (!testing && file.split(',').includes('+refuse')) throw new Error('+refuse is only available to test-set.')
    const packages = file.split(',').flatMap(name => name === '+refuse'
      ? [runtimePackage(identity.base, tick, 0x6d770002, [ENTRY]).data, runtimePackage(identity.base, tick, 0x6d770003, [[0x40000402, [0xff, 0xe4]]]).data]
      : name.startsWith('-') ? [removal(identity.base, id(readModule(name.slice(1)))).data] : [readModule(name)])
    // The unit refuses the set's identity while a transfer is open, which read as "busy" (22 November 2026: an interrupted set transfer)
    if (session.status.phase !== 'normal') throw new Error(`The unit is in ${state(session.status)}: a transfer is still open. If nothing else is running one, npm run device -- recover rolls it back.`)
    // A v2 set's table is kept in battery RAM whether or not the set is kept (loader.c): this checkout's, or --costs.
    const own = values.costs ? JSON.parse(readFileSync(values.costs, 'utf8')) : undefined
    const costs = ((await transport.capabilities())?.features ?? 0) & RuntimeFeature.frameCosts ? (own ? frameCostTable(own.costs, own.stock ?? null) : frameCostTable()) : undefined
    if (own && !costs) throw new Error('--costs: this base keeps no frame cost table (no frame costs capability), so it would not be sent.')
    const offer = async packages => {
      if (!bench.socket.writable) throw new Error('USB reconnected during recovery. Run the remaining checks again.')
      const data = encodeModuleSet(identity.base, await transport.setIdentity(), packages, costs)
      console.log(`set: ${packages.length} changes, ${data.length} bytes${costs ? `, ${costs.length} frame costs` : ''}`)
      try { console.log(state(await retried(() => transferPackage(session, { base: identity.base, data, sha256: sha(data) }, packages.length)))) }
      catch (error) {
        if (!bench.socket.writable) throw error // never clean up or retry a mismatched reconnect
        // 38 catalogue packages outgrew the module pool on 23 November 2026 (MKII, 0.8.1 twin): halves of 17 and 16 ran
        const split = values.split && packages.length > 1 && /RUNTIME_MEMORY/.test(error.message)
        console.log((split ? `too large for one test (RUNTIME_MEMORY), in halves: ` : 'refused: ') + error.message)
        if (/RUNTIME_CONFLICT/.test(error.message) && file.split(',').some(n => n.startsWith('-')) && file.split(',').some(n => !n.startsWith('-')))
          console.log('note: replacing a module with a different module ID on overlapping sites needs `uninstall` then `install` separately.')
        await session.cancel().catch(() => {}); await session.leaveUploadMode().catch(() => {}); console.log(state(session.status))
        if (!split) throw error
        if (split) for (const half of [packages.slice(0, Math.ceil(packages.length / 2)), packages.slice(Math.ceil(packages.length / 2))]) await offer(half)
      }
    }
    await offer(packages)
    // Recovery after reconnect already read inventory on its verified peer, before closing it.
    if (bench.socket.writable) await reportInventory(transport)
  }
  if (command === 'flash') {
    // The base writes its own container to NOR (flash.c): `boot DIR` first, then this on that base. The plain ELEK
    // container is the .bin deciphered; the base refuses any other base's and verifies NOR before it restarts on it.
    const parsed = formats.parse(new Uint8Array(readFileSync(join(file, 'NOT_FLASH_CANDIDATE.bin'))), OCTATRACK), container = parsed.container
    const expected = JSON.parse(readFileSync(join(file, 'proofs.json'), 'utf8')).configurationHash
    if (identity.base !== expected) throw new Error(`The unit runs base ${identity.base.slice(0, 16)}…, not ${expected.slice(0, 16)}…: RAM-boot it first (boot DIR); a base writes only itself.`)
    const tooBig = stageRefusal("The base's container", container.length, session.status.capacity)
    if (tooBig) throw new Error(tooBig)
    let shown = 0
    await session.stage({ base: identity.base, data: container, sha256: sha(container) }, { signal: interrupt.signal, chunk: values.chunk ? Number(values.chunk) : undefined, progress: (done, total) => {
      if (Math.floor(10 * done / total) > shown) console.log(`  staged ${10 * (shown = Math.floor(10 * done / total))}%`)
    } })
    console.log('writing NOR (the base erases, programs and verifies; the unit shows the update on its screen)…')
    const logBefore = await readLog().catch(() => undefined) // its boot number: rebooted() waits for a larger one
    await session.activate()
    // A base that answers SLOTS (flash.c's two slots) writes itself while it runs on; one before it restarts on NOR.
    const twoSlots = await transport.slots().catch(() => undefined) !== undefined
    console.log(twoSlots ? 'written and verified into a slot; the unit runs on, and its next start is from that slot' : 'written and verified; accepting: the unit restarts on NOR half a second on')
    await session.accept()
    if (twoSlots) console.log('SLOTS', JSON.stringify(await transport.slots().catch(() => undefined)))
    else {
      bench.socket.end()
      const back = await rebooted(logBefore)
      if (back.base !== expected) throw new Error(`The unit came back on base ${back.base.slice(0, 16)}…, not the one written.`)
      console.log(`flashed over USB: base ${expected.slice(0, 16)}… (power cycles boot it now)`)
    }
  }
  if (command === 'boot') {
    try { mkdirSync(join(homedir(), '.cache/modwerk-octatrack'), { recursive: true }); writeFileSync(LAST_BOOT, resolve(file)) } catch { /* profile then asks */ }
    try { keepSymbols(file) } catch { /* a crash record then prints without names */ }
    const image = new Uint8Array(readFileSync(join(file, 'MAIN.raw')))
    const expected = JSON.parse(readFileSync(join(file, 'proofs.json'), 'utf8')).configurationHash
    if (image.length < 4 || new DataView(image.buffer, image.byteOffset).getUint32(0) !== 0x4fefffe4)
      throw new Error(join(file, 'MAIN.raw') + ' is not an OS image.')
    // A base update flashed and not yet confirmed loses one of its starts to each restart, a RAM boot's too (20 November 2026)
    const slotsNow = () => transport.slots().catch(() => undefined)
    let pending = values.emulator || values['spend-tries'] ? undefined : bootOverPendingUpdate(await slotsNow())
    if (pending?.wait) {
      console.log('waiting up to 20 s for the base update the unit runs to confirm itself…')
      for (let second = 0; second < 20 && pending?.wait; second++) { await wait(1000); pending = bootOverPendingUpdate(await slotsNow()) }
    }
    if (pending?.refusal) throw new Error(pending.refusal)
    if (pending?.warning) console.log(pending.warning)
    const arm = async (s, base, flashed = false) => {
      const tooBig = stageRefusal(join(file, 'MAIN.raw'), image.length, s.status.capacity, flashed)
      if (tooBig) throw new Error(tooBig)
      let shown = 0
      await s.stage({ base, data: image, sha256: sha(image) }, { signal: interrupt.signal, chunk: values.chunk ? Number(values.chunk) : undefined, progress: (done, total) => {
        if (Math.floor(10 * done / total) > shown) console.log(`  staged ${10 * (shown = Math.floor(10 * done / total))}%`)
      } })
      await s.activate() // the base arms the boot and resets half a second later
      console.log(`armed: the unit restarts into ${expected.slice(0, 16)}… from RAM; a power cycle returns to the flashed base`)
    }
    const logBefore = values.emulator ? undefined : await readLog().catch(() => undefined) // its boot number: rebooted() waits for a larger one
    await arm(session, identity.base)
    if (values.emulator) await wait(3000) // ot_emu stops when the client hangs up; let the reset run first
    else {
      bench.socket.end()
      let back = await rebooted(logBefore)
      // Only the flashed base's gate reads the mailbox, at its own address: armed from a RAM-booted base,
      // the boot falls back to the flashed one, which can then arm it properly.
      if (back.base !== expected && back.base !== identity.base) {
        console.log(`came back on the flashed base ${back.base.slice(0, 16)}…: arming again from it`)
        await arm(back.session, back.base, true)
        backBench.socket.end()
        back = await rebooted(back.log)
      }
      if (back.base !== expected) throw new Error(`The unit came back on base ${back.base.slice(0, 16)}…, not the one sent; a power cycle boots the flashed base.`)
      console.log(`booted: base ${expected.slice(0, 16)}…`)
    }
  }
} catch (error) {
  console.error(error.message, error.cause?.message ?? '')
  console.error('If the transfer was interrupted, disconnect USB and check the installed modules before retrying. If the unit restarted, npm run device -- do diaglog shows why once it is back.')
  process.exitCode = 1
} finally { bench.socket.end(); backBench?.socket.end() }
