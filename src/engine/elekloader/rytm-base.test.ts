import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import CATALOG from '../../../vendor/elekloader/catalog/catalog.json'
import RYTM_BASE from '../../../sdk/machines/analog-rytm-mkii/base-binding.json'
import FX_IDS from '../../../sdk/machines/analog-rytm-mkii/fx-ids.json'
import VOICE_MODULES from '../../../sdk/machines/analog-rytm-mkii/voice-modules.json'
import { sha } from '../elektron/bytes.ts'
import type { Catalog } from '../elektron/builder-catalog.ts'
import { createService } from '../elektron/builder-service.ts'
import { exportText, packageRecipe } from '../../../scripts/package-elemod-recipe.mjs'
import { baseVariant, buildWithLock, builtLock, prepareBuild, type Builder } from './machine-build.ts'

// The site builds an Analog Rytm MKII set on Modwerk's own base (sdk/machines/analog-rytm-mkii/base-binding.json): the
// send-bus variant when the set holds a send effect, voices when it holds a digital voice machine and no send effect, the
// plain one otherwise.
const read = (file: string) => new Uint8Array(readFileSync(new URL('../../../vendor/elekloader/catalog/' + file, import.meta.url)))
type Variant = 'plain' | 'voices' | 'send-bus'
const VARIANTS = ['plain', 'voices', 'send-bus'] as const
const variantPin = (variant: Variant) => CATALOG.cores.find(core => core.sha256 === RYTM_BASE.variants[variant])!
const variantPackage = (variant: Variant) => JSON.parse(new TextDecoder().decode(read(variantPin(variant).file)))
const FX_EXPORTS = ['mw_fx_rate', 'mw_fx_onepole', 'mw_fx_tempo']

describe('the Rytm sets\' Modwerk base', () => {
  it('serves each variant base-binding.json names, pinned by its identity', () => {
    for (const variant of VARIANTS) {
      expect(variantPin(variant), variant).toMatchObject({ id: 'core', version: '0.7.2', device: 'analog-rytm-mk2', os: '1.74' })
      expect(sha(read(variantPin(variant).file)), variant).toBe(RYTM_BASE.variants[variant])
    }
    expect(RYTM_BASE.identity).toBe(RYTM_BASE.variants['send-bus'])
  })
  it('gives the FX list and its exports to the send-bus variant only, and its storage with them', () => {
    const plain = variantPackage('plain'), bus = variantPackage('send-bus')
    expect(Object.keys(bus.collections)).toContain('mw_fx')
    expect(bus.exports).toEqual(expect.arrayContaining(FX_EXPORTS))
    expect(Object.keys(plain.collections)).not.toContain('mw_fx')
    for (const name of FX_EXPORTS) expect(plain.exports).not.toContain(name)
    expect(plain.storage).toBeUndefined()
    // No send bus state on plain: its .bss is the core's, the lean engine's and the USB link's every-base part, whose
    // diagnostics log is 6,148 bytes (LINK.md), with the link's ring and reply beside it, and the runtime loader's
    // 108,848 (its 64 KiB pool and 32 KiB upload staging, LINK.md "Loading modules"); send-bus adds the bus.
    const bss = (pkg: typeof plain) => pkg.sections['.bss'].len ?? pkg.sections['.bss'].size
    expect(bss(plain)).toBeLessThan(2048 + 6148 + 1024 + 108848)
    expect(bss(plain)).toBeLessThan(bss(bus))
  })
  it('gives the voices variant send-bus\'s digital voices, and none of the send bus, its clock or the FX list; every variant keeps the lock words', () => {
    const voices = variantPackage('voices'), bus = variantPackage('send-bus')
    for (const name of ['mw_voices', 'ev_sound_applied']) {
      expect(Object.keys(voices.collections), name).toContain(name)
      expect(Object.keys(bus.collections), name).toContain(name)
    }
    // ev_sound_applied (and ev_params) are every variant's: a module that only reads a sound's settings needs no voices
    for (const name of ['ev_sound_applied', 'ev_params']) expect(Object.keys(variantPackage('plain').collections), name).toContain(name)
    expect(Object.keys(variantPackage('plain').collections)).not.toContain('mw_voices')
    expect(Object.keys(voices.collections)).not.toContain('mw_fx')
    for (const name of FX_EXPORTS) expect(voices.exports).not.toContain(name)
    expect((voices.exports as string[]).filter(name => name.startsWith('mw_send_') || name.startsWith('mw_clock_'))).toEqual([])
    // the voice type keeps send-bus's field, so a lockfile carries it between the two; the bus's fields stay behind
    expect(voices.storage).toEqual(bus.storage.filter((field: { sym: string }) => !field.sym.startsWith('mw_send_')))
    expect(voices.storage).toEqual([{ sym: 'mw_voice_type', scope: 'sound', bits: 3 }])
    // the send bus's sites stay on send-bus; the FX track's lock words (FX words 38-41, the kit's mod storage) and the kit
    // lock lists' guard are common, so every variant keeps a module's locks on those words; the voices' site is in both
    const sites = (pack: { sites: { addr: string }[] }) => pack.sites.map(site => site.addr)
    const lockWords = ['0x4000940c', '0x40009216', '0x40008f98', '0x40008036', '0x400080f4', '0x40007fd0', '0x40008092']
    for (const addr of [...lockWords, '0x4010ee66', '0x401c5324', '0x401c5358', '0x4011f654']) expect(sites(bus), addr).toContain(addr)
    expect(sites(voices)).toContain('0x4011f654')
    for (const addr of lockWords) expect(sites(voices), addr).toContain(addr)
    for (const addr of ['0x4010ee66', '0x401c5324', '0x401c5358']) expect(sites(voices), addr).not.toContain(addr)
    const run = (pack: { sections: Record<string, { len?: number; size?: number }> }) => pack.sections['.run'].len ?? pack.sections['.run'].size ?? 0
    expect(run(voices)).toBeLessThan(run(bus) - 12_000)
  })
  it('gives every variant the machine list sections: the table and the three sites of stock\'s sort', () => {
    for (const variant of VARIANTS) {
      const pack = variantPackage(variant)
      expect(Object.keys(pack.collections), variant).toContain('mw_machine_sections')
      const sites = (pack.sites as { addr: string }[]).map(site => site.addr)
      for (const addr of ['0x400df664', '0x400bdc5e', '0x400bde1c']) expect(sites, variant + ' ' + addr).toContain(addr)
    }
  })
  it('takes the send-bus variant for every module that contributes to the FX list', () => {
    const root = new URL('../../../sdk/analog-rytm-mkii/modules/', import.meta.url)
    // _submissions/ takes no modules since #1170, and Git drops it once the last one moves out.
    const folders = readdirSync(root).filter(name => !name.startsWith('_')).map(name => new URL(name + '/', root))
    const effects = folders.filter(folder => existsSync(new URL('build.json', folder)) &&
      JSON.parse(readFileSync(new URL('build.json', folder), 'utf8')).contribute.some((entry: { to: string }) => entry.to === 'mw_fx'))
      .map(folder => folder.pathname.split('/').at(-2)!)
    expect(effects.sort()).toEqual(Object.values(FX_IDS.ids).sort())
    for (const id of effects) expect(baseVariant('analog-rytm-mkii', ['loop-sync', id]), id).toBe('send-bus')
    expect(baseVariant('analog-rytm-mkii', ['loop-sync', 'filter-hz'])).toBe('plain')
  })
  it('takes the voices variant for every digital voice machine, and send-bus beside a send effect', () => {
    expect(VOICE_MODULES.ids.length).toBeGreaterThan(0)
    for (const id of VOICE_MODULES.ids) {
      expect(baseVariant('analog-rytm-mkii', ['loop-sync', id]), id).toBe('voices')
      expect(baseVariant('analog-rytm-mkii', [id, 'chorus']), id).toBe('send-bus')
    }
  })
})

// A whole build through the site's own builder path (prepareBuild, buildWithLock) and the kit's worker logic, with the
// owner's stock OS, which never enters Git: MODWERK_RYTM_STOCK names Analog-Rytm_MKII_OS1.74.syx, MODWERK_RYTM_FX the
// output folder of scripts/build-elemod-packages.mjs --drafts for the send effects whose packages have not joined the
// library yet (each one in the catalogue is built from its pinned package). Run locally; CI has no stock file.
const STOCK = process.env.MODWERK_RYTM_STOCK, FX = process.env.MODWERK_RYTM_FX
describe.runIf(STOCK && FX)('a Rytm set built on the Modwerk base with the owner\'s OS', () => {
  const BASE = 'https://modwerk.test/elekloader/'
  const unpinned = ['chorus', 'flanger', 'phaser', 'wavefolder'].filter(id => existsSync(FX + '/analog-rytm-mkii/' + id + '/1.74.json') && !(CATALOG as Catalog).mods.some(mod => mod.id === id))
  const exported = new Map(unpinned.map(id => {
    const plan = JSON.parse(readFileSync(FX + '/analog-rytm-mkii/' + id + '/1.74.json', 'utf8'))
    return [`${id}-${plan.version}-os1.74.elemod`, { id, version: plan.version as string, data: new TextEncoder().encode(exportText(packageRecipe(plan))) }]
  }))
  const catalog: Catalog = { ...(CATALOG as Catalog), mods: [...(CATALOG as Catalog).mods, ...[...exported].map(([file, mod]) => ({
    file, sha256: sha(mod.data), id: mod.id, version: mod.version, device: 'analog-rytm-mk2', os: '1.74', license: 'GPL-3.0-or-later',
    source: { repo: 'repeat98/modwerk', commit: '0'.repeat(40), path: 'sdk/imports/packages/' + mod.id + '/' + file },
    title: mod.id.toUpperCase(), requires: ['core'], conflicts: [], needs_core: '0.7',
  }))] }
  const effects = ['chorus', 'flanger', 'phaser', 'wavefolder'].filter(id => catalog.mods.some(mod => mod.id === id))
  const builder = () => {
    const handle = createService(async url => {
      const file = url.slice(BASE.length)
      return file === 'catalog.json' ? new TextEncoder().encode(JSON.stringify(catalog)) : exported.get(file)?.data ?? read(file)
    })
    const call = <T,>(name: string, args: Record<string, unknown> = {}, data?: ArrayBuffer) => handle({ call: name, args, data }) as Promise<T>
    return {
      call, load: () => call('init', { base: BASE }), setStock: async (file: File) => call('set_stock', { name: file.name }, await file.arrayBuffer()),
      addCatalogMod: (file: string) => call('add_catalog_mod', { file }), mods: () => call('mods'),
      tick: (enabled: readonly string[], path: string) => call('tick', { enabled, path }), check: (enabled: readonly string[]) => call('check', { enabled }),
    } as unknown as Builder
  }
  const stock = () => new File([readFileSync(STOCK!)], 'Analog-Rytm_MKII_OS1.74.syx')
  const build = async (moduleIds: string[], store: Parameters<typeof buildWithLock>[4] = null) => {
    const client = builder()
    const prepared = await prepareBuild(client, { machine: 'analog-rytm-mkii', release: '1.74', stock: stock(), moduleIds }, catalog)
    if (!prepared.ok) throw new Error(prepared.error)
    const result = await buildWithLock(client, prepared.enabled, 'MW01', 'test', store)
    if (!result.ok) throw new Error(result.error)
    return { enabled: prepared.enabled, result, lock: builtLock(result) }
  }

  it('builds CHORUS (and FLANGER, PHASER and WAVEFOLDER) with Loop Sync on send-bus, keeping the plain set\'s storage in place', async () => {
    expect(effects).toContain('chorus')
    const plain = await build(['loop-sync', 'filter-hz'])
    expect(plain.enabled.some(path => path.endsWith(variantPin('plain').file))).toBe(true)
    expect(plain.result.files.some(file => file.name.endsWith('.syx'))).toBe(true)
    for (const sets of [['chorus'], ['loop-sync', ...effects]]) {
      const bus = await build(sets, plain.lock)
      expect(bus.enabled.some(path => path.endsWith(variantPin('send-bus').file)), sets.join()).toBe(true)
      expect(bus.result.files.some(file => file.name.endsWith('.syx')), sets.join()).toBe(true)
      // the layout lineage: every field of the plain set keeps its place, and the bus's fields come on top
      for (const field of plain.lock?.fields ?? []) if (sets.includes(field.mod)) expect(bus.lock!.fields, field.sym).toContainEqual(field)
      if (sets.includes('loop-sync')) expect(bus.lock!.ancestors.concat(bus.lock!.id)).toContain(plain.lock!.id)
    }
  }, 120_000)

  it('builds Analog BD alone on voices, and carries its lockfile to send-bus with CHORUS and back', async () => {
    const voices = await build(['analog-bd'])
    expect(voices.enabled.some(path => path.endsWith(variantPin('voices').file))).toBe(true)
    const bus = await build(['analog-bd', 'chorus'], voices.lock)
    expect(bus.enabled.some(path => path.endsWith(variantPin('send-bus').file))).toBe(true)
    for (const field of voices.lock!.fields) expect(bus.lock!.fields, field.sym).toContainEqual(field)
    // back on voices the bus's fields leave the build but keep their bits, so the next send-bus build is the same layout
    const back = await build(['analog-bd'], bus.lock)
    for (const field of voices.lock!.fields) expect(back.lock!.fields, field.sym).toContainEqual(field)
    for (const field of bus.lock!.fields.filter(field => field.sym.startsWith('mw_send_'))) expect(back.lock!.freed, field.sym).toContainEqual(field)
    expect((await build(['analog-bd', 'chorus'], back.lock)).lock!.id).toBe(bus.lock!.id)
  }, 180_000)
})

// The mod area a set gets, through the same builder path and the owner's stock OS (MODWERK_RYTM_STOCK): base 0.7.1 on
// links every set in the 3.7 MiB at 0x47b50000 (the Rytm's coreDdr, src/engine/elektron/devices.ts). The buffers are
// packages made here: a return and a .bss of the size named, no stock bytes. Run locally; CI has no stock file.
describe.runIf(STOCK)('a Rytm set\'s mod area on the Modwerk base with the owner\'s OS', () => {
  const BASE = 'https://modwerk.test/elekloader/'
  const target = variantPackage('plain').target
  const buffer = (id: string, bytes: number) => new TextEncoder().encode(JSON.stringify({
    elemod: 2, id, version: '1.0', title: id, description: 'a test buffer', category: 'system', author: 'test', license: 'GPL-3.0-or-later', target,
    sections: { '.run': { align: 4, parts: [['hex', '4e75']] }, '.bss': { align: 4, size: bytes } }, symbols: {}, exports: [], imports: [], weak: [], relocs: [], sites: [],
    collections: {}, contribute: [], copied: [], resources: { regions: [], names: [], core: '0.7' }, requires: ['core'], conflicts: [], signature: null,
  }))
  const buffers = new Map([['buffer-200k', 200 * 1024], ['buffer-1m', 1048576], ['buffer-4m', 4 * 1048576]].map(([id, bytes]) => [id + '-1.0-os1.74.elemod', { id: id as string, data: buffer(id as string, bytes as number) }]))
  const catalog: Catalog = { ...(CATALOG as Catalog), mods: [...(CATALOG as Catalog).mods, ...[...buffers].map(([file, mod]) => ({
    file, sha256: sha(mod.data), id: mod.id, version: '1.0', device: 'analog-rytm-mk2', os: '1.74', license: 'GPL-3.0-or-later',
    source: { repo: 'repeat98/modwerk', commit: '0'.repeat(40), path: 'sdk/imports/packages/' + mod.id + '/' + file },
    title: mod.id.toUpperCase(), requires: ['core'], conflicts: [], needs_core: '0.7',
  }))] }
  const builder = () => {
    const handle = createService(async url => {
      const file = url.slice(BASE.length)
      return file === 'catalog.json' ? new TextEncoder().encode(JSON.stringify(catalog)) : buffers.get(file)?.data ?? read(file)
    })
    const call = <T,>(name: string, args: Record<string, unknown> = {}, data?: ArrayBuffer) => handle({ call: name, args, data }) as Promise<T>
    return {
      call, load: () => call('init', { base: BASE }), setStock: async (file: File) => call('set_stock', { name: file.name }, await file.arrayBuffer()),
      addCatalogMod: (file: string) => call('add_catalog_mod', { file }), mods: () => call('mods'),
      tick: (enabled: readonly string[], path: string) => call('tick', { enabled, path }), check: (enabled: readonly string[]) => call('check', { enabled }),
    } as unknown as Builder
  }
  const stock = () => new File([readFileSync(STOCK!)], 'Analog-Rytm_MKII_OS1.74.syx')
  const AREA = [0x47b50000, 0x47f00000]
  /** The set built on `variant`: where the linker put it (the build log's RAM line) and the .syx. */
  const build = async (variant: Variant, moduleIds: string[]) => {
    const client = builder()
    const prepared = await prepareBuild(client, { machine: 'analog-rytm-mkii', release: '1.74', stock: stock(), moduleIds }, catalog)
    if (!prepared.ok) return { error: [prepared.error, ...(prepared.check?.problems ?? [])].join('\n') }
    expect(prepared.enabled.some(path => path.endsWith(variantPin(variant).file)), variant).toBe(true)
    const result = await buildWithLock(client, prepared.enabled, 'MW01', 'test', null)
    if (!result.ok) return { error: result.error }
    const line = result.log.map(entry => entry[1]).find(text => text.startsWith('linked '))!
    const [, start, end, spare] = line.match(/RAM 0x([0-9a-f]+)-0x([0-9a-f]+) \((\d+) bytes spare\)/)!
    return { start: parseInt(start, 16), end: parseInt(end, 16), spare: Number(spare), syx: result.files.find(file => file.name.endsWith('.syx')) }
  }

  // The base alone passes 128 KiB since every base carries the runtime loader (its pool and staging are 96 KB of .bss),
  // so a small set is one that ends below the old 704 KiB area's end.
  it('links a small set at the area\'s start', async () => {
    const small = await build('plain', ['filter-hz', 'loop-sync'])
    expect(small.start).toBe(AREA[0])
    expect(small.end).toBeLessThan(0x47c00000)
    expect(small.spare).toBe(AREA[1] - small.end!)
    expect(small.syx).toBeDefined()
  }, 120_000)
  it('builds a set over 128 KiB on send-bus, with a send effect', async () => {
    const bus = await build('send-bus', ['chorus', 'loop-sync', 'buffer-200k'])
    expect(bus.start).toBe(AREA[0])
    expect(bus.end! - bus.start!).toBeGreaterThan(131072)
    expect(bus.spare).toBe(AREA[1] - bus.end!)
    expect(bus.syx).toBeDefined()
  }, 120_000)
  it('builds a set over 128 KiB without the send bus, past 0x47c00000', async () => {
    const voices = await build('voices', ['analog-bd', 'buffer-1m'])
    expect(voices.start).toBe(AREA[0])
    expect(voices.end).toBeGreaterThan(0x47c00000)
    expect(voices.spare).toBe(AREA[1] - voices.end!)
    expect(voices.syx).toBeDefined()
    const plain = await build('plain', ['filter-hz', 'buffer-1m'])
    expect(plain.end).toBeGreaterThan(0x47c00000)
    expect(plain.syx).toBeDefined()
  }, 180_000)
  it('refuses a set past the area\'s end', async () => {
    for (const [variant, ids] of [['plain', ['buffer-4m']], ['send-bus', ['chorus', 'buffer-4m']]] as const) {
      const refused = await build(variant, [...ids])
      expect(refused.error, variant).toMatch(/the mods need RAM to 0x[0-9a-f]+, past 0x47f00000 \(\d+ bytes over\)/)
    }
  }, 120_000)
})
