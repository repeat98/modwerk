// SPDX-License-Identifier: GPL-3.0-or-later
// The Digitakt II's effects built into its base (sdk/effects), as pages in its library beside the modules. They are not
// modules: nothing to add, sync or build, so they never enter DIGI_MODS, sets or COMMUNITY_MODULES. Each page joins the
// effect's record (sdk/effects/<id>/effect.json and listing.json, read by scripts/dt2-effects.mjs readListings into
// machine-modules.json's baseEffects) with the Octatrack module of the same id, whose name, author, category and sleeve
// it takes, so the credit stays the original author's alone. Recipe and price mapping: sdk/effects/README.md#library-page.
import MACHINE_MODULES from '../catalog/machine-modules.json'
import { LIBRARY_CATEGORY_LABELS, MODULES, type ModuleCategory } from '../catalog/modules'
import { matchesModuleQuery } from '../catalog/module-search'
import { DT2_FX_BASE } from '../engine/elektron/dt2-base'

/** One sound chip block, 32 samples at 48 kHz on the 1 GHz core: mc-link.ts DT2_DSP_BLOCK_CYCLES, kept here so the
 * library does not load the unit link's code (the test holds the two equal). */
export const DT2_BLOCK_CYCLES = 1e9 * 32 / 48000

export type Dt2EffectKind = 'plain' | 'bipolar' | 'stepped'
export type Dt2EffectValue = { name: string; label: string; kind: Dt2EffectKind; initial: number; words?: string[] }
export type Dt2EffectShow = 'insert' | 'setup' | 'send'
/** A unit capture of the effect's screen (captureType 'hardware': read off a real Digitakt II, never an emulator frame). */
export type Dt2EffectScreen = { show: Dt2EffectShow; file: string; captureType: 'hardware'; base: string; capturedOn: string; caption: string; alt: string }
/** One effect as scripts/dt2-effects.mjs readListings writes it. */
export type Dt2EffectRecord = {
  id: string; listName: string; tag: string; order: number; sendOnly: boolean; license: string; section: string
  price: { first: number; each: number; provisional: boolean; note: string }
  main: (Dt2EffectValue | null)[]; setup: (Dt2EffectValue | null)[]
  summary: string; screens: Dt2EffectScreen[]
}
export type Dt2BaseEffect = Dt2EffectRecord & {
  /** The library key, as a Digitakt II module's: digitakt-ii-<id>. */
  key: string
  /** The Octatrack module's name, author (with its display author) and classification. */
  title: string; authorName: string; authorUrl: string; category: ModuleCategory; type: string
}

export const DT2_BASE_EFFECT_MACHINE = 'digitakt-ii'
const RECORDS = ((MACHINE_MODULES as unknown as { baseEffects?: Dt2EffectRecord[] }).baseEffects ?? [])

export function dt2BaseEffects(records: readonly Dt2EffectRecord[] = RECORDS): Dt2BaseEffect[] {
  return records.flatMap(record => {
    const module = MODULES.find(item => item.id === record.id)
    if (!module) return [] // readListings refuses an effect without its Octatrack module; a stale generated file may lag
    return [{ ...record, key: DT2_BASE_EFFECT_MACHINE + '-' + record.id, title: module.name, authorName: module.authorName, authorUrl: module.authorUrl, category: module.category, type: module.type }]
  })
}
export const DT2_BASE_EFFECTS: readonly Dt2BaseEffect[] = dt2BaseEffects()
export const dt2BaseEffect = (id: string) => DT2_BASE_EFFECTS.find(effect => effect.id === id)

/** Knobs, as base/insert-fx.c MAIN_KNOB places a track's main values on the FX page and FX Setup its setup values beside
 * the list; a send page as base/insert-fx-setup.c MAIN_PLACE (A-C, E-G; on Chorus the sixth on D). */
export const DT2_INSERT_KNOBS = ['B', 'C', 'D', 'F', 'G', 'H'] as const
export const DT2_SEND_KNOBS = ['A', 'B', 'C', 'E', 'F', 'G'] as const
export const DT2_CHORUS_SIXTH = 'D'

export type Dt2EffectControl = {
  group: 'main' | 'setup'; slot: number; name: string; label: string; kind: Dt2EffectKind
  /** The knob on a track: the FX page for main values, FX Setup for setup values. */
  knob: string
  /** The knob on a send page (main values only; setup values sit on the send's list as on FX Setup). */
  sendKnob: string | null
  /** The default as the page shows it, and the range. */
  start: string; range: string
  /** MIX on a send: held fully wet, no knob (base/insert-fx-setup.c is_mix). */
  sendFixed: boolean
}

/** A stepped value's word at `initial` (0-127): the zone it falls in, as base/insert-fx-setup.c initial_of. */
export const steppedWord = (words: readonly string[], initial: number) => words[Math.floor(initial * words.length / 128)]
const signed = (n: number) => (n > 0 ? '+' : '') + n

export function dt2EffectControls(effect: Pick<Dt2EffectRecord, 'main' | 'setup'>): Dt2EffectControl[] {
  const row = (group: 'main' | 'setup') => (value: Dt2EffectValue | null, slot: number): Dt2EffectControl[] => {
    if (!value) return []
    const start = value.kind === 'stepped' ? steppedWord(value.words!, value.initial) : value.kind === 'bipolar' ? signed(value.initial - 64) : String(value.initial)
    const words = value.words ?? []
    const range = value.kind === 'stepped' ? (words.length <= 8 ? words.join(', ') : words[0] + ' to ' + words[words.length - 1] + ' (' + words.length + ' choices)')
      : value.kind === 'bipolar' ? '-64 to +63' : '0-127'
    const sendFixed = group === 'main' && value.label === 'MIX'
    const sendKnob = group !== 'main' || sendFixed ? null : DT2_SEND_KNOBS[slot] + (slot === 5 ? ' (Chorus send: ' + DT2_CHORUS_SIXTH + ')' : '')
    return [{ group, slot, name: value.name, label: value.label, kind: value.kind, knob: DT2_INSERT_KNOBS[slot], sendKnob, start, range, sendFixed }]
  }
  return [...effect.main.flatMap(row('main')), ...effect.setup.flatMap(row('setup'))]
}

/** A price in cycles a block as a share of one sound chip block (32 samples at 48 kHz on the 1 GHz core), one decimal. */
export const dt2DspShare = (cycles: number) => Math.round(cycles / DT2_BLOCK_CYCLES * 1000) / 10
export const dt2DspPercent = (cycles: number) => dt2DspShare(cycles).toFixed(1) + ' %'
/** base/insert-fx-setup.c: stock's busy floor (FLOOR) and the line past which a pick is refused (LINE), in percent. */
export const DT2_STOCK_FLOOR_PERCENT = 68
export const DT2_PICK_LINE_PERCENT = 95
export const DT2_PRICE_CONTEXT = 'Stock alone can take up to ' + DT2_STOCK_FLOOR_PERCENT + ' %; the base refuses a pick past ' + DT2_PICK_LINE_PERCENT + ' %.'

export function dt2EffectPrice(effect: Pick<Dt2EffectRecord, 'price' | 'sendOnly'>) {
  const { first, each, provisional } = effect.price
  return {
    first: dt2DspPercent(first), each: dt2DspPercent(each), status: provisional ? 'Provisional' : 'Measured',
    text: effect.sendOnly ? dt2DspPercent(first) + ' on a send' : dt2DspPercent(first) + ' for the first track, ' + dt2DspPercent(each) + ' for each further one; a send pays the first',
  }
}

/** Where it runs, and from which base. */
export function dt2EffectAvailability(effect: Pick<Dt2EffectRecord, 'sendOnly'>, base: string | null = DT2_FX_BASE) {
  return [
    effect.sendOnly ? 'On a send only, one send at a time.' : 'On any track as an insert, and on any send.',
    base ? 'Built into the Digitakt II beta base ' + base + ' and later.' : 'Built into the next Digitakt II beta base.',
  ]
}

/** The key sequence that reaches a screen, one line, as the owner words it. */
export function dt2EffectKeyLine(effect: Pick<Dt2EffectRecord, 'listName'>, show: Dt2EffectShow) {
  return {
    insert: 'Double-tap FX on a track, pick ' + effect.listName + ', YES.',
    setup: 'Double-tap FX again: its setup values on B-D and F-H.',
    send: 'FUNC+FX, UP/DOWN picks a send, YES opens its list, pick ' + effect.listName + ', YES.',
  }[show]
}

/** How to use it: one key sequence a line. */
export function dt2EffectUsage(effect: Pick<Dt2EffectRecord, 'listName' | 'sendOnly' | 'setup'>) {
  return [
    ...(effect.sendOnly ? [] : [dt2EffectKeyLine(effect, 'insert'), ...(effect.setup.some(Boolean) ? [dt2EffectKeyLine(effect, 'setup')] : [])]),
    dt2EffectKeyLine(effect, 'send'),
  ]
}

export function matchesBaseEffect(effect: Dt2BaseEffect, query: string) {
  return matchesModuleQuery(query, effect.title, effect.listName, effect.summary, effect.authorName, 'Digitakt II', effect.type, LIBRARY_CATEGORY_LABELS[effect.category], 'built in base')
}
