// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict'
import { enumerate } from '../usb-bench.mjs'
import { exercise } from './usb-replies.mjs'

// A scenario owns only its static base image. No package load, card or rebinding
// is allowed in a reusable run. A new process isolates boot and each scenario.
const slots = 'sdk/machines/octatrack/elekloader/test_recipe.py::RuntimeSlotTests.test_usb_stock_sends_retired_at_a_reset_on_the_host'
const registry = 'sdk/tests/test_machine_events.py::MachineEventTests.test_registry_on_the_host'
// entry: the base's code that the mode's own requests must reach.
const usb = (mode, entry = 'usbmidi_rx_setcfg_shim') => ({
  contracts: [slots],
  entry,
  paths: ['elekloader/ep0.c', 'elekloader/usb_stock_sends.h', 'module-adapters/base_usb_functions.py'],
  async run(runner) {
    await runner.command('pace on 4')
    await enumerate(runner.bench, false)
    await runner.phase(mode, () => exercise(runner, mode))
    assert.match(await runner.command('pacestatus', 'pacestatus'), /\bon=1\b.*\bstop=time\b/)
  },
})

async function counters({ peek }, symbols) {
  const values = {}
  for (const name of ['mw_frame_skips', 'mw_frame_sheds', 'mw_late_over']) {
    const address = symbols['core:' + name]
    assert.ok(Number.isInteger(address), 'Missing counter ' + name)
    const hex = await peek('0x' + address.toString(16), 4)
    assert.match(hex, /^[0-9a-f]{8}$/i)
    values[name] = parseInt(hex, 16)
  }
  return values
}

// Aggregate only, never store the audio. Words 2/3 are MAIN, 4/5 CUE.
export function levels(reply) {
  const [kind, size, data] = reply.split(' ')
  const count = Number(size)
  assert.ok(kind === 'audio' && Number.isSafeInteger(count) && count > 0 &&
    data?.length === count * 32 && /^[0-9a-f]+$/i.test(data), 'Missing or short DSP audio')
  const pcm = Buffer.from(data, 'hex')
  function stereo(first) {
    let peak = 0, jump = 0, at = 0
    for (let i = 0; i < count; ++i) for (const ch of [first, first + 1]) {
      const offset = i * 16 + ch * 2, sample = pcm.readInt16LE(offset)
      peak = Math.max(peak, Math.abs(sample))
      const delta = i ? Math.abs(sample - pcm.readInt16LE(offset - 16)) : 0
      if (delta > jump) { jump = delta; at = i }
    }
    return { peak, jump, at }
  }
  return { count, main: stereo(2), cue: stereo(4) }
}

export const scenarios = {
  repeat: usb('repeat'),
  reselect: usb('reselect'),
  recover: usb('recover', 'modwerk_ep1_clear_halt'),
  unread: usb('unread', 'modwerk_ep1_clear_halt'),
  reset: usb('reset'),
  frames: {
    contracts: [registry],
    paths: ['elekloader/machine_registry.c', 'elekloader/machine_registry.s', 'elekloader/selftest.h'],
    dsp: true,
    async run(runner, symbols) {
      // Fixed emulated time, no pacing. MIDI messages exercise the input even
      // when a project's receive settings do not start its transport.
      for (const [phase, midi] of [['idle'], ['start', 'fa'], ['stop', 'fc']]) {
        const before = await counters(runner, symbols)
        await runner.phase(phase, async () => {
          await runner.command('audio start all')
          if (midi) await runner.command('midi ' + midi)
          assert.match(await runner.command('run 120'), /\bstop=time\b/)
          assert.match(await runner.command('audio status', 'audio'), /\bdropped=0\b/)
          const audio = levels(await runner.command('audio read', 'audio'))
          await runner.command('audio stop')
          const after = await counters(runner, symbols)
          return { audio, ...Object.fromEntries(Object.keys(after).map(name => [name, (after[name] - before[name]) >>> 0])) }
        })
      }
    },
  },
}

export function evidence(name, phases, symbols) {
  const frame = name === 'frames'
  assert.deepEqual(phases.map(p => p.name), frame ? ['idle', 'start', 'stop'] : [name])
  for (const { trace, result } of phases) {
    const ran = key => trace.pcs.includes(symbols['core:' + key])
    if (frame) {
      assert.ok(ran('mw_frame_enter') && trace.frames.length, 'Frame handler missing')
      assert.equal(result.mw_late_over, 0, 'Late frame outside the protected range')
    } else {
      assert.equal(result.slots, 12)
      assert.equal(result.repliesPerSlot, 24)
      assert.equal(result.mixedRounds, 40)
      assert.ok(ran(scenarios[name].entry), scenarios[name].entry + ' did not run')
      assert.equal(ran('modwerk_ep0_bus_reset'), name === 'reset', 'Unexpected reset path')
      if (symbols['core:modwerk_usb_retire_replies']) assert.ok(ran('modwerk_usb_retire_replies'), 'EP1 cleanup missing')
    }
  }
}
