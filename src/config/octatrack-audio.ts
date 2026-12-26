/**
 * Octatrack MK1/MK2 audio compatibility inspection, resampling, and PCM WAV conversion.
 *
 * Octatrack natively plays uncompressed 16-bit or 24-bit PCM WAV or AIFF files at 44,100 Hz
 * (mono or stereo). Incompatible files (48/96 kHz, 32-bit float, >2 channels, MP3/FLAC/OGG/M4A,
 * extensible WAV, compressed AIFC) are decoded in the browser, resampled to 44,100 Hz, and
 * encoded as canonical 16-bit or 24-bit PCM WAV.
 */

export const OCTATRACK_SAMPLE_RATE = 44100
export type TargetBitDepth = 16 | 24
export type AudioContainer = 'wav' | 'aiff' | 'other'
export type AudioEncoding = 'pcm' | 'float' | 'compressed' | 'unknown'

export type OctatrackAudioInfo = {
  container: AudioContainer
  encoding: AudioEncoding
  sampleRate?: number
  bitDepth?: number
  channels?: number
  durationSec?: number
  extensible?: boolean
  compatible: boolean
  reasons: string[]
}

export type DecodedAudio = {
  sampleRate: number
  channels: Float32Array[]
}

export type ConversionResult = {
  fileName: string
  bytes: Uint8Array
  converted: boolean
  info: OctatrackAudioInfo
  targetBitDepth: TargetBitDepth
}

const AUDIO_EXT = /\.(wav|wave|aif|aiff|aifc|mp3|ogg|flac|m4a|aac|opus)$/i

export function isAudioFileName(name: string): boolean {
  return AUDIO_EXT.test(name)
}

export function formatSampleRate(rate?: number): string {
  if (!rate) return 'Unknown rate'
  const khz = rate / 1000
  return Number.isInteger(khz) ? `${khz} kHz` : `${Number(khz.toFixed(2))} kHz`
}

export function formatDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return ''
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(2) : seconds.toFixed(1)} s`
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function formatAudioSpec(info: OctatrackAudioInfo): string {
  const parts: string[] = []
  if (info.sampleRate) parts.push(formatSampleRate(info.sampleRate))
  if (info.bitDepth) parts.push(info.encoding === 'float' ? `${info.bitDepth}-bit float` : `${info.bitDepth}-bit`)
  if (info.channels === 1) parts.push('Mono')
  else if (info.channels === 2) parts.push('Stereo')
  else if (info.channels) parts.push(`${info.channels} ch`)
  if (info.container === 'wav') parts.push('WAV')
  else if (info.container === 'aiff') parts.push('AIFF')
  if (info.durationSec !== undefined) parts.push(formatDuration(info.durationSec))
  return parts.join(' · ')
}

export function sanitizeFatName(name: string): string {
  // Replace FAT32 illegal characters (\ / : * ? " < > |) and control chars.
  const cleaned = [...name].map(ch => {
    const code = ch.charCodeAt(0)
    return code < 32 || '\\/:*?"<>|'.includes(ch) ? '_' : ch
  }).join('').replace(/[. ]+$/g, '').trim()
  return cleaned || 'sample'
}

export function convertedWavName(name: string): string {
  const safe = sanitizeFatName(name)
  const stripped = safe.replace(AUDIO_EXT, '')
  return `${stripped || 'sample'}.wav`
}

export function otSidecarName(audioName: string): string {
  const dot = audioName.lastIndexOf('.')
  const stem = dot > 0 ? audioName.slice(0, dot) : audioName
  return `${stem}.ot`
}

function readTag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
}

/** Decode an IEEE 754 80-bit big-endian extended float (used for AIFF sample rates). */
export function readExtended80(bytes: Uint8Array, offset: number): number {
  if (offset + 10 > bytes.length) return 0
  const sign = (bytes[offset] & 0x80) !== 0
  const exponent = ((bytes[offset] & 0x7f) << 8) | bytes[offset + 1]
  const hi = ((bytes[offset + 2] << 24) | (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5]) >>> 0
  const lo = ((bytes[offset + 6] << 24) | (bytes[offset + 7] << 16) | (bytes[offset + 8] << 8) | bytes[offset + 9]) >>> 0
  if (exponent === 0 && hi === 0 && lo === 0) return 0
  if (exponent === 0x7fff) return Number.NaN
  const value = (hi * 2 ** -31 + lo * 2 ** -63) * 2 ** (exponent - 16383)
  return sign ? -value : value
}

type ParsedWav = {
  littleEndian: boolean
  isRf64: boolean
  audioFormat: number
  subFormat?: number
  channels: number
  sampleRate: number
  bitDepth: number
  blockAlign: number
  dataOffset?: number
  dataSize?: number
}

function isPrintableFourCC(bytes: Uint8Array, offset: number): boolean {
  if (offset + 4 > bytes.length) return false
  for (let i = 0; i < 4; i++) {
    const b = bytes[offset + i]
    if (b < 0x20 || b > 0x7e) return false
  }
  return true
}

function parseWav(bytes: Uint8Array): ParsedWav | undefined {
  if (bytes.length < 12) return undefined
  const riff = readTag(bytes, 0)
  const littleEndian = riff === 'RIFF' || riff === 'RF64' || riff === 'BW64'
  const bigEndian = riff === 'RIFX'
  if ((!littleEndian && !bigEndian) || readTag(bytes, 8) !== 'WAVE') return undefined
  const isRf64 = riff === 'RF64' || riff === 'BW64'
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let fmt: ParsedWav | undefined
  let dataOffset: number | undefined
  let dataSize: number | undefined
  let rf64DataSize: number | undefined
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = readTag(bytes, offset)
    const size = view.getUint32(offset + 4, littleEndian)
    const body = offset + 8
    if (id === 'ds64' && body + 16 <= bytes.length) {
      const lo = view.getUint32(body + 8, true)
      const hi = view.getUint32(body + 12, true)
      rf64DataSize = hi * 2 ** 32 + lo
    } else if (id === 'fmt ' && body + 16 <= bytes.length) {
      const audioFormat = view.getUint16(body, littleEndian)
      const channels = view.getUint16(body + 2, littleEndian)
      const sampleRate = view.getUint32(body + 4, littleEndian)
      const blockAlign = view.getUint16(body + 12, littleEndian)
      const bitDepth = view.getUint16(body + 14, littleEndian)
      let subFormat: number | undefined
      if (audioFormat === 0xfffe && size >= 40 && body + 26 <= bytes.length) {
        subFormat = view.getUint16(body + 24, littleEndian)
      }
      fmt = { littleEndian, isRf64, audioFormat, subFormat, channels, sampleRate, bitDepth, blockAlign }
    } else if (id === 'data') {
      dataOffset = body
      dataSize = size === 0xffffffff && rf64DataSize !== undefined ? rf64DataSize : size
      if (fmt) break
    }
    const paddedStep = 8 + size + (size & 1)
    if (paddedStep < 8) break
    // Some real-world sample packs omit the 1-byte pad after an odd-sized metadata chunk.
    if ((size & 1) === 1 && !isPrintableFourCC(bytes, offset + paddedStep) && isPrintableFourCC(bytes, offset + 8 + size)) {
      offset += 8 + size
    } else {
      offset += paddedStep
    }
  }
  if (!fmt) return undefined
  return { ...fmt, dataOffset, dataSize }
}

type ParsedAiff = {
  isAifc: boolean
  channels: number
  numSampleFrames: number
  bitDepth: number
  sampleRate: number
  compression: string
  ssndOffset?: number
  ssndDataOffset?: number
  ssndSize?: number
}

function parseAiff(bytes: Uint8Array): ParsedAiff | undefined {
  if (bytes.length < 12 || readTag(bytes, 0) !== 'FORM') return undefined
  const formType = readTag(bytes, 8)
  if (formType !== 'AIFF' && formType !== 'AIFC') return undefined
  const isAifc = formType === 'AIFC'
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let comm: ParsedAiff | undefined
  let ssndOffset: number | undefined
  let ssndDataOffset: number | undefined
  let ssndSize: number | undefined
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = readTag(bytes, offset)
    const size = view.getUint32(offset + 4, false)
    const body = offset + 8
    if (id === 'COMM' && body + 18 <= bytes.length) {
      const channels = view.getUint16(body, false)
      const numSampleFrames = view.getUint32(body + 2, false)
      const bitDepth = view.getUint16(body + 6, false)
      const sampleRate = Math.round(readExtended80(bytes, body + 8))
      const compression = isAifc && size >= 22 && body + 22 <= bytes.length ? readTag(bytes, body + 18) : 'NONE'
      comm = { isAifc, channels, numSampleFrames, bitDepth, sampleRate, compression }
    } else if (id === 'SSND' && body + 8 <= bytes.length) {
      const soundOffset = view.getUint32(body, false)
      ssndOffset = body + 8 + soundOffset
      ssndDataOffset = soundOffset
      ssndSize = size >= 8 + soundOffset ? size - 8 - soundOffset : 0
      if (comm) break
    }
    const step = 8 + size + (size & 1)
    if (step < 8) break
    offset += step
  }
  if (!comm) return undefined
  return { ...comm, ssndOffset, ssndDataOffset, ssndSize }
}

/**
 * Inspect an audio file's header bytes (4–64 KB is enough) and decide whether the
 * Octatrack MK1/MK2 can play it directly or whether it needs conversion.
 */
export function inspectOctatrackAudio(name: string, bytes: Uint8Array): OctatrackAudioInfo {
  const wav = parseWav(bytes)
  if (wav) {
    const extensible = wav.audioFormat === 0xfffe
    const effective = extensible ? wav.subFormat : wav.audioFormat
    const encoding: AudioEncoding = effective === 1 ? 'pcm' : effective === 3 ? 'float' : 'compressed'
    const byteDepth = wav.bitDepth / 8
    const durationSec = wav.dataSize && wav.sampleRate > 0 && wav.channels > 0 && byteDepth > 0
      ? wav.dataSize / (wav.sampleRate * wav.channels * byteDepth)
      : undefined
    const reasons: string[] = []
    if (!wav.littleEndian) {
      reasons.push('Big-endian RIFX WAV (needs standard WAV)')
    }
    if (wav.isRf64) {
      reasons.push('RF64 WAV header (needs standard WAV)')
    }
    if (wav.sampleRate !== OCTATRACK_SAMPLE_RATE) {
      reasons.push(`${formatSampleRate(wav.sampleRate)} (needs 44.1 kHz)`)
    }
    if (encoding === 'float') {
      reasons.push(`${wav.bitDepth}-bit float (needs 16- or 24-bit PCM)`)
    } else if (encoding !== 'pcm') {
      reasons.push('Compressed WAV (needs uncompressed PCM)')
    } else if (wav.bitDepth !== 16 && wav.bitDepth !== 24) {
      reasons.push(`${wav.bitDepth}-bit PCM (needs 16- or 24-bit)`)
    }
    if (extensible) {
      reasons.push('WAVE_FORMAT_EXTENSIBLE header (needs standard WAV)')
    }
    if (wav.channels !== 1 && wav.channels !== 2) {
      reasons.push(`${wav.channels} channels (needs mono or stereo)`)
    }
    return {
      container: 'wav',
      encoding,
      sampleRate: wav.sampleRate,
      bitDepth: wav.bitDepth,
      channels: wav.channels,
      durationSec,
      extensible,
      compatible: reasons.length === 0,
      reasons,
    }
  }

  const aiff = parseAiff(bytes)
  if (aiff) {
    const encoding: AudioEncoding = aiff.compression === 'NONE' || aiff.compression === 'sowt'
      ? 'pcm'
      : aiff.compression === 'fl32' || aiff.compression === 'FL32' || aiff.compression === 'fl64'
        ? 'float'
        : 'compressed'
    const durationSec = aiff.sampleRate > 0 ? aiff.numSampleFrames / aiff.sampleRate : undefined
    const reasons: string[] = []
    if (aiff.isAifc) {
      reasons.push('AIFF-C container (needs standard WAV/AIFF)')
    }
    if (aiff.sampleRate !== OCTATRACK_SAMPLE_RATE) {
      reasons.push(`${formatSampleRate(aiff.sampleRate)} (needs 44.1 kHz)`)
    }
    if (encoding === 'float') {
      reasons.push(`${aiff.bitDepth}-bit float (needs 16- or 24-bit PCM)`)
    } else if (encoding !== 'pcm') {
      reasons.push(`Compressed AIFF (${aiff.compression})`)
    } else if (aiff.bitDepth !== 16 && aiff.bitDepth !== 24) {
      reasons.push(`${aiff.bitDepth}-bit PCM (needs 16- or 24-bit)`)
    }
    if (aiff.channels !== 1 && aiff.channels !== 2) {
      reasons.push(`${aiff.channels} channels (needs mono or stereo)`)
    }
    return {
      container: 'aiff',
      encoding,
      sampleRate: aiff.sampleRate,
      bitDepth: aiff.bitDepth,
      channels: aiff.channels,
      durationSec,
      compatible: reasons.length === 0,
      reasons,
    }
  }

  const ext = name.split('.').pop()?.toUpperCase()
  const label = ext && ext !== name.toUpperCase() ? ext : 'This format'
  if (bytes.length === 0) {
    return { container: 'other', encoding: 'unknown', compatible: false, reasons: ['Empty file (0 bytes)'] }
  }
  if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] === 0x05 && bytes[2] === 0x16 && bytes[3] === 0x07) {
    return { container: 'other', encoding: 'unknown', compatible: false, reasons: ['macOS AppleDouble metadata (not audio)'] }
  }
  if (bytes.length >= 4 && readTag(bytes, 0) === 'book') {
    return { container: 'other', encoding: 'unknown', compatible: false, reasons: ['macOS Finder alias / shortcut (not audio — safe to delete)'] }
  }
  if (bytes.length >= 4 && readTag(bytes, 0) === 'caff') {
    return { container: 'other', encoding: 'unknown', compatible: false, reasons: ['Apple CAF audio (needs WAV)'] }
  }
  if (bytes.length >= 4 && bytes.slice(0, Math.min(16, bytes.length)).every(b => b === 0)) {
    return { container: 'other', encoding: 'unknown', compatible: false, reasons: ['Corrupted or zeroed file (not valid audio)'] }
  }
  const magic = bytes.length >= 4
    ? isPrintableFourCC(bytes, 0)
      ? `"${readTag(bytes, 0)}"`
      : [...bytes.slice(0, 4)].map(b => b.toString(16).padStart(2, '0')).join(' ')
    : ''
  const detail = (label === 'WAV' || label === 'WAVE') && magic ? `${label} with unrecognized header (${magic})` : `${label} (needs 44.1 kHz WAV)`
  return {
    container: 'other',
    encoding: 'unknown',
    compatible: false,
    reasons: [detail],
  }
}

function readInt24(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  const b0 = bytes[offset]
  const b1 = bytes[offset + 1]
  const b2 = bytes[offset + 2]
  const raw = littleEndian ? b0 | (b1 << 8) | (b2 << 16) : (b0 << 16) | (b1 << 8) | b2
  return raw & 0x800000 ? raw | ~0xffffff : raw
}

function decodeALawSample(byte: number): number {
  const v = byte ^ 0x55
  let t = (v & 0x0f) << 4
  const seg = (v & 0x70) >> 4
  if (seg === 0) t += 8
  else if (seg === 1) t += 0x108
  else t = (t + 0x108) << (seg - 1)
  return ((v & 0x80) ? t : -t) / 32768
}

function decodeMuLawSample(byte: number): number {
  const v = ~byte & 0xff
  const sign = v & 0x80
  const exp = (v >> 4) & 0x07
  const mant = v & 0x0f
  const sample = ((mant << 3) + 0x84) << exp
  const signed = sign ? 0x84 - sample : sample - 0x84
  return signed / 32768
}

/** Pure-JS decoder for uncompressed PCM / IEEE float / G.711 WAV and AIFF files. */
export function decodeUncompressedAudio(bytes: Uint8Array): DecodedAudio | undefined {
  const wav = parseWav(bytes)
  if (wav && wav.dataOffset !== undefined && wav.channels > 0 && wav.sampleRate > 0) {
    const effective = wav.audioFormat === 0xfffe ? wav.subFormat : wav.audioFormat
    const bytesPerSample = wav.bitDepth / 8
    if (!Number.isInteger(bytesPerSample) || bytesPerSample <= 0) return undefined
    const frameBytes = wav.channels * bytesPerSample
    const remaining = Math.max(0, bytes.length - wav.dataOffset)
    const declared = wav.dataSize && wav.dataSize !== 0xffffffff ? wav.dataSize : remaining
    const available = Math.min(declared, remaining)
    const frames = Math.floor(available / frameBytes)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const channels = Array.from({ length: wav.channels }, () => new Float32Array(frames))
    if (effective === 1) {
      for (let frame = 0; frame < frames; frame++) {
        const base = wav.dataOffset + frame * frameBytes
        for (let ch = 0; ch < wav.channels; ch++) {
          const at = base + ch * bytesPerSample
          let value: number
          if (wav.bitDepth === 8) value = (bytes[at] - 128) / 128
          else if (wav.bitDepth === 16) value = view.getInt16(at, wav.littleEndian) / 32768
          else if (wav.bitDepth === 24) value = readInt24(bytes, at, wav.littleEndian) / 8388608
          else if (wav.bitDepth === 32) value = view.getInt32(at, wav.littleEndian) / 2147483648
          else return undefined
          channels[ch][frame] = value
        }
      }
      return { sampleRate: wav.sampleRate, channels }
    }
    if (effective === 3 && (wav.bitDepth === 32 || wav.bitDepth === 64)) {
      for (let frame = 0; frame < frames; frame++) {
        const base = wav.dataOffset + frame * frameBytes
        for (let ch = 0; ch < wav.channels; ch++) {
          const at = base + ch * bytesPerSample
          channels[ch][frame] = wav.bitDepth === 32
            ? view.getFloat32(at, wav.littleEndian)
            : view.getFloat64(at, wav.littleEndian)
        }
      }
      return { sampleRate: wav.sampleRate, channels }
    }
    if ((effective === 6 || effective === 7) && wav.bitDepth === 8) {
      for (let frame = 0; frame < frames; frame++) {
        const base = wav.dataOffset + frame * frameBytes
        for (let ch = 0; ch < wav.channels; ch++) {
          const b = bytes[base + ch]
          channels[ch][frame] = effective === 6 ? decodeALawSample(b) : decodeMuLawSample(b)
        }
      }
      return { sampleRate: wav.sampleRate, channels }
    }
  }

  const aiff = parseAiff(bytes)
  if (aiff && aiff.ssndOffset !== undefined && aiff.ssndSize !== undefined && aiff.channels > 0 && aiff.sampleRate > 0) {
    const littleEndian = aiff.compression === 'sowt'
    const isPcm = aiff.compression === 'NONE' || aiff.compression === 'sowt'
    const isFloat = aiff.compression === 'fl32' || aiff.compression === 'FL32'
    if (!isPcm && !isFloat) return undefined
    const bytesPerSample = Math.ceil(aiff.bitDepth / 8)
    const frameBytes = aiff.channels * bytesPerSample
    const available = Math.min(aiff.ssndSize, Math.max(0, bytes.length - aiff.ssndOffset))
    const frames = Math.min(aiff.numSampleFrames, Math.floor(available / frameBytes))
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const channels = Array.from({ length: aiff.channels }, () => new Float32Array(frames))
    for (let frame = 0; frame < frames; frame++) {
      const base = aiff.ssndOffset + frame * frameBytes
      for (let ch = 0; ch < aiff.channels; ch++) {
        const at = base + ch * bytesPerSample
        let value: number
        if (isFloat && aiff.bitDepth === 32) value = view.getFloat32(at, false)
        else if (aiff.bitDepth === 8) value = view.getInt8(at) / 128
        else if (aiff.bitDepth === 16) value = view.getInt16(at, littleEndian) / 32768
        else if (aiff.bitDepth === 24) value = readInt24(bytes, at, littleEndian) / 8388608
        else if (aiff.bitDepth === 32) value = view.getInt32(at, littleEndian) / 2147483648
        else return undefined
        channels[ch][frame] = value
      }
    }
    return { sampleRate: aiff.sampleRate, channels }
  }

  return undefined
}

/** Reduce multichannel (>2 ch) audio to stereo; mono and stereo pass through unchanged. */
export function normalizeOctatrackChannels(channels: Float32Array[]): Float32Array[] {
  if (channels.length <= 2) return channels
  const length = channels[0]?.length ?? 0
  const left = new Float32Array(length)
  const right = new Float32Array(length)
  const scale = 1 / Math.ceil(channels.length / 2)
  for (let i = 0; i < length; i++) {
    let l = 0
    let r = 0
    for (let ch = 0; ch < channels.length; ch++) {
      if (ch % 2 === 0) l += channels[ch][i]
      else r += channels[ch][i]
    }
    left[i] = l * scale
    right[i] = r * scale
  }
  return [left, right]
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-8) return 1
  const pix = Math.PI * x
  return Math.sin(pix) / pix
}

/** Anti-aliased Lanczos windowed-sinc resampler used when OfflineAudioContext isn't available. */
export function resampleChannelsSync(channels: Float32Array[], sourceRate: number, targetRate = OCTATRACK_SAMPLE_RATE): Float32Array[] {
  if (sourceRate === targetRate || channels.length === 0) return channels
  const srcLen = channels[0].length
  if (srcLen === 0) return channels.map(() => new Float32Array(0))
  const ratio = sourceRate / targetRate
  const dstLen = Math.max(1, Math.round(srcLen / ratio))
  const cutoff = Math.min(1, targetRate / sourceRate)
  const radius = Math.ceil(3 / cutoff)
  return channels.map(src => {
    const dst = new Float32Array(dstLen)
    for (let i = 0; i < dstLen; i++) {
      const center = i * ratio
      const start = Math.max(0, Math.floor(center) - radius + 1)
      const end = Math.min(srcLen - 1, Math.floor(center) + radius)
      let sum = 0
      let weightSum = 0
      for (let j = start; j <= end; j++) {
        const d = j - center
        const w = cutoff * sinc(d * cutoff) * sinc((d * cutoff) / 3)
        sum += src[j] * w
        weightSum += w
      }
      dst[i] = weightSum !== 0 ? sum / weightSum : 0
    }
    return dst
  })
}

async function resampleChannels(channels: Float32Array[], sourceRate: number, targetRate = OCTATRACK_SAMPLE_RATE): Promise<Float32Array[]> {
  if (sourceRate === targetRate || channels.length === 0) return channels
  const srcLen = channels[0].length
  if (srcLen === 0) return channels.map(() => new Float32Array(0))
  if (typeof OfflineAudioContext !== 'undefined') {
    try {
      const targetLen = Math.max(1, Math.round((srcLen * targetRate) / sourceRate))
      const offline = new OfflineAudioContext(channels.length, targetLen, targetRate)
      const buffer = offline.createBuffer(channels.length, srcLen, sourceRate)
      for (let ch = 0; ch < channels.length; ch++) {
        const copy = new Float32Array(channels[ch].length)
        copy.set(channels[ch])
        buffer.copyToChannel(copy, ch)
      }
      const source = offline.createBufferSource()
      source.buffer = buffer
      source.connect(offline.destination)
      source.start(0)
      const rendered = await offline.startRendering()
      return Array.from({ length: rendered.numberOfChannels }, (_, ch) => new Float32Array(rendered.getChannelData(ch)))
    } catch {
      // Fall back to deterministic Lanczos resampler.
    }
  }
  return resampleChannelsSync(channels, sourceRate, targetRate)
}

/** Encode mono or stereo float PCM samples into a canonical 44-byte-header RIFF/WAVE PCM file. */
export function encodePcmWav(channels: Float32Array[], sampleRate = OCTATRACK_SAMPLE_RATE, bitDepth: TargetBitDepth = 16): Uint8Array {
  const numChannels = Math.max(1, Math.min(2, channels.length))
  const frames = channels[0]?.length ?? 0
  const bytesPerSample = bitDepth / 8
  const blockAlign = numChannels * bytesPerSample
  const dataSize = frames * blockAlign
  const out = new Uint8Array(44 + dataSize)
  const view = new DataView(out.buffer)

  // RIFF header
  out.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  view.setUint32(4, 36 + dataSize, true)
  out.set([0x57, 0x41, 0x56, 0x45], 8) // WAVE
  // fmt chunk
  out.set([0x66, 0x6d, 0x74, 0x20], 12) // "fmt "
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // audioFormat = PCM
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * blockAlign, true) // byteRate
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, bitDepth, true)
  // data chunk
  out.set([0x64, 0x61, 0x74, 0x61], 36) // "data"
  view.setUint32(40, dataSize, true)

  let offset = 44
  if (bitDepth === 16) {
    for (let i = 0; i < frames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const clamped = Math.max(-1, Math.min(1, channels[ch][i] ?? 0))
        const sample = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767)
        view.setInt16(offset, Math.max(-32768, Math.min(32767, sample)), true)
        offset += 2
      }
    }
  } else {
    for (let i = 0; i < frames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const clamped = Math.max(-1, Math.min(1, channels[ch][i] ?? 0))
        const sample = Math.max(-8388608, Math.min(8388607, clamped < 0 ? Math.round(clamped * 8388608) : Math.round(clamped * 8388607)))
        out[offset] = sample & 0xff
        out[offset + 1] = (sample >> 8) & 0xff
        out[offset + 2] = (sample >> 16) & 0xff
        offset += 3
      }
    }
  }
  return out
}

async function decodeWithBrowser(bytes: Uint8Array): Promise<DecodedAudio> {
  const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) throw new Error('This browser cannot decode compressed audio files.')
  const ctx = new Ctor()
  try {
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const decoded = await ctx.decodeAudioData(copy)
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, ch) => new Float32Array(decoded.getChannelData(ch)))
    return { sampleRate: decoded.sampleRate, channels }
  } finally {
    await ctx.close().catch(() => {})
  }
}

/**
 * Prepare a file for the Octatrack CF card:
 * - Already-compatible 44.1 kHz 16- or 24-bit WAV/AIFF files pass through untouched (unless forceConvert is set).
 * - Incompatible files are decoded, normalized to mono/stereo, resampled to 44.1 kHz, and encoded as PCM WAV.
 */
export async function prepareSampleForOctatrack(
  name: string,
  bytes: Uint8Array,
  options: { bitDepth: TargetBitDepth; forceConvert?: boolean },
): Promise<ConversionResult> {
  const info = inspectOctatrackAudio(name, bytes)
  if (info.compatible && !options.forceConvert) {
    return {
      fileName: sanitizeFatName(name),
      bytes,
      converted: false,
      info,
      targetBitDepth: (info.bitDepth === 24 ? 24 : 16),
    }
  }
  const decoded = decodeUncompressedAudio(bytes) ?? await decodeWithBrowser(bytes)
  const normalized = normalizeOctatrackChannels(decoded.channels)
  const resampled = await resampleChannels(normalized, decoded.sampleRate, OCTATRACK_SAMPLE_RATE)
  const wavBytes = encodePcmWav(resampled, OCTATRACK_SAMPLE_RATE, options.bitDepth)
  const fileName = convertedWavName(name)
  return {
    fileName,
    bytes: wavBytes,
    converted: true,
    info: inspectOctatrackAudio(fileName, wavBytes),
    targetBitDepth: options.bitDepth,
  }
}
