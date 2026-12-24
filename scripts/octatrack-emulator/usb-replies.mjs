// SPDX-License-Identifier: GPL-3.0-or-later
// Emulator only. Reproduce xynta's unread-reply case (sambanks/octabam#1307)
// through Modwerk's USB bench. Never attach this workload to an external socket.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { enumerate } from '../usb-bench.mjs'

const commands = [
  [0x00, 0], // TEST UNIT READY
  [0x12, 36], // INQUIRY
  [0x03, 18], // REQUEST SENSE
]

export function wrapper(tag, [opcode, length]) {
  const block = Buffer.alloc(31)
  block.write('USBC')
  block.writeUInt32LE(tag, 4)
  block.writeUInt32LE(length, 8)
  block[12] = length ? 128 : 0
  block[14] = 6
  block[15] = opcode
  block[19] = length
  return block.toString('hex')
}

export function status(data, tag) {
  assert.match(data ?? '', /^55534253[0-9a-f]{18}$/i, 'Missing or malformed mass-storage status')
  assert.equal(Buffer.from(data, 'hex').readUInt32LE(4), tag, 'Out-of-order mass-storage tag')
}

export async function active(peek) {
  // OS 1.40C, the uncached descriptor pool used by usb_stock_sends.h.
  const hex = await peek('0x4ec95000', 512)
  assert.match(hex ?? '', /^[0-9a-f]{1024}$/i)
  const pool = Buffer.from(hex, 'hex'), busy = []
  for (let slot = 4; slot <= 15; slot++) if (pool.readUInt32BE(32 * slot + 4) & 128) busy.push(slot)
  return busy
}

export async function reconfigure(bench, mode) {
  if (mode === 'reset') return enumerate(bench, false)
  // recover: what a host sends to give a command up (mass-storage reset, then CLEAR_FEATURE(HALT) on the disk's IN and OUT endpoint).
  const requests = { repeat: [[0, 9, 1, 0]], reselect: [[0, 9, 0, 0], [0, 9, 1, 0]], recover: [[0x21, 0xff, 0, 0], [2, 1, 0, 0x81], [2, 1, 0, 1]] }[mode]
  assert.ok(requests)
  for (const request of requests) {
    await bench.setup(...request, 0)
    const [type, ep, payload] = await bench.command('in 0 64')
    assert.ok(type === 'in' && ep === '0' && !payload, 'The control request did not complete')
  }
}

export async function exercise({ bench, peek }, mode, log = console.log) {
  const rounds = 40
  let tag = 0, seed = 1307
  const pick = limit => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed / 4294967296 * limit)
  }
  async function send(command = commands[0], unread = '') {
    const [, length] = command
    const reply = await bench.command('out 1 ' + wrapper(++tag, command))
    assert.deepEqual(reply, ['out', '1', '31'])
    if (length && unread !== 'data') {
      const [, , data] = await bench.command('in 1 ' + length)
      assert.match(data ?? '', new RegExp('^[0-9a-f]{' + length * 2 + '}$', 'i'))
    }
    if (!unread) return receive()
    for (let i = 0; i < 100; i++) {
      const pending = await active(peek)
      if (pending.length) return pending
      await wait(10)
    }
    throw new Error('No unread reply observed')
  }
  async function receive() { status((await bench.command('in 1 13'))[2], tag) }
  async function lap(label, count, mixed) {
    await reconfigure(bench, mode)
    const stale = await active(peek)
    let answered = 0
    try {
      for (; answered < count; answered++) await send(mixed ? commands[pick(3)] : commands[0])
      assert.deepEqual(stale, [], 'Stale ACTIVE bit')
    } catch (error) {
      throw new Error(`${label}: stale slots [${stale}], ${answered}/${count} replies. ${error.message}`, { cause: error })
    }
  }
  await send(commands[1])
  assert.deepEqual(await active(peek), [])
  if (mode === 'unread') {
    // More commands than stock has reply slots, and none of the replies is read.
    for (let i = 0; i < 14; i++) assert.deepEqual(await bench.command('out 1 ' + wrapper(++tag, commands[0])), ['out', '1', '31'])
    mode = 'recover'
    await lap('14 unread replies', 24, false)
    return { unread: 14, commands: tag }
  }
  for (let slot = 4; slot <= 15; slot++) {
    for (let attempt = 0; ; attempt++) {
      assert.ok(attempt < 12, 'Did not reach slot ' + slot)
      const pending = await send(commands[0], 'status')
      assert.equal(pending.length, 1)
      if (pending[0] === slot) break
      await receive()
    }
    await lap('slot ' + slot, 24, false)
    log(`Slot ${slot} cleared, 24 tagged replies`)
  }
  for (let i = 0; i < rounds; i++) {
    for (let n = pick(12); n > 0; n--) await send(commands[pick(3)])
    await send(commands[pick(3)], pick(2) ? 'data' : 'status')
    await lap('mixed round ' + (i + 1), 12, true)
  }
  return { slots: 12, repliesPerSlot: 24, mixedRounds: rounds, commands: tag }
}
