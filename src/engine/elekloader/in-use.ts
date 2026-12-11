// SPDX-License-Identifier: GPL-3.0-or-later
// Before a sync sends anything: where the Octatrack would refuse it because a track still uses a module it changes or
// removes (the base's IN USE request, elekloader/in_use.h, base 0.8.5 on), in the musician's words.
import { InUseHow, type InUseAnswer } from './upload-usb.ts'

/** The loader's refusals IN USE reports (loader.h runtime_refusal): a track or Part uses it, or a window of it is open. */
export const IN_USE_REFUSAL = 7, UI_OPEN_REFUSAL = 11

/** A change's package as the unit sees it: the module's runtime id (hex, as INVENTORY lists it) and whether the change
 * takes it out (a removal package: no image, hooks, sites or DSP code) or replaces it. Undefined for anything else. */
export function packageTarget(data: Uint8Array): { module: string; how: number } | undefined {
  if (data.length < 32 || String.fromCharCode(...data.subarray(0, 4)) !== 'MWRM') return undefined
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), abi = view.getUint16(4)
  const removed = !view.getUint32(8) && !view.getUint32(20) && !view.getUint32(24) && (abi < 5 || data.length < 36 || !view.getUint32(32))
  return { module: view.getUint32(28).toString(16).padStart(8, '0'), how: removed ? InUseHow.removed : InUseHow.replaced }
}

/** What the base said holds one module this sync changes: its name, the change and the answer. */
export interface InUseFinding { name: string; how: number; answer: InUseAnswer }

const list = (items: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(items)
const bits = (byte: number) => Array.from({ length: 8 }, (_, t) => t).filter(t => byte >> t & 1)

/** One finding in the musician's words: which track, slot or Part, and what to do before syncing again. */
export function inUseFindingText({ name, how, answer }: InUseFinding): string {
  const change = how === InUseHow.removed ? 'removes' : 'updates'
  if (answer.effect && answer.slots) {
    const places = Array.from({ length: 16 }, (_, i) => i).filter(i => answer.slots >> i & 1).map(i => ({ track: i % 8 + 1, slot: i < 8 ? 1 : 2 }))
    if (places.length === 1) {
      const { track, slot } = places[0]
      return `Track ${track} runs ${name} as its FX${slot} effect, and this sync ${change} it. Pick another effect for FX${slot} on Track ${track}, then sync again.`
    }
    const shown = places.slice(0, 4).map(({ track, slot }) => `FX${slot} on Track ${track}`)
    return `${name} runs as ${list(places.length > 4 ? [...shown, `${places.length - 4} more`] : shown)} in the current Part, and this sync ${change} it. Pick other effects there, then sync again.`
  }
  if (answer.inParts) {
    const places = answer.parts.flatMap((byte, i) => bits(byte).map(t => ({ part: i % 4 + 1, saved: i >= 4, track: t + 1 })))
    const parts = [...new Set(places.map(place => place.part))].sort()
    const where = places.slice(0, 3).map(({ part, saved, track }) => `Track ${track} in Part ${part}${saved ? ' (its saved copy)' : ''}`)
    const more = places.length > 3 ? ` and ${places.length - 3} more` : ''
    return `${name} is still the machine on ${list(where)}${more} of this bank, and this sync ${change} it. ` +
      `Give ${places.length === 1 ? 'that track' : 'those tracks'} another machine and save ${parts.length === 1 ? `Part ${parts[0]}` : 'those Parts'}, then sync again.`
  }
  if (answer.page) return `A page or window of ${name} is still open on the Octatrack, and this sync ${change} it. Close it, then sync again.`
  return `The Octatrack is still using ${name}, and this sync ${change} it. Stop using it there (leave its page or pick something else where it is set), then sync again.`
}

/** The sync's notice when the base said something it changes is in use: nothing was sent. */
export function inUseBeforeSyncText(findings: readonly InUseFinding[]): string {
  const shown = findings.slice(0, 3).map(inUseFindingText)
  return [...shown, ...(findings.length > 3 ? [`${findings.length - 3} more modules are in use too.`] : []), 'Nothing was sent.'].join(' ')
}
