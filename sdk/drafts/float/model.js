const pages = ['Performance', 'Oscillators', 'Filter envelope', 'Amplitude']
const waves = ['Sine', 'Triangle', 'Saw', 'Pulse']
const time = (x) => (x === 0 ? '1 ms' : Math.round(2 + 5000 * (x / 127) ** 3) + ' ms')
const controls = [
  ['PTCH', 'Pitch', 64, 127, (x) => ((x - 64) / 5).toFixed(1) + ' st'],
  ['SHAP', 'Shape', 0],
  ['MIX', 'Oscillator mix', 52],
  ['FREQ', 'Cutoff', 82, 127, (x) => Math.round(35 * 2 ** (x / 14)) + ' Hz'],
  ['RES', 'Resonance', 36],
  ['DRFT', 'Drift', 42],
  ['WAV1', 'Oscillator 1', 2, 3, (x) => waves[x]],
  ['WAV2', 'Oscillator 2', 3, 3, (x) => waves[x]],
  ['TUNE', 'Interval', 24, 48, (x) => x - 24 + ' st'],
  ['DET', 'Detune', 72, 127, (x) => (((x - 64) * 100) / 128).toFixed(1) + ' ct'],
  ['NOIS', 'Noise', 0],
  ['GLID', 'Glide', 0, 127, (x) => (x ? time(x) : 'Off')],
  ['ATK', 'Attack', 12, 127, time],
  ['DEC', 'Decay', 48, 127, time],
  ['SUS', 'Sustain', 40],
  ['REL', 'Release', 54, 127, time],
  ['ENV', 'Envelope amount', 96, 127, (x) => x - 64],
  ['KEY', 'Key tracking', 52],
  ['ATK', 'Attack', 14, 127, time],
  ['HOLD', 'Hold', 127, 127, (x) => (x === 127 ? '∞' : time(x))],
  ['REL', 'Release', 48, 127, time],
  ['DEC', 'Decay', 63, 127, time],
  ['SUS', 'Sustain', 127],
  ['VEL', 'Velocity depth', 127],
]
const defaults = controls.map((c) => c[2])
// Saw and sine at -3.2 and -8 dB give a 36.5% sine share by amplitude.
const dusk = [4, 18, 46, 17, 84, 9, 2, 0, 24, 64, 0, 0, 0, 67, 25, 63, 127, 0, 0, 127, 63, 63, 89, 64]
function validPatch(values) {
  return (
    Array.isArray(values) &&
    values.length === controls.length &&
    values.every((v, i) => Number.isInteger(v) && v >= 0 && v <= (controls[i][3] ?? 127))
  )
}
// Index each possible combination of up to three intervals above the root.
const shapes = []
for (let mask = 0; mask < 2048; mask++) {
  const shape = [0]
  for (let n = 1; n < 12; n++) if (mask & (1 << (n - 1))) shape.push(n)
  if (shape.length <= 4) shapes.push(shape)
}
function capture(notes) {
  const sorted = [...new Set(notes)].sort((a, b) => a - b)
  const root = sorted[0]
  if (
    !sorted.length ||
    sorted.length > 4 ||
    sorted.some((n) => !Number.isInteger(n) || n < 0 || n > 127) ||
    sorted.at(-1) - root > 11
  )
    return null
  return [
    root,
    shapes.findIndex((s) => s.length === sorted.length && s.every((n, i) => n + root === sorted[i])),
  ]
}
function decode([root, shape]) {
  return shapes[shape].map((n) => n + root)
}
function instantiate(module, rate, patch) {
  const env = {
    sin: Math.sin,
    tan: Math.tan,
    exp2: (x) => 2 ** x,
    memcpy: (dest, src, size) => {
      new Uint8Array(api.memory.buffer).copyWithin(dest, src, src + size)
      return dest
    },
    memset: (ptr, value, size) => {
      new Uint8Array(api.memory.buffer, ptr, size).fill(value)
      return ptr
    },
  }
  const api = new globalThis.WebAssembly.Instance(module, { env }).exports
  api.init(rate)
  patch.forEach((v, i) => api.control(i, v))
  return api
}

export { dusk, pages, controls, defaults, validPatch, shapes, capture, decode, instantiate }
