import { describe, expect, it } from 'vitest'
import {
  convertedWavName,
  decodeUncompressedAudio,
  encodePcmWav,
  inspectOctatrackAudio,
  otSidecarName,
  prepareSampleForOctatrack,
  sanitizeFatName,
} from './octatrack-audio'

function makeSine(sampleRate: number, frames: number, channels = 1, freq = 440): Float32Array[] {
  return Array.from({ length: channels }, (_, ch) => {
    const data = new Float32Array(frames)
    for (let i = 0; i < frames; i++) {
      data[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / sampleRate + ch * 0.5)
    }
    return data
  })
}

function makeFloat32Wav(sampleRate: number, channels: Float32Array[]): Uint8Array {
  const numChannels = channels.length
  const frames = channels[0].length
  const dataSize = frames * numChannels * 4
  const out = new Uint8Array(44 + dataSize)
  const view = new DataView(out.buffer)
  out.set([0x52, 0x49, 0x46, 0x46], 0)
  view.setUint32(4, 36 + dataSize, true)
  out.set([0x57, 0x41, 0x56, 0x45], 8)
  out.set([0x66, 0x6d, 0x74, 0x20], 12)
  view.setUint32(16, 16, true)
  view.setUint16(20, 3, true) // IEEE float
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * 4, true)
  view.setUint16(32, numChannels * 4, true)
  view.setUint16(34, 32, true)
  out.set([0x64, 0x61, 0x74, 0x61], 36)
  view.setUint32(40, dataSize, true)
  let off = 44
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      view.setFloat32(off, channels[ch][i], true)
      off += 4
    }
  }
  return out
}

function encodeExtended80(value: number): Uint8Array {
  const out = new Uint8Array(10)
  if (value === 0) return out
  let sign = 0
  let v = value
  if (v < 0) { sign = 0x80; v = -v }
  const exp = Math.floor(Math.log2(v))
  const biased = exp + 16383
  out[0] = sign | ((biased >> 8) & 0x7f)
  out[1] = biased & 0xff
  const norm = v / 2 ** exp
  const hi = Math.floor(norm * 2 ** 31) >>> 0
  const lo = Math.floor((norm * 2 ** 31 - hi) * 2 ** 32) >>> 0
  const view = new DataView(out.buffer)
  view.setUint32(2, hi, false)
  view.setUint32(6, lo, false)
  return out
}

function makeAiff(sampleRate: number, frames: number, bitDepth: 16 | 24 = 16): Uint8Array {
  const bytesPerSample = bitDepth / 8
  const soundBytes = frames * bytesPerSample
  const ssndBody = 8 + soundBytes
  const total = 12 + 26 + 8 + ssndBody
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  out.set([0x46, 0x4f, 0x52, 0x4d], 0) // FORM
  view.setUint32(4, total - 8, false)
  out.set([0x41, 0x49, 0x46, 0x46], 8) // AIFF
  out.set([0x43, 0x4f, 0x4d, 0x4d], 12) // COMM
  view.setUint32(16, 18, false)
  view.setUint16(20, 1, false) // mono
  view.setUint32(22, frames, false)
  view.setUint16(26, bitDepth, false)
  out.set(encodeExtended80(sampleRate), 28)
  out.set([0x53, 0x53, 0x4e, 0x44], 38) // SSND
  view.setUint32(42, ssndBody, false)
  view.setUint32(46, 0, false)
  view.setUint32(50, 0, false)
  return out
}

describe('Octatrack audio compatibility and conversion', () => {
  it('accepts 44.1 kHz 16-bit and 24-bit PCM WAV and AIFF as compatible', () => {
    const wav16 = encodePcmWav(makeSine(44100, 441, 2), 44100, 16)
    const info16 = inspectOctatrackAudio('kick.wav', wav16)
    expect(info16.compatible).toBe(true)
    expect(info16.sampleRate).toBe(44100)
    expect(info16.bitDepth).toBe(16)
    expect(info16.channels).toBe(2)

    const wav24 = encodePcmWav(makeSine(44100, 441, 1), 44100, 24)
    const info24 = inspectOctatrackAudio('snare.wav', wav24)
    expect(info24.compatible).toBe(true)
    expect(info24.bitDepth).toBe(24)

    const aiff = makeAiff(44100, 100, 16)
    const aiffInfo = inspectOctatrackAudio('loop.aiff', aiff)
    expect(aiffInfo.compatible).toBe(true)
    expect(aiffInfo.container).toBe('aiff')
    expect(aiffInfo.sampleRate).toBe(44100)
  })

  it('flags 48 kHz WAV, 32-bit float WAV, 48 kHz AIFF, and MP3 as needing conversion', () => {
    const wav48 = encodePcmWav(makeSine(48000, 480, 2), 48000, 16)
    const info48 = inspectOctatrackAudio('lead.wav', wav48)
    expect(info48.compatible).toBe(false)
    expect(info48.reasons.join(' ')).toContain('48 kHz')

    const float44 = makeFloat32Wav(44100, makeSine(44100, 200, 1))
    const infoFloat = inspectOctatrackAudio('pad.wav', float44)
    expect(infoFloat.compatible).toBe(false)
    expect(infoFloat.reasons.join(' ')).toContain('32-bit float')

    const aiff48 = makeAiff(48000, 100, 16)
    expect(inspectOctatrackAudio('hat.aif', aiff48).compatible).toBe(false)

    const mp3 = inspectOctatrackAudio('break.mp3', new Uint8Array([0x49, 0x44, 0x33, 0x03]))
    expect(mp3.compatible).toBe(false)
    expect(mp3.reasons[0]).toContain('MP3')
  })

  it('passes compatible 44.1 kHz WAV through untouched without re-encoding', async () => {
    const original = encodePcmWav(makeSine(44100, 200, 1), 44100, 24)
    const result = await prepareSampleForOctatrack('kick.wav', original, { bitDepth: 16 })
    expect(result.converted).toBe(false)
    expect(result.bytes).toBe(original)
    expect(result.fileName).toBe('kick.wav')
  })

  it('resamples 48 kHz WAV to 44.1 kHz 16-bit and 24-bit WAV and preserves duration', async () => {
    const src48 = encodePcmWav(makeSine(48000, 4800, 2, 440), 48000, 24)
    const out16 = await prepareSampleForOctatrack('pad_48k.wav', src48, { bitDepth: 16 })
    expect(out16.converted).toBe(true)
    expect(out16.info.compatible).toBe(true)
    expect(out16.info.sampleRate).toBe(44100)
    expect(out16.info.bitDepth).toBe(16)
    expect(out16.info.channels).toBe(2)
    expect(out16.info.durationSec).toBeCloseTo(0.1, 2)

    const decoded = decodeUncompressedAudio(out16.bytes)!
    expect(decoded.sampleRate).toBe(44100)
    expect(decoded.channels[0].length).toBe(4410)
    // Verify non-silent audio survived resampling cleanly.
    const peak = decoded.channels[0].reduce((max, s) => Math.max(max, Math.abs(s)), 0)
    expect(peak).toBeGreaterThan(0.4)
    expect(peak).toBeLessThan(0.6)

    const out24 = await prepareSampleForOctatrack('pad_48k.wav', src48, { bitDepth: 24 })
    expect(out24.converted).toBe(true)
    expect(out24.info.bitDepth).toBe(24)
    expect(out24.info.compatible).toBe(true)
  })

  it('converts 32-bit float and multichannel (>2 ch) WAV into Octatrack-ready stereo PCM WAV', async () => {
    const quad = makeFloat32Wav(48000, makeSine(48000, 480, 4))
    const result = await prepareSampleForOctatrack('surround:stem.wav', quad, { bitDepth: 16 })
    expect(result.converted).toBe(true)
    expect(result.fileName).toBe('surround_stem.wav')
    expect(result.info.compatible).toBe(true)
    expect(result.info.channels).toBe(2)
    expect(result.info.sampleRate).toBe(44100)
    expect(result.info.bitDepth).toBe(16)
  })

  it('sanitizes FAT32 filenames and computes .ot sidecar names', () => {
    expect(sanitizeFatName('kick:01*?.wav')).toBe('kick_01__.wav')
    expect(convertedWavName('break 48k.aiff')).toBe('break 48k.wav')
    expect(otSidecarName('my.kick.wav')).toBe('my.kick.ot')
  })

  it('handles WAVs with 0-byte JUNK chunks and reports clear diagnostics for empty or non-audio files', async () => {
    const baseWav = encodePcmWav(makeSine(48000, 480, 1), 48000, 16)
    // Inject an 8-byte 0-length JUNK chunk right after RIFF/WAVE header (offset 12).
    const withJunk = new Uint8Array(baseWav.length + 8)
    withJunk.set(baseWav.subarray(0, 12), 0)
    withJunk.set([0x4a, 0x55, 0x4e, 0x4b, 0, 0, 0, 0], 12) // "JUNK" size=0
    withJunk.set(baseWav.subarray(12), 20)
    new DataView(withJunk.buffer).setUint32(4, withJunk.length - 8, true)

    const info = inspectOctatrackAudio('kick_junk.wav', withJunk)
    expect(info.container).toBe('wav')
    expect(info.sampleRate).toBe(48000)
    const converted = await prepareSampleForOctatrack('kick_junk.wav', withJunk, { bitDepth: 16 })
    expect(converted.info.compatible).toBe(true)
    expect(converted.info.sampleRate).toBe(44100)

    expect(inspectOctatrackAudio('empty.wav', new Uint8Array(0)).reasons[0]).toContain('Empty file')
    expect(inspectOctatrackAudio('meta.wav', new Uint8Array([0x00, 0x05, 0x16, 0x07, 0, 0])).reasons[0]).toContain('AppleDouble')
    expect(inspectOctatrackAudio('weird.wav', new Uint8Array([0x63, 0x61, 0x66, 0x66, 0, 1])).reasons[0]).toContain('Apple CAF')
  })
})
