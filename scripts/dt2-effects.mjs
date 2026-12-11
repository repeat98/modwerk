// The Digitakt II's insert and send effects from sdk/effects/ (sdk/effects/README.md).
//
//   node scripts/dt2-effects.mjs records            write the core_fx records (base/fx-fixture.c) and base.json's core_fx
//                                                   contributions from every effect.json
//   node scripts/dt2-effects.mjs records --check    exit 1 when either is stale (run in sdk:check, test_effects.py)
//   node scripts/dt2-effects.mjs build --out FILE   compile and link every effect with code (the vendored Selache, built
//                                                   by scripts/selache.mjs) into the base package's build.dt2_inserts
//   node scripts/dt2-effects.mjs captures           list the unit captures the effects' library pages still owe
//                                                   (readListings: scripts/machine-modules.mjs writes the pages' records)
//
// scripts/machine-base.py runs `build` for a base whose base.json section lists "effects" (today the development base's
// dev), so `npm run machine:base -- digitakt-ii --dev` makes a package that scripts/link-image.mjs and the website turn
// into an image with the insert dispatcher, the send slots and the effects in core_fx's order. The compiled code is
// rebuilt on every base build (a few seconds); only the tools are cached, by their pin (scripts/selache.mjs).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { selachePin, selacheTools } from './selache.mjs'
import { RETIRED_DIGI_MODULE_IDS } from '../src/devices/retired-digi-modules.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE_JSON = 'sdk/machines/digitakt-ii/elekloader/base.json'
const RECORDS = 'sdk/machines/digitakt-ii/elekloader/base/fx-fixture.c'
const FX_COUNT = 15 // mk2/fx.h DT2_FX_COUNT: a choice is four bits
const KINDS = { plain: 'DT2_FX_PLAIN', bipolar: 'DT2_FX_BIPOLAR', stepped: 'DT2_FX_STEPPED' }
const GLUE_BYTES = 48 // fx_insert.h: the twelve values the glue last applied

/** The section of base.json that lists "effects" (common, add or dev) and its name. */
export function effectsSection(config) {
  const found = ['common', 'add', 'dev'].filter(key => config[key]?.effects)
  if (found.length !== 1) throw new Error(BASE_JSON + ': exactly one of common, add and dev lists "effects", found ' + found.length)
  return { key: found[0], section: config[found[0]] }
}

function fail(folder, message) { throw new Error('sdk/effects/' + folder + '/effect.json: ' + message) }

function checkValue(folder, where, value) {
  if (value === null) return
  const { name, label, kind, initial, words, ...rest } = value ?? {}
  if (Object.keys(rest).length) fail(folder, where + ' has unknown keys ' + Object.keys(rest).join(', '))
  if (typeof name !== 'string' || !/^[\x20-\x7e]{1,31}$/.test(name)) fail(folder, where + ': a name of 1-31 printable characters')
  if (typeof label !== 'string' || !/^[\x21-\x7e]{1,4}$/.test(label)) fail(folder, where + ': a label of 1-4 characters')
  if (!(kind in KINDS)) fail(folder, where + ': kind is plain, bipolar or stepped')
  if (!Number.isInteger(initial) || initial < 0 || initial > 127) fail(folder, where + ': initial is 0-127')
  if ((kind === 'stepped') !== (words !== undefined)) fail(folder, where + ': words go with a stepped value, and only with it')
  if (words !== undefined && (!Array.isArray(words) || words.length < 2 || words.length > 128 ||
      words.some(word => typeof word !== 'string' || !/^[\x20-\x7e]{1,5}$/.test(word)))) {
    fail(folder, where + ': 2-128 words of at most five characters')
  }
}

/** Every effect under the roots base.json lists, in core_fx order: { folder, symbol, path, doc }. Throws on a malformed
 * or inconsistent effect.json. */
export function readEffects(base = root) {
  const config = JSON.parse(readFileSync(join(base, BASE_JSON), 'utf8'))
  const effects = effectsSection(config).section.effects.flatMap(from => readdirSync(join(base, from), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(base, from, entry.name, 'effect.json')))
    .map(entry => {
      const folder = entry.name, path = join(base, from, folder)
      if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(folder)) fail(folder, 'the folder name is lower case words joined by hyphens')
      const doc = JSON.parse(readFileSync(join(path, 'effect.json'), 'utf8'))
      const known = ['tag', 'name', 'order', 'main', 'setup', 'sendOnly', 'price', 'sound', 'license', 'credits', 'reference']
      const unknown = Object.keys(doc).filter(key => !known.includes(key))
      if (unknown.length) fail(folder, 'unknown keys ' + unknown.join(', '))
      if (typeof doc.tag !== 'string' || !/^[\x21-\x7e]{4}$/.test(doc.tag)) fail(folder, 'tag is four characters')
      if (typeof doc.name !== 'string' || !/^[A-Z0-9][A-Z0-9 .\-+]{0,9}$/.test(doc.name)) fail(folder, 'name is at most ten capitals')
      if (!Number.isInteger(doc.order)) fail(folder, 'order is a whole number (the place in core_fx)')
      for (const group of ['main', 'setup']) {
        if (!Array.isArray(doc[group]) || doc[group].length !== 6) fail(folder, group + ' holds six values (null for an unused knob)')
        doc[group].forEach((value, i) => checkValue(folder, group + '[' + i + ']', value))
      }
      if (typeof doc.sendOnly !== 'boolean') fail(folder, 'sendOnly is true or false')
      const { first, each, provisional, note } = doc.price ?? {}
      if (![first, each].every(n => Number.isInteger(n) && n > 0 && n < 666667) || typeof provisional !== 'boolean' || typeof note !== 'string') {
        fail(folder, 'price is { first, each (cycles a block), provisional, note }')
      }
      if (doc.sound !== null) {
        const { sources, api, stateBytes, entry: c, init, ...rest } = doc.sound ?? {}
        if (Object.keys(rest).length) fail(folder, 'sound has unknown keys ' + Object.keys(rest).join(', '))
        if (!Array.isArray(sources) || !sources.length || sources.some(file => typeof file !== 'string' || !file.startsWith('src/') || !file.endsWith('.c') || !existsSync(join(path, file)))) {
          fail(folder, 'sound.sources lists its C files under src/')
        }
        if (api !== 'set' && api !== 'params') fail(folder, 'sound.api is set or params')
        if (api === 'set' && (c !== undefined || init !== undefined)) fail(folder, 'an effect with api set takes the glue\'s entries')
        if ([c, init].some(name => name !== undefined && (typeof name !== 'string' || !/^[A-Za-z_]\w*$/.test(name)))) fail(folder, 'sound.entry and sound.init are C names')
        if (!Number.isInteger(stateBytes) || stateBytes <= 0) fail(folder, 'sound.stateBytes is sizeof its state struct on the sound chip')
        if (typeof doc.license !== 'string' || typeof doc.credits !== 'string' || !existsSync(join(path, 'LICENSE'))) {
          fail(folder, 'an effect with code names its licence and credits and carries its LICENSE')
        }
      }
      return { folder, symbol: folder.replace(/-/g, '_'), path, doc }
    }))
  effects.sort((a, b) => a.doc.order - b.doc.order)
  if (effects.length > FX_COUNT) throw new Error('core_fx holds at most ' + FX_COUNT + ' effects, found ' + effects.length)
  for (const key of ['tag', 'order']) {
    const seen = new Map()
    for (const { folder, doc } of effects) {
      if (seen.has(doc[key])) throw new Error('sdk/effects: ' + seen.get(doc[key]) + ' and ' + folder + ' have the same ' + key)
      seen.set(doc[key], folder)
    }
  }
  return effects
}

const cString = text => '"' + text.replace(/[\\"]/g, c => '\\' + c) + '"'
const cChar = c => "'" + (c === "'" || c === '\\' ? '\\' + c : c) + "'"

/** The core_fx records, as base/fx-fixture.c holds them (mk2/fx.h's struct dt2_fx). */
export function fxRecordsSource(effects) {
  const records = effects.map(({ symbol, doc }) => {
    const all = [...doc.main, ...doc.setup]
    const lists = all.flatMap((value, slot) => value?.words
      ? ['static const char *const ' + symbol + '_w' + slot + '[] = { ' + [...value.words.map(cString), '0'].join(', ') + ' };'] : [])
    const value = (v, slot) => v === null ? '{ 0 }'
      : '{ ' + [cString(v.name), cString(v.label), KINDS[v.kind], String(v.initial), '{ 0 }', v.words ? symbol + '_w' + slot : '0'].join(', ') + ' }'
    const group = (values, first) => '    { ' + values.map((v, i) => value(v, first + i)).join(',\n      ') + ' },'
    return [...lists,
      'const struct dt2_fx dt2_fx_' + symbol + ' = {',
      '    DT2_FX_MAGIC, { ' + [...doc.tag].map(cChar).join(', ') + ' }, ' + cString(doc.name) + ',',
      group(doc.main, 0), group(doc.setup, 6),
      '    ' + doc.price.first + 'u, ' + doc.price.each + 'u,',
      '    ' + (doc.sendOnly ? 'DT2_FX_SEND_ONLY' : '0u') + ',',
      '};'].join('\n')
  })
  return ['/* SPDX-License-Identifier: GPL-3.0-or-later */',
    '/* Generated by scripts/dt2-effects.mjs from sdk/effects/<name>/effect.json: the base\'s core_fx records, one an',
    ' * effect, in core_fx\'s order. Do not edit: change effect.json and run node scripts/dt2-effects.mjs records. */',
    '#include "mk2/fx.h"', '', records.join('\n\n'), ''].join('\n')
}

/** base.json's core_fx contributions for `effects`, in order (each points at its record). */
export function fxContributions(effects) {
  return effects.map(({ symbol, doc }) => ({ to: 'core_fx', order: doc.order, data: '00000000', relocs: [[0, 'abs32', 'sym:dt2_fx_' + symbol, 0]] }))
}

/** base.json with the effects section's core_fx contributions replaced by `effects`', in place of the old ones. */
export function withContributions(config, effects) {
  const { key, section } = effectsSection(config)
  const others = (section.contribute ?? []).filter(entry => entry.to !== 'core_fx')
  return { ...config, [key]: { ...section, contribute: [...others, ...fxContributions(effects)] } }
}

// --- the library pages -----------------------------------------------------------------------------------------------

const LISTING_KEYS = ['schemaVersion', 'summary', 'screens']
const SCREEN_KEYS = ['show', 'file', 'captureType', 'base', 'capturedOn', 'caption', 'alt']
export const LISTING_SHOWS = ['insert', 'setup', 'send']

function listingFail(folder, message) { throw new Error('sdk/effects/' + folder + '/listing.json: ' + message) }

/** The unit captures an effect's page still owes: the insert page unless it is send-only, FX Setup when a track's
 * effect has setup values, the send page when it is send-only (optional for the others). */
export function capturesOwed(effect) {
  const needed = effect.sendOnly ? ['send'] : ['insert', ...(effect.setup.some(Boolean) ? ['setup'] : [])]
  return needed.filter(show => !effect.screens.some(screen => screen.show === show))
}

/** The Digitakt II library's pages for the effects built into the base (sdk/effects/README.md#library-page): every
 * effect with sound and a listing.json, in core_fx order, as raw records for src/devices/dt2-base-effects.ts. An effect
 * with sound but no listing is left out here (a test requires one), so `npm ci` never fails on a folder landing first.
 * A checkout without the Digitakt II's base.json or an effects section (a test fixture) has none. */
export function readListings(base = root) {
  if (!existsSync(join(base, BASE_JSON))) return []
  const config = JSON.parse(readFileSync(join(base, BASE_JSON), 'utf8'))
  if (!['common', 'add', 'dev'].some(key => config[key]?.effects)) return []
  const { key: section, section: { effects: roots } } = effectsSection(config)
  if (!roots.every(from => existsSync(join(base, from)))) return []
  const modules = join(base, 'sdk/digitakt-ii/modules'), retired = RETIRED_DIGI_MODULE_IDS['digitakt-ii'] ?? []
  return readEffects(base).filter(({ path }) => existsSync(join(path, 'listing.json')))
    .map(({ folder, path, doc }) => {
      if (!doc.sound) listingFail(folder, 'an effect without sound code (a gap in the list) has no page')
      const listing = JSON.parse(readFileSync(join(path, 'listing.json'), 'utf8'))
      const unknown = Object.keys(listing ?? {}).filter(key => !LISTING_KEYS.includes(key))
      if (unknown.length) listingFail(folder, 'unknown keys ' + unknown.join(', '))
      if (listing.schemaVersion !== 1) listingFail(folder, 'schemaVersion is 1')
      const { summary, screens } = listing
      if (typeof summary !== 'string' || !/^[^\n]{20,200}$/.test(summary) || !/[.!?]$/.test(summary)) listingFail(folder, 'summary is one sentence of 20-200 characters')
      if (!existsSync(join(base, 'sdk/octatrack/modules', folder))) listingFail(folder, 'the page takes its name, author and sleeve from the Octatrack module sdk/octatrack/modules/' + folder + ', which does not exist')
      if (existsSync(join(modules, folder)) || retired.includes(folder)) listingFail(folder, 'the Digitakt II module id ' + folder + ' is taken (sdk/digitakt-ii/modules or retired-digi-modules.ts): an effect built into the base and a module cannot share a page')
      if (!Array.isArray(screens)) listingFail(folder, 'screens is a list (empty until the unit captures exist)')
      const shown = new Set()
      for (const [i, screen] of screens.entries()) {
        const where = 'screens[' + i + ']'
        const extra = Object.keys(screen ?? {}).filter(key => !SCREEN_KEYS.includes(key))
        if (extra.length) listingFail(folder, where + ' has unknown keys ' + extra.join(', '))
        const { show, file, captureType, base: baseVersion, capturedOn, caption, alt } = screen
        if (!LISTING_SHOWS.includes(show) || shown.has(show)) listingFail(folder, where + '.show is insert, setup or send, each once')
        shown.add(show)
        if (show === 'insert' && doc.sendOnly) listingFail(folder, where + ': a send-only effect has no insert page')
        if (show === 'setup' && (doc.sendOnly || !doc.setup.some(Boolean))) listingFail(folder, where + ': FX Setup shows no values of this effect')
        if (captureType !== 'hardware') listingFail(folder, where + '.captureType is hardware: a capture read off a real Digitakt II, never an emulator frame or a mock-up')
        if (file !== 'dt2-fx/' + folder + '-' + show + '.png' || !existsSync(join(base, 'public/base', file))) listingFail(folder, where + '.file is dt2-fx/' + folder + '-' + show + '.png, committed in public/base/')
        if (typeof baseVersion !== 'string' || !/^\d+\.\d+(\.\d+)?$/.test(baseVersion)) listingFail(folder, where + '.base is the base version the capture shows (0.2.2)')
        if (typeof capturedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(capturedOn)) listingFail(folder, where + '.capturedOn is a date (YYYY-MM-DD)')
        if (typeof caption !== 'string' || !/^[^\n]{3,120}$/.test(caption)) listingFail(folder, where + '.caption is one short sentence')
        if (typeof alt !== 'string' || !/^[^\n]{10,300}$/.test(alt)) listingFail(folder, where + '.alt says what the screen shows')
      }
      const { first, each, provisional, note } = doc.price
      return {
        id: folder, listName: doc.name, tag: doc.tag, order: doc.order, sendOnly: doc.sendOnly, license: doc.license, section,
        price: { first, each, provisional, note }, main: doc.main, setup: doc.setup, summary, screens,
      }
    })
}

/** Write (or with check, compare) the records and base.json. Returns the stale files. */
export function writeRecords(base = root, check = false) {
  const effects = readEffects(base)
  const config = JSON.parse(readFileSync(join(base, BASE_JSON), 'utf8'))
  const outputs = [[RECORDS, fxRecordsSource(effects)], [BASE_JSON, JSON.stringify(withContributions(config, effects), null, 2) + '\n']]
  const stale = outputs.filter(([file, text]) => readFileSync(join(base, file), 'utf8') !== text).map(([file]) => file)
  if (!check) for (const [file, text] of outputs) if (stale.includes(file)) writeFileSync(join(base, file), text)
  return stale
}

// --- the build -------------------------------------------------------------------------------------------------------

/** An ELF32 file's sections and symbols (seld's output). */
export function readElf(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (v.getUint32(0) !== 0x7f454c46 || bytes[4] !== 1 || bytes[5] !== 1) throw new Error('Not a little-endian ELF32 file')
  const shoff = v.getUint32(32, true), size = v.getUint16(46, true), count = v.getUint16(48, true), strs = v.getUint16(50, true)
  const header = i => { const o = shoff + i * size; return { name: v.getUint32(o, true), type: v.getUint32(o + 4, true), addr: v.getUint32(o + 12, true), offset: v.getUint32(o + 16, true), size: v.getUint32(o + 20, true), link: v.getUint32(o + 24, true) } }
  const text = (table, at) => { let end = table.offset + at; while (bytes[end]) end++; return new TextDecoder().decode(bytes.subarray(table.offset + at, end)) }
  const headers = Array.from({ length: count }, (_, i) => header(i))
  const sections = headers.map(h => ({ ...h, name: text(headers[strs], h.name) }))
  const symbols = new Map()
  for (const s of headers.filter(h => h.type === 2)) {
    for (let o = s.offset; o < s.offset + s.size; o += 16) symbols.set(text(headers[s.link], v.getUint32(o, true)), v.getUint32(o + 4, true))
  }
  return { sections, symbols, bytes }
}

const PC = [0xb80000, 0xc00000]
const pcToByte = pc => 0x20000000 + (pc - 0xb80000) * 2

/** The loadable blocks of the linked effects: code (each 16-bit parcel low byte first, as the loader stream holds
 * them, padded to a word), initialised statics and zeroed statics, at their L2 byte addresses. */
export function elfAllocations(elf) {
  const out = []
  for (const s of elf.sections.filter(s => ['fx_code', 'fx_data', 'fx_zero'].includes(s.name) && s.size)) {
    const code = s.name === 'fx_code'
    const address = code ? pcToByte(s.addr) : s.addr
    if (code && (s.addr < PC[0] || s.addr >= PC[1])) throw new Error('The effects\' code is not at an L2 program counter')
    const bytes = new Uint8Array((s.size + 3) & ~3)
    if (s.type !== 8) {
      const raw = elf.bytes.subarray(s.offset, s.offset + s.size)
      if (code) for (let k = 0; k + 1 < raw.length; k += 2) { bytes[k] = raw[k + 1]; bytes[k + 1] = raw[k] }
      else bytes.set(raw)
    }
    out.push({ address, bytes, code })
  }
  return out
}

function ldf(entry, S) {
  const hex = n => '0x' + n.toString(16)
  return `// Generated by scripts/dt2-effects.mjs: the insert effects at the base's fixed L2 ranges (dt2-effects.ts).
ARCHITECTURE(ADSP-21569)
$OBJECTS = $COMMAND_LINE_OBJECTS;
MEMORY
{
   mem_fx_code  { TYPE(BW RAM) START(${hex(S.code)}) END(${hex(S.data - 1)}) WIDTH(8) }
   mem_fx_data  { TYPE(BW RAM) START(${hex(S.data)}) END(${hex(S.l2State - 1)}) WIDTH(8) }
   mem_fx_facts { TYPE(BW RAM) START(${hex(S.l2State)}) END(${hex(S.end - 1)}) WIDTH(8) }
}
PROCESSOR p0
{
   OUTPUT($COMMAND_LINE_OUTPUT_FILE)
   ENTRY(${entry})
   SECTIONS
   {
      fx_code SW
      {
         INPUT_SECTION_ALIGN(2)
         FILL(0x1)
         INPUT_SECTIONS( $OBJECTS(seg_l1_block0_swco seg_l1_block1_swco seg_l1_block2_swco seg_l1_block3_swco seg_l2_swco seg_swco seg_pmco seg_auto_swco.*) )
      } > mem_fx_code
      fx_data BW
      {
         INPUT_SECTION_ALIGN(8)
         INPUT_SECTIONS( $OBJECTS(seg_dmda seg_pmda seg_l2 seg_auto_data.*) )
      } > mem_fx_data
      fx_zero BW
      {
         INPUT_SECTION_ALIGN(8)
         INPUT_SECTIONS( $OBJECTS(seg_dmda_bss seg_l1_bss seg_l1_block0_bss seg_l2_bss seg_auto_zero.*) )
      } > mem_fx_data
      // selcc's placement facts: read by seld, never loaded (the build takes fx_code, fx_data and fx_zero only).
      fx_facts BW
      {
         INPUT_SECTIONS( $OBJECTS(.sel_place) )
      } > mem_fx_facts
   }
}
`
}

/** Compile and link every effect with code; returns the base package's build.dt2_inserts (dt2-effects.ts). */
export async function buildEffects(base = root, log = message => process.stderr.write(message + '\n')) {
  const { DT2_INSERT_SHARC: S, placeDt2EffectState } = await import('../src/engine/elekloader/dt2-effects.ts')
  const effects = readEffects(base)
  const tools = selacheTools(base, log)
  const work = mkdtempSync(join(tmpdir(), 'dt2-effects-'))
  try {
    const env = { ...process.env, SELCC_NO: 'simd_edges' } // hardware applies a MODE1 PEYEN write one instruction late
    const include = ['-I' + join(base, 'sdk/effects/include'), '-I' + join(tools.libsel, 'include')]
    const objects = [], entries = []
    for (const { folder, symbol, path, doc } of effects) {
      if (!doc.sound) { entries.push(null); continue }
      const { sources, api, stateBytes } = doc.sound
      const flags = ['-proc', 'ADSP-21569', '-I' + join(path, 'src'), ...include]
      const units = sources.map(file => join(path, file))
      const glue = join(work, symbol + '_insert.c')
      const insertBytes = api === 'set' ? Math.ceil(stateBytes / 4) * 4 + GLUE_BYTES : stateBytes
      writeFileSync(glue, `#include "fx_${symbol}.h"\n#include "fx_insert.h"\n` +
        `_Static_assert(sizeof(struct fx_${symbol}) == ${stateBytes}, "sdk/effects/${folder}: sound.stateBytes is not sizeof(struct fx_${symbol})");\n` +
        (api === 'set' ? `FX_INSERT(${symbol})\n_Static_assert(sizeof(struct fx_${symbol}_insert) == ${insertBytes}, "the glue's state");\n` : ''))
      units.push(glue)
      for (const [k, unit] of units.entries()) {
        const object = join(work, symbol + '-' + k + '.doj')
        try {
          execFileSync(tools.selcc, [...flags, '-c', '-o', object, unit], { env, stdio: ['ignore', 'pipe', 'pipe'] })
        } catch (error) {
          throw new Error('selcc refused ' + relative(base, unit).replace(/^.*dt2-effects-[^/]+\//, '(glue) ') + ':\n' + (error.stderr?.toString() ?? error.message), { cause: error })
        }
        objects.push(object)
      }
      const entry = api === 'set' ? 'fx_' + symbol + '_insert' : doc.sound.entry ?? 'fx_' + symbol
      const init = api === 'set' ? 'fx_' + symbol + '_insert_init' : doc.sound.init ?? 'fx_' + symbol + '_init'
      entries.push({ folder, symbol, doc, entry, init, bytes: insertBytes })
    }
    if (!objects.length) throw new Error('No effect in sdk/effects has code')
    const first = entries.find(Boolean)
    writeFileSync(join(work, 'effects.ldf'), ldf(first.entry + '.', S))
    const elfPath = join(work, 'effects.dxe')
    try {
      execFileSync(tools.seld, ['-proc', 'ADSP-21569', '-T', join(work, 'effects.ldf'), '-o', elfPath, ...objects], { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      throw new Error('seld could not link the effects:\n' + (error.stderr?.toString() ?? '') + (error.stdout?.toString() ?? ''), { cause: error })
    }
    const elf = readElf(new Uint8Array(readFileSync(elfPath)))
    const allocations = elfAllocations(elf)
    const states = placeDt2EffectState(entries.map(e => e && { bytes: e.bytes, sendOnly: e.doc.sendOnly }))
    const symbolPc = name => {
      const pc = elf.symbols.get(name + '.')
      if (pc === undefined) throw new Error('The linked effects have no ' + name)
      return pc
    }
    const part = {
      version: 1,
      sends: true,
      toolchain: { selache: selachePin(base).sha256, selccNo: 'simd_edges' },
      allocations: allocations.map(({ address, bytes, code }) => ({ address, code, data: Buffer.from(bytes).toString('base64') })),
      effects: entries.map((e, k) => e && {
        tag: e.doc.tag, c: symbolPc(e.entry), init: symbolPc(e.init), state: states[k].address,
        stateBytes: e.doc.sendOnly ? states[k].bytes : states[k].stride, ...(e.doc.sendOnly ? { sendOnly: true } : {}),
      }),
      // One range a pool (effects share the L1 and L2 pools' blocks) and one a send-only effect.
      state: [...new Map(states.filter(Boolean).map(({ address, bytes }) => [address, { address, bytes }])).values()],
      layout: entries.map((e, k) => e && {
        tag: e.doc.tag, folder: e.folder, block: e.bytes, memory: states[k].memory, pool: states[k].pool,
        address: states[k].address, stride: states[k].stride, range: states[k].bytes,
      }),
    }
    return part
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2)
  try {
    if (command === 'records' && (!args.length || (args.length === 1 && args[0] === '--check'))) {
      const stale = writeRecords(root, args[0] === '--check')
      if (args[0] === '--check') {
        if (stale.length) {
          console.error('Stale: ' + stale.join(', ') + '. Run node scripts/dt2-effects.mjs records.')
          process.exit(1)
        }
        console.log('The core_fx records match sdk/effects.')
      } else console.log(stale.length ? 'Wrote ' + stale.join(', ') : 'Up to date.')
    } else if (command === 'build' && args.length === 2 && args[0] === '--out') {
      const part = await buildEffects(root)
      writeFileSync(args[1], JSON.stringify(part, null, 1) + '\n')
      const hex = n => '0x' + n.toString(16)
      for (const entry of part.layout.filter(Boolean)) {
        console.error(entry.tag + ' ' + entry.folder + ': ' + entry.block + ' bytes a block, ' + (entry.pool === 'send'
          ? 'its own block in L2 at ' + hex(entry.address) : 'the ' + entry.pool.toUpperCase() + ' pool (' + entry.stride + ' bytes a block from ' + hex(entry.address) + ')'))
      }
      const { DT2_INSERT_SHARC: S } = await import('../src/engine/elekloader/dt2-effects.ts')
      const l1 = part.state.filter(r => r.address < S.l2State), l2 = part.state.filter(r => r.address >= S.l2State)
      const top = (ranges, from) => Math.max(from, ...ranges.map(r => r.address + r.bytes))
      for (const r of part.state) console.error('state range ' + hex(r.address) + '-' + hex(r.address + r.bytes) + ' (' + r.bytes + ' bytes)')
      console.error('L1 state: ' + (top(l1, S.l1State) - S.l1State) + ' bytes used, ' + (S.l1End - top(l1, S.l1State)) + ' left; L2 state: ' +
        (top(l2, S.l2State) - S.l2State) + ' bytes used, ' + (S.end - top(l2, S.l2State)) + ' left of ' + (S.end - S.l2State))
    } else if (command === 'captures' && !args.length) {
      const listings = readListings(root), listed = new Set(listings.map(effect => effect.id))
      for (const { folder } of readEffects(root).filter(e => e.doc.sound && !listed.has(e.folder))) console.log(folder + ': no listing.json yet (sdk/effects/README.md#library-page)')
      let owed = 0
      for (const effect of listings) for (const show of capturesOwed(effect)) {
        owed++
        console.log(effect.id + ' ' + show + ': public/base/dt2-fx/' + effect.id + '-' + show + '.png (' + { insert: 'the FX page with ' + effect.listName + ' on the track', setup: 'FX Setup with ' + effect.listName + ' picked', send: 'a send page holding ' + effect.listName }[show] + ')')
      }
      console.log(owed ? owed + ' unit capture' + (owed === 1 ? '' : 's') + ' owed.' : 'Every listed effect has its unit captures.')
    } else {
      console.error('Usage: node scripts/dt2-effects.mjs records [--check] | build --out FILE | captures')
      process.exit(2)
    }
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
