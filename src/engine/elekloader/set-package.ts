// SPDX-License-Identifier: GPL-3.0-or-later
// MWMS v1 and v2, sdk/runtime/loader/set_package.h. One offer and one Keep for all changes.
import { digestBytes, UPLOAD_MAX_BYTES } from './upload-wire.ts'
import { sha256 } from '../elektron/bytes.ts'
import frameCosts from '../../../sdk/machines/octatrack/frame-costs.json' with { type: 'json' }

/** v2's table entry: a module's package id and what it adds to the longest frame, per mille: each further instance
 * (`use`), on top for the Part's first (`wake`), and installed on no track or slot (`rest`). */
export interface FrameCost { module: number; use: number; wake: number; rest: number }
/** The base's own figures travel as these pseudo module ids (status.c), after every package id: a sample track's share,
 * the line, the stock reserve for a pattern whose busiest step trigs 0 to 8 tracks, the reserve's margin and its floor,
 * what each further track that trigs off that step adds, and the margin on a pattern's own measured stock; first, what
 * an open USB stream adds to the frame interrupt's work (to a computer, and both ways, then by width: up to 2, 4, 8, 16
 * and 20 channels), ids below those. */
/** machine_registry.c PRICE_BIT: a machine's price travels under its module id with this bit flipped. */
export const PRICE_BIT = 0x80000000
/** machine_registry.c PAUSED_BIT: what a machine's track costs playing silent travels under its module id with this bit flipped. */
export const PAUSED_BIT = 0x40000000
export const STOCK_IDS = { stream: 0xffffffe0, streamDuplex: 0xffffffe1, streamByWidth: 0xffffffe2, trackStock: 0xfffffff1, line: 0xfffffff2, reserveBySteps: 0xfffffff3, reserveMargin: 0xfffffffc, reserveFloor: 0xfffffffd, trackPlay: 0xfffffffe, measuredMargin: 0xffffffff } as const
type Stock = { stream?: number; streamDuplex?: number; streamByWidth?: readonly number[]; trackStock: number; line: number; reserveBySteps: readonly number[]; reserveMargin: number; reserveFloor: number; trackPlay: number; measuredMargin: number }
type Cost = { first: number; each: number; rest?: number; price?: number; paused?: number }
/** What a module's earlier, dearer version costs, for a unit that keeps it (frame-costs.json `earlier`), by module id. */
export const EARLIER_COSTS: Readonly<Record<string, Cost>> = frameCosts.earlier
/** The measured costs (sdk/machines/octatrack/frame-costs.json, percent: `first` alone, `each` further, `rest` installed
 * and unused, and the base's `stock`) as v2 sends them, by id ascending. `earlier`: the modules the unit keeps at their earlier
 * version, priced as that. */
export function frameCostTable(costs: Record<string, Cost> = frameCosts.costs, stock: Stock | null = frameCosts.stock, earlier: readonly string[] = []): FrameCost[] {
  const modules = Object.entries({ ...costs, ...Object.fromEntries(earlier.map(id => [id, EARLIER_COSTS[id]])) }).flatMap(([id, cost]) => {
    const module = new DataView(sha256(new TextEncoder().encode(id)).buffer).getUint32(0) // build.py module_id()
    const entry = { module, use: Math.round(cost.each * 10), wake: Math.max(0, Math.round(cost.first * 10) - Math.round(cost.each * 10)),
      rest: Math.max(0, Math.round((cost.rest ?? 0) * 10)) }
    // A machine's measured whole-track price, for the Part budget (machine_registry.c cpu_price): its id with PRICE_BIT.
    // ... and what its track costs playing silent, which the base nets from a hushed pattern's frames: PAUSED_BIT.
    return [entry, ...(cost.price === undefined ? [] : [{ module: (module ^ PRICE_BIT) >>> 0, use: Math.round(cost.price * 10), wake: 0, rest: 0 }]),
      ...(cost.paused === undefined ? [] : [{ module: (module ^ PAUSED_BIT) >>> 0, use: Math.round(cost.paused * 10), wake: 0, rest: 0 }])]
  })
  if (modules.some(m => m.module >= 0xffffffe0)) throw new Error('A module id collides with the base\'s own figures.') // 0xffffffe0 and up are the base's
  if (new Set(modules.map(m => m.module)).size !== modules.length) throw new Error('A machine\'s price or paused id collides with a module id.')
  if (stock && stock.reserveBySteps.length !== 9) throw new Error('The stock reserve needs a figure for 0 to 8 tracks on a step.')
  if (stock?.streamByWidth && stock.streamByWidth.length !== 5) throw new Error('A stream needs a figure for up to 2, 4, 8, 16 and 20 channels.')
  const own = stock ? [
    ...(stock.stream === undefined ? [] : [{ module: STOCK_IDS.stream, use: Math.round(stock.stream * 10), wake: 0, rest: 0 }]),
    ...(stock.streamDuplex === undefined ? [] : [{ module: STOCK_IDS.streamDuplex, use: Math.round(stock.streamDuplex * 10), wake: 0, rest: 0 }]),
    ...(stock.streamByWidth ?? []).map((figure, n) => ({ module: STOCK_IDS.streamByWidth + n, use: Math.round(figure * 10), wake: 0, rest: 0 })),
    { module: STOCK_IDS.trackStock, use: Math.round(stock.trackStock * 10), wake: 0, rest: 0 },
    { module: STOCK_IDS.line, use: Math.round(stock.line * 10), wake: 0, rest: 0 },
    ...stock.reserveBySteps.map((figure, n) => ({ module: STOCK_IDS.reserveBySteps + n, use: Math.round(figure * 10), wake: 0, rest: 0 })),
    { module: STOCK_IDS.reserveMargin, use: Math.round(stock.reserveMargin * 10), wake: 0, rest: 0 },
    { module: STOCK_IDS.reserveFloor, use: Math.round(stock.reserveFloor * 10), wake: 0, rest: 0 },
    { module: STOCK_IDS.trackPlay, use: Math.round(stock.trackPlay * 10), wake: 0, rest: 0 },
    { module: STOCK_IDS.measuredMargin, use: Math.round(stock.measuredMargin * 10), wake: 0, rest: 0 },
  ] : []
  return [...modules.sort((a, b) => a.module - b.module), ...own]
}
/** set_package.h RUNTIME_SET_COSTS. */
export const SET_COSTS = 128

/** set_package.h RUNTIME_SET_CHANGES and journal.h RUNTIME_JOURNAL_ROWS: the Octatrack base's 128 installed modules. */
export const SET_CHANGES = 128
/** The newest package ABI the base's set parser takes (loader.h RUNTIME_ABI, set_package.h). */
export const SET_MAX_ABI = 10
/** `costs`: v2, for a base with RuntimeFeature.frameCosts; without, v1. */
export function encodeModuleSet(base: string, baseline: string, packages: readonly Uint8Array[], costs?: readonly FrameCost[]): Uint8Array {
  const baseBytes = digestBytes(base), baselineBytes = digestBytes(baseline)
  if (!packages.length || packages.length > SET_CHANGES) throw new Error(`A module set needs between 1 and ${SET_CHANGES} changes.`)
  const ids = new Set<number>()
  let bytes = 80
  for (const data of packages) {
    if (data.length < 32) throw new Error('A module package is incomplete.')
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength), id = view.getUint32(28)
    if (view.getUint32(0) !== 0x4d57524d || view.getUint16(4) < 4 || view.getUint16(4) > SET_MAX_ABI || !id || ids.has(id))
      throw new Error('A module set contains an invalid or repeated module.')
    ids.add(id); bytes += 4 + Math.ceil(data.length / 4) * 4
    if (bytes > UPLOAD_MAX_BYTES) throw new Error('The module set exceeds the upload limit.')
  }
  if (costs) {
    if (costs.length > SET_COSTS || costs.some((c, i) => !(c.module > (i ? costs[i - 1].module : 0)) || c.module > 0xffffffff ||
        ![c.use, c.wake, c.rest].every(n => Number.isInteger(n) && n >= 0 && n <= 2000)))
      throw new Error('The module set\'s frame costs are invalid.')
    bytes += 4 + 12 * costs.length
    if (bytes > UPLOAD_MAX_BYTES) throw new Error('The module set exceeds the upload limit.')
  }
  const data = new Uint8Array(bytes), view = new DataView(data.buffer)
  view.setUint32(0, 0x4d574d53); view.setUint16(4, costs ? 2 : 1); view.setUint16(6, packages.length); view.setUint32(8, bytes)
  data.set(baseBytes, 16); data.set(baselineBytes, 48)
  let at = 80
  for (const pkg of packages) { view.setUint32(at, pkg.length); data.set(pkg, at + 4); at += 4 + Math.ceil(pkg.length / 4) * 4 }
  if (costs) {
    view.setUint32(at, costs.length); at += 4
    for (const c of costs) { view.setUint32(at, c.module); view.setUint16(at + 4, c.use); view.setUint16(at + 6, c.wake); view.setUint16(at + 8, c.rest); at += 12 }
  }
  return data
}

export function parseSetIdentity(view: DataView): string {
  if (view.byteLength !== 40 || view.getUint32(0) !== 0x4d575344 || view.getUint8(4) !== 1 || view.getUint8(5) !== 1 || view.getUint16(6) > SET_CHANGES)
    throw new Error('The Octatrack could not confirm its complete installed module set.')
  const bytes = new Uint8Array(view.buffer, view.byteOffset + 8, 32)
  if (bytes.every(byte => byte === 0)) throw new Error('The installed module-set identity is unknown.')
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}
