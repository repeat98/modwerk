import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { DT2_FX_MEMORY, readDt2InsertPart } from '../src/engine/elekloader/dt2-effects.ts'
import { checkFxBufferLayout } from '../src/engine/elekloader/fx-buffers.ts'
import { buildEffects, fxContributions, readEffects, writeRecords } from './dt2-effects.mjs'
import { selacheBin } from './selache.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = 'sdk/machines/digitakt-ii/elekloader'
const made = []
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }) })

/** A copy of what the generator reads and writes: base.json, the records and sdk/effects. */
function copy() {
  const base = mkdtempSync(join(tmpdir(), 'dt2-effects-test-'))
  made.push(base)
  mkdirSync(join(base, BASE, 'base'), { recursive: true })
  for (const file of ['base.json', 'base/fx-fixture.c']) cpSync(join(root, BASE, file), join(base, BASE, file))
  cpSync(join(root, 'sdk/effects'), join(base, 'sdk/effects'), { recursive: true })
  return base
}
const edit = (base, folder, change) => {
  const path = join(base, 'sdk/effects', folder, 'effect.json')
  const doc = JSON.parse(readFileSync(path, 'utf8'))
  change(doc)
  writeFileSync(path, JSON.stringify(doc, null, 2) + '\n')
}

describe('the Digitakt II effects list from sdk/effects', () => {
  it('matches the committed core_fx records and base.json contributions', () => {
    expect(writeRecords(root, true)).toEqual([])
    const effects = readEffects(root)
    expect(effects.map(e => e.doc.order)).toEqual([...effects.map(e => e.doc.order)].sort((a, b) => a - b))
    const config = JSON.parse(readFileSync(join(root, BASE, 'base.json'), 'utf8'))
    expect(config.dev.contribute.filter(entry => entry.to === 'core_fx')).toEqual(fxContributions(effects))
    expect(config.add.effects ?? config.common?.effects).toBeUndefined() // the release base keeps its pinned list
  })

  it('reports and rewrites what a changed effect.json makes stale', () => {
    const base = copy()
    edit(base, 'mackity', doc => { doc.main[0].initial = 14 })
    expect(writeRecords(base, true)).toEqual([BASE + '/base/fx-fixture.c'])
    expect(writeRecords(base)).toEqual([BASE + '/base/fx-fixture.c'])
    expect(writeRecords(base, true)).toEqual([])
    expect(readFileSync(join(base, BASE, 'base/fx-fixture.c'), 'utf8')).toMatch(/"In Trim", "TRIM", DT2_FX_PLAIN, 14,/)
  })

  it('takes a dropped-in folder at its order', () => {
    const base = copy()
    const doc = JSON.parse(readFileSync(join(root, 'sdk/effects/mackity/effect.json'), 'utf8'))
    mkdirSync(join(base, 'sdk/effects/new-one'))
    writeFileSync(join(base, 'sdk/effects/new-one/effect.json'), JSON.stringify({ ...doc, tag: 'NEW1', name: 'NEW ONE', order: 22, sound: null, license: null, credits: null, reference: null }))
    const effects = readEffects(base)
    expect(effects.at(-1)).toMatchObject({ folder: 'new-one', symbol: 'new_one' })
    expect(writeRecords(base, true)).toEqual([BASE + '/base/fx-fixture.c', BASE + '/base.json'])
  })

  it('refuses a malformed or inconsistent effect.json', () => {
    const refuse = (folder, change, message) => {
      const base = copy()
      edit(base, folder, change)
      expect(() => readEffects(base)).toThrow(message)
    }
    refuse('mackity', doc => { doc.tag = 'FUZZ' }, 'have the same tag')
    refuse('mackity', doc => { doc.order = 10 }, 'have the same order')
    refuse('mackity', doc => { doc.name = 'MACKITY PLUS' }, 'ten capitals')
    refuse('mackity', doc => { doc.main[0].initial = 128 }, 'initial is 0-127')
    refuse('mackity', doc => { doc.sound.api = 'other' }, 'sound.api is set or params')
    refuse('mackity', doc => { doc.sound.entry = 'fx_other' }, 'takes the glue\'s entries')
  })

  it('takes an effect\'s buffers (sound.buffers) and refuses malformed ones, with the effect named', () => {
    const line = { name: 'line', bytes: 1048576, per: 'track', memory: 'ddr' }
    const base = copy()
    edit(base, 'mackity', doc => { doc.sound.buffers = [line, { name: 'scratch', bytes: 4096, per: 'single', memory: 'l1' }] })
    edit(base, 'airwindows-chorus', doc => { doc.sound.buffers = [{ ...line, per: 'send' }] })
    expect(readEffects(base).find(e => e.folder === 'mackity').doc.sound.buffers).toHaveLength(2)
    expect(writeRecords(base, true)).toEqual([]) // buffers change no core_fx record
    const refuse = (folder, buffers, message) => {
      const other = copy()
      edit(other, folder, doc => { doc.sound.buffers = buffers })
      expect(() => readEffects(other)).toThrow('sdk/effects/' + folder + '/effect.json: ')
      expect(() => readEffects(other)).toThrow(message)
    }
    refuse('mackity', [], 'sound.buffers lists')
    refuse('mackity', [{ ...line, size: 4 }], 'sound.buffers lists')
    refuse('mackity', [{ ...line, bytes: 6 }], 'positive multiple of 4')
    refuse('mackity', [{ ...line, memory: 'sram' }], 'memory is one of ddr, l1')
    refuse('mackity', [{ ...line, per: 'send' }], 'per track covers the sends')
    refuse('airwindows-chorus', [line], 'per send')
    refuse('mackity', [line, line], 'two buffers are called line')
  })
})

// The build itself needs the vendored Selache tools (node scripts/selache.mjs builds them once per pin).
describe.runIf(existsSync(join(selacheBin(root), 'selcc')))('the Digitakt II effects build with buffers', () => {
  // A copy the build reads from: the effects, base.json, the Selache pin, and the vendored libsel (linked).
  const buildable = () => {
    const base = copy()
    mkdirSync(join(base, 'sdk/imports'))
    for (const name of readdirSync(join(root, 'sdk/imports')).filter(n => /^selache-[0-9a-f]+\.json$/.test(n))) cpSync(join(root, 'sdk/imports', name), join(base, 'sdk/imports', name))
    symlinkSync(join(root, 'vendor'), join(base, 'vendor'))
    return base
  }
  const cache = process.env.MODWERK_SELACHE_CACHE
  afterEach(() => { if (cache === undefined) delete process.env.MODWERK_SELACHE_CACHE; else process.env.MODWERK_SELACHE_CACHE = cache })

  it('lays the buffers out, puts their header in front of the state, and leaves the other effects as they were', async () => {
    process.env.MODWERK_SELACHE_CACHE = dirname(dirname(selacheBin(root)))
    const plain = await buildEffects(buildable(), () => {})
    expect([plain.version, plain.buffers, plain.memoryTest]).toEqual([1, undefined, undefined])
    const base = buildable()
    edit(base, 'mackity', doc => { doc.sound.buffers = [{ name: 'line', bytes: 1048576, per: 'track', memory: 'ddr' }] })
    const part = await buildEffects(base, () => {})
    expect(part.version).toBe(2)
    const k = part.effects.findIndex(e => e?.buffers)
    const mack = part.effects[k]
    expect(mack).toMatchObject({ headerBytes: 8, buffers: [{ name: 'line', memory: 'ddr', bytes: 1048576 }] })
    expect(mack.buffers[0].tracks.stride).toBeGreaterThan(1048576)
    expect(mack.state - part.layout[k].address).toBe(8)                 // the header, then the state
    expect(part.layout[k].block).toBe(plain.layout[k].block + 8)
    expect(() => checkFxBufferLayout(DT2_FX_MEMORY, { ...part.buffers, effects: part.effects.map(e => e?.buffers ?? null) })).not.toThrow()
    expect(readDt2InsertPart('base', { build: { dt2_inserts: JSON.parse(JSON.stringify(part)) } }).effects[k].buffers).toEqual(mack.buffers)
    // Every other effect keeps its entries; only the state blocks may move by the header.
    for (const [j, e] of part.effects.entries()) if (j !== k && e) expect([e.tag, e.sendOnly]).toEqual([plain.effects[j].tag, plain.effects[j].sendOnly])
    // The memory test: a development build without buffers only.
    const tested = await buildEffects(buildable(), () => {}, true)
    expect([tested.version, tested.memoryTest]).toEqual([2, true])
    await expect(buildEffects(base, () => {}, true)).rejects.toThrow('The memory test fills the buffer arena')
  }, 120000)

  it('makes the glue check a buffer\'s size against the effect\'s FX_<NAME>_BYTES', async () => {
    process.env.MODWERK_SELACHE_CACHE = dirname(dirname(selacheBin(root)))
    const base = buildable()
    edit(base, 'mackity', doc => { doc.sound.buffers = [{ name: 'line', bytes: 4096, per: 'track', memory: 'ddr' }] })
    const header = join(base, 'sdk/effects/mackity/src/fx_mackity.h')
    writeFileSync(header, readFileSync(header, 'utf8').replace(/#endif\s*$/, '#define FX_LINE_BYTES 8192\n#endif\n'))
    await expect(buildEffects(base, () => {})).rejects.toThrow('FX_LINE_BYTES')
  }, 120000)
})
