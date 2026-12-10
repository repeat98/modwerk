// SPDX-License-Identifier: GPL-3.0-or-later
import { DIGITAKT_MK2 } from '../elektron/devices.ts'
import { Syx, packMain, verify, write } from '../elektron/syx-container.ts'
import {
  buildDt2RenderSection, combineDt2Plans, DT2_ADDED_TYPES, DT2_FILTER_END, DT2_FIRST_ADDED_FILTER, DT2_FIRST_ADDED_TYPE, DT2_MACHINE_KNOBS_AT,
  DT2_FILTER_SLOTS, DT2_MACHINE_TYPES_AT, planDt2FilterDispatch, planDt2FilterTable, planDt2FrameReceive, planDt2MachinePlayers,
  planDt2MachineSelectors, unpackDt2SharcSection, type Dt2FilterRoutine, type Dt2MachinePlayer, type Dt2RenderPlan,
} from '../elektron/dt2-sharc.ts'
import { ELE3_DEVICES } from '../elektron/ele3.ts'
import { parseElemod, type ParsedMod } from '../elektron/elemod.ts'
import { sharcProgramCounter } from '../elektron/sharc-asm.ts'
import { preflightBuild } from './digi-preflight.ts'

const MACHINE = 'digitakt-ii'
const SHARC_SECTION = 7

/** Compose a private render test image from a kit build and a base-owned SHARC plan. */
export async function buildDt2RenderFirmware(
  stockBytes: Uint8Array,
  kitBuildBytes: Uint8Array,
  mods: readonly ParsedMod[],
  plan: Dt2RenderPlan,
) {
  await preflightBuild(MACHINE, stockBytes, kitBuildBytes, mods)
  const stock = new Syx(stockBytes)
  if (!DIGITAKT_MK2.releases.some(release => release.syxSha256 === stock.sha256)) {
    throw new Error('The stock file does not match a pinned Digitakt II release')
  }
  const mainSection = DIGITAKT_MK2.mainSection
  const kitBuild = new Syx(kitBuildBytes)
  const mainImage = kitBuild.section(mainSection)
  verify(kitBuildBytes, stock, mainImage, DIGITAKT_MK2, kitBuild.version)

  const sharc = unpackDt2SharcSection(stock.stored.get(SHARC_SECTION))
  const render = await buildDt2RenderSection(sharc, plan)
  // This parsed view is local. Its container remains the original stock bytes so the kit
  // authenticates the stock seal before writing and verifies the new seal after writing.
  stock.stored.set(SHARC_SECTION, packMain(render))
  const output = write(stock, kitBuild.stored.get(mainSection)!, DIGITAKT_MK2, kitBuild.version)
  verify(output, stock, mainImage, DIGITAKT_MK2, kitBuild.version)
  const facts = await preflightBuild(MACHINE, stockBytes, output, mods, ELE3_DEVICES[MACHINE], plan)
  return { output, facts }
}

/** The sound-chip part a machine module carries in its package (`build.dt2_sharc`, version 2): its code and data at
 * fixed L2 addresses (each range claimed on the agent board as a dsp-region; `code` marks the instruction blocks) and
 * the voice player of each machine type it adds. Addresses are loader byte addresses; `entry` is the player's
 * short-word program counter, inside one of the part's own code blocks. */
export type Dt2SharcPart = {
  module: string
  allocations: { address: number; bytes: Uint8Array; code: boolean }[]
  players: Dt2MachinePlayer[]
  /** Filter routines (`filters`: {type, entry}), each for a filter type the module registers in core_filters. */
  filters?: Dt2FilterRoutine[]
  /** `cost`: the part's worst case in sound-chip instructions per 32-sample block over the stock work it replaces, at
   * the voices it can really hold: a machine over a playing stock SAMPLE voice (about 3,600 a block), a filter over its
   * stand-in's stock filter case, an effect all of its own. Required for a part with filter routines. */
  cost?: number
}

/** One figure for everything modules add to the sound chip in a block: machine players, filter routines and effects
 * count against it together (owner, 25 November 2026: the effect slot's cap; set again after a unit cycle count). */
export const DT2_SHARC_BUDGET = 60_000

/** The set's declared sound-chip cost, refused past DT2_SHARC_BUDGET. A part with filter routines must declare its
 * cost; a machine part released before the budget existed and declaring none is listed as uncounted. */
export function dt2SharcCost(parts: readonly Dt2SharcPart[]): { total: number; uncounted: string[] } {
  let total = 0
  const uncounted: string[] = []
  for (const part of parts) {
    if (!part.cost) {
      if (part.filters?.length) throw new Error(part.module + ': its filter routine declares no sound-chip cost above 0 (build.dt2_sharc cost)')
      if (part.cost === 0) continue
      uncounted.push(part.module)
      continue
    }
    total += part.cost
  }
  if (total > DT2_SHARC_BUDGET) {
    throw new Error('The chosen modules need ' + total + ' sound-chip instructions a block, past the ' + DT2_SHARC_BUDGET + ' they share')
  }
  return { total, uncounted }
}

/** A machine a module registers in the base's core_machines table: its type (7-10) and the stock type it stands for. */
export type Dt2Machine = { module: string; type: number; standsFor: number }

// L2 the base keeps for its own sound-chip parts: the selector table, the player and frame registry slots, the player
// dispatcher and its data, and the frame receiver and its data. A player reads the samples per sixteenth step at
// `stepSamples`: the 1X step, then tracks 1-16 at their speeds (17 words), then `viewTrack` (0-15, 16 for none): the
// track whose voice a player posts in the 32 words at `view` (its own magic first, then that track), which reach the
// ColdFire as core_machine_view. These parts are the same for every set of modules; only the slots and the selector
// words for types 7-10 follow the set.
export const DT2_BASE_SHARC = {
  selectors: 0x200c0100, playerSlots: 0x200c0f00, frameSlots: 0x200c0f80, dispatcher: 0x200c1000, dispatcherData: 0x200c2000,
  wire: 0x200c2800, wireData: 0x200c2c00,
  stepSamples: 0x200c2c20, viewTrack: 0x200c2c64, view: 0x200c2c68, trackTypes: 0x200c2c00 + 4 * DT2_MACHINE_TYPES_AT,
  trackKnobs: 0x200c2c00 + 4 * DT2_MACHINE_KNOBS_AT,
  end: 0x200c3000,
  // The effect slot's range (0x200c3000-0x200c4000, proposal #2146) lies between; then the filter types' parts.
  // The table answers indices -128 to 255 (0x600 bytes), so the slots and dispatcher follow it.
  filterTable: 0x200c4000, filterSlots: 0x200c4600, filterDispatcher: 0x200c4640, filterEnd: 0x200c4800,
}

const base64 = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0))
const byteAddress = (pc: number) => 0x20000000 + (pc - 0xb80000) * 2

/** The module's sound-chip part, or null when its package has none. Throws on a malformed part, and on a player
 * entry outside the part's own code. */
export function readDt2SharcPart(name: string, document: unknown): Dt2SharcPart | null {
  const part = (document as { build?: { dt2_sharc?: unknown } } | null)?.build?.dt2_sharc as
    { version?: unknown; allocations?: unknown; players?: unknown } | undefined
  // Version 1 is the render-hook format of the sidechain work, composed by its own path, not a machine part.
  if (part === undefined || part?.version === 1) return null
  if (!part || part.version !== 2 || !Array.isArray(part.allocations) || !Array.isArray(part.players)) {
    throw new Error(name + ': unsupported sound-chip part')
  }
  const allocations = part.allocations.map(entry => {
    const { address, data, code } = entry as { address?: unknown; data?: unknown; code?: unknown }
    if (!Number.isInteger(address) || typeof data !== 'string' || typeof code !== 'boolean') throw new Error(name + ': malformed sound-chip allocation')
    const bytes = base64(data)
    if ((address as number) < DT2_BASE_SHARC.end && (address as number) + bytes.length > DT2_BASE_SHARC.selectors) {
      throw new Error(name + ': its sound-chip code overlaps the base\'s machine parts')
    }
    if ((address as number) < DT2_BASE_SHARC.filterEnd && (address as number) + bytes.length > DT2_BASE_SHARC.filterTable) {
      throw new Error(name + ': its sound-chip code overlaps the base\'s filter parts')
    }
    return { address: address as number, bytes, code }
  })
  const entries = (list: unknown[], what: string) => list.map(entry => {
    const { type, entry: pc } = entry as { type?: unknown; entry?: unknown }
    if (!Number.isInteger(type) || !Number.isInteger(pc)) throw new Error(name + ': malformed ' + what)
    const at = byteAddress(pc as number)
    if (!allocations.some(block => block.code && at >= block.address && at + 6 <= block.address + block.bytes.length)) {
      throw new Error(name + ': the ' + what + ' for type ' + String(type) + ' does not start in its own sound-chip code')
    }
    return { type: type as number, entry: pc as number }
  })
  const filters = (part as { filters?: unknown }).filters
  if (filters !== undefined && !Array.isArray(filters)) throw new Error(name + ': malformed filter routine')
  const cost = (part as { cost?: unknown }).cost
  if (cost !== undefined && (!Number.isInteger(cost) || (cost as number) < 0)) throw new Error(name + ': malformed sound-chip cost')
  return {
    module: name, allocations, players: entries(part.players, 'machine player'), filters: entries(filters ?? [], 'filter routine'),
    ...(cost === undefined ? {} : { cost: cost as number }),
  }
}

/** `length` bytes at `offset` of `section` in a mod. A package holds no stock bytes: where a run of a section equals
 * the stock image, the package copies it from there, and a short record can fall in such a run (the development base's
 * test machine does). Those bytes come from `stockMain`, the stock main image; without it such a range is unreadable. */
function sectionRange(mod: ParsedMod, section: string, offset: number, length: number, stockMain?: Uint8Array): Uint8Array | null {
  const found = mod.sections[section as keyof ParsedMod['sections']]
  if (!found || !('parts' in found) || offset < 0) return null
  const out = new Uint8Array(length)
  let at = 0, filled = 0
  for (const part of found.parts) {
    const size = part.kind === 'hex' ? part.bytes.length : part.length
    const from = Math.max(offset, at), to = Math.min(offset + length, at + size)
    if (from < to) {
      if (part.kind === 'stock' && !stockMain) return null
      const source = part.kind === 'hex' ? part.bytes : stockMain!.subarray(part.addr - DIGITAKT_MK2.mainLoad, part.addr - DIGITAKT_MK2.mainLoad + part.length)
      if (source.length !== size) return null
      out.set(source.subarray(from - at, to - at), from - offset)
      filled += to - from
    }
    at += size
  }
  return filled === length ? out : null
}

/** The machines a module registers: each core_machines entry is a pointer to its struct dt2_machine record
 * (mk2/machines.h), whose first two big-endian words are the type and the stock type it stands for. `stockMain` is
 * the stock main image, for a record the package copies from it. */
export function dt2RegisteredMachines(name: string, mod: ParsedMod, stockMain?: Uint8Array): Dt2Machine[] {
  return dt2RegisteredRecords(name, mod, 'core_machines', stockMain)
}

/** The filter types a module registers in core_filters (struct dt2_filter, mk2/filters.h): the same two leading words. */
export function dt2RegisteredFilters(name: string, mod: ParsedMod, stockMain?: Uint8Array): Dt2Machine[] {
  return dt2RegisteredRecords(name, mod, 'core_filters', stockMain)
}

function dt2RegisteredRecords(name: string, mod: ParsedMod, table: 'core_machines' | 'core_filters', stockMain?: Uint8Array): Dt2Machine[] {
  return mod.contribute.filter(entry => entry.to === table).map(entry => {
    const reloc = entry.relocs.find(item => item.offset === 0 && item.type === 'abs32')
    let section: string | undefined, offset = reloc?.addend ?? 0
    if (reloc?.target.startsWith('sym:')) {
      const symbol = mod.symbols.get(reloc.target.slice(4))
      if (symbol && symbol[0] !== 'abs') { section = symbol[0]; offset += symbol[1] }
    } else if (reloc?.target.startsWith('sec:')) section = reloc.target.slice(4)
    const bytes = section ? sectionRange(mod, section, offset, 8, stockMain) : null
    if (!bytes) throw new Error(name + ': a ' + table + ' entry whose record cannot be read')
    const view = new DataView(bytes.buffer, bytes.byteOffset, 8)
    return { module: name, type: view.getUint32(0), standsFor: view.getUint32(4) }
  })
}

/** The base's sound-chip parts for the registered machines, their modules' players and any frame receivers, plus the
 * modules' own allocations, as one plan; null when the set registers no machine and brings no sound-chip part or frame
 * receiver (the sound chip then stays stock). Types 7-10 get the selector of the stock type each stands for. */
export async function planDt2MachineParts(
  sharc: Uint8Array, machines: readonly Dt2Machine[], parts: readonly Dt2SharcPart[], frameReceivers: readonly number[] = [],
  filters: readonly Dt2Machine[] = [],
): Promise<Dt2RenderPlan | null> {
  dt2SharcCost(parts)
  const filterTypes = filters.map(filter => filter.type)
  if (new Set(filterTypes).size !== filterTypes.length) throw new Error('Two modules register the same filter type')
  for (const filter of filters) {
    if (!Number.isInteger(filter.type) || filter.type < DT2_FIRST_ADDED_FILTER || filter.type >= DT2_FILTER_END) {
      throw new Error(filter.module + ': filter type ' + filter.type + ' is not one of 7-126')
    }
    if (!Number.isInteger(filter.standsFor) || filter.standsFor < 0 || filter.standsFor > 5) {
      throw new Error(filter.module + ': filter type ' + filter.type + ' stands for ' + filter.standsFor + ', not a stock filter type')
    }
  }
  const routines = parts.flatMap(part => (part.filters ?? []).map(routine => {
    if (!filters.some(filter => filter.module === part.module && filter.type === routine.type)) {
      throw new Error(part.module + ': a filter routine for type ' + routine.type + ', which it does not register in core_filters')
    }
    return routine
  })).sort((a, b) => a.type - b.type)
  if (routines.length > DT2_FILTER_SLOTS) throw new Error('More than ' + DT2_FILTER_SLOTS + ' filter routines in one set')
  const stockFields = [1, 3, 2, 4, 5, 6] // the stock filter table's words (checked by hash in planDt2FilterTable)
  const filterPlan = filters.length ? combineDt2Plans(
    await planDt2FilterTable(sharc, DT2_BASE_SHARC.filterTable, filters, routines.map(r => r.type)),
    routines.length ? await planDt2FilterDispatch(sharc, DT2_BASE_SHARC.filterDispatcher, DT2_BASE_SHARC.filterSlots, routines,
      routines.map(r => stockFields[filters.find(f => f.type === r.type)!.standsFor])) : null,
  ) : null
  const machineParts = parts.filter(part => part.players.length || (part.allocations.length && !part.filters?.length))
  if (!machines.length && !machineParts.length && !frameReceivers.length) {
    return combineDt2Plans(filterPlan, ...parts.map(part => ({ allocations: part.allocations.map(({ address, bytes }) => ({ address, bytes })) })))
  }
  for (const machine of machines) {
    if (!Number.isInteger(machine.type) || machine.type < DT2_FIRST_ADDED_TYPE || machine.type >= DT2_FIRST_ADDED_TYPE + DT2_ADDED_TYPES) {
      throw new Error(machine.module + ': machine type ' + machine.type + ' is not one of 7-10')
    }
    if (!Number.isInteger(machine.standsFor) || machine.standsFor < 0 || machine.standsFor > 6) {
      throw new Error(machine.module + ': machine type ' + machine.type + ' stands for ' + machine.standsFor + ', not a stock type')
    }
  }
  const types = machines.map(machine => machine.type)
  if (new Set(types).size !== types.length) throw new Error('Two modules register the same machine type')
  const players = parts.flatMap(part => part.players.map(player => {
    if (!machines.some(machine => machine.module === part.module && machine.type === player.type)) {
      throw new Error(part.module + ': a player for type ' + player.type + ', which it does not register in core_machines')
    }
    return player
  }))
  const standsFor = Array.from({ length: DT2_ADDED_TYPES }, (_, k) => machines.find(machine => machine.type === DT2_FIRST_ADDED_TYPE + k)?.standsFor ?? 0)
  const selectors = await planDt2MachineSelectors(sharc, DT2_BASE_SHARC.selectors, standsFor)
  const dispatcher = await planDt2MachinePlayers(sharc, DT2_BASE_SHARC.dispatcher, DT2_BASE_SHARC.dispatcherData,
    DT2_BASE_SHARC.playerSlots, players, DT2_BASE_SHARC.trackTypes)
  const receive = await planDt2FrameReceive(sharc, DT2_BASE_SHARC.wire, DT2_BASE_SHARC.wireData, DT2_BASE_SHARC.frameSlots,
    frameReceivers.map(sharcProgramCounter))
  return combineDt2Plans(selectors, dispatcher, receive, filterPlan, ...parts.map(part => ({ allocations: part.allocations.map(({ address, bytes }) => ({ address, bytes })) })))
}

/** The selected packages' machines and sound-chip parts, read from their documents. */
export function readDt2MachineSet(documents: readonly { name: string; document: unknown }[], stockMain?: Uint8Array) {
  const parsed = documents.map(({ name, document }) => ({ name, mod: parseElemod(document as Record<string, unknown>, name) }))
  const machines = parsed.flatMap(({ name, mod }) => dt2RegisteredMachines(name, mod, stockMain))
  const filters = parsed.flatMap(({ name, mod }) => dt2RegisteredFilters(name, mod, stockMain))
  const parts = documents.map(({ name, document }) => readDt2SharcPart(name, document)).filter((part): part is Dt2SharcPart => part !== null)
  return { machines, parts, filters }
}

/** A finished kit build with the base's sound-chip parts and the selected modules', checked by the preflight with that
 * plan; null when no selected module registers a machine or carries a sound-chip part, so the kit build stands as it
 * is. The website's preflight and scripts/link-image.mjs both compose through this, so the same stock file, packages
 * and version give the same image. */
export async function composeDt2MachineBuild(stockBytes: Uint8Array, kitBuildBytes: Uint8Array, mods: readonly ParsedMod[],
  documents: readonly { name: string; document: unknown }[]) {
  const stock = new Syx(stockBytes)
  const { machines, parts, filters } = readDt2MachineSet(documents, stock.section(DIGITAKT_MK2.mainSection))
  if (!machines.length && !parts.length && !filters.length) return null
  const sharc = unpackDt2SharcSection(stock.stored.get(SHARC_SECTION))
  const plan = await planDt2MachineParts(sharc, machines, parts, [], filters)
  return plan ? buildDt2RenderFirmware(stockBytes, kitBuildBytes, mods, plan) : null
}
