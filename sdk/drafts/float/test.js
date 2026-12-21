import { controls, dusk, defaults, validPatch, shapes, capture, decode, instantiate } from './model.js'
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { writeFileSync as write } from 'node:fs'

export function verify(bytes, path) {
  function check(ok, msg) {
    if (!ok) throw Error(msg)
  }
  const module = new globalThis.WebAssembly.Module(bytes)
  const synth = instantiate(module, 44100, defaults)
  const { on, off, active, held, stop, control } = synth
  function block() {
    return new Int32Array(synth.memory.buffer, synth.process(), 128)
  }
  function play(n) {
    for (let i = 0; i < n; i++) block()
  }
  check(validPatch(defaults) && !validPatch([...defaults, 1]), 'patch length')
  check(shapes.length === 232, 'shape count')
  for (const shape of shapes) {
    const notes = shape.map((n) => 60 + n)
    check(String(decode(capture(notes))) === String(notes), 'chord roundtrip')
  }
  check(!capture([]) && !capture([48, 60]) && !capture([1, 2, 3, 4, 5]), 'unsupported chords')
  check(!block().some(Boolean), 'idle')
  for (let i = 1; i <= 4; i++) on(i, 60 + i, 96)
  play(50)
  off(3)
  on(5, 72, 108)
  check(active() === 4 && held(1) && held(2) && held(4) && held(5), 'steal release first')
  on(6, 70, 100)
  check(!held(1) && held(6), 'steal oldest')
  on(6, 70, 0)
  check(!held(6), 'zero velocity')
  for (let i = 2; i <= 5; i++) off(i)
  play(2000)
  check(active() === 0 && !block().some(Boolean), 'rest after release')
  for (const [i, v] of [
    [1, 0],
    [2, 0],
    [3, 127],
    [4, 0],
    [5, 0],
    [6, 0],
    [16, 64],
    [18, 0],
  ])
    control(i, v)
  on(1, 69, 127)
  play(40)
  let count = 0,
    last = 0
  for (let b = 0; b < 345; b++)
    for (const s of block()) {
      if (last <= 0 && s > 0) count++
      last = s
    }
  check(Math.abs(count - 440) <= 2, 'A4 tuning ' + count)
  stop()
  for (let i = 0; i < controls.length; i++) control(i, controls[i][3] ?? 127)
  for (let b = 0; b < 2000; b++) {
    if (!(b % 7)) on(b, b % 128, 127)
    if (!(b % 17)) control(3, b % 128)
    const samples = block()
    check(active() <= 4 && samples.every((s) => s >= -8388608 && s < 8388608), 'stress')
  }
  stop()
  check(!block().some(Boolean), 'stop')
  check(validPatch(dusk), 'Dusk control ranges')
  render(defaults, path, 0)
  render(dusk, path.replace(/\.wav$/, '-Dusk.wav'), 12)
  function render(patch, filename, transpose) {
    synth.init(44100)
    patch.forEach((v, i) => control(i, v))
    const chords = [
      [48, 52, 55, 59],
      [45, 48, 52, 55],
      [41, 45, 48, 52],
      [43, 47, 50, 53],
    ]
    const frames = 4 * 640 + 300
    const file = Buffer.alloc(44 + frames * 256)
    file.write('RIFF')
    file.writeUInt32LE(file.length - 8, 4)
    file.write('WAVEfmt ', 8)
    file.writeUInt32LE(16, 16)
    file.writeUInt16LE(1, 20)
    file.writeUInt16LE(1, 22)
    file.writeUInt32LE(44100, 24)
    file.writeUInt32LE(88200, 28)
    file.writeUInt16LE(2, 32)
    file.writeUInt16LE(16, 34)
    file.write('data', 36)
    file.writeUInt32LE(file.length - 44, 40)
    let peak = 0
    for (let i = 0; i < frames; i++) {
      if (i % 640 === 0 && i < 2560) chords[i / 640].forEach((n, j) => on(j, n + transpose, 112))
      if (i % 640 === 525) for (let j = 0; j < 4; j++) off(j)
      const samples = block()
      for (let j = 0; j < 128; j++) {
        peak = Math.max(peak, Math.abs(samples[j]))
        file.writeInt16LE(samples[j] >> 8, 44 + 2 * (128 * i + j))
      }
    }
    check(peak > 100000 && peak < 8388607 && !active(), 'demo headroom and tails')
    write(filename, file)
    console.log('PASS ·', filename, 'peak', peak / 8388608)
  }
}
