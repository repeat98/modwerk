import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildPart, concat, parseAis } from './ais'
import { MIDISTOMP, ZOOM_BUILDS, applyPatches, buildBase, buildRelease, readUpdater, sha256, type ZoomPatch } from './zoom-base'
import { ZOOM_BASE, ZOOM_BASES, type ZoomBaseDevice } from './zoom-protocol'
import { storedZip, zipEntry } from './zip'

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer)
// A small AIS image: magic, a register set, one section, a function call, jump-and-close, padding and a trailer.
const IMAGE = concat([
  words(0x41504954, 0x58535907, 3, 0x01c14120, 1, 0, 0x58535901, 0x1000, 6), Uint8Array.of(1, 2, 3, 4, 5, 6, 0, 0),
  words(0x5853590d, (1 << 16) | 5, 0xabc, 0x58535906, 0x1000), new Uint8Array(32).fill(0xff), new TextEncoder().encode('ZOOM Corporation'),
])
const PRESET = Uint8Array.of(9, 8, 7, 6)
const stock = { 'Main.bin': IMAGE, 'Preset.bin': PRESET }
const guard = async (...bytes: number[]) => ({ expect_sha256: await sha256(Uint8Array.from(bytes)), expect_length: bytes.length })

describe('the Zoom base builder', () => {
  it('reads an AIS image and writes it back unchanged', () => {
    const img = parseAis(IMAGE)
    expect(img.sections).toEqual([{ addr: 0x1000, data: Uint8Array.of(1, 2, 3, 4, 5, 6) }])
    expect(buildPart(img, IMAGE)).toEqual(IMAGE)
    expect(() => parseAis(IMAGE.slice(0, 40))).toThrow(/cut off/)
  })
  it('applies writes behind hashed guards, new sections and logo bytes, copying repeated stock bytes from the user’s file', async () => {
    const patch: ZoomPatch = {
      name: 't',
      write: [{ model: 'b', addr: 0x1002, ...await guard(3, 4), data: 'aabb' }],
      section: [{ model: 'b', addr: 0x2000, data: [['hex', '01'], ['copy', 'Preset.bin', 0, 3]] }],
      bin133: [{ model: 'b', offset: 1, ...await guard(8), data: 'ee' }],
    }
    const { main, preset } = await applyPatches(stock, [patch], 'b')
    expect(main.length).toBe(IMAGE.length)
    expect(main.slice(-16)).toEqual(IMAGE.slice(-16))
    expect(parseAis(main).sections).toEqual([{ addr: 0x1000, data: Uint8Array.of(1, 2, 0xaa, 0xbb, 5, 6) }, { addr: 0x2000, data: Uint8Array.of(1, 9, 8, 7) }])
    expect(preset).toEqual(Uint8Array.of(9, 0xee, 7, 6))
  })
  it('refuses a patch whose guard, build or room doesn’t fit', async () => {
    await expect(applyPatches(stock, [{ name: 'g', write: [{ model: 'b', addr: 0x1002, ...await guard(0, 0), data: '00' }] }], 'b')).rejects.toThrow(/not the expected ones/)
    await expect(applyPatches(stock, [{ name: 'n', write: [{ model: 'other', addr: 0x1002, ...await guard(3), data: '00' }] }], 'b')).rejects.toThrow(/nothing applied/)
    await expect(applyPatches(stock, [{ name: 'm', builds: ['other'] }], 'b')).rejects.toThrow(/only written for other/)
    await expect(applyPatches(stock, [{ name: 'o', section: [{ model: 'b', addr: 0x1004, data: '00' }] }], 'b')).rejects.toThrow(/overlaps/)
    await expect(applyPatches(stock, [{ name: 'big', section: [{ model: 'b', addr: 0x3000, data: '00'.repeat(64) }] }], 'b')).rejects.toThrow(/trailer/)
  })
  it('carries no Zoom bytes: every guard is a hash, and every release names patches it has', () => {
    for (const { midistomp } of Object.values(ZOOM_BUILDS)) {
      expect(JSON.stringify(midistomp)).not.toMatch(/"expect"/)
      for (const write of midistomp.patches.flatMap(patch => patch.write ?? [])) for (const hash of [write.expect_sha256].flat()) expect(hash).toMatch(/^[0-9a-f]{64}$/)
      for (const name of Object.values(midistomp.releases).flat()) expect(midistomp.patches.map(patch => patch.name)).toContain(name)
    }
  })
  it('agrees with the pages on each pedal’s release and identity tag', () => {
    for (const device of Object.keys(ZOOM_BASES) as ZoomBaseDevice[]) {
      const { midistomp } = ZOOM_BUILDS[device], base = ZOOM_BASES[device]
      expect(Object.keys(midistomp.releases)).toEqual([base.name])
      expect(midistomp.releases[base.name]).toContain('identity-tag')
      const tag = midistomp.patches.find(patch => patch.name === 'identity-tag')!.write!.filter(write => write.model === midistomp.build)
      expect(tag.map(write => String.fromCharCode(...(write.data as string).match(/../g)!.map(byte => parseInt(byte, 16))))).toEqual([base.tag])
    }
    expect(ZOOM_BUILDS['zoom-ms-50g'].midistomp.build).toBe('ms50g-3.10')
    // The MS-50G's base is MIDI only, on its own OS: nothing of the MS-70CDR's screens, looper or DSP limit.
    expect(ZOOM_BUILDS['zoom-ms-50g'].midistomp.releases[ZOOM_BASES['zoom-ms-50g'].name]).toEqual(['version-2.0', 'midi-cc', 'midi-clock', 'midi-settings', 'tempo-hold', 'identity-tag'])
  })

  it('reads Zoom’s updater zip as downloaded (deflated), and refuses another zip or altered parts', async () => {
    const deflated = (name: string, data: Uint8Array) => {   // one deflated entry, central directory, end record
      const packed = deflateRawSync(data), n = new TextEncoder().encode(name), u16 = (v: number) => [v & 255, v >> 8], u32 = (v: number) => [...u16(v & 0xffff), ...u16(v >>> 16)]
      const common = [...u16(20), 0, 0, ...u16(8), 0, 0, 0, 0, 0, 0, 0, 0, ...u32(packed.length), ...u32(data.length), ...u16(n.length), 0, 0]
      const local = [0x50, 0x4b, 3, 4, ...common, ...n], central = [0x50, 0x4b, 1, 2, ...u16(20), ...common, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...n]
      return Uint8Array.from([...local, ...packed, ...central, 0x50, 0x4b, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, ...u32(central.length), ...u32(local.length + packed.length), 0, 0])
    }
    const data = Uint8Array.from({ length: 5000 }, (_, i) => i % 7)
    expect(await zipEntry(deflated('x/Main.bin', data), 'Main.bin')).toEqual(data)
    const stored = new Uint8Array(await storedZip([{ name: 'a/U.app/Contents/Resources/Main.bin', data: [1, 2] }, { name: 'a/U.app/Contents/Resources/Preset.bin', data: [3] }]).arrayBuffer())
    expect(await zipEntry(stored, 'Preset.bin')).toEqual(Uint8Array.of(3))
    await expect(readUpdater(stored)).rejects.toThrow(/Main\.bin isn’t from Zoom’s MS-70CDR 2\.10 updater/)
    await expect(readUpdater(deflated('MS-70CDR Plus/Main.bin', data))).rejects.toThrow(/This isn’t Zoom’s MS-70CDR 2\.10 updater for Mac/)
    await expect(readUpdater(Uint8Array.of(1, 2, 3))).rejects.toThrow(/isn’t a zip/)
    // The pages' copy of the release name and its identity tag agrees with MIDISTOMP's patches.
    expect(Object.keys(MIDISTOMP.releases)).toEqual([ZOOM_BASE.name])
    const tag = MIDISTOMP.patches.find(patch => patch.name === 'identity-tag')!.write![0].data as string
    expect(String.fromCharCode(...tag.match(/../g)!.map(byte => parseInt(byte, 16)))).toBe(ZOOM_BASE.tag)
    expect(MIDISTOMP.releases[ZOOM_BASE.name]).toContain('identity-tag')
  })

  it('refuses one pedal’s updater for another’s base', async () => {
    const stored = new Uint8Array(await storedZip([{ name: 'a/U.app/Contents/Resources/Main.bin', data: [1, 2] }, { name: 'a/U.app/Contents/Resources/Preset.bin', data: [3] }]).arrayBuffer())
    await expect(readUpdater(stored, 'zoom-ms-50g')).rejects.toThrow(/Main\.bin isn’t from Zoom’s MS-50G 3\.10 updater/)
    await expect(readUpdater(Uint8Array.of(0x50, 0x4b, 5, 6, ...new Array(18).fill(0)), 'zoom-ms-50g')).rejects.toThrow(/MS-50G_v3\.10_Mac_E\.zip/)
  })

  // With Zoom's download at hand (ZOOM_MS70CDR_ZIP='…/MS-70CDR_v2.10_Mac_E.zip'): the page reads its parts as they are.
  const zip = process.env.ZOOM_MS70CDR_ZIP
  it.runIf(zip)('reads the stock parts from Zoom’s own updater zip', async () => {
    const parts = await readUpdater(new Uint8Array(readFileSync(zip!)))
    expect(await sha256(parts['Main.bin'])).toBe(MIDISTOMP.stock.main.sha256)
  })

  // zoomms' own output for MIDISTOMP fccbe40 (zoomms build-mac <app> --build-id ms70cdr-2.10 --patch … --stamp version=V2.0.1
  // --stamp commit=fccbe40 --stamp date=2026-11-08 --stamp label=Modwerk). Firmware never
  // enters CI, so this runs only with Zoom's stock updater at hand: ZOOM_MS70CDR_APP='…/ZOOM MS-70CDR v2.10 Updater.app'.
  const app = process.env.ZOOM_MS70CDR_APP
  it.runIf(app)('builds byte for byte what zoomms builds from the stock MS-70CDR 2.10 updater', async () => {
    const read = (name: string) => new Uint8Array(readFileSync(join(app!, 'Contents/Resources', name)))
    const own = { 'Main.bin': read('Main.bin'), 'Preset.bin': read('Preset.bin') }
    expect(MIDISTOMP.revision).toMatch(/^fccbe40/)
    const hello = await buildBase(own, ['hello'])
    expect(await sha256(hello.main)).toBe('c32899bf2fded359adee94d968caaf17031401c67e2bafc2752f1d62d51e71df')
    expect(hello.preset).toBeUndefined()
    const release = await buildBase(own, MIDISTOMP.releases['MIDISTOMP V2.0.1'])
    expect(await sha256(release.main)).toBe('fffb805f42a047a94d1fa731994d2925e92776ea22f1c152cccf74f25a9edad0')
    expect(await sha256(release.preset!)).toBe('ca52f406a7324822a4c9113fec7b6083ff8c8b3c8bb0c956ce39b6ee0055eee4')
    await expect(buildBase({ ...own, 'Main.bin': hello.main }, ['hello'])).rejects.toThrow(/unmodified copy/)
  })

  // The MS-50G's base, byte for byte what the fork's own builder makes at the pinned revision (scripts/midistomp_builder.py
  // --report midistomp at 7ebf94c: the same Main.bin a pedal ran on 8 December 2026). Zoom's stock MS-50G 3.10 updater:
  // ZOOM_MS50G_APP='…/ZOOM MS-50G v3.10 Updater.app'.
  const zip50 = process.env.ZOOM_MS50G_ZIP
  it.runIf(zip50)('reads the stock parts from Zoom’s own MS-50G 3.10 updater zip', async () => {
    const parts = await readUpdater(new Uint8Array(readFileSync(zip50!)), 'zoom-ms-50g')
    expect(await sha256(parts['Main.bin'])).toBe(ZOOM_BUILDS['zoom-ms-50g'].midistomp.stock.main.sha256)
  })
  const app50 = process.env.ZOOM_MS50G_APP
  it.runIf(app50)('builds byte for byte what the MS-50G fork builds from the stock MS-50G 3.10 updater', async () => {
    const read = (name: string) => new Uint8Array(readFileSync(join(app50!, 'Contents/Resources', name)))
    const own = { 'Main.bin': read('Main.bin'), 'Preset.bin': read('Preset.bin') }
    expect(ZOOM_BUILDS['zoom-ms-50g'].midistomp.revision).toMatch(/^7ebf94c/)
    const release = await buildRelease(own, 'zoom-ms-50g')
    expect(await sha256(release.main)).toBe('c13f5bdec85c016bd0c3a6f6c5803b9540577d2024231532fc799c763857f458')
    expect(release.preset).toBeUndefined()
    await expect(buildRelease(own, 'zoom-ms-70cdr')).rejects.toThrow(/isn’t from Zoom’s MS-70CDR 2\.10 updater/)
  })
})
