// SPDX-License-Identifier: GPL-3.0-or-later
// The builder for USB module sets: what loading a set onto an Octatrack with the Modwerk base sends. Modules the site
// publishes as runtime packages (public/octatrack-modules, made from source by `npm run octatrack:module-packages`)
// are installed from them; anything the set leaves out is removed with an empty package naming its module.
import { publishedBinding as baseBinding, publishedPackages as manifest } from './octatrack-publication.ts'
import chooser from '../assets/chooser-metadata.json' with { type: 'json' }
import siteEvents from '../../../sdk/machines/octatrack/site-events.json' with { type: 'json' }
import dspSites from '../../../sdk/machines/octatrack/dsp-sites.json' with { type: 'json' }
import { sha } from '../elektron/bytes.ts'
import { MODULES } from '../../catalog/modules.ts'
import { inventoryChanges, rememberedBases, rememberedPackages, rememberPackages, type Inventory, type InventoryTarget } from '../../config/inventory.ts'
import type { OctatrackLink, SetChange } from './octatrack-link.ts'
import { RuntimeFeature, type MissingModule, type RuntimeCapabilities } from './upload-usb.ts'
import { USB_AUDIO_LAYOUTS, USB_AUDIO_MODULE, USB_AUDIO_PACKAGED, isConfigurable, usbAudioInstallPreset, usbAudioLayout, type UsbAudioPackageKind } from '../../config/usb-audio.ts'
import { baseLayout, isPublishedBase, layoutIdentity, layoutName, MEMBER_LAYOUT, type BaseLayout } from './base-variants.ts'
import { cardSetGeneration, encodeCardSet } from './card-set.ts'
import { SET_MAX_ABI } from './set-package.ts'
import { overLimitMessage } from '../../catalog/set-limit.ts'

/** Why a set cannot be loaded over USB, in the user's words. */
export class ModuleSetError extends Error {}
export interface RuntimePackage {
  bytes: number; sha256: string; path: string; name?: string
  abi?: number; features?: number; sites?: number; copies?: number; fills?: number; installPresets?: boolean
  /** ABI 9: the base DSP features the package's DSP code needs (BASE_DSP_FEATURES) and its count of DSP claims. */
  requires?: number; claims?: number
  /** ABI 10: its hook entries, which only an engine for the base's hook sites has (a base-bound controller's). */
  entries?: number
  /** Exact IDENTIFY digest when authored code depends on this base's addresses. */
  requiredBase?: string
  /** Loader capability bits (MWCP) the package needs beyond what its records imply, such as RuntimeFeature.uiRoots for a
   * module with a window of its own: only a base that refuses to retire it while the window is open may take it. */
  requiresCapabilities?: number
}
export interface MachineVariant extends RuntimePackage {
  layout: number; current: boolean; members: { id: string; version: string }[]
}
export interface RuntimePackageManifest {
  packages: (RuntimePackage & { id: string; name: string; octabam?: boolean })[]
  groups?: { id: string; name: string; variants: MachineVariant[] }[]
  /** USB Audio as a module (docs/OCTATRACK_USB_AUDIO_MODULE.md): the configurable package and any older layouts needed to check peak memory,
   * each with the layout's number (usbAudioLayoutNumber) in its header, as the unit's inventory reports it. While no
   * layout is listed, USB Audio comes with the base in its layout (base-variants.ts), as before. */
  usbAudio?: Partial<Record<UsbAudioPackageKind, RuntimePackage>>
}
/** The layout number a USB Audio package carries (usb_audio_package.py: its source's layout define, plus one). */
export const usbAudioLayoutNumber = (kind: UsbAudioPackageKind) => kind === 'configurable' ? 11 : kind === 'configurable-0.4.2' ? 10 : kind === 'configurable-0.4.1' ? 9 : kind === 'configurable-0.4' ? 8 : kind === 'configurable-0.3' ? 7 : usbAudioLayout(kind).define + 1
const USB_AUDIO_SETTING_KEY = 0x8c3a257f // settings.c st_key("USB AUDIO")
const LAYOUT_BY_NUMBER = new Map<number, UsbAudioPackageKind>(USB_AUDIO_LAYOUTS.map(item => [item.define + 1, item.id]))
for (const kind of ['configurable', 'configurable-0.4.2', 'configurable-0.4.1', 'configurable-0.4', 'configurable-0.3'] as const) LAYOUT_BY_NUMBER.set(usbAudioLayoutNumber(kind), kind)
export class BaseUpdateRequired extends ModuleSetError {
  constructor(message = 'Update to the latest Modwerk base to sync this set.') { super(message) }
}
/** A key bus reader on a base that may not have the key bus: the same guided update. */
export class KeyBusBaseRequired extends BaseUpdateRequired {
  constructor(module: string) { super(`${module} needs the latest Modwerk base.`) }
}
/** An effect whose program changes its DSP code, on a base that may not have program areas: the same guided update. */
export class ProgramAreasBaseRequired extends BaseUpdateRequired {
  constructor(module: string) { super(`${module} needs the latest Modwerk base.`) }
}
/** USB Audio is part of the base: its layout sets the USB descriptors, so another layout is another base, sent over
 * USB like any base update (base-variants.ts). The set's modules stay; nothing is synced until it runs. */
export class BaseLayoutRequired extends BaseUpdateRequired {
  readonly layout: BaseLayout
  constructor(layout: BaseLayout) {
    super(`${layoutName(layout)} comes with the base. Install the base with this layout first.`)
    this.layout = layout
  }
}
/** A set over the site's module limit (src/catalog/set-limit.ts): it still loads and shows, but is not synced until
 * trimmed. Only the site's review and sync apply it; the catalogue itself, which the developer MCP uses, stays unlimited. */
export class SetLimitError extends ModuleSetError {}
/** The base the site publishes (sdk/machines/octatrack/base-binding.json), in each USB Audio layout. While USB sync is a
 * beta every tester runs it (owner, 15 October 2026): the site syncs nothing to an older base and guides the update instead. */
export const CURRENT_BASE: string = baseBinding.identity
export const baseOutdated = (base?: string) => !!base && !isPublishedBase(base)
/** The USB Audio layout a set asks of the base; undefined when it leaves USB Audio out (any layout's base takes it). */
export const setLayout = (target: InventoryTarget, packaged = USB_AUDIO_PACKAGED): BaseLayout | undefined =>
  !packaged && target.moduleIds.includes(USB_AUDIO_MODULE) ? target.usbAudio?.layout ?? 'tracks-main-cue' : undefined

/** A module's runtime id (sdk/runtime/loader/build.py module_id): the first four bytes of the SHA-256 of its catalogue
 * id, hex. The inventory names a module the catalogue does not know by this id. */
export const runtimeId = (id: string) => /^[0-9a-f]{8}$/.test(id) ? id : sha(new TextEncoder().encode(id)).slice(0, 8)
const BY_RUNTIME_ID = new Map(MODULES.map(module => [runtimeId(module.id), module.id]))
/** The base's identity of a running set (journal.h runtime_journal_set_digest): SHA-256 of "MWS1", three zero bytes and
 * the count, then each package's module id (big-endian) and SHA-256 in rising id order. */
export function setDigest(sums: ReadonlyMap<string, string>) {
  const rows = [...sums].sort(([a], [b]) => Number.parseInt(a, 16) - Number.parseInt(b, 16)), bytes = new Uint8Array(8 + 36 * rows.length), view = new DataView(bytes.buffer)
  bytes.set([0x4d, 0x57, 0x53, 0x31]); bytes[7] = rows.length
  rows.forEach(([id, sum], i) => { view.setUint32(8 + 36 * i, Number.parseInt(id, 16)); bytes.set(sum.match(/../g)!.map(pair => Number.parseInt(pair, 16)), 12 + 36 * i) })
  return sha(bytes)
}
/** The package that removes a module: ABI 4, no image, hooks or sites (sdk/runtime/loader/README.md). */
export function removalPackage(id: string) {
  const data = Uint8Array.from([0x4d, 0x57, 0x52, 0x4d, 0, 4, ...new Array<number>(26).fill(0)])
  new DataView(data.buffer).setUint32(28, Number.parseInt(runtimeId(id), 16))
  return data
}
const list = (items: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(items)

/** The site's exact copy of a package, including retained variants used to estimate peak memory. */
export async function fetchPackage(entry: RuntimePackage): Promise<Uint8Array> {
  // A base update relinks a package under the same path; the hash keeps the browser's cached copy of the old one out.
  const response = await fetch(import.meta.env.BASE_URL + entry.path + '?sha256=' + entry.sha256)
  const data = response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined
  if (!data || data.length !== entry.bytes || sha(data) !== entry.sha256)
    throw new ModuleSetError(`The site couldn’t fetch ${entry.name ?? 'a module package'} intact. Reload the page and try again.`)
  return data
}

const MACHINE_BITS: Record<string, number> = { poly8: 1, vector: 2, synth: 4 }
/** The Octatrack base's site events and tables (sdk/machines/octatrack/events.json, through events.py): hook words a
 * subscriber may carry after the core four, by hook index. */
export const SITE_EVENTS = siteEvents.events.length
const SITE_KINDS = siteEvents.events.map((event, i) => {
  if (event.index !== 4 + i) throw new Error('sdk/machines/octatrack/site-events.json is out of order: run events.py --write')
  return { kind: event.kind, record: (event as { record?: number }).record ?? 0 }
})
/** loader.h RUNTIME_RAISE: a raised event's hook word with this order points at a zero slot for the base's entry. */
const RAISE = 255
/** loader.h struct modwerk_take: claims and entry, the record a take event's hook word points at. */
const TAKE_RECORD = 8
/** lfo_pmtr_dest.c's collect(): an ot_lfo_pmtr_dest record with MODWERK_LFO_PMTR_MORE in its flags (the u16 at +2) chains
 * the next whole struct modwerk_lfo_pmtr_dest (16 bytes, after_store included), up to four records in all. */
const LFO_PMTR = siteEvents.events.find(event => event.event === 'ot_lfo_pmtr_dest')?.index ?? -1
const LFO_PMTR_STRUCT = 16, LFO_PMTR_RUN = 4, LFO_PMTR_MORE = 0x8000
const invalidPackage = () => new ModuleSetError('The site’s module package list is inconsistent. Reload the page before syncing.')
const bounded = (n: unknown, max: number) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max
/** Header bytes by ABI (sdk/runtime/loader/README.md): ABI 9 adds requires u16, the claim count u8 and the hook-entry count
 * u8; ABI 10 is ABI 9's header, with engines for the base's hook sites. */
const HEADERS: Record<number, number> = { 6: 68, 7: 72, 8: 76, 9: 80, 10: 80 }
/** The base DSP features an ABI 9 package may require: the key bus (dsp-sites.json), which only a base built with the
 * resident engines on demand provides (resident_engines.c's modwerk_machine_dsp_features). An ABI 9 loader alone does
 * not say so, and the capability record has no bit for it, so the site offers a reader only to the bases it knows have
 * the bus (KEY_BUS_BASES); the loader would refuse it elsewhere with a bare RUNTIME_CONFLICT. */
export const BASE_DSP_FEATURES: number = dspSites.features.find(feature => feature.name === 'keybus')?.bit ?? 0
/** Program areas (resident_engines.h MW_DSP_PROGRAMS, events.json ot_dsp_effects): an effect whose DSP code changes with
 * its program. A base feature with no ledger region, so its bit is abi9.py's UNLEDGERED, not dsp-sites.json's. The bases
 * that have them are this branch's published base in each layout, built as the key bus's are (KEY_BUS_BASES). */
export const PROGRAM_AREAS = 0x100
/** The bases with the key bus: the published one in each of its USB Audio layouts, built with the beta flags
 * (scripts/octatrack-base.mjs, --resident-on-demand); the layouts differ only in their USB descriptors. */
export const KEY_BUS_BASES: readonly string[] = [...new Set([baseBinding.identity,
  ...Object.values((baseBinding as { variants?: Record<string, string> }).variants ?? {})])]
/** loader.h RUNTIME_DSP_CLAIMS: the X/Y spans one package may claim outside its own slot; RUNTIME_DSP_HOOK_ENTRIES, an
 * engine's entries; RUNTIME_DSP_INIT_WORDS, its claims' initial words. */
const DSP_CLAIMS = 16, HOOK_ENTRIES = 8, INIT_WORDS = 4096
/** The published base's module pool (build_core.py RUNTIME_POOL_BYTES; every base before it, since 12 October 2026, has
 * 768 KiB), and the loader's records in it on the ColdFire: loader.h's runtime_module, runtime_site, runtime_dsp_claim and
 * runtime_dsp_entry, as the unit's pool readings confirm (docs/verification/2026-11-*-octatrack-module-pool-allocation.json).
 * runtime_module holds 9 bytes a hook (hook[], order[], runtime_dsp's hook_offset[]) on 187 others, 2-byte aligned on the
 * ColdFire: 736 with base 0.7's 57 site events, 754 with base 0.8's 59, 764 with 0.8.4's 60 (ot_dsp_effects). */
export const OCTATRACK_POOL_BYTES = 2048 * 1024
const poolOf = (base?: string) => isPublishedBase(base) ? OCTATRACK_POOL_BYTES : 768 * 1024
const MODULE_RECORD = (187 + 9 * (4 + SITE_EVENTS) + 1) & ~1
const SITE_RECORD = 74, CLAIM_RECORD = 12, ENTRY_RECORD = 8
function requirements(entry: RuntimePackage, group = false) {
  const abi = entry.abi ?? ('octabam' in entry && entry.octabam ? 7 : 6), sites = entry.sites ?? 0, copies = entry.copies ?? 0, fills = entry.fills ?? 0
  const requires = entry.requires ?? 0, claims = entry.claims ?? 0, entries = entry.entries ?? 0
  // An engine (ABI 10 hook entries) runs only for a controller its base trusts, so only a base-bound package has one.
  if (![6, 7, 8, 9, 10].includes(abi) || !bounded(sites, 128) || !bounded(copies, 128) || !bounded(fills, 64) ||
      !bounded(entry.features ?? 0, 65535) || !bounded(entry.requiresCapabilities ?? 0, 65535) || (abi < 8 && fills) || (abi < 7 && copies) ||
      !bounded(requires, 65535) || !bounded(claims, DSP_CLAIMS) || (abi < 9 && (requires || claims)) || (requires & ~(BASE_DSP_FEATURES | PROGRAM_AREAS)) ||
      !bounded(entries, HOOK_ENTRIES) || (entries && (abi < 10 || entry.requiredBase === undefined)) ||
      (group && abi !== 8) || (entry.requiredBase !== undefined && (typeof entry.requiredBase !== 'string' || !/^[0-9a-f]{64}$/.test(entry.requiredBase))) ||
      (abi >= 7 && [entry.features, entry.sites, entry.copies, ...(abi >= 8 ? [entry.fills] : []), ...(abi >= 9 ? [entry.requires, entry.claims] : []),
        ...(abi >= 10 ? [entry.entries] : [])].some(value => value === undefined)))
    throw invalidPackage()
  // Required features follow the actual record types even if a manifest accidentally omits a bit.
  const features = (entry.features ?? 0) | (sites ? RuntimeFeature.sites : 0) | (copies ? RuntimeFeature.stockCopies : 0) |
    (fills ? RuntimeFeature.fills : 0) | (group ? RuntimeFeature.machineGroups : 0) | (entry.requiresCapabilities ?? 0)
  return { abi, sites, copies, fills, features, requires, claims, entries }
}
/** Two ABI 9 claims meet as the loader says (loader.c claims_meet): the same core (an ABI 10 claim on both cores, core 2,
 * meets either) and space, or both in the window both cores see (at or past 0x30000, whatever the space), with a word in
 * common. */
type DspClaim = { space: number; core: number; address: number; words: number }
const claimsMeet = (a: DspClaim, b: DspClaim) => (a.address >= 0x30000 && b.address >= 0x30000 ||
  (a.core === b.core || a.core === 2 || b.core === 2) && a.space === b.space) && a.address < b.address + b.words && b.address < a.address + a.words
/** The manifest and fetched header must agree before anything is staged, including installed packages used for memory estimates. */
function checkPackage(entry: RuntimePackage, data: Uint8Array, id: string, variant?: MachineVariant, layout?: number, moduleRecord = MODULE_RECORD) {
  const fail = () => { throw invalidPackage() }, want = requirements(entry, !!variant)
  if (data.length !== entry.bytes || sha(data) !== entry.sha256 || data.length < 68) fail()
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), abi = view.getUint16(4)
  const header = HEADERS[abi] ?? fail()
  if (view.getUint32(0) !== 0x4d57524d || abi !== want.abi || data.length < header ||
      view.getUint32(28) !== Number.parseInt(runtimeId(id), 16) || view.getUint32(24) !== want.sites ||
      (abi >= 7 ? view.getUint32(68) : 0) !== want.copies || (abi >= 8 ? view.getUint32(72) : 0) !== want.fills) fail()
  // ABI 9: requires and the claim count as the manifest says, no hook entries (an ABI 9 base has no hook slots);
  // ABI 10: and the hook-entry count.
  if (abi >= 9 && (view.getUint16(76) !== want.requires || data[78] !== want.claims || data[79] !== want.entries)) fail()
  const flags = view.getUint16(6), image = view.getUint32(8), bss = view.getUint32(12), relocations = view.getUint32(16), hooks = view.getUint32(20)
  // Hooks 0-3 are the core handlers; an ABI 8 package that subscribes to the base's site events (feature 128) adds one
  // word per event of sdk/machines/octatrack/events.json after them: its order in the top byte, its handler below.
  const subscriber = abi >= 8 && (want.features & RuntimeFeature.siteEvents) !== 0
  // build_core.py RUNTIME_IMAGE_BYTES and RUNTIME_MODULE_BYTES. shortcut: a base before the 2 MiB pool takes 128 and
  // 288 KiB and refuses a larger package only once it is sent (RUNTIME_MALFORMED, the set rolled back); ask for the base
  // update here once such a package is published without a need the base update already covers (program areas).
  if (flags & ~(abi >= 8 ? 7 : 3) || image > 262144 || image + bss > 524288 || relocations > 2048 || hooks > (subscriber ? 4 + SITE_EVENTS : 4) ||
      view.getUint32(32) > 4096 || view.getUint16(36) > 256 || header + 4 * hooks + image + 4 * relocations > data.length) fail()
  if (variant) {
    const mask = variant.members.reduce((value, member) => value | MACHINE_BITS[member.id], 0), start = header + 4 * hooks
    if (flags !== 4 || bss || hooks || view.getUint32(32) || image < 16 || view.getUint16(66) !== variant.layout ||
        view.getUint32(start) !== 0x4d574d47 || data[start + 4] !== 1 || data[start + 5] !== mask ||
        data.subarray(start + 6, start + 16).some(byte => byte !== 0)) fail()
  } else if (flags & 4) fail() // a group cannot masquerade as one ordinary module
  if (layout !== undefined && view.getUint16(66) !== layout) fail() // a USB Audio package names its layout
  const imageStart = header + 4 * hooks, imageRelocations: number[] = [], changedSpans: [number, number][] = []
  const overlaps = (start: number, size: number, spans: [number, number][]) => spans.some(([at, length]) => start < at + length && at < start + size)
  let subscribed = false
  for (let i = 0; i < hooks; i++) {
    const hook = view.getUint32(header + 4 * i), handler = i < 4 ? hook : hook & 0xffffff
    if (hook !== 0xffffffff && (handler >= image || handler % 2)) fail()
    subscribed ||= i >= 4 && hook !== 0xffffffff
    if (i < 4 || hook === 0xffffffff) continue
    // As the loader: a raise asks for the base's entry in a zero 4-byte slot of the image, only on a raised event; a
    // take event's word points at a whole {claims, entry} record, a table's at a whole record of the table's size.
    const { kind, record } = SITE_KINDS[i - 4] ?? fail(), at = header + 4 * hooks + handler
    if (hook >>> 24 === RAISE ? kind !== 'raise' || handler + 4 > image || data.subarray(at, at + 4).some(byte => byte !== 0) :
      handler + (kind === 'take' ? TAKE_RECORD : kind === 'table' ? record : 0) > image) fail()
    // The base walks a destination's MORE run record by record: every one it reads must lie in the image, and the
    // fourth may not ask for a fifth. A MORE flag on a package's last record would otherwise read past it.
    if (i === LFO_PMTR) for (let run = 0, next = handler; ; run++, next += LFO_PMTR_STRUCT) {
      if (next + LFO_PMTR_STRUCT > image) fail()
      if (!(view.getUint16(imageStart + next + 2) & LFO_PMTR_MORE)) break
      if (run + 1 === LFO_PMTR_RUN) fail()
    }
  }
  if (subscribed !== subscriber) fail() // the manifest names the base feature its subscriptions need
  for (let i = 0; i < relocations; i++) {
    const at = view.getUint32(imageStart + image + 4 * i)
    if (at % 2 || at + 4 > image || (abi >= 7 ? i > 0 && at < imageRelocations[i - 1] + 4 :
      view.getUint32(imageStart + at) >= image + bss || overlaps(at, 4, imageRelocations.map(offset => [offset, 4])))) fail()
    imageRelocations.push(at)
  }
  let end = imageStart + image + 4 * relocations
  const sites: [number, number][] = []
  for (let i = 0; i < want.sites; i++) {
    if (end + 8 > data.length) fail()
    const address = view.getUint32(end), bytes = abi >= 7 ? view.getUint8(end + 4) & 0x7f : view.getUint16(end + 4) // bit 7: the site rests with its module (loader.h RUNTIME_SITE_RESTS)
    const keep = abi >= 7 ? view.getUint8(end + 5) : 0, checked = abi >= 7 ? view.getUint8(end + 6) : bytes
    const local = abi >= 7 ? view.getUint8(end + 7) : view.getUint16(end + 6), held = abi >= 7 ? 32 : bytes
    const length = 8 + held + bytes + 2 * local
    if (!bytes || bytes > 32 || address % 2 || bytes % 2 || address + Math.max(bytes, checked) > 0x100000000 ||
        !checked || checked > 32 || keep > Math.min(bytes, checked) || local > 8 || end + length > data.length || overlaps(address, bytes, sites)) fail()
    const relocated: [number, number][] = []
    for (let j = 0; j < local; j++) {
      const at = view.getUint16(end + 8 + held + bytes + 2 * j)
      if (at % 2 || at < keep || at + 4 > bytes || overlaps(at, 4, relocated) || view.getUint32(end + 8 + held + at) >= image + bss) fail()
      relocated.push([at, 4])
    }
    sites.push([address, bytes]); end += length
  }
  function reconstructed(offset: number, bytes: number) {
    if (!bytes || offset + bytes > image) fail()
    if (abi >= 8) {
      if (data.subarray(imageStart + offset, imageStart + offset + bytes).some(byte => byte !== 0) ||
          overlaps(offset, bytes, changedSpans) || overlaps(offset, bytes, imageRelocations.map(at => [at, 4]))) fail()
      changedSpans.push([offset, bytes])
    }
  }
  for (let i = 0; i < want.copies; i++) {
    if (end + 44 > data.length) fail()
    const offset = view.getUint32(end), address = view.getUint32(end + 4), bytes = view.getUint16(end + 8)
    if (bytes > 32 || view.getUint16(end + 10) || address + bytes > 0x100000000) fail()
    reconstructed(offset, bytes); end += 44
  }
  for (let i = 0; i < want.fills; i++) {
    if (end + 12 > data.length || !data[end + 8] || data.subarray(end + 9, end + 12).some(byte => byte !== 0)) fail()
    reconstructed(view.getUint32(end), view.getUint32(end + 4)); end += 12
  }
  // ABI 9 claims, 12 bytes each, checked as the loader checks them: space (1 X, 2 Y), core (0, 1), access (1 read,
  // 2 write, 3 both), a zero byte, address and words; one core's memory or the window, never both; none meeting another.
  // ABI 10: DSP words with no slot are an engine for the base's hook sites; its claims may be on both cores (2) and
  // carry initial words (access 4), which follow its relocations.
  const dspWords = view.getUint32(32), dspRelocations = view.getUint16(36), claims: DspClaim[] = []
  const engine = abi >= 10 && dspWords > 0 && !data[39]
  let initWords = 0
  for (let i = 0; i < want.claims; i++) {
    if (end + 12 > data.length) fail()
    const claim = { space: data[end], core: data[end + 1], address: view.getUint32(end + 4), words: view.getUint32(end + 8) }, access = data[end + 2]
    if (!dspWords || (claim.space !== 1 && claim.space !== 2) || claim.core > (engine ? 2 : 1) || !(access & 3) || access & ~(engine ? 7 : 3) ||
        data[end + 3] || !claim.words ||
        claim.address >= 0x40000 || claim.words > 0x40000 - claim.address || (claim.address < 0x30000 && claim.address + claim.words > 0x30000) ||
        claims.some(other => claimsMeet(other, claim))) fail()
    if (access & 4) initWords += claim.words
    claims.push(claim); end += 12
  }
  // ABI 10 hook entries, 8 bytes each: site, cores (1-3), exit (0, or a word of the engine), entry (a word of it). An
  // engine's header carries its price per voice in cycles (44-45, never 0) and kind (46: executed 1 or hardware 3, never
  // modeled), as loader.c checks; every other DSP descriptor byte is 0.
  const exits: number[] = [], seen = new Set<number>()
  for (let i = 0; i < want.entries; i++) {
    if (end + 8 > data.length) fail()
    const site = data[end], cores = data[end + 1], exit = view.getUint16(end + 2), at = view.getUint32(end + 4)
    if (!engine || !cores || cores > 3 || at >= dspWords || exit >= dspWords || seen.has(site)) fail()
    seen.add(site); if (exit) exits.push(exit); end += 8
  }
  if (initWords > INIT_WORDS || end + 4 * dspWords + 2 * dspRelocations + 4 * initWords !== data.length || (!dspWords && dspRelocations) ||
      (engine && (!want.entries || [38, 40, 41, 42, 43, 47, 48, 49].some(at => data[at]) || !view.getUint16(44) || (data[46] !== 1 && data[46] !== 3))) ||
      (dspWords && !engine && (view.getUint16(40) >= dspWords || view.getUint16(42) >= dspWords || !data[39] || data[39] > 3))) fail()
  for (let i = 0; i < dspWords; i++) if (view.getUint32(end + 4 * i) > 0xffffff) fail()
  for (let i = 0; i < initWords; i++) if (view.getUint32(end + 4 * dspWords + 2 * dspRelocations + 4 * i) > 0xffffff) fail()
  let previous = -1
  for (let i = 0; i < dspRelocations; i++) {
    const relocation = view.getUint16(end + 4 * dspWords + 2 * i), fixed = engine && (relocation & 0x8000) !== 0
    const at = engine ? relocation & 0x7fff : relocation
    if (at >= dspWords || at <= previous || (!fixed && view.getUint32(end + 4 * at) >= dspWords) || exits.includes(at)) fail()
    previous = at
  }
  // What the loader takes from the pool for it (loader.c prepare: head + code + tail, each in whole 16-byte lines).
  const lines = (n: number) => Math.ceil(n / 16) * 16
  return lines(moduleRecord + SITE_RECORD * want.sites) + lines(image + bss) +
    lines(((4 * dspWords + 2 * dspRelocations + 3) & ~3) + CLAIM_RECORD * want.claims + ENTRY_RECORD * want.entries + 4 * initWords)
}
/** The bytes of the base's module pool a published package takes once installed; `moduleRecord` for an older base's layout. */
export const poolExtent = (entry: RuntimePackage & { id: string }, data: Uint8Array, moduleRecord = MODULE_RECORD) =>
  checkPackage(entry, data, entry.id, undefined, undefined, moduleRecord)

/** Expand known machine groups for display, while planning replacements from their exact inventory layouts. */
export function createRuntimeCatalogue(document: RuntimePackageManifest) {
  const published = new Map(document.packages.map(entry => [entry.id, entry]))
  const publishedIds = new Set(document.packages.map(entry => runtimeId(entry.id)))
  if (published.size !== document.packages.length || publishedIds.size !== published.size) throw invalidPackage()
  for (const entry of published.values()) requirements(entry)
  const groups = document.groups ?? [], byGroup = new Map(groups.map(group => [runtimeId(group.id), group]))
  if (groups.some(group => publishedIds.has(runtimeId(group.id)))) throw invalidPackage()
  const members = new Set(groups.flatMap(group => group.variants.flatMap(variant => variant.members.map(member => member.id))))
  const selectionKey = (ids: readonly string[]) => [...ids].sort().join(',')
  if (byGroup.size !== groups.length || new Set(groups.flatMap(group => [...new Set(group.variants.flatMap(variant => variant.members.map(member => member.id)))])).size !== groups.reduce((n, group) => n + new Set(group.variants.flatMap(variant => variant.members.map(member => member.id))).size, 0))
    throw new ModuleSetError('The site’s machine packages claim overlapping members.')
  for (const group of groups) {
    const layouts = new Set<number>(), current = new Set<string>()
    for (const variant of group.variants) {
      const key = selectionKey(variant.members.map(member => member.id))
      if (!Number.isInteger(variant.layout) || variant.layout < 1 || variant.layout > 65535 || layouts.has(variant.layout) || variant.current && current.has(key) || !variant.members.length || new Set(variant.members.map(member => member.id)).size !== variant.members.length)
        throw new ModuleSetError('The site’s machine package list is inconsistent.')
      if (variant.members.some(member => !MACHINE_BITS[member.id] || !member.version)) throw invalidPackage()
      requirements(variant, true)
      layouts.add(variant.layout); if (variant.current) current.add(key)
    }
  }
  // USB Audio: a package for each layout the manifest lists, or else with the base, in its layouts (base-variants.ts).
  const audio = document.usbAudio ?? {}, audioLayouts = Object.keys(audio) as UsbAudioPackageKind[], audioPackages = audioLayouts.length > 0
  if (audioLayouts.some(layout => !isConfigurable(layout) && !USB_AUDIO_LAYOUTS.some(item => item.id === layout)) || published.has(USB_AUDIO_MODULE)) throw invalidPackage()
  for (const layout of audioLayouts) requirements(audio[layout]!)
  const audioEntry = new Map<RuntimePackage, number>(audioLayouts.map(layout => [audio[layout]!, usbAudioLayoutNumber(layout)]))
  /** What the runtime packages must make the unit match: the set, without USB Audio while the base provides it. */
  const packagedTarget = (target: InventoryTarget): InventoryTarget =>
    audioPackages ? target : { ...target, moduleIds: target.moduleIds.filter(id => id !== USB_AUDIO_MODULE) }
  const ids = [...new Set([...published.keys(), ...groups.flatMap(group => group.variants.filter(variant => variant.current).flatMap(variant => variant.members.map(member => member.id))),
    ...(audioPackages || Object.keys((baseBinding as { variants?: object }).variants ?? {}).length > 1 ? [USB_AUDIO_MODULE] : [])])]
  const name = (id: string) => published.get(id)?.name ?? MODULES.find(module => module.id === id)?.name ?? id
  /** A machine package's members on the unit: `holds`, the ones this step takes out (the base refuses while a Part names
   * one: machine_admission.c `dropped`); `keeps`, the ones it updates in place (refused only while one's pages are open:
   * machine_ui_lifetime, no Part check). */
  type Step = { id: string; name: string; add?: RuntimePackage; previous?: RuntimePackage; group?: boolean; holds?: string[]; keeps?: string[] }
  function plan(target: InventoryTarget, current: Inventory) {
    const changes = inventoryChanges(current, target)
    if (changes.stockOff.length || changes.stockOn.length)
      throw new ModuleSetError('The Octatrack can’t take stock effects out of its menus over USB yet. Keep every stock effect in this module set to sync it.')
    const unpublished = changes.add.filter(id => !ids.includes(id))
    if (unpublished.length) throw new ModuleSetError(`${list(unpublished.map(name))} can’t be loaded onto the base yet. Take ${unpublished.length === 1 ? 'it' : 'them'} out of the set.`)
    const steps: Step[] = [], updates: string[] = []
    for (const group of groups) {
      const groupMembers = new Set(group.variants.flatMap(variant => variant.members.map(member => member.id)))
      const wanted = target.moduleIds.filter(id => groupMembers.has(id))
      if (wanted.length && wanted.every(id => current.offIds?.includes(id))) continue // switched off on the unit: it stays off
      // The machine package is off on the unit and the set wants none of its members: it leaves, by the package's own id.
      if (!wanted.length && !current.runtimeGroups?.some(item => item.id === group.id) && [...groupMembers].some(id => current.offIds?.includes(id))) {
        steps.push({ id: group.id, name: group.name, group: true }); continue
      }
      const records = current.runtimeGroups?.filter(item => item.id === group.id) ?? []
      if (records.length > 1) throw new ModuleSetError('The Octatrack reported more than one copy of its machine package. Reconnect and read it again.')
      const record = records[0], previous = group.variants.find(variant => variant.layout === record?.layout)
      if (record && !previous) {
        if (wanted.length || !target.moduleIds.includes(runtimeId(group.id)))
          throw new ModuleSetError('This site doesn’t have the machine package currently on your Octatrack, so it can’t safely replace it.')
        continue
      }
      const next = wanted.length ? group.variants.find(variant => variant.current && selectionKey(variant.members.map(member => member.id)) === selectionKey(wanted)) : undefined
      if (wanted.length && !next) throw new ModuleSetError(`${list(wanted.map(name))} don’t have a verified USB package for this combination yet.`)
      if (previous && previous.layout === next?.layout) continue
      if (next) updates.push(...wanted.filter(id => current.moduleIds.includes(id)))
      // Only a member that leaves is checked against the Parts; one that stays is refused only while its pages are open.
      const leaves = (member: { id: string }) => !next?.members.some(item => item.id === member.id)
      const holds = previous?.members.filter(leaves).map(member => name(member.id)) ?? []
      const keeps = previous?.members.filter(member => !leaves(member)).map(member => name(member.id)) ?? []
      if (next || previous) steps.push({ id: group.id, name: group.name, add: next, previous, group: true, ...(holds.length ? { holds } : {}), ...(keeps.length ? { keeps } : {}) })
    }
    const inGroup = (id: string) => members.has(id) && current.runtimeGroups?.some(record => groups.find(group => group.id === record.id)?.variants.find(variant => variant.layout === record.layout)?.members.some(member => member.id === id))
    // Older individual machine inventories do not retain a verified package identity for safe replacement.
    const removals = changes.remove.filter(id => !inGroup(id) && !byGroup.has(id) && !(members.has(id) && current.offIds?.includes(id)))
    for (const id of current.moduleIds) if (members.has(id) && !inGroup(id) && target.moduleIds.includes(id)) removals.push(id)
    if (removals.some(id => members.has(id)))
      throw new ModuleSetError('This site can’t identify the exact individual machine package on your Octatrack, so it can’t safely replace it.')
    // Once published, every set installs the same configurable package. Legacy variants still count towards peak memory.
    const audioSteps: Step[] = []
    if (audioPackages) {
      const wanted: UsbAudioPackageKind | undefined = target.moduleIds.includes(USB_AUDIO_MODULE)
        ? audio.configurable ? 'configurable' : target.usbAudio?.layout ?? 'tracks-main-cue'
        : undefined
      const installed = current.moduleIds.includes(USB_AUDIO_MODULE) || current.offIds?.includes(USB_AUDIO_MODULE)
      const entry = (layout: UsbAudioPackageKind | undefined) => layout && audio[layout]
      if (installed && !entry(current.usbAudioLayout) && !(wanted && wanted === current.usbAudioLayout))
        throw new ModuleSetError('This site doesn’t have the USB Audio package currently on your Octatrack, so it can’t safely replace it.')
      if (wanted && wanted !== 'configurable' && !entry(wanted)) throw new ModuleSetError(`${layoutName(wanted)} isn’t published as a module package yet. Choose another USB Audio setup.`)
      const switchedOff = installed && !current.moduleIds.includes(USB_AUDIO_MODULE)
      const changePreset = wanted === 'configurable' && current.usbAudioLayout === wanted && !!audio.configurable?.installPresets &&
        Object.hasOwn(target, 'usbAudio') && current.usbAudioInstallPreset !== usbAudioInstallPreset(target.usbAudio)
      if (isConfigurable(current.usbAudioLayout) && entry(current.usbAudioLayout)?.installPresets &&
          current.usbAudioInstallPreset === undefined && !switchedOff && (!wanted || changePreset))
        throw new ModuleSetError('Reconnect the Octatrack to read the USB Audio routing before changing its installation.')
      if (wanted && installed && (wanted !== current.usbAudioLayout || changePreset) && !switchedOff) updates.push(USB_AUDIO_MODULE)
      if (wanted !== current.usbAudioLayout || !installed || changePreset) {
        if (wanted && (!installed || !switchedOff)) audioSteps.push({ id: USB_AUDIO_MODULE, name: name(USB_AUDIO_MODULE), add: entry(wanted), previous: installed ? entry(current.usbAudioLayout) : undefined })
        else if (!wanted && installed) audioSteps.push({ id: USB_AUDIO_MODULE, name: name(USB_AUDIO_MODULE), previous: entry(current.usbAudioLayout) })
      }
    }
    const audioOut = (id: string) => !audioPackages || id !== USB_AUDIO_MODULE
    const added = changes.add.filter(id => !members.has(id) && audioOut(id))
    // Both kinds of replacement send the published package. Only confirmed differences are version updates.
    const replaceable = (id: string) => target.moduleIds.includes(id) && current.moduleIds.includes(id) && published.has(id) && !members.has(id) && audioOut(id)
    const outdated = (current.outdated ?? []).filter(replaceable)
    const refreshes = (current.refresh ?? []).filter(id => replaceable(id) && !outdated.includes(id))
    updates.push(...outdated)
    return { updates, refreshes, steps: [
      ...[...new Set(removals)].filter(audioOut).map(id => ({ id, name: name(id), previous: published.get(id) })),
      ...audioSteps.filter(step => !step.add),
      ...steps.filter(step => !step.add),
      ...steps.filter(step => step.add),
      ...[...outdated, ...refreshes].map(id => ({ id, name: name(id), add: published.get(id), previous: published.get(id) })),
      ...added.map(id => ({ id, name: name(id), add: published.get(id) })),
      ...audioSteps.filter(step => step.add),
    ] as Step[] }
  }
  function requireBase(steps: Step[], capabilities?: RuntimeCapabilities, base?: string) {
    for (const step of steps) for (const entry of [step.add, step.previous]) {
      if (!entry) continue
      // A published package bound to the published base (sdk/machines/octatrack/base-binding.json) needs that base in any
      // of its USB Audio layouts, which share every address the package links against: an older base is an update.
      // An ABI 9 package (base features, DSP claims) needs a loader that reports ABI 9: an older base is an update too.
      // A key bus reader needs a base that has the bus, which only a known identity tells (KEY_BUS_BASES).
      if (entry.requiredBase === baseBinding.identity ? !isPublishedBase(base) : entry.requiredBase && entry.requiredBase !== base)
        throw entry.requiredBase === baseBinding.identity ? new BaseUpdateRequired() :
          new ModuleSetError('This module package needs the exact Modwerk base it was prepared for. Reconnect that base before syncing.')
      const { abi, features, sites, copies, requires } = requirements(entry, step.group)
      if ((!capabilities && (abi > 6 || features)) || capabilities && (abi > capabilities.abi || (features & capabilities.features) !== features || sites > capabilities.maxSites || copies > capabilities.maxCopies))
        throw new BaseUpdateRequired()
      if ((requires & BASE_DSP_FEATURES) && !(base && KEY_BUS_BASES.includes(base))) throw new KeyBusBaseRequired(step.name)
      if ((requires & PROGRAM_AREAS) && !(base && KEY_BUS_BASES.includes(base))) throw new ProgramAreasBaseRequired(step.name)
    }
    if (steps.length > 1 && !(capabilities && capabilities.features & RuntimeFeature.moduleSets)) throw new BaseUpdateRequired()
  }
  /** `off`: the modules switched off on the unit (its OFF list), named as the installed ones are. One the unit also
   * reports as running is running: the list was read a moment apart. */
  const inventory = (modules: MissingModule[], off?: MissingModule[]): Inventory => {
    const moduleIds: string[] = [], runtimeGroups: NonNullable<Inventory['runtimeGroups']> = []
    const named = (item: MissingModule) => { const variant = byGroup.get(item.module)?.variants.find(variant => variant.layout === item.layout)
      return variant ? variant.members.map(member => member.id) : [BY_RUNTIME_ID.get(item.module) ?? item.module] }
    // USB Audio's package names its layout by number; a number the site does not know leaves the layout unknown.
    const audioItem = audioPackages ? [...modules, ...(off ?? [])].find(item => item.module === runtimeId(USB_AUDIO_MODULE)) : undefined
    const usbAudioLayout = audioItem && LAYOUT_BY_NUMBER.get(audioItem.layout)
    for (const item of modules) {
      const group = byGroup.get(item.module)
      if (group) runtimeGroups.push({ id: group.id, layout: item.layout })
      moduleIds.push(...named(item))
    }
    if (new Set(moduleIds).size !== moduleIds.length) throw new ModuleSetError('The Octatrack’s module list contains overlapping machine packages. Reconnect and read it again.')
    const offIds = off && [...new Set(off.flatMap(named))].filter(id => !moduleIds.includes(id))
    const local = [...modules, ...(off ?? [])].filter(item => item.name && !byGroup.has(item.module) && !BY_RUNTIME_ID.has(item.module))
    const localNames = local.length ? Object.fromEntries(local.map(item => [item.module, item.name])) : undefined
    return { moduleIds, removedStockFx: [], ...runtimeGroups.length ? { runtimeGroups } : {}, ...offIds ? { offIds } : {}, ...usbAudioLayout ? { usbAudioLayout } : {}, ...localNames ? { localNames } : {} }
  }
  /** The base layout the set needs, when the connected base runs another (or isn't a published base at all). */
  function requireLayout(target: InventoryTarget, base?: string) {
    if (audioPackages) return // USB Audio is a package: its layout is the package's
    const layout = setLayout(target, false)
    if (layout === undefined || base === undefined || baseLayout(base) === layout) return
    throw layoutIdentity(layout) ? new BaseLayoutRequired(layout) : new ModuleSetError(`${layoutName(layout)} can’t be installed over USB yet.`)
  }
  function review(full: InventoryTarget, current: Inventory, capabilities?: RuntimeCapabilities, base?: string) {
    const target = packagedTarget(full), changes = inventoryChanges(current, target)
    let updates: string[] = [], refreshes: string[] = [], problem: ModuleSetError | undefined
    let needsSync = !!(changes.add.length + changes.remove.length + changes.stockOff.length + changes.stockOn.length)
    try {
      const planned = plan(target, current)
      updates = planned.updates; refreshes = planned.refreshes; needsSync = planned.steps.length > 0
      requireBase(planned.steps, capabilities, base)
      requireLayout(full, base)
    } catch (error) {
      if (!(error instanceof ModuleSetError)) throw error
      problem = error
    }
    return { changes, updates, ...refreshes.length ? { refreshes } : {}, needsSync: needsSync || problem instanceof BaseLayoutRequired, problem }
  }
  /** Compare the same installed selection without applying a set's routing or changing its machine group.
   * Only a known older USB Audio package counts, never a choice of routing. */
  function updates(current: Inventory) {
    const audioUpgrade = audio.configurable && current.usbAudioLayout && current.usbAudioLayout !== 'configurable' && audio[current.usbAudioLayout]
    const include = (id: string) => id !== USB_AUDIO_MODULE || !!audioUpgrade
    const moduleIds = current.moduleIds.filter(include), offIds = current.offIds?.filter(include) ?? []
    const unit = { ...current, moduleIds, offIds }
    try { return plan({ name: '', moduleIds: [...moduleIds, ...offIds], removedStockFx: unit.removedStockFx }, unit).updates } catch { return [] }
  }
  /** Each running package's SHA-256 as the published site would have installed it, by module id (8 hex digits), from the
   * unit's INVENTORY; undefined when one isn't a package this site knows (a private build, an unlisted layout). */
  async function packageShas(modules: readonly MissingModule[], preset?: number, load = fetchPackage) {
    const sums = new Map<string, string>()
    for (const item of modules) {
      const group = byGroup.get(item.module), kind = audioPackages && item.module === runtimeId(USB_AUDIO_MODULE) ? LAYOUT_BY_NUMBER.get(item.layout) : undefined
      const entry: RuntimePackage | undefined = group ? group.variants.find(variant => variant.layout === item.layout) : kind ? audio[kind] : published.get(BY_RUNTIME_ID.get(item.module) ?? '')
      if (!entry) return undefined
      if (!entry.installPresets) { sums.set(item.module, entry.sha256); continue }
      if (preset === undefined) return undefined
      sums.set(item.module, sha(audioWithPreset(await load(entry), preset)))
    }
    return sums
  }
  /** The modules among `ids` that are a single published package: not a machine package's member, not USB Audio. */
  const singles = (ids: readonly string[]) => ids.filter(id => published.has(id) && !members.has(id) && id !== USB_AUDIO_MODULE)
  return {
    ids, inventory, review, updates, packageShas, singles, audioPackages, installPresets: !!audio.configurable?.installPresets,
    problem: (target: InventoryTarget, current: Inventory, capabilities?: RuntimeCapabilities, base?: string) => review(target, current, capabilities, base).problem,
    async prepare(full: InventoryTarget, current: Inventory, load = fetchPackage, capabilities?: RuntimeCapabilities, base?: string): Promise<{ name: string; changes: SetChange[] }> {
      const target = packagedTarget(full), { steps } = plan(target, current); requireBase(steps, capabilities, base); requireLayout(full, base)
      // Fetch and verify the packages needed for installation and peak memory estimates before the first write to the unit.
      const packages = new Map<RuntimePackage, Uint8Array>(), extents = new Map<RuntimePackage, number>()
      await Promise.all(steps.flatMap(step => [...new Set([step.add, step.previous])].filter((entry): entry is RuntimePackage => !!entry).map(async entry => {
        const data = await load(entry)
        extents.set(entry, checkPackage(entry, data, step.id, step.group ? entry as MachineVariant : undefined, audioEntry.get(entry)))
        packages.set(entry, data)
      })))
      // The set must fit the base's module pool. The loader refuses a package it has no room for (RUNTIME_MEMORY) only
      // after the transfer, and a card set loses modules at power-on. A module the site can't name counts nothing.
      // shortcut: a module that stays at an older version is priced at the published one; read the unit's package
      // hashes (INVENTORY) here if a release ever changes its pool use by much.
      const staying = await Promise.all(target.moduleIds.filter(id => current.moduleIds.includes(id) && !steps.some(step => step.id === id)).map(async id => {
        const entry = audioPackages && id === USB_AUDIO_MODULE ? current.usbAudioLayout && audio[current.usbAudioLayout] : published.get(id)
        return { name: name(id), bytes: entry ? checkPackage(entry, await load(entry), id, undefined, audioEntry.get(entry)) : 0 }
      }))
      const priced = [...steps.flatMap(step => step.add ? [{ name: step.name, bytes: extents.get(step.add)! }] : []), ...staying]
      const total = priced.reduce((sum, item) => sum + item.bytes, 0), kB = (bytes: number) => Math.ceil(bytes / 1000), pool = poolOf(base)
      if (total > pool) {
        const largest = priced.sort((a, b) => b.bytes - a.bytes).slice(0, 3).map(item => `${item.name} (${kB(item.bytes)} kB)`)
        throw new ModuleSetError(`This set needs ${kB(total)} kB of module memory, and the Octatrack has ${kB(pool)} kB. Take out ${kB(total - pool)} kB or more. The largest here are ${list(largest)}.`)
      }
      // A sync is one transaction: the loader places every new package while the modules it takes out or replaces still
      // run, and frees them only once the whole set is in, so a refused set rolls back (loader.c set_prepare_context,
      // set_end). The pool holds both at once. A module switched off on the unit waits on the shelf, not in the pool.
      const live = (step: Step) => step.group ? !!current.runtimeGroups?.some(item => item.id === step.id) : current.moduleIds.includes(step.id)
      const leaving = steps.flatMap(step => step.previous && live(step) ? [{ name: step.name, bytes: extents.get(step.previous)!, removed: !step.add }] : [])
      const peak = total + leaving.reduce((sum, item) => sum + item.bytes, 0)
      if (peak > pool) {
        const removed = leaving.filter(item => item.removed).map(item => item.name)
        const adding = steps.filter(step => step.add && !(step.previous && live(step))).map(step => step.name)
        throw new ModuleSetError(`The Octatrack keeps the modules a sync takes out until the new ones are in, so this sync needs ${kB(peak)} kB of module memory at once, and the Octatrack has ${kB(pool)} kB. ` +
          (removed.length && adding.length ? `First sync with ${list(removed)} taken out and ${list(adding)} left out, then add ${list(adding)} and sync again.` : `Take out ${kB(peak - pool)} kB or more.`))
      }
      // A removal, or a machine package replacing the one on the unit, changes what a
      // track may be using; a new module cannot be in use yet.
      // How a track holds it, so refusal 7 can say where to look (octatrack-link.ts inUseText).
      function heldAs(step: Step): { heldAs?: 'effect' | 'machine' } {
        const module = MODULES.find(item => item.id === step.id)
        return step.group || module?.category === 'machines' ? { heldAs: 'machine' } : module?.fxId !== undefined ? { heldAs: 'effect' } : {}
      }
      function configured(entry: RuntimePackage, preset: number) {
        const data = packages.get(entry)!
        return entry.installPresets ? audioWithPreset(data, preset) : data
      }
      // The Octatrack chooses handles in offer order. Let pinned effects claim theirs first,
      // then the effects in a fresh project map (build_core.py), before flexible newcomers
      // can borrow those numbers. Only swap new effects, keeping every other step in place.
      const effects = steps.flatMap((step, index) => {
        if (!step.add || step.previous || step.group) return []
        const data = packages.get(step.add)!
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
        if (!view.getUint32(32) || !data[39]) return [] // no DSP words, or a slotless engine
        const pinned = view.getUint16(6) & 2
        const mapped = chooser.modules.some(m => m.id === step.id && m.fxId === data[38])
        return [{ step, index, priority: pinned ? 0 : mapped ? 1 : 2 }]
      })
      const ordered = [...effects].sort((a, b) => a.priority - b.priority)
      effects.forEach(({ index }, i) => { steps[index] = ordered[i].step })
      return { name: target.name, changes: steps.map(step => ({ module: step.name, data: step.add ? configured(step.add, step.add === audio.configurable ? usbAudioInstallPreset(target.usbAudio) : 0) : removalPackage(step.id),
        ...(!step.add || step.previous ? { replaces: true, ...heldAs(step), ...(!step.add ? { removes: true } : {}), ...(step.holds ? { holds: step.holds } : {}), ...(step.keeps ? { keeps: step.keeps } : {}) } : {}),
        // USB Audio's package changes the unit's USB configuration: the base reconnects once (usb_function.c).
        ...(audioPackages && step.id === USB_AUDIO_MODULE ? { reconnects: true } : {}) })) }
    },
  }
}

/** Only the four-byte preset field of the installed settings record varies between sets.
 * prepare() has already checked the complete canonical package against its manifest. */
function audioWithPreset(data: Uint8Array, preset: number) {
  if (!preset) return data
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const index = siteEvents.events.find(event => event.event === 'ot_settings')?.index
  const hooks = view.getUint32(20), header = HEADERS[view.getUint16(4)]
  if (index === undefined || index < 4 || hooks <= index) throw invalidPackage()
  const offset = view.getUint32(header + index * 4) & 0xffffff
  const record = header + 4 * hooks + offset
  if (offset + 24 > view.getUint32(8) || view.getUint32(record) !== 3 || view.getUint32(record + 20) !== 0)
    throw invalidPackage()
  const seeded = Uint8Array.from(data)
  new DataView(seeded.buffer).setUint32(record + 20, preset)
  return seeded
}

const catalogue = createRuntimeCatalogue(manifest)
/** Only modules with an actually published package or reviewed current group variant are USB-selectable, and USB
 * Audio once the base is published in its layouts. */
export const USB_MODULE_IDS = catalogue.ids
export const inventoryFrom = catalogue.inventory
export const moduleSetProblem = catalogue.problem
export const moduleUpdates = catalogue.updates
/** The site's review of a sync: the catalogue's, and a set over the module limit that needs a sync cannot have one. */
export function moduleSetReview(target: InventoryTarget, current: Inventory, capabilities?: RuntimeCapabilities, base?: string) {
  const review = catalogue.review(target, current, capabilities, base), limit = overLimitMessage(target.moduleIds, 'sync')
  return limit && review.needsSync && !review.problem ? { ...review, problem: new SetLimitError(limit) as ModuleSetError } : review
}
export const prepareModuleSet = catalogue.prepare
/** The module set as the file the base restores from the card at power-on (card-set.ts): the packages a sync onto an
 * empty unit would install, for the published base in the layout the set asks for (USB MIDI alone without USB Audio).
 * `base` is the identity that base reports; a unit on another base ignores the file. The site's checks run as for a
 * sync onto the published base, whose loader takes every package the site publishes, and that loader checks each
 * package again when it restores the file. */
export async function prepareCardSet(target: InventoryTarget, load = fetchPackage, now = Date.now()) {
  const layout = setLayout(target) ?? MEMBER_LAYOUT, base = layoutIdentity(layout), limit = overLimitMessage(target.moduleIds, 'build')
  if (limit) throw new SetLimitError(limit)
  if (!base) throw new ModuleSetError(`${layoutName(layout)} has no published Modwerk base yet.`)
  const published: RuntimeCapabilities = { abi: SET_MAX_ABI, features: 0xffff, maxSites: 0xffff, maxCopies: 0xffff }
  const { changes } = await catalogue.prepare(target, { moduleIds: [], removedStockFx: [] }, load, published, base)
  return { base, layout, modules: changes.map(change => change.module), file: encodeCardSet(base, changes.map(change => change.data), cardSetGeneration(now)) }
}

/** The packages built for one base, by runtime id: a base update replaces them, so another base's record can't name them. */
const BASE_LINKED = new Set([USB_AUDIO_MODULE, ...manifest.packages.filter(entry => 'requiredBase' in entry).map(entry => entry.id)].map(runtimeId))
/** Request 38 identifies the whole running set. Only a match against previously confirmed packages identifies
 * individual changes. A mismatch against every set still needs the same one-time refresh on sync. */
async function checkRunningPackages(link: OctatrackLink, modules: MissingModule[], inventory: Inventory) {
  const base = link.getState().identity?.base, unit = await link.liveSet()
  const published = base && unit ? await catalogue.packageShas(modules, inventory.usbAudioInstallPreset) : undefined
  if (!base || !unit || !published) return
  if (setDigest(published) === unit) { rememberPackages(base, published); return }
  // A base update leaves the running base without a record. The digest names no base, so a match proves another's.
  const confirmed = [base, ...rememberedBases().filter(other => other !== base)].map(from => {
    const known = rememberedPackages(from)
    return new Map([...published].map(([id, sum]) => [id, from !== base && BASE_LINKED.has(id) ? sum : known[id] ?? sum]))
  }).find(sums => setDigest(sums) === unit)
  const singles = catalogue.singles(inventory.moduleIds)
  if (!confirmed) {
    if (singles.length) inventory.refresh = singles
    return
  }
  rememberPackages(base, confirmed)
  const outdated = singles.filter(id => confirmed.get(runtimeId(id)) !== published.get(runtimeId(id)))
  if (outdated.length) inventory.outdated = outdated
}

/** The link's builder and inventory for the site's checkout card. */
export function moduleSetKit(link: OctatrackLink) {
  const readInventory = async () => {
    const modules = await link.inventory()
    // Only a base that doesn't know INVENTORY lands here; couldn't-ask-now rejects with LinkBusyError, which callers retry.
    if (!modules) throw new ModuleSetError('This Octatrack’s base doesn’t list its modules. Install the latest Modwerk base, then try again.')
    // Undefined from a base before PROJ > MODWERK > MODULES, and when the list can't be read where the modules could
    // (a remote read-only session's scope has no OFF request): the unit's modules are still known, the off ones are not.
    const inventory: Inventory = inventoryFrom(modules, await link.off().catch(() => undefined))
    if (isConfigurable(inventory.usbAudioLayout) && inventory.moduleIds.includes(USB_AUDIO_MODULE)) {
      if (catalogue.installPresets) {
        for (let attempt = 0; attempt < 4; ++attempt) {
          const presets = await link.settingPresets()
          inventory.usbAudioInstallPreset = presets?.get(USB_AUDIO_SETTING_KEY)
          if (inventory.usbAudioInstallPreset !== undefined) break
          if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 80))
        }
      }
    }
    // After the USB Audio routing above: its package's bytes carry it.
    await checkRunningPackages(link, modules, inventory).catch(() => undefined)
    // Machine groups and USB Audio carry a layout that identifies older releases independently of the set digest.
    if (inventory.runtimeGroups?.length || inventory.usbAudioLayout) {
      const updates = moduleUpdates(inventory)
      if (updates.length) inventory.outdated = updates
    }
    return inventory
  }
  return { readInventory, prepareUpdate: async (target: InventoryTarget) => {
    const limit = overLimitMessage(target.moduleIds, 'sync')
    if (limit) throw new SetLimitError(limit)
    const inventory = await readInventory(), identity = link.getState().identity
    return prepareModuleSet(target, inventory, fetchPackage, identity?.capabilities, identity?.base)
  } }
}
