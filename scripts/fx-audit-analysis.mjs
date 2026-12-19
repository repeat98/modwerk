// Offline sound-quality checks for an effect: aliasing, DC, clipping, what it does after the input stops, and whether two renders differ.
// No firmware and no module code runs here. The test signals are written by `plan`, you render them through your effect with the
// harness you already use, and `check` reads the renders back. See docs/module-guides/effects.md, "Sound quality".
import { readFileSync } from 'node:fs'

export const SAMPLE_RATE = 44100
export const FULL_SCALE = 8388607            // the harness's 24-bit words: dsp_host reads and writes int32 holding +-8388607
export const FFT_SIZE = 32768
export const WARMUP = 16384                  // samples of the tone before the analysed window, so a compressor or filter settles
export const TONES_HZ = [1100, 2700, 5300, 9100]
export const LEVELS_DBFS = [-12, -1]
export const LIMITS = { alias: -60, dc: -60, idle: -90, mono: -6, dcHold: -45 }   // audit defaults (dBc, dBFS, dBFS, dB, dBFS), not repository rules; the CLI can override each
const LOBE = 4                               // half-width of a 4-term Blackman-Harris main lobe, in bins
const MAX_HARMONIC = 128
const RAIL = 0.9999                          // verify_knob_clicks.py's "a sample on the store's limit"
const BLOCK_MULTIPLE = 240                   // dsp_host renders whole blocks of 15 or 16 frames; 240 is a whole number of both
const wholeBlocks = length => Math.ceil(length / BLOCK_MULTIPLE) * BLOCK_MULTIPLE

const db = value => 10 * Math.log10(Math.max(value, 1e-30))
export const dbfs = amplitude => 20 * Math.log10(Math.max(Math.abs(amplitude), 1e-15))

/** In-place radix-2 FFT of a power-of-two length. */
export function fft(re, im) {
  const n = re.length, half = n >> 1
  for (let i = 1, j = 0; i < n; i++) {
    let bit = half
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  const cos = new Float64Array(half), sin = new Float64Array(half)
  for (let k = 0; k < half; k++) { cos[k] = Math.cos(2 * Math.PI * k / n); sin[k] = -Math.sin(2 * Math.PI * k / n) }
  for (let size = 2; size <= n; size <<= 1) {
    const step = n / size, h = size >> 1
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < h; k++) {
        const a = start + k, b = a + h, t = k * step
        const xr = re[b] * cos[t] - im[b] * sin[t], xi = re[b] * sin[t] + im[b] * cos[t]
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi
      }
    }
  }
}

const WINDOW = Float64Array.from({ length: FFT_SIZE }, (_, n) => {
  const x = 2 * Math.PI * n / FFT_SIZE
  return 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x)
})
const WINDOW_ENERGY = WINDOW.reduce((sum, w) => sum + w * w, 0)

/** The bins a sine of `m` whole cycles per FFT frame puts its harmonics in. A harmonic above Nyquist folds back, so it lands in a
 *  bin that no true harmonic uses as long as m is chosen by `toneBin`: that is what separates aliasing from harmonic distortion. */
function harmonicBins(m) {
  const real = [], folded = []
  for (let k = 1; k <= MAX_HARMONIC; k++) {
    const position = (k * m) % FFT_SIZE, bin = Math.min(position, FFT_SIZE - position)
    ;(k * m < FFT_SIZE / 2 ? real : folded).push(bin)
  }
  return { real, folded }
}

/** The whole-cycle frame count nearest `hz` (odd, so it is coprime with the frame) whose folded harmonics keep clear of the true ones. */
export function toneBin(hz) {
  const target = Math.round(hz * FFT_SIZE / SAMPLE_RATE), base = target % 2 ? target : target + 1
  for (let i = 0; i < 400; i++) {
    for (const m of i ? [base + 2 * i, base - 2 * i] : [base]) {
      const { real, folded } = harmonicBins(m)
      if (Math.min(...real) <= 2 * LOBE) continue
      if (folded.every(bin => real.every(other => Math.abs(bin - other) > 2 * LOBE) && bin > 2 * LOBE)) return m
    }
  }
  throw new Error('No alias-free tone frame found near ' + hz + ' Hz')
}

export const toneHz = m => m * SAMPLE_RATE / FFT_SIZE
const lobe = bin => Array.from({ length: 2 * LOBE + 1 }, (_, i) => bin - LOBE + i).filter(b => b >= 0 && b <= FFT_SIZE / 2)

/** The tone's samples as the harness wants them: a continuous sine of `m` cycles per frame, WARMUP + FFT_SIZE long and padded
 *  with more of the same sine to a whole number of blocks. */
export function toneSamples(m, levelDbfs) {
  const amplitude = 10 ** (levelDbfs / 20) * FULL_SCALE
  return Int32Array.from({ length: wholeBlocks(WARMUP + FFT_SIZE) }, (_, n) => Math.round(amplitude * Math.sin(2 * Math.PI * m * n / FFT_SIZE)))
}

export const IDLE_BURST_HZ = 440, IDLE_BURST_DBFS = -6, IDLE_BURST_SECONDS = 0.25, IDLE_WINDOW_SECONDS = 0.5

/** A burst of tone, then silence: what the effect does once the input stops. */
export function idleSamples(tailSeconds) {
  const burst = Math.round(IDLE_BURST_SECONDS * SAMPLE_RATE), total = wholeBlocks(burst + Math.round(tailSeconds * SAMPLE_RATE))
  const amplitude = 10 ** (IDLE_BURST_DBFS / 20) * FULL_SCALE
  return Int32Array.from({ length: total }, (_, n) => n < burst ? Math.round(amplitude * Math.sin(2 * Math.PI * IDLE_BURST_HZ * n / SAMPLE_RATE)) : 0)
}

export const NOISE_DBFS = -12, NOISE_SECONDS = 1

/** A white-noise burst, then silence: every band and the tail, for `compare`. The seed is fixed, so every render of it starts from the same input. */
export function noiseSamples(tailSeconds) {
  const burst = NOISE_SECONDS * SAMPLE_RATE, total = wholeBlocks(burst + Math.round(tailSeconds * SAMPLE_RATE))
  const amplitude = 10 ** (NOISE_DBFS / 20) * FULL_SCALE
  let seed = 0x6d2b79f5
  return Int32Array.from({ length: total }, (_, n) => {
    if (n >= burst) return 0
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.round(amplitude * (seed / 2 ** 31 - 1))
  })
}

export const DC_DBFS = -60, DC_SECONDS = 3, DC_SETTLE_SECONDS = 1.5, DC_TONE_HZ = 441, DC_TONE_DBFS = -12

/** Constant DC at DC_DBFS for DC_SECONDS, alone or under a tone: a feedback loop's DC gain, 1/(1-g), can pin the output there. */
export function dcSamples(withTone = false) {
  const dc = 10 ** (DC_DBFS / 20) * FULL_SCALE, amplitude = 10 ** (DC_TONE_DBFS / 20) * FULL_SCALE
  return Int32Array.from({ length: wholeBlocks(DC_SECONDS * SAMPLE_RATE) }, (_, n) => Math.round(dc + (withTone ? amplitude * Math.sin(2 * Math.PI * DC_TONE_HZ * n / SAMPLE_RATE) : 0)))
}

/** One channel of a dc render: its mean over the DC_SETTLE_SECONDS after the first DC_SETTLE_SECONDS (whole cycles of the tone). */
export function analyzeDc(channel) {
  const start = Math.round(DC_SETTLE_SECONDS * SAMPLE_RATE), window = channel.subarray(start, start + Math.round(DC_SETTLE_SECONDS * SAMPLE_RATE))
  if (!window.length) throw new Error('A dc render needs more than ' + DC_SETTLE_SECONDS + ' s, got ' + (channel.length / SAMPLE_RATE).toFixed(2) + ' s')
  let sum = 0
  for (const x of window) sum += x
  return { dcDbfs: sum ? dbfs(sum / window.length) : -Infinity }
}

export function judgeDc(result, limits = LIMITS) {
  return result.dcDbfs > limits.dcHold
    ? { state: 'fail', detail: 'DC of ' + result.dcDbfs.toFixed(1) + ' dBFS after ' + DC_SETTLE_SECONDS + ' s from ' + DC_DBFS + ' dBFS in (limit ' + limits.dcHold + '): a feedback loop gains DC; put a DC blocker in the loop' }
    : { state: 'ok', detail: 'DC ' + (result.dcDbfs === -Infinity ? 'none' : result.dcDbfs.toFixed(1) + ' dBFS') + ' after ' + DC_SETTLE_SECONDS + ' s (limit ' + limits.dcHold + ')' }
}

/** The signals `plan` writes, and what `check` needs to read each render back. `noise` is for `compare` only. */
export function buildPlan(tailSeconds = 3) {
  const tones = []
  for (const hz of TONES_HZ) {
    const m = toneBin(hz)
    for (const level of LEVELS_DBFS) tones.push({ file: 'tone-' + Math.round(toneHz(m)) + 'hz' + level + 'db', m, hz: toneHz(m), levelDbfs: level })
  }
  const idle = { file: 'idle', tailSeconds, samples: idleSamples(tailSeconds).length }
  const noise = { file: 'noise', tailSeconds, samples: noiseSamples(tailSeconds).length }
  const dc = [false, true].map(tone => ({ file: tone ? 'dc-tone' : 'dc', tone, samples: dcSamples(tone).length }))
  return { sampleRate: SAMPLE_RATE, fftSize: FFT_SIZE, warmup: WARMUP, tones, idle, noise, dc }
}

/** One channel of a tone render, normalised to +-1: the spectrum split into the fundamental, true harmonics, folded harmonics
 *  (aliasing) and everything else, plus DC and the samples on the store's limit. All levels are dBc to the fundamental unless noted. */
export function analyzeTone(channel, tone) {
  if (channel.length < WARMUP + FFT_SIZE) throw new Error('A tone render needs ' + (WARMUP + FFT_SIZE) + ' samples, got ' + channel.length)
  const frame = channel.subarray(WARMUP, WARMUP + FFT_SIZE)
  const re = new Float64Array(FFT_SIZE), im = new Float64Array(FFT_SIZE)
  let sum = 0, rails = 0, peak = 0
  for (let n = 0; n < FFT_SIZE; n++) {
    const x = frame[n]
    sum += x
    peak = Math.max(peak, Math.abs(x))
    if (Math.abs(x) >= RAIL) rails++
    re[n] = x * WINDOW[n]
  }
  fft(re, im)
  const power = new Float64Array(FFT_SIZE / 2 + 1)
  for (let k = 0; k < power.length; k++) power[k] = re[k] * re[k] + im[k] * im[k]

  const { real, folded } = harmonicBins(tone.m)
  const taken = new Set(lobe(0)), fundamental = lobe(real[0]), trueSet = new Set(), aliasSet = new Set()
  fundamental.forEach(b => taken.add(b))
  for (const bin of real.slice(1)) for (const b of lobe(bin)) { trueSet.add(b); taken.add(b) }
  for (const bin of folded) for (const b of lobe(bin)) if (!taken.has(b)) aliasSet.add(b)
  const rest = []
  for (let k = 0; k < power.length; k++) if (!taken.has(k) && !aliasSet.has(k)) rest.push(power[k])
  // A periodogram bin of noise is exponential, so its mean is the median over ln 2. Subtracting that stops the noise floor of the
  // folded-harmonic bins from reading as aliasing.
  const sorted = Float64Array.from(rest).sort(), floor = sorted[sorted.length >> 1] / Math.LN2
  const total = bins => { let s = 0; for (const b of bins) s += power[b]; return s }
  const fundamentalPower = total(fundamental)
  const aliasPower = Math.max(total(aliasSet) - floor * aliasSet.size, 0)
  return {
    levelDbfs: dbfs(2 * Math.sqrt(fundamentalPower / (FFT_SIZE * WINDOW_ENERGY))),
    harmonicsDbc: db(total(trueSet) / fundamentalPower),
    aliasDbc: db(aliasPower / fundamentalPower),
    residualDbc: db(rest.reduce((s, p) => s + p, 0) / fundamentalPower),   // noise, modulation sidebands and folds beyond harmonic MAX_HARMONIC
    dcDbfs: dbfs(sum / FFT_SIZE),
    peakDbfs: dbfs(peak),
    rails,
  }
}

/** How far a stereo tone render's mono sum, (L+R)/2, falls below its two sides over the analysed frame, in dB: 0 for identical
 *  sides, about -3 for unrelated ones, -Infinity for one side inverted. A silent render reads 0. */
export function monoFoldDb(left, right) {
  let sum = 0, sides = 0
  for (let n = WARMUP; n < WARMUP + FFT_SIZE; n++) {
    const mono = (left[n] + right[n]) / 2
    sum += mono * mono; sides += (left[n] * left[n] + right[n] * right[n]) / 2
  }
  return !sides ? 0 : !sum ? -Infinity : db(sum / sides)
}

/** One channel of the idle render: the last IDLE_WINDOW_SECONDS, after the burst and the tail the plan allowed. */
export function analyzeIdle(channel) {
  const window = channel.subarray(Math.max(channel.length - Math.round(IDLE_WINDOW_SECONDS * SAMPLE_RATE), Math.round(IDLE_BURST_SECONDS * SAMPLE_RATE)))
  let peak = 0, sum = 0
  const values = new Set()
  for (const x of window) {
    peak = Math.max(peak, Math.abs(x)); sum += x
    const word = Math.round(x * FULL_SCALE)
    if (word) values.add(word)
  }
  return { peakDbfs: peak ? dbfs(peak) : -Infinity, dcDbfs: sum ? dbfs(sum / window.length) : -Infinity, distinctValues: values.size, silent: peak === 0 }
}

/** Verdicts for one tone render, worst channel first. `fail` blocks, `note` is for the TESTING.md. */
export function judgeTone(result, limits = LIMITS) {
  const lines = []
  lines.push({ name: 'aliasing', state: result.aliasDbc > limits.alias ? 'fail' : 'ok', detail: result.aliasDbc.toFixed(1) + ' dBc (limit ' + limits.alias + ')' })
  lines.push({ name: 'DC', state: result.dcDbfs > limits.dc ? 'fail' : 'ok', detail: result.dcDbfs.toFixed(1) + ' dBFS (limit ' + limits.dc + ')' })
  if (result.rails) lines.push({ name: 'clipping', state: 'note', detail: result.rails + ' samples on the store limit: confirm this is the effect limiting, not a wrap' })
  // A note, not a fail: a delay between the sides can put one test tone in a comb notch. A flipped side shows on every tone.
  if (result.monoDb < limits.mono) lines.push({ name: 'mono', state: 'note', detail: 'the sides ' + (result.monoDb < -100 ? 'cancel completely' : 'lose ' + (-result.monoDb).toFixed(1) + ' dB') + ' summed to mono (limit ' + limits.mono + '): a flipped side, or a delay or phase offset between them' })
  return lines
}

export function judgeIdle(result, limits = LIMITS) {
  if (result.silent) return { state: 'ok', detail: 'digital silence' }
  if (result.peakDbfs > limits.idle) return { state: 'fail', detail: 'still ' + result.peakDbfs.toFixed(1) + ' dBFS after the tail (limit ' + limits.idle + '): not settled, a runaway or a limit cycle; render a longer tail if the effect legitimately rings' }
  if (result.distinctValues <= 4) return { state: 'note', detail: 'idle activity of ' + result.distinctValues + ' LSB value(s), peak ' + result.peakDbfs.toFixed(1) + ' dBFS: a limit cycle or truncation bias in a feedback loop' }
  return { state: 'note', detail: 'low-level tail ' + result.peakDbfs.toFixed(1) + ' dBFS, still decaying or noisy' }
}

export const SAME_LIMIT = -60     // dB of the difference to the louder render; at or below it two renders count as the same (audit default)
const SILENT_DBFS = -100
const MAX_SHIFT = 64

// A positive shift means b is late. Require at least half the window (and eight frames),
// exact agreement across every channel, and signal in the overlap. Silence and repeating
// patterns can match at many lags. Never use an aligned overlap for the verdict.
function explainShift(a, b, frames, verdict) {
  if (a.length !== b.length || a[0].length !== b[0].length) return 'indeterminate (different render shapes)'
  if (verdict === 'silent') return 'indeterminate (silent window)'
  if (frames < 8) return 'indeterminate (fewer than 8 frames)'
  const bound = Math.min(MAX_SHIFT, Math.floor(frames / 2), frames - 8)
  let match = null
  for (let shift = -bound; shift <= bound; shift++) {
    const startA = Math.max(0, -shift), startB = Math.max(0, shift), overlap = frames - Math.abs(shift)
    let equal = true, signal = false
    for (let c = 0; equal && c < a.length; c++) {
      for (let i = 0; i < overlap; i++) {
        const value = a[c][startA + i]
        if (value !== b[c][startB + i]) { equal = false; break }
        if (value !== 0) signal = true
      }
    }
    if (!equal || !signal) continue
    if (match !== null) return 'indeterminate (multiple matching shifts)'
    match = shift
  }
  if (match === null) return 'no exact shift within ±' + bound + ' frames'
  return (match > 0 ? '+' : '') + match + ' frames (second render relative to first)'
}

/** Two renders (channel arrays) sample for sample over their common length, worst channel, and b's level against a's over all channels. `same` for two settings of one knob means the
 *  knob does nothing to this signal; for two presets, that they are one sound. Two silent renders prove nothing, so they are `silent`. */
export function compareRenders(a, b, sameLimit = SAME_LIMIT, { explain = false } = {}) {
  const frames = Math.min(...a.map(c => c.length), ...b.map(c => c.length))
  const firstByChannel = []
  let ratio = 0, loudest = 0, peak = 0, first = -1, energyA = 0, energyB = 0
  for (let c = 0; c < Math.min(a.length, b.length); c++) {
    let sa = 0, sb = 0, sd = 0, channelFirst = null
    for (let n = 0; n < frames; n++) {
      const x = a[c][n], y = b[c][n], d = x - y
      sa += x * x; sb += y * y; sd += d * d
      if (d) { peak = Math.max(peak, Math.abs(d)); if (channelFirst === null) channelFirst = n }
    }
    if (channelFirst !== null && (first < 0 || channelFirst < first)) first = channelFirst
    if (explain) firstByChannel.push(channelFirst)
    energyA += sa; energyB += sb
    const louder = Math.max(sa, sb)
    loudest = Math.max(loudest, louder)
    if (louder) ratio = Math.max(ratio, sd / louder)
  }
  const identical = first < 0 && a.length === b.length && a.every((c, i) => c.length === b[i].length)
  const differenceDb = first < 0 ? -Infinity : db(ratio)
  const verdict = dbfs(Math.sqrt(loudest / Math.max(frames, 1))) < SILENT_DBFS ? 'silent' : identical ? 'identical' : differenceDb <= sameLimit ? 'same' : 'differs'
  const levelDb = energyA && energyB ? db(energyB / energyA) : null // b's level against a's; null when either is silent
  const result = { verdict, differenceDb, levelDb, peakDbfs: peak ? dbfs(peak) : -Infinity, firstSeconds: first < 0 ? null : first / SAMPLE_RATE, frames: [a[0].length, b[0].length] }
  if (explain) result.details = { frames, channels: [a.length, b.length], firstByChannel, shift: explainShift(a, b, frames, verdict) }
  return result
}

// ---- writing and reading files -------------------------------------------------

/** The same words as a 24-bit PCM mono WAV at 44.1 kHz: what rig_render.py's --stem reads. */
export function wavFile(samples) {
  const data = Buffer.alloc(samples.length * 3), header = Buffer.alloc(44)
  samples.forEach((word, n) => data.writeIntLE(word, n * 3, 3))
  header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(SAMPLE_RATE, 24)
  header.writeUInt32LE(SAMPLE_RATE * 3, 28); header.writeUInt16LE(3, 32); header.writeUInt16LE(24, 34)
  header.write('data', 36); header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}


/** A render as one Float64Array of +-1 per channel. Raw is what dsp_host writes: little-endian int32 words holding 24-bit values,
 *  interleaved L R (`channels: 1` for a mono file). WAV: 16/24/32-bit PCM or 32-bit float at 44.1 kHz. */
export function readAudio(path, { channels = 2, strict = false } = {}) {
  const bytes = readFileSync(path), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (!/\.wav$/i.test(path)) {
    if (strict && bytes.byteLength % (4 * channels)) throw new Error(path + ' ends in a partial raw frame')
    const words = bytes.byteLength >> 2, frames = Math.floor(words / channels)
    return Array.from({ length: channels }, (_, c) => Float64Array.from({ length: frames }, (_, n) => ((view.getInt32(4 * (n * channels + c), true) << 8) >> 8) / FULL_SCALE))
  }
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') throw new Error(path + ' is not a WAV file')
  let format = null, data = null
  for (let at = 12; at + 8 <= bytes.byteLength;) {
    const id = bytes.toString('ascii', at, at + 4), size = view.getUint32(at + 4, true)
    if (id === 'fmt ') {
      const tag = view.getUint16(at + 8, true)
      format = { tag, channels: view.getUint16(at + 10, true), rate: view.getUint32(at + 12, true), bits: view.getUint16(at + 22, true),
        extensible: tag === 0xfffe ? view.getUint16(at + 8 + 24, true) : null }
    }
    if (id === 'data') {
      if (strict && size > bytes.byteLength - at - 8) throw new Error(path + ' has a truncated WAV data chunk')
      data = { start: at + 8, size: Math.min(size, bytes.byteLength - at - 8) }
    }
    at += 8 + size + (size & 1)
  }
  if (!format || !data) throw new Error(path + ' has no fmt or data chunk')
  const tag = format.tag === 0xfffe ? format.extensible : format.tag, bytesPer = format.bits >> 3
  if (format.rate !== SAMPLE_RATE) throw new Error(path + ' is ' + format.rate + ' Hz; the plan is for ' + SAMPLE_RATE + ' Hz')
  if (!(tag === 1 && [2, 3, 4].includes(bytesPer)) && !(tag === 3 && bytesPer === 4)) throw new Error(path + ': only 16/24/32-bit PCM and 32-bit float WAV are read')
  if (strict && (!format.channels || data.size % (bytesPer * format.channels))) throw new Error(path + ' has an invalid WAV frame size or a partial frame')
  const frames = Math.floor(data.size / (bytesPer * format.channels))
  const sample = at => tag === 3 ? view.getFloat32(at, true)
    : bytesPer === 2 ? view.getInt16(at, true) / 32768
      : bytesPer === 3 ? (((view.getUint8(at) | view.getUint8(at + 1) << 8 | view.getUint8(at + 2) << 16) << 8) >> 8) / 8388608
        : view.getInt32(at, true) / 2147483648
  const audio = Array.from({ length: format.channels }, (_, c) => Float64Array.from({ length: frames }, (_, n) => sample(data.start + (n * format.channels + c) * bytesPer)))
  if (strict && tag === 3 && audio.some(channel => !channel.every(Number.isFinite))) throw new Error(path + ' contains a non-finite WAV sample')
  return audio
}

// ---- proving the instrument ------------------------------------------------------

/** `shape` applied at `factor` times the sample rate and low-passed before the decimation: the aliasing-free reference for a nonlinearity. */
function oversampled(tone, levelDbfs, gain, shape, factor = 8) {
  const taps = 881, half = (taps - 1) / 2, cutoff = 0.45 / factor, length = WARMUP + FFT_SIZE
  const kernel = Float64Array.from({ length: taps }, (_, i) => {
    const j = i - half, x = 2 * Math.PI * i / (taps - 1)
    return (j ? Math.sin(2 * Math.PI * cutoff * j) / (Math.PI * j) : 2 * cutoff) * (0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x))
  })
  const unity = kernel.reduce((s, v) => s + v, 0), amplitude = 10 ** (levelDbfs / 20)
  const high = Float64Array.from({ length: length * factor + taps }, (_, i) => shape(gain * amplitude * Math.sin(2 * Math.PI * tone.m * (i - half) / (FFT_SIZE * factor))))
  return Float64Array.from({ length }, (_, n) => {
    let sum = 0
    for (let i = 0; i < taps; i++) sum += kernel[i] * high[n * factor + i]
    return sum / unity
  })
}

/** Known-good and known-bad effects, run through the same analysis, so a verdict can be trusted. Returns { name, ok, detail } rows. */
export function selfTest() {
  const rows = [], tone = { m: toneBin(5300) }, level = -1
  const input = Float64Array.from(toneSamples(tone.m, level), v => v / FULL_SCALE)
  const row = (name, ok, detail) => rows.push({ name, ok, detail })
  const shaper = x => Math.tanh(x)

  const clean = analyzeTone(input.map(v => v * 0.5), tone)
  row('a linear gain is not aliasing', clean.aliasDbc < -100 && Math.abs(clean.levelDbfs - (level - 6.02)) < 0.1, 'alias ' + clean.aliasDbc.toFixed(1) + ' dBc, level ' + clean.levelDbfs.toFixed(2) + ' dBFS')

  const naive = analyzeTone(input.map(v => shaper(6 * v)), tone)
  row('a tanh drive at the sample rate aliases', naive.aliasDbc > LIMITS.alias + 20 && naive.harmonicsDbc > -30, 'alias ' + naive.aliasDbc.toFixed(1) + ' dBc, harmonics ' + naive.harmonicsDbc.toFixed(1) + ' dBc')

  const clean8x = analyzeTone(oversampled(tone, level, 6, shaper), tone)
  row('the same drive, 8x oversampled, is within the limit', clean8x.aliasDbc < LIMITS.alias && clean8x.harmonicsDbc > -30, 'alias ' + clean8x.aliasDbc.toFixed(1) + ' dBc, harmonics ' + clean8x.harmonicsDbc.toFixed(1) + ' dBc')
  row('oversampling lowers the aliasing by at least 30 dB', naive.aliasDbc - clean8x.aliasDbc > 30, (naive.aliasDbc - clean8x.aliasDbc).toFixed(1) + ' dB')

  const offset = analyzeTone(input.map(v => v * 0.5 + 0.01), tone)
  row('a DC offset of -40 dBFS is flagged', judgeTone(offset).some(line => line.name === 'DC' && line.state === 'fail'), 'DC ' + offset.dcDbfs.toFixed(1) + ' dBFS')

  const hot = analyzeTone(input.map(v => Math.max(-1, Math.min(1, v * 3))), tone)
  row('clipping at the store limit is noted', judgeTone(hot).some(line => line.name === 'clipping' && line.state === 'note'), hot.rails + ' samples on the limit')

  const half = input.map(v => v * 0.5), monoNoted = monoDb => judgeTone({ ...clean, monoDb }).some(line => line.name === 'mono' && line.state === 'note')
  row('identical sides lose nothing in mono', monoFoldDb(half, half) === 0 && !monoNoted(0), monoFoldDb(half, half).toFixed(2) + ' dB')
  const quadrature = Float64Array.from(half, (_, n) => 0.5 * 10 ** (level / 20) * Math.cos(2 * Math.PI * tone.m * n / FFT_SIZE))
  row('sides a quarter cycle apart lose 3 dB and pass', Math.abs(monoFoldDb(half, quadrature) + 3.01) < 0.05 && !monoNoted(monoFoldDb(half, quadrature)), monoFoldDb(half, quadrature).toFixed(2) + ' dB')
  row('a flipped side is noted', monoFoldDb(half, half.map(v => -v)) === -Infinity && monoNoted(-Infinity), 'cancels completely')

  const idle = idleSamples(3), burst = Math.round(IDLE_BURST_SECONDS * SAMPLE_RATE)
  const zero = Float64Array.from(idle, (v, n) => n < burst ? v / FULL_SCALE : 0)
  row('an effect that goes silent is ok', judgeIdle(analyzeIdle(zero)).state === 'ok', 'digital silence')
  const lsb = Float64Array.from(zero, (v, n) => n < burst ? v : (n % 2 ? 1 : -1) / FULL_SCALE)
  row('a one-LSB limit cycle is noted', judgeIdle(analyzeIdle(lsb)).state === 'note', 'idle activity of 2 values')
  const ringing = Float64Array.from(zero, (v, n) => n < burst ? v : 0.5 * Math.exp(-(n - burst) / SAMPLE_RATE) * Math.sin(2 * Math.PI * 300 * n / SAMPLE_RATE))
  row('an effect still ringing after the tail fails', judgeIdle(analyzeIdle(ringing)).state === 'fail', analyzeIdle(ringing).peakDbfs.toFixed(1) + ' dBFS')

  // A comb at g = 0.998 gains DC by 1/(1-g), about +54 dB; a one-pole DC blocker (about 7 Hz) in its loop keeps DC at the input's.
  const comb = (x, blocked) => {
    const delay = 50, g = 0.998, r = 1 - 2 * Math.PI * 7 / SAMPLE_RATE, y = new Float64Array(x.length)
    let inPrev = 0, outPrev = 0
    for (let n = 0; n < x.length; n++) {
      let back = n >= delay ? y[n - delay] : 0
      if (blocked) { const hp = back - inPrev + r * outPrev; inPrev = back; outPrev = hp; back = hp }
      y[n] = x[n] + g * back
    }
    return y
  }
  for (const tone of [false, true]) {
    const x = Float64Array.from(dcSamples(tone), v => v / FULL_SCALE), name = tone ? 'DC under a tone' : 'DC alone'
    const pinned = analyzeDc(comb(x, false)), blocked = analyzeDc(comb(x, true))
    row('a comb at g=0.998 fails ' + name, judgeDc(pinned).state === 'fail', pinned.dcDbfs.toFixed(1) + ' dBFS')
    row('the same comb behind a DC blocker passes ' + name, judgeDc(blocked).state === 'ok', blocked.dcDbfs.toFixed(1) + ' dBFS')
  }

  const noise = [Float64Array.from(noiseSamples(0.2), v => v / FULL_SCALE)]
  const compared = (name, b, verdict) => { const result = compareRenders(noise, b); row(name, result.verdict === verdict, result.verdict + ', ' + result.differenceDb.toFixed(1) + ' dB') }
  compared('the same render twice is identical', [noise[0].slice()], 'identical')
  compared('a one-LSB rounding difference is the same', [noise[0].map((v, n) => n % 2 ? v + 1 / FULL_SCALE : v)], 'same')
  compared('a 1 dB level change differs', [noise[0].map(v => v * 10 ** (-1 / 20))], 'differs')
  const halved = compareRenders(noise, [noise[0].map(v => v / 2)]).levelDb
  row('half the amplitude reads -6.0 dB of level', Math.abs(halved + 6.02) < 0.01, halved.toFixed(2) + ' dB')
  let state = 0
  compared('a low-pass differs', [noise[0].map(v => (state += 0.2 * (v - state)))], 'differs')
  const quiet = [new Float64Array(noise[0].length)]
  row('two silent renders prove nothing', compareRenders(quiet, [quiet[0].slice()]).verdict === 'silent', 'silent')
  return rows
}
