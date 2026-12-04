// SPDX-License-Identifier: GPL-3.0-or-later
// Offline OS 1.42 USB link preflight. Pass only the private MAIN image to the emulator.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import base from '../sdk/syntakt/core/base.json' with { type: 'json' }
import probe from '../sdk/syntakt/core/probe.json' with { type: 'json' }
import stock from '../sdk/syntakt/core/stock-map.json' with { type: 'json' }
import synfact from '../sdk/syntakt/core/synfact-ui.json' with { type: 'json' }
import { wholeInstructions } from '../src/engine/elektron/coldfire-isa.ts'
import { ELE3_DEVICES, mainImage, readEle3Syx } from '../src/engine/elektron/ele3.ts'

const { values } = parseArgs({ options: { firmware: { type: 'string' } } })
if (!values.firmware) throw new Error('Usage: node scripts/verify-syntakt-usb.mjs --firmware STOCK_OS_1.42.syx')

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const raw = await readFile(values.firmware), stockSha256 = sha256(raw)
if (stockSha256 !== stock.releases['1.42'].syxSha256) throw new Error('The USB preflight requires the official Syntakt OS 1.42 file.')

const device = ELE3_DEVICES.syntakt, image = mainImage(readEle3Syx(raw), device)
const baseSites = [probe.releases['1.42'].boot, ...base.sites]
const candidates = [
  { event: 'SysEx router', addr: '0x40104cae', length: 8, stockSha256: '9b78b6778f56449ca9429e734d2140df96316ae0e9eea0b9d6eea089f82ddbd0' },
  synfact.sites.find(site => site.event === 'ev_tick'),
]
for (const site of candidates) {
  const at = Number(site.addr), offset = at - device.mainLoad, end = at + site.length
  if (sha256(image.subarray(offset, offset + site.length)) !== site.stockSha256 ||
      !wholeInstructions(image, device.mainLoad, at, site.length).ok)
    throw new Error(`${site.event}: stock guard or instruction boundary mismatch.`)
  if (baseSites.some(patch => Number(patch.addr) < end && at < Number(patch.addr) + patch.len))
    throw new Error(`${site.event}: overlaps a resident base patch.`)
}

// Test the stock calls. The JSON contains verdicts only and can be saved outside Git.
const cases = JSON.parse(execFileSync(process.env.MODWERK_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3'), [
  fileURLToPath(new URL('./verify-syntakt-usb.py', import.meta.url)),
], { input: image, encoding: 'utf8' }))
console.log(JSON.stringify({ release: '1.42', stockSha256, candidates, cases }, null, 2))
