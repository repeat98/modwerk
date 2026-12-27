import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { fxContributions, readEffects, writeRecords } from './dt2-effects.mjs'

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
