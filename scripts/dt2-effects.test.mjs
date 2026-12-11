import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { capturesOwed, fxContributions, readEffects, readListings, writeRecords } from './dt2-effects.mjs'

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
})

// Effects whose library page (listing.json) is still being written on the Digitakt II beta branch. The fold that lists
// them all empties this list; any other effect with sound, Scat Johnson among them, needs its page to pass.
const PAGES_PENDING = ['fuzzbox', 'mackity', 'phaser', 'transient', 'vca160', 'fet76', 'resonator', 'tuned-comb', 'vibrato', 'lofi2', 'airwindows-chorus']

describe('the Digitakt II effects\' library pages (listing.json)', () => {
  /** copy() plus what readListings looks beside: each effect's Octatrack module folder. */
  function listingCopy() {
    const base = copy()
    for (const { folder } of readEffects(root)) mkdirSync(join(base, 'sdk/octatrack/modules', folder), { recursive: true })
    return base
  }
  const list = (base, folder, change) => {
    const path = join(base, 'sdk/effects', folder, 'listing.json')
    const doc = JSON.parse(readFileSync(path, 'utf8'))
    change(doc)
    writeFileSync(path, JSON.stringify(doc, null, 2) + '\n')
  }
  const screen = (folder, show) => ({ show, file: 'dt2-fx/' + folder + '-' + show + '.png', captureType: 'hardware', base: '0.2.2', capturedOn: '2026-12-12', caption: 'Flanger on track 1.', alt: 'Digitakt II FX page with FLANGER on track 1.' })
  const capture = (base, folder, show) => { mkdirSync(join(base, 'public/base/dt2-fx'), { recursive: true }); writeFileSync(join(base, 'public/base/dt2-fx', folder + '-' + show + '.png'), 'png') }

  it('gives every effect with sound a page, and reads each page with its record', () => {
    const effects = readEffects(root), listings = readListings(root), listed = listings.map(effect => effect.id)
    const unlisted = effects.filter(e => e.doc.sound && !listed.includes(e.folder)).map(e => e.folder)
    expect(unlisted.filter(id => !PAGES_PENDING.includes(id)), 'add sdk/effects/<id>/listing.json (sdk/effects/README.md#library-page)').toEqual([])
    for (const effect of listings) {
      const { doc } = effects.find(e => e.folder === effect.id)
      expect(effect).toMatchObject({ listName: doc.name, tag: doc.tag, order: doc.order, sendOnly: doc.sendOnly, license: doc.license, main: doc.main, setup: doc.setup, price: doc.price })
      expect(existsSync(join(root, 'sdk/octatrack/modules', effect.id))).toBe(true)
    }
  })

  it('leaves out an effect with sound but no listing, so npm ci passes while its page is written', () => {
    const base = listingCopy()
    rmSync(join(base, 'sdk/effects/flanger/listing.json'))
    expect(readListings(base).map(effect => effect.id)).not.toContain('flanger')
    const empty = mkdtempSync(join(tmpdir(), 'dt2-effects-none-'))
    made.push(empty)
    expect(readListings(empty)).toEqual([])
  })

  it('works out the unit captures each page still owes from its record', () => {
    const flanger = readListings(listingCopy()).find(effect => effect.id === 'flanger')
    expect(capturesOwed(flanger)).toEqual(['insert', 'setup'])
    expect(capturesOwed({ ...flanger, setup: flanger.setup.map(() => null) })).toEqual(['insert'])
    expect(capturesOwed({ ...flanger, sendOnly: true })).toEqual(['send'])
    expect(capturesOwed({ ...flanger, screens: [screen('flanger', 'insert')] })).toEqual(['setup'])
  })

  it('takes a hardware capture committed in public/base', () => {
    const base = listingCopy()
    capture(base, 'flanger', 'insert')
    list(base, 'flanger', doc => { doc.screens = [screen('flanger', 'insert')] })
    expect(readListings(base).find(effect => effect.id === 'flanger').screens).toEqual([screen('flanger', 'insert')])
  })

  it('refuses a malformed page, an emulator frame, a missing capture and a page that cannot be the effect\'s', () => {
    const refuse = (change, message, prepare = () => {}) => {
      const base = listingCopy()
      prepare(base)
      list(base, 'flanger', change)
      expect(() => readListings(base)).toThrow(message)
    }
    refuse(doc => { doc.author = 'someone' }, 'unknown keys author')
    refuse(doc => { doc.summary = 'A flanger. '.repeat(30).trim() }, 'one sentence of 20-200 characters')
    refuse(doc => { doc.summary = 'Two lines.\nOf summary.' }, 'one sentence')
    refuse(doc => { doc.screens = [screen('flanger', 'insert')] }, 'committed in public/base/')
    const captured = base => capture(base, 'flanger', 'insert')
    refuse(doc => { doc.screens = [{ ...screen('flanger', 'insert'), captureType: 'emulator' }] }, 'captureType is hardware', captured)
    for (const key of ['base', 'capturedOn', 'caption', 'alt']) refuse(doc => { doc.screens = [{ ...screen('flanger', 'insert'), [key]: undefined }] }, '.' + key, captured)
    refuse(doc => { doc.screens = [{ ...screen('flanger', 'insert'), note: 'x' }] }, 'unknown keys note', captured)
    refuse(doc => { doc.screens = [screen('flanger', 'send'), screen('flanger', 'send')] }, 'each once', base => capture(base, 'flanger', 'send'))
    refuse(() => {}, 'sdk/octatrack/modules/flanger', base => rmSync(join(base, 'sdk/octatrack/modules/flanger'), { recursive: true }))
    refuse(() => {}, 'module id flanger is taken', base => mkdirSync(join(base, 'sdk/digitakt-ii/modules/flanger'), { recursive: true }))
    refuse(() => {}, 'without sound code', base => edit(base, 'flanger', doc => { doc.sound = null }))
  })
})
