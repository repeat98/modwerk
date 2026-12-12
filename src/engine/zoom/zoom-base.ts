// The Zoom MultiStomp base: MIDISTOMP's patches (Luca Matturro, MIT) applied in the browser to the user's own OS of the
// pedal, byte for byte what zoomms builds (its cli._apply_patches): the MS-70CDR's 2.10 from vendor/midistomp, the
// MS-50G's 3.10 from vendor/midistomp-ms50g. The repository holds no Zoom bytes: guards are hashes, and what a patch
// repeats from Zoom's files is copied from the user's own (scripts/midistomp-import.ts).
import midistomp from '../../../vendor/midistomp/midistomp.json'
import midistompMs50g from '../../../vendor/midistomp-ms50g/midistomp.json'
import { addSection, buildPart, concat, hex, parseAis, span } from './ais'
import { zipEntry } from './zip'
import { ZOOM_BASES, type ZoomBaseDevice } from './zoom-protocol'

type Part = ['hex', string] | ['copy', string, number, number]
type Entry = { model: string; addr?: number; offset?: number; data: string | Part[]; expect_sha256?: string | string[]; expect_length?: number }
export type ZoomPatch = { name: string; description?: string; builds?: string[]; write?: Entry[]; section?: Entry[]; bin133?: Entry[] }
/** Zoom's own parts, as the Mac updater keeps them (Contents/Resources) and the Windows one as BIN/129 and BIN/133. */
export type ZoomStock = { 'Main.bin': Uint8Array; 'Preset.bin': Uint8Array }
type Midistomp = Omit<typeof midistomp, 'patches' | 'releases'> & { patches: ZoomPatch[]; releases: Record<string, string[]> }
/** The MS-70CDR's import. */
export const MIDISTOMP = midistomp as Midistomp
/** Each pedal's import and the Zoom updater its base is built from (the Mac .zip as Zoom ships it). */
export const ZOOM_BUILDS: Record<ZoomBaseDevice, { midistomp: Midistomp; updater: string; zip: string }> = {
  'zoom-ms-70cdr': { midistomp: MIDISTOMP, updater: 'MS-70CDR 2.10', zip: 'MS-70CDR_v2.10_Mac_E.zip (not the MS-70CDR Plus one)' },
  'zoom-ms-50g': { midistomp: midistompMs50g as Midistomp, updater: 'MS-50G 3.10', zip: 'MS-50G_v3.10_Mac_E.zip' },
}

const fromHex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], byte => parseInt(byte, 16))
export async function sha256(bytes: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice())), b => b.toString(16).padStart(2, '0')).join('')
}

/** Applies patches in order to a stock OS and Preset.bin (the boot logo block): zoomms' patcher, with hashed guards. */
export async function applyPatches(stock: ZoomStock, patches: ZoomPatch[], build: string) {
  const img = parseAis(stock['Main.bin']), preset = stock['Preset.bin'].slice()
  const bytes = (data: Entry['data']) => typeof data === 'string' ? fromHex(data) : concat(data.map(part => {
    if (part[0] === 'hex') return fromHex(part[1])
    const file = stock[part[1] as keyof ZoomStock]
    if (!file) throw new Error('A patch copies from ' + part[1] + ', which this build doesn’t read.')
    return file.slice(part[2], part[2] + part[3])
  }))
  for (const patch of patches) {
    if (patch.builds && !patch.builds.includes(build)) throw new Error(patch.name + ': only written for ' + patch.builds.join(', ') + ', not ' + build + '.')
    const own = (entries: Entry[] = []) => entries.filter(entry => entry.model === build)
    let applied = 0
    for (const write of own(patch.write)) {
      if (![write.expect_sha256].flat().includes(await sha256(span(img, write.addr!, write.expect_length!)))) throw new Error(patch.name + ': the bytes at ' + hex(write.addr!) + ' are not the expected ones.')
      const data = bytes(write.data)
      span(img, write.addr!, data.length).set(data)
      applied++
    }
    for (const section of own(patch.section)) {
      addSection(img, section.addr!, bytes(section.data))
      applied++
    }
    for (const logo of own(patch.bin133)) {
      const data = bytes(logo.data), at = logo.offset!
      if (at + data.length > preset.length) throw new Error(patch.name + ': Preset.bin write past its end.')
      if (await sha256(preset.subarray(at, at + data.length)) !== logo.expect_sha256) throw new Error(patch.name + ': Preset.bin bytes at ' + at + ' are not the expected ones.')
      preset.set(data, at)
      applied++
    }
    if (!applied) throw new Error(patch.name + ': nothing applied for ' + build + '.')
  }
  return { main: buildPart(img, stock['Main.bin']), preset: preset.some((b, i) => b !== stock['Preset.bin'][i]) ? preset : undefined }
}

async function checkStock(stock: ZoomStock, device: ZoomBaseDevice) {
  const { midistomp, updater } = ZOOM_BUILDS[device]
  for (const [file, pin] of [['Main.bin', midistomp.stock.main], ['Preset.bin', midistomp.stock.preset]] as const)
    if (stock[file].length !== pin.bytes || await sha256(stock[file]) !== pin.sha256) throw new Error(file + ' isn’t from Zoom’s ' + updater + ' updater. Choose an unmodified copy.')
}

/** Zoom's updater for Mac for the pedal, as Zoom ships it (the .zip, which works on any computer): its two parts, checked. */
export async function readUpdater(zip: Uint8Array, device: ZoomBaseDevice = 'zoom-ms-70cdr'): Promise<ZoomStock> {
  const part = (name: string) => zipEntry(zip, '.app/Contents/Resources/' + name)
  const main = await part('Main.bin'), preset = await part('Preset.bin'), { updater, zip: download } = ZOOM_BUILDS[device]
  if (!main || !preset) throw new Error('This isn’t Zoom’s ' + updater + ' updater for Mac. Download ' + download + ' from Zoom and choose it as it is.')
  const stock = { 'Main.bin': main, 'Preset.bin': preset }
  await checkStock(stock, device)
  return stock
}

/** The base the pedal page installs on the pedal (ZOOM_BASES), built from the user's own stock parts. */
export const buildRelease = (stock: ZoomStock, device: ZoomBaseDevice = 'zoom-ms-70cdr') =>
  buildBase(stock, ZOOM_BUILDS[device].midistomp.releases[ZOOM_BASES[device].name], device)

/** The base for the user's own stock parts of the pedal, from its import's patches by name (a release: its `releases`). */
export async function buildBase(stock: ZoomStock, names: readonly string[], device: ZoomBaseDevice = 'zoom-ms-70cdr') {
  await checkStock(stock, device)
  const { midistomp } = ZOOM_BUILDS[device]
  const patches = names.map(name => {
    const patch = midistomp.patches.find(patch => patch.name === name)
    if (!patch) throw new Error('MIDISTOMP has no patch ' + name + '.')
    return patch
  })
  return applyPatches(stock, patches, midistomp.build)
}
