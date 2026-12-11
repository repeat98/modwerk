import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import MACHINE_MODULES from '../catalog/machine-modules.json'
import { MODULES } from '../catalog/modules'
import { DT2_DSP_BLOCK_CYCLES } from '../engine/elektron/mc-link'
import { readEffects, readListings } from '../../scripts/dt2-effects.mjs'
import { DIGI_MODS, resolveDigiSelection } from './digi-mods'
import {
  DT2_BASE_EFFECTS, DT2_BLOCK_CYCLES, DT2_CHORUS_SIXTH, DT2_INSERT_KNOBS, DT2_PICK_LINE_PERCENT, DT2_SEND_KNOBS, DT2_STOCK_FLOOR_PERCENT,
  dt2BaseEffects, dt2DspShare, dt2EffectAvailability, dt2EffectControls, dt2EffectPrice, dt2EffectUsage, matchesBaseEffect, steppedWord,
  type Dt2EffectRecord,
} from './dt2-base-effects'

const BASE = new URL('../../sdk/machines/digitakt-ii/elekloader/base/', import.meta.url)
const source = (file: string) => readFileSync(new URL(file, BASE), 'utf8')
const letters = (places: string) => places.split(',').map(n => 'ABCDEFGH'[Number(n)])
const EFFECTS = readEffects().filter(effect => effect.doc.sound)
/** Every effect with sound as a page record, listed or not, so the rules are checked on all of them. */
const RECORDS: Dt2EffectRecord[] = EFFECTS.map(({ folder, doc }) => ({ ...doc, id: folder, listName: doc.name, section: 'dev', summary: 'An effect built into the base.', screens: [] }))

describe('the Digitakt II effects built into the base, as library pages', () => {
  it('are machine-modules.json\'s baseEffects as scripts/dt2-effects.mjs reads them, never modules', () => {
    expect((MACHINE_MODULES as unknown as { baseEffects: unknown }).baseEffects).toEqual(readListings())
    expect(DT2_BASE_EFFECTS.map(effect => effect.id)).toEqual(readListings().map((effect: Dt2EffectRecord) => effect.id))
    for (const effect of DT2_BASE_EFFECTS) {
      expect(effect.key).toBe('digitakt-ii-' + effect.id)
      expect(DIGI_MODS.some(mod => mod.device === 'digitakt-ii' && mod.id === effect.id)).toBe(false)
      expect(() => resolveDigiSelection('digitakt-ii', [effect.id])).toThrow('Unknown module')
    }
  })

  it('places the knobs as the base does: MAIN_KNOB on a track, MAIN_PLACE on a send', () => {
    expect(letters(source('insert-fx.c').match(/MAIN_KNOB\[MAIN_VALUES\] = \{ ([\d, ]+) \}/)![1])).toEqual(DT2_INSERT_KNOBS)
    const places = [...source('insert-fx-setup.c').match(/MAIN_PLACE\[SENDS\]\[SETUP_VALUES\] = \{ (.*) \};/)![1].matchAll(/\{ ([\d, ]+) \}/g)].map(match => letters(match[1]))
    expect(places).toEqual([DT2_SEND_KNOBS, DT2_SEND_KNOBS, [...DT2_SEND_KNOBS.slice(0, 5), DT2_CHORUS_SIXTH]])
  })

  it('shows each value as the unit does: a stepped default in its zone, bipolar signed, MIX fully wet on a send', () => {
    const steps = (initial: number, n: number) => Math.floor(Math.floor((Math.floor(initial * n / 128) * 128 + 64) / n) * n / 128) // initial_of, read back
    for (const record of RECORDS) for (const control of dt2EffectControls(record)) {
      const value = record[control.group][control.slot]!
      expect(control.knob).toBe(DT2_INSERT_KNOBS[control.slot])
      if (value.kind === 'stepped') expect(control.start, record.id + ' ' + value.label).toBe(value.words![steps(value.initial, value.words!.length)])
      if (value.kind === 'bipolar') expect(control.start).toBe(value.initial === 64 ? '0' : (value.initial > 64 ? '+' : '') + (value.initial - 64))
      if (value.kind === 'plain') expect(control.start).toBe(String(value.initial))
      expect(control.sendFixed).toBe(control.group === 'main' && value.label === 'MIX')
      expect(control.sendKnob === null).toBe(control.group === 'setup' || control.sendFixed)
    }
    expect(steppedWord(['OCT', '5TH', 'SUS2', 'SUS4', 'MAJ', 'MIN', 'MAJ7', 'MIN7', 'DOM7', 'DIM', 'AUG', 'ADD9', '5THS', '4THS'], 37)).toBe('MAJ')
    const flanger = dt2EffectControls(RECORDS.find(record => record.id === 'flanger')!)
    expect(flanger.find(control => control.label === 'FB')).toMatchObject({ start: '0', range: '-64 to +63', knob: 'D', sendKnob: 'C' })
    expect(flanger.find(control => control.label === 'MIX')).toMatchObject({ sendFixed: true, sendKnob: null, knob: 'G' })
    expect(dt2EffectControls({ main: [null, null, null, null, null, { name: 'Six', label: 'SIX', kind: 'plain', initial: 1 }], setup: [] })[0].sendKnob).toBe('G (Chorus send: D)')
  })

  it('prices a block\'s cycles as a share of the sound chip block, the guard\'s figures from the base', () => {
    expect(DT2_BLOCK_CYCLES).toBe(DT2_DSP_BLOCK_CYCLES)
    for (const record of RECORDS) {
      expect(dt2DspShare(record.price.first)).toBe(Math.round(record.price.first / DT2_DSP_BLOCK_CYCLES * 1000) / 10)
      const price = dt2EffectPrice(record)
      expect(price.status).toBe(record.price.provisional ? 'Provisional' : 'Measured')
      expect(price.text).toContain(price.first)
    }
    expect(dt2EffectPrice({ price: { first: 13826, each: 7902, provisional: true, note: '' }, sendOnly: false }).text).toBe('2.1 % for the first track, 1.2 % for each further one; a send pays the first')
    const setup = source('insert-fx-setup.c')
    expect(Number(setup.match(/#define LINE \(BLOCK \/ 100u \* (\d+)u\)/)![1])).toBe(DT2_PICK_LINE_PERCENT)
    expect(Number(setup.match(/#define FLOOR \(BLOCK \/ 100u \* (\d+)u\)/)![1])).toBe(DT2_STOCK_FLOOR_PERCENT)
  })

  it('credits the original author alone, as the Octatrack page does, and never by a handle', () => {
    const shown = dt2BaseEffects(RECORDS)
    expect(shown.map(effect => effect.id)).toEqual(RECORDS.map(record => record.id))
    for (const effect of shown) {
      const module = MODULES.find(item => item.id === effect.id)!
      expect(effect).toMatchObject({ title: module.name, authorName: module.authorName, authorUrl: module.authorUrl, category: module.category, type: module.type })
      expect(effect).not.toHaveProperty('contributors')
      expect(effect.authorName).not.toContain('@')
    }
    for (const id of ['airwindows-chorus', 'mackity']) expect(shown.find(effect => effect.id === id)).toMatchObject({ authorName: 'Chris Johnson', authorUrl: 'https://github.com/airwindows' })
  })

  it('says where it runs, from which base, and how to pick it, one key sequence a line', () => {
    const flanger = RECORDS.find(record => record.id === 'flanger')!, chorus = RECORDS.find(record => record.sendOnly)!
    expect(dt2EffectAvailability(flanger, null)).toEqual(['On any track as an insert, and on any send.', 'Built into the next Digitakt II beta base.'])
    expect(dt2EffectAvailability(chorus, '0.2.2')).toEqual(['On a send only, one send at a time.', 'Built into the Digitakt II beta base 0.2.2 and later.'])
    expect(dt2EffectUsage(flanger)).toEqual([
      'Double-tap FX on a track, pick FLANGER, YES.',
      'Double-tap FX again: its setup values on B-D and F-H.',
      'FUNC+FX, UP/DOWN picks a send, YES opens its list, pick FLANGER, YES.',
    ])
    expect(dt2EffectUsage(chorus)).toEqual(['FUNC+FX, UP/DOWN picks a send, YES opens its list, pick ' + chorus.listName + ', YES.'])
  })

  it('is found by its name, list name and author', () => {
    const [flanger] = dt2BaseEffects(RECORDS.filter(record => record.id === 'flanger'))
    for (const query of ['tz flanger', 'FLANGER', flanger.authorName, 'built in', 'digitakt']) expect(matchesBaseEffect(flanger, query), query).toBe(true)
    expect(matchesBaseEffect(flanger, 'reverb')).toBe(false)
  })
})
