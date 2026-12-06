import { describe, expect, it } from 'vitest'
import { FormatError, checkVersion, load, mainImage, packMain, parse, verify, write } from './firmware-formats.ts'
import { UnknownFirmware, OCTATRACK, DIGITAKT_MK1, type Device } from './devices.ts'
import { contentChecksum, encodeSyx } from './sysex.ts'
import { BadZipFile, members } from './zip.ts'
import { carriedDevice } from '../elekloader/carried-devices.ts'
import MKI from '../../../sdk/machines/analog-rytm-mki/elekloader/device.json' with { type: 'json' }

describe('OS file families', () => {
  it('refuses an unknown file, a broken zip and a version the field cannot show', async () => {
    await expect(load(Uint8Array.of(1, 2, 3))).rejects.toThrow(UnknownFirmware)
    await expect(load(Uint8Array.of(0x50, 0x4b, 3, 4, 0))).rejects.toThrow(FormatError)
    expect(() => members(new Uint8Array(30))).toThrow(BadZipFile)
    expect(() => checkVersion(DIGITAKT_MK1, 'ABC')).toThrow('exactly 4')
    expect(() => checkVersion(OCTATRACK, 'MODWERK')).not.toThrow()
  })
})

// A synthetic ELE2 file on the carried MKI profile, one protected range inside its image: no Elektron firmware.
describe('the ELE2 family', () => {
  const dev: Device = { ...carriedDevice(MKI.device), protected: [[0x40000500, 0x40000540, 'the test range']] }
  const image = Uint8Array.from({ length: 9000 }, (_, i) => (i * 13 + (i >> 5)) & 0xff)
  const framing = Uint8Array.from([0xf0, 0x00, 0x20, 0x3c, 0x07, 0x00, 0x7f, 0x00, 0x02, 0x01, 0x02, 0x03, 0, 0, 0, 0xf7])
  const encode = (container: Uint8Array) => {
    const stream = new Uint8Array(8 + container.length)
    new DataView(stream.buffer).setUint32(0, container.length); new DataView(stream.buffer).setUint32(4, contentChecksum(container)); stream.set(container, 8)
    return encodeSyx(stream, 0x07, framing, framing)
  }
  const stored = packMain(image, dev), length = 0x18 + stored.length, container = new Uint8Array(length + (-length & 3))
  container.set(Array.from('ELE20176        TEST', c => c.charCodeAt(0))); new DataView(container.buffer).setUint32(0x14, 0x40000400); container.set(stored, 0x18)
  const raw = encode(container), stock = parse(raw, dev)

  it('reads the main OS and rewrites the stock file byte for byte', () => {
    expect([stock.version, mainImage(stock, dev)]).toEqual(['TEST', image])
    expect(write(stock, stored, dev).syx).toEqual(raw)
    expect(() => stock.section(2)).toThrow('KeyError')
  })

  it('builds and verifies a changed main OS with an exact 4-character version', () => {
    const changed = image.slice(); changed.set([1, 2, 3, 4], 0x800)
    const facts = verify(write(stock, packMain(changed, dev), dev, 'MW07'), stock, changed, dev, 'MW07')
    expect([facts.ele2_version, (facts.main as Record<string, number>).image, facts.untouched]).toEqual(['MW07', changed.length, ['the ELE2 header but for the version field']])
    expect((facts.main as Record<string, number>).inplace_min_gap).toBeGreaterThan(0)
    expect(() => checkVersion(dev, 'MW1')).toThrow('exactly 4')
  })

  it('refuses a protected range, a header change and a file that is not ELE2, as format errors', () => {
    const changed = image.slice(); changed[0x120] ^= 1
    expect(() => verify(write(stock, packMain(changed, dev), dev), stock, changed, dev)).toThrow('the test range')
    const header = container.slice(); header[5] ^= 1
    expect(() => verify({ syx: encode(header) }, stock, image, dev)).toThrow(FormatError)
    expect(() => parse(encode(new Uint8Array(64)), dev)).toThrow(FormatError)
  })
})
