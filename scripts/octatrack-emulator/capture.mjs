// SPDX-License-Identifier: GPL-3.0-or-later
// Private interactive adapter. Never accept a socket from the caller.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Bench } from '../usb-bench.mjs'
import { emulatorArgs } from './session.mjs'

export function validate(data, frames = false) {
  const { pcs, hits, frames: rows, samples } = data
  const ints = list => Array.isArray(list) && list.every(v => Number.isSafeInteger(v) && v >= 0)
  assert.ok(ints(pcs) && hits === pcs.length && hits > 0 && pcs.every((pc, i) =>
    pc >= 0x40000000 && pc < 0x42000000 && !(pc % 2) && (!i || pc > pcs[i - 1])), 'Bad or empty trace')
  assert.ok(Array.isArray(rows) && (!frames || rows.length) && rows.every((r, i) =>
    ints(r) && r.length === 10 && (!i || r[0] === rows[i - 1][0] + 1)), 'Missing or invalid frame rows')
  assert.ok(Array.isArray(samples) && samples.every(s => ints(s) && s.length === 3 && s[0] <= 7 && s[2] > 0), 'Invalid frame samples')
  return data
}

async function deadline(task, ms, message) {
  let timer
  try {
    return await Promise.race([task, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms)
    })])
  } finally { clearTimeout(timer) }
}

// Wait for complete lines, even for the large mw-end response. Keep the emulator
// alive through validation. Path names, controller state and memory stay local.
export async function capture({ emulator, image, dsp = false, mki = false }, exercise) {
  const dir = mkdtempSync(join(tmpdir(), 'ot-')), socket = join(dir, 'b')
  let bench, child, exited, clean = false
  try {
    const env = { ...process.env }
    delete env.OT_COVERAGE_DIR
    child = spawn(emulator, emulatorArgs({ image, bench: socket, dsp, mki, lockstep: true }), { env })
    let last = ''
    child.stderr.on('data', chunk => { last = (last + chunk).slice(-600) })
    child.stdin.on('error', () => {}) // close and the response reader report the failure
    exited = new Promise(resolve => {
      child.once('error', error => { last = error.message; resolve(-1) })
      child.once('close', code => resolve(code))
    })
    const reader = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    async function read() {
      const row = await reader.next()
      if (row.done) throw new Error('Emulator stopped before its reply. ' + last)
      return row.value
    }
    await deadline((async () => { while (!(await read()).startsWith('ready ')) { /* boot messages */ } })(),
      180000, 'Emulator boot timed out')
    const command = async (text, prefix = 'ok') => {
      child.stdin.write(text + '\n')
      const line = await deadline(read(), 30000, 'Timed out on ' + text)
      if (line !== prefix && !line.startsWith(prefix + ' ')) throw new Error(text + ' failed. ' + line.slice(0, 100))
      return line
    }
    const phases = []
    const phase = async (name, action) => {
      assert.ok(name && !phases.some(p => p.name === name), 'Name each phase once')
      await command(dsp ? 'mw-frames' : 'mw-start')
      const result = await action()
      const raw = await command('mw-end', 'mwtrace')
      phases.push({ name, result, trace: validate(JSON.parse(raw.slice(8)), dsp) })
    }
    bench = new Bench(socket, { timeoutMs: 15000 })
    await bench.ready()
    const peek = async (address, length) => (await command(`peek ${address} ${length}`, 'peek')).split(' ')[1]
    await deadline(exercise({ bench, command, phase, peek }), 600000, 'Scenario timed out')
    assert.ok(phases.length, 'Scenario did not capture a phase')
    await command('quit')
    assert.equal(await deadline(exited, 10000, 'Emulator did not exit'), 0, 'Unclean emulator exit')
    clean = true
    return phases
  } finally {
    bench?.socket.destroy()
    if (child && !clean) {
      child.kill('SIGTERM')
      try { await deadline(exited, 2000, 'Stopping emulator') }
      catch { child.kill('SIGKILL'); await exited }
    }
    rmSync(dir, { recursive: true, force: true })
  }
}
