import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DT2_PIN } from '../elektron/dt2-base-catalog'
import { describe, expect, it } from 'vitest'
import { packSection } from '../aplib'
import { ELE3_DEVICES } from '../elektron/ele3'
import { LINK_DEVICES, type ParsedMod } from '../elektron/elemod'
import { contentChecksum, encodeSyx, splitMessages } from '../elektron/sysex'
import { PreflightError, appendLimit, parseBuildMods, preflightBuild, rawCardWrite } from './digi-preflight'
import { BUILDER_CATALOG } from './machine-build'

// A synthetic Digitakt II container: invented sections, a main OS of NOPs and a 32-byte tail where a sealed file keeps
// its trailer. No Elektron firmware is involved.
const LOAD = 0x40000400, DT2 = LINK_DEVICES.find(device => device.machine === 'digitakt-ii')!
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const filler = (length: number, seed: number) => Uint8Array.from({ length }, (_, i) => (i * seed + (i >> 5)) & 0xff)
// NOPs where the tests patch, filler after: packing anything appended to 4 KB of one repeated word takes the compressor
// seconds, which timed the tests out on CI.
const stockMain = Uint8Array.from({ length: 4096 }, (_, i) => i < 0x400 ? (i % 2 ? 0x71 : 0x4e) : (i * 5 + (i >> 5)) & 0xff)
const framing = (count: number) => Uint8Array.from([0xf0, 0x00, 0x20, 0x3c, 0x14, 0x00, 0x7d, 0x00, 0x10, 0x01, 0x02, 0x03, (count >> 14) & 0x7f, (count >> 7) & 0x7f, count & 0x7f, 0xf7])

function syx(main: Uint8Array, { section4 = filler(300, 7), section7, version = 'TEST' }: {
  section4?: Uint8Array; section7?: Uint8Array; version?: string
} = {}) {
  const sections = [{ id: 2, data: filler(64, 3) }, { id: 3, data: packSection(main) }, { id: 4, data: section4 }]
  if (section7) sections.push({ id: 7, data: section7 })
  const dataStart = 0x20 + sections.length * 16 + 16
  const head = new Uint8Array(dataStart), view = new DataView(head.buffer)
  head.set([0x45, 0x4c, 0x45, 0x33]); head.set(Array.from(version, c => c.charCodeAt(0)), 0x14)
  view.setUint32(0x1c, sections.length)
  const parts: number[] = []
  let at = dataStart
  sections.forEach((section, index) => {
    view.setUint32(0x20 + index * 16, section.id); view.setUint32(0x24 + index * 16, at); view.setUint32(0x28 + index * 16, section.data.length); view.setUint32(0x2c + index * 16, 0x40000000 + index)
    const padded = new Uint8Array(section.data.length + (-section.data.length & 15)); padded.set(section.data)
    parts.push(...padded); at += padded.length
  })
  const container = new Uint8Array(at); container.set(head); container.set(parts, dataStart)
  const stream = new Uint8Array(8 + container.length + 32)
  new DataView(stream.buffer).setUint32(0, container.length); new DataView(stream.buffer).setUint32(4, contentChecksum(container))
  stream.set(container, 8); stream.set(filler(32, 11), 8 + container.length)
  return encodeSyx(stream, 0x14, framing(0), framing(0))
}

const site = (addr: number, length: number) => ({ addr, length, kind: 'code' as const, stockSha256: sha(stockMain.subarray(addr - LOAD, addr - LOAD + length)), bytes: new Uint8Array(length), relocs: [] })
function mod(extra: Partial<ParsedMod> = {}): ParsedMod {
  return {
    format: 2, id: 'core', version: '1.1', device: DT2, release: DT2.releases[0], sites: [site(0x40000500, 6)], regions: [], names: [], requires: [], conflicts: [],
    blob: null, shownVersion: null, sections: { '.boot': { align: 2, size: 32 } }, symbols: new Map(), exports: [], imports: [], weak: new Set(), relocs: [],
    collections: new Map(), contribute: [], copied: [], storage: [], sharc: null, ...extra,
  }
}
/** The stock main OS with `bytes` written at `addr` and `tail` bytes appended. */
function main(edits: [number, number[]][], tail = 0) {
  const out = new Uint8Array(stockMain.length + tail); out.set(stockMain)
  for (const [addr, bytes] of edits) out.set(bytes, addr - LOAD)
  return out
}
const JMP = [0x4e, 0xf9, 0x40, 0x00, 0x14, 0x00]
const problems = async (run: Promise<unknown>) => { try { await run } catch (error) { if (error instanceof PreflightError) return error.problems; throw error } return [] }

describe('Digitakt II build preflight', () => {
  const stock = syx(stockMain)

  it('passes a build that changes only a declared site and appends the mods, and reports what it checked', async () => {
    const built = syx(main([[0x40000500, JMP]], 96), { version: 'MW01' })
    const facts = await preflightBuild('digitakt-ii', stock, built, [mod()])
    expect(facts).toMatchObject({ stockSha256: sha(stock), buildSha256: sha(built), mainStockSha256: sha(stockMain), unchangedSections: [2, 4], appended: 96 })
    expect(facts.changed).toEqual([{ from: 0x40000501, to: 0x40000506, owner: 'core 1.1' }])
    expect(facts.flashHeadroom).toBe(ELE3_DEVICES['digitakt-ii'].flashLimit - facts.flashEnd)
    expect(facts.appendLimit).toBe(32 + 15 + 0x40000)
  })

  it('checks the same Kit limit from actual package descriptors, including the published Euclidean Scale', async () => {
    const pin = BUILDER_CATALOG.mods.find(mod => mod.device === 'digitakt-mk2' && mod.id === 'euclidean-scale')!
    const packageBytes = readFileSync(new URL('../../../vendor/elekloader/catalog/' + pin.file, import.meta.url))
    const [euclidean] = parseBuildMods([{ name: pin.file, bytes: packageBytes }])
    // This synthetic stock fixture cannot satisfy Euclidean Scale's actual stock guards.
    const known = { ...euclidean, sites: [], copied: [] }
    const companion = (id: string, size: number | null) => {
      const bytes = new Uint8Array(16)
      new DataView(bytes.buffer).setUint32(4, size ?? 0)
      return mod({
        id, sites: [], sections: { '.run': { align: 2, length: 16, parts: [{ kind: 'hex', bytes }] } },
        contribute: [{ to: 'core_kitdata', order: 0, index: 0, data: new Uint8Array(4), claims: [],
          relocs: [{ offset: 0, type: 'abs32', addend: 0, target: size === null ? 'sym:unresolved' : 'sec:.run' }] }],
      })
    }
    const unknown = companion('unknown', null)
    await expect(preflightBuild('digitakt-ii', stock, stock, [mod(), known])).resolves.toBeDefined()
    await expect(preflightBuild('digitakt-ii', stock, stock, [mod(), known, unknown])).resolves.toBeDefined()
    await expect(preflightBuild('digitakt-ii', stock, stock, [mod(), known, companion('77-bytes', 77), companion('shared', 2), companion('shared', 2)]))
      .resolves.toBeDefined()
    expect(await problems(preflightBuild('digitakt-ii', stock, stock, [mod(), known, companion('80-bytes', 80), unknown])))
      .toEqual(['Kit data exceeds the limit (144 / 143 bytes). Remove a module to build.'])
  })

  it('refuses a build that changes another section, or main OS bytes outside every site', async () => {
    expect(await problems(preflightBuild('digitakt-ii', stock, syx(main([[0x40000500, JMP]]), { section4: filler(300, 9) }), [mod()]))).toEqual(['section 4 is not byte for byte stock'])
    expect(await problems(preflightBuild('digitakt-ii', stock, syx(main([[0x40000500, JMP], [0x40000700, [0]]])), [mod()])))
      .toEqual(['stock bytes 0x40000700-0x40000701 change outside every declared site'])
  })

  it('refuses a site whose guard does not match the stock bytes', async () => {
    const wrong = mod({ sites: [{ ...site(0x40000500, 6), stockSha256: '0'.repeat(64) }] })
    expect(await problems(preflightBuild('digitakt-ii', stock, syx(main([[0x40000500, JMP]])), [wrong]))).toEqual(['core 1.1 site 0x40000500: the stock bytes are not the ones it expects'])
  })

  it('requires a requested SHARC render plan even if the stored section was left unchanged', async () => {
    const image = syx(stockMain, { section7: packSection(filler(128, 3)) })
    const plan = { renderInstruction: new Uint8Array(6), allocations: [{ address: 0x2001ab80, bytes: new Uint8Array(4) }] }
    const device = ELE3_DEVICES['digitakt-ii']
    await expect(preflightBuild('digitakt-ii', image, image, [mod()], device))
      .resolves.toMatchObject({ unchangedSections: [2, 4, 7] })
    expect(await problems(preflightBuild('digitakt-ii', image, image, [mod()], device, plan)))
      .toEqual(['Unsupported Digitakt II SHARC image'])
  })

  it('refuses a changed SHARC section when no render plan was requested', async () => {
    const original = syx(stockMain, { section7: packSection(filler(128, 3)) })
    const altered = syx(stockMain, { section7: packSection(filler(128, 7)) })
    expect(await problems(preflightBuild('digitakt-ii', original, altered, [mod()])))
      .toEqual(['section 7 is not byte for byte stock'])
  })

  it('refuses more appended bytes than the mods can account for, and a container past the flash limit', async () => {
    const small = mod({ device: { ...DT2, ddr: [0x47f00000, 0x47f00010] } })
    expect(await problems(preflightBuild('digitakt-ii', stock, syx(main([[0x40000500, JMP]], 96)), [small]))).toEqual(['the appended tail is 96 bytes, over the 63 allowed'])
    const tight = { ...ELE3_DEVICES['digitakt-ii'], flashLimit: ELE3_DEVICES['digitakt-ii'].flashAt + 0x40 }
    expect((await problems(preflightBuild('digitakt-ii', stock, syx(main([[0x40000500, JMP]])), [mod()], tight)))[0]).toMatch(/^the container ends at 0x[0-9a-f]{8} in flash, past 0x00080040$/)
  })

  it('refuses mods for another machine, and a build with no mod files', async () => {
    const rytm = mod({ device: LINK_DEVICES.find(device => device.machine === 'analog-rytm-mkii')! })
    expect(await problems(preflightBuild('digitakt-ii', stock, syx(main([[0x40000500, JMP]])), [rytm]))).toContain('core 1.1 is not for this machine')
    expect(await problems(preflightBuild('digitakt-ii', stock, stock, []))).toEqual(['no mod files to check the build against'])
  })

  it('refuses a mod that reaches the raw card write by the core\'s name or by its address, and passes the core that only defines it', async () => {
    const built = syx(main([[0x40000500, JMP]], 96)), WRITE = 0x4012e39c, call = [0x4e, 0xb9, 0, 0, 0, 0, 0x4e, 0x75]
    const run = (bytes: number[]) => ({ '.run': { align: 2, parts: [{ kind: 'hex' as const, bytes: Uint8Array.from(bytes) }], length: bytes.length } })
    const reloc = (target: string, addend = 0) => [{ section: '.run' as const, offset: 2, type: 'abs32' as const, target, addend }]
    const saver = (extra: Partial<ParsedMod>) => mod({ id: 'saver', version: '0.1', sites: [], sections: run(call), ...extra })
    const abs = (values: Record<string, number>): ParsedMod['symbols'] => new Map(Object.entries(values).map(([name, value]) => [name, ['abs', value]]))
    const core = mod({ symbols: abs({ fw_card_write: WRITE, fw_card_read: 0x4012e1b6 }), exports: ['fw_card_write', 'fw_card_read'] })
    const refusal = (how: string) => ['saver 0.1 ' + how + ', the raw block write to the +Drive, which no mod may use: keep a mod\'s data in the project and its kits (core_projdata, core_kitdata)']
    const refused = (extra: Partial<ParsedMod>) => problems(preflightBuild('digitakt-ii', stock, built, [core, saver(extra)]))
    expect(await refused({ imports: ['fw_card_write'], relocs: reloc('sym:fw_card_write') })).toEqual(refusal('refers to fw_card_write'))
    expect(await refused({ symbols: abs({ SAVE: WRITE }), relocs: reloc('sym:SAVE') })).toEqual(refusal('names 0x4012e39c'))
    expect(await refused({ relocs: reloc('abs', WRITE) })).toEqual(refusal('names 0x4012e39c'))
    expect(await refused({ sections: run([0x4e, 0xb9, 0x40, 0x12, 0xe3, 0x9c, 0x4e, 0x75]) })).toEqual(refusal('names 0x4012e39c'))
    expect(await refused({ sites: [{ ...site(0x40000600, 6), bytes: Uint8Array.from([0x4e, 0xf9, 0x40, 0x12, 0xe3, 0x9c]) }] })).toEqual(refusal('names 0x4012e39c'))
    expect(await refused({ imports: ['fw_card_read'], relocs: reloc('sym:fw_card_read') })).toEqual([])
    expect(rawCardWrite(saver({ device: LINK_DEVICES.find(device => device.machine === 'digitakt')!, sections: run([0x40, 0x12, 0xe3, 0x9c]) }))).toBeNull()
  })

  it('finds no Digitakt II package in the builder catalogue that reaches the raw card write', () => {
    const pins = [...BUILDER_CATALOG.cores, ...BUILDER_CATALOG.mods].filter(pin => pin.device === DT2.key)
    expect(pins.some(pin => pin.sha256 === DT2_PIN.sha256)).toBe(true)
    const mods = parseBuildMods(pins.map(pin => {
      // The independent installer publishes the controller from the reviewed
      // SDK import. Continue inspecting every older catalogue file as well.
      const path = pin.sha256 === DT2_PIN.sha256 && 'path' in DT2_PIN.source
        ? DT2_PIN.source.path : 'vendor/elekloader/catalog/' + pin.file
      const bytes = readFileSync(new URL('../../../' + path, import.meta.url))
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(pin.sha256)
      return { name: pin.file, bytes }
    }))
    expect(mods).toHaveLength(pins.length)
    expect(mods.length).toBeGreaterThan(1)
    expect(mods.filter(rawCardWrite).map(found => found.id + ' ' + found.version)).toEqual([])
  })

  it('counts the mod-storage lockfile at the end of the build as appended by the mods', () => {
    const lock = new TextEncoder().encode('ELKSTORE' + '\0\0\0\x04{}  ')
    const built = new Uint8Array(stockMain.length + 40 + lock.length); built.set(stockMain); built.set(lock, stockMain.length + 40)
    expect(appendLimit([mod()], built, stockMain.length)).toBe(32 + 15 + 0x40000 + lock.length)
  })

  it('reads the sites of a real catalogue core', () => {
    const file = 'core-1.0.elemod'
    const [core] = parseBuildMods([{ name: file, bytes: readFileSync(new URL('../../../vendor/elekloader/catalog/' + file, import.meta.url)) }])
    expect(core.device.machine).toBe('digitakt-ii')
    expect(core.sites.length).toBeGreaterThan(0)
    expect(core.sites.every(s => /^[0-9a-f]{64}$/.test(s.stockSha256))).toBe(true)
  })
})

describe('Digitone II Kit preflight', () => {
  const device = LINK_DEVICES.find(item => item.machine === 'digitone-ii')!
  const stock = syx(stockMain)
  for (const message of splitMessages(stock)) message[4] = device.sysexId
  const block = (id: string, size: number | null) => {
    const bytes = new Uint8Array(16)
    new DataView(bytes.buffer).setUint32(4, size ?? 0)
    return mod({ id, device, release: device.releases[0], sites: [],
      sections: { '.run': { align: 2, length: 16, parts: [{ kind: 'hex', bytes }] } },
      contribute: [{ to: 'core_kitdata', order: 0, index: 0, data: new Uint8Array(4), claims: [],
        relocs: [{ offset: 0, type: 'abs32', addend: 0, target: size === null ? 'sym:external' : 'sec:.run' }] }],
    })
  }
  it('counts shared blocks once and allows exactly 334 bytes', async () => {
    const shared = block('shared', 14)
    await expect(preflightBuild('digitone-ii', stock, stock, [block('voices', 320), shared, shared, block('unknown', null)]))
      .resolves.toBeDefined()
  })
  it('refuses 335 known bytes even with another unknown size', async () => {
    expect(await problems(preflightBuild('digitone-ii', stock, stock, [block('voices', 320), block('other', 15), block('unknown', null)])))
      .toEqual(['Kit data exceeds the limit (335 / 334 bytes). Remove a module to build.'])
  })
})
