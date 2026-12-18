// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// Every machine Modwerk knows about (Elektron instruments, Zoom MultiStomp pedals and the Erica Synths LXR-02), with what is known about modding it.
// Facts about devices other than the Octatrack come from public research projects and are linked from each profile.
import MACHINES from './machines.generated.json'
import MODULE_MACHINES from '../catalog/module-machines.json'
import type { MachineFamily, MachineProfile } from './machine-contract'
import { deviceModulePath } from '../catalog/module-links'
import { assetUrl } from '../hosting'
import { LIBRARY_CATEGORIES, type ModuleCategory } from '../catalog/library-classification'

export type DeviceStatus = 'available' | 'preview' | 'research' | 'open'
export type StepState = 'done' | 'started' | 'open'
export type DeviceStepId = 'format' | 'rebuild' | 'source' | 'boot' | 'core' | 'load' | 'mods'

export type DeviceArt = {
  body: 'compact' | 'wide' | 'keys' | 'box' | 'model' | 'pedal' | 'floor'
  encoders: number
  trigs: number
  pads?: number
  knobs?: number
  fader?: boolean
}

export type DeviceProfile = {
  id: string
  name: string
  family: MachineFamily
  variants?: string[]
  status: DeviceStatus
  summary: string
  // file: the newest release's stock OS file; Zoom releases list none (the OS is never modified).
  firmware?: { releases: string[]; file?: string; flash: string; recovery: string }
  steps: Partial<Record<DeviceStepId, StepState>>
  stack: MachineProfile['stack']
  research?: { label: string; url: string; note: string }[]
  sdk?: string
  art: DeviceArt
}

type DeviceStep = { id: DeviceStepId; title: string; description: string }

// The Elektron road: through the OS image.
export const DEVICE_STEPS: DeviceStep[] = [
  { id: 'format', title: 'Firmware file understood', description: 'The OS file’s container, packing and checksums are documented.' },
  { id: 'rebuild', title: 'Stock file rebuilt exactly', description: 'A writer rebuilds the stock OS file byte for byte from its own contents.' },
  { id: 'boot', title: 'Modified OS boots', description: 'A changed OS starts in an emulator or on a real unit and recovers to stock.' },
  { id: 'core', title: 'Core with hooks', description: 'A small core reserves memory and gives mods shared hooks, so several mods can run together.' },
  { id: 'mods', title: 'First mods', description: 'Reviewed mods with documentation, licences and test evidence.' },
]

// The Zoom road: separate effect files on the stock OS, which is never modified.
const ZOOM_STEPS: DeviceStep[] = [
  { id: 'format', title: 'Effect file understood', description: 'The effect container (ZDL or ZD2), its ELF and the calling convention for the audio and knob code are documented.' },
  { id: 'load', title: 'Own effect runs', description: 'An effect built from original source loads on the stock firmware, plays and is removed again.' },
  { id: 'mods', title: 'First mods', description: 'Reviewed effects with documentation, licences and test evidence.' },
]

// The Erica Synths road: the firmware source is public (GPL-3.0), so mods are built from it, not patched into a stock image.
const ERICA_STEPS: DeviceStep[] = [
  { id: 'source', title: 'Firmware source builds', description: 'The published source builds an SD-card update image, reproducibly, with the documented toolchain.' },
  { id: 'boot', title: 'Marked build boots', description: 'A build that shows it is modified starts on a real unit, and the official update restores it from the SD card.' },
  { id: 'core', title: 'Modwerk base with hooks', description: 'A base built from the source gives mods shared hooks and budgets, so several mods can run together.' },
  { id: 'mods', title: 'First mods', description: 'Reviewed mods with documentation, licences and test evidence.' },
]

const FAMILY_STEPS: Record<MachineFamily, DeviceStep[]> = { elektron: DEVICE_STEPS, zoom: ZOOM_STEPS, erica: ERICA_STEPS }

export function deviceSteps(device: Pick<DeviceProfile, 'family'>) {
  return FAMILY_STEPS[device.family]
}

// The Zoom pedals that load ZD2 effects (docs/ZOOM_ZD2.md). Every other Zoom pedal is of the ZDL family
// (docs/ZOOM_MULTISTOMP.md), whose pedal page, link, base and proposed module contract do not apply to these.
const ZD2_PEDALS: readonly string[] = ['zoom-g1-four', 'zoom-ms-200d-plus', 'zoom-g5n']
export const isZd2Pedal = (device: Pick<DeviceProfile, 'id' | 'family'>) => device.family === 'zoom' && ZD2_PEDALS.includes(device.id)

// Where a machine is ready for its first module: the core on Elektron machines; on Zoom pedals a loading effect, on
// Erica Synths machines the Modwerk base, each with an SDK, since Modwerk takes their mods only once a module contract exists.
export function readyForMods(device: Pick<DeviceProfile, 'family' | 'steps' | 'sdk'>) {
  if (device.family === 'elektron') return device.steps.core === 'done'
  return device.steps[device.family === 'zoom' ? 'load' : 'core'] === 'done' && !!device.sdk
}

// A machine Start developing sends to integration rather than to module prompts.
export const needsIntegration = (device: DeviceProfile | undefined) => !device || !readyForMods(device)

// A research preview with a library module has reached the first-mod step. An empty preview still shows its research page.
const machinesWithModules = new Set(MODULE_MACHINES)
const machineProfiles = MACHINES as MachineProfile[]
export const DEVICES: DeviceProfile[] = machineProfiles.map(machine => {
  const hasPreviewModule = machine.status === 'research' && machine.sdk?.platform === 'elemod' && machinesWithModules.has(machine.id)
  return {
    id: machine.id, name: machine.name, family: machine.family, variants: machine.variants,
    status: hasPreviewModule ? 'preview' : machine.status, summary: machine.summary,
    firmware: machine.firmware && {
      releases: machine.firmware.releases.map(release => release.version),
      file: machine.firmware.releases[machine.firmware.releases.length - 1].files[0]?.name,
      flash: machine.firmware.flash, recovery: machine.firmware.recovery,
    },
    steps: hasPreviewModule ? { ...machine.steps, mods: 'done' } : machine.steps,
    stack: machine.stack, research: machine.research, sdk: machine.sdk?.guide, art: machine.art,
  }
})

export const DEVICES_BY_ID: Record<string, DeviceProfile> = Object.fromEntries(DEVICES.map(device => [device.id, device]))

// The build generates standalone pages for the library's Elekloader modules.
const deviceModulePages = new Set(machineProfiles
  .filter(machine => machine.sdk?.platform === 'elemod' && (DEVICES_BY_ID[machine.id].status === 'available' || DEVICES_BY_ID[machine.id].status === 'preview'))
  .map(machine => machine.id))
export const hasDeviceModulePages = (id: string) => deviceModulePages.has(id)

export const STATUS_LABELS: Record<DeviceStatus, string> = {
  available: 'Mods available',
  preview: 'Mods in preview',
  research: 'Research started',
  open: 'No mods yet',
}

export function deviceTitle(device: DeviceProfile) {
  return device.variants?.length ? device.name + ' ' + device.variants.join(' / ') : device.name
}

export function stepsDone(device: DeviceProfile) {
  return deviceSteps(device).filter(step => device.steps[step.id] === 'done').length
}

const DEVICE_KEY = 'modwerk.device', MACHINE_KEY = 'modwerk.machine'

// 'all' is the All machines library; anything else is a machine id.
export const ALL_MACHINES = 'all'

export function rememberedDevice() {
  try { const id = localStorage.getItem(DEVICE_KEY); return id && (id === ALL_MACHINES || DEVICES_BY_ID[id]) ? id : undefined } catch { return undefined }
}

/** The last machine whose pages were open. All machines and the overview do not replace it, so they can still show it. */
export function lastMachine() {
  try {
    const id = localStorage.getItem(MACHINE_KEY) ?? localStorage.getItem(DEVICE_KEY)
    return id && DEVICES_BY_ID[id] ? id : undefined
  } catch { return undefined }
}

export function rememberDevice(id: string) {
  try {
    localStorage.setItem(DEVICE_KEY, id)
    if (DEVICES_BY_ID[id]) localStorage.setItem(MACHINE_KEY, id)
  } catch { /* the choice is a convenience only */ }
}

// A machine's library has a public path (PATH_PAGES); categories and configuration views keep hash routes.
export type DeviceRoute = { device: DeviceProfile; view: 'library' | 'module' | 'configuration'; category?: string; moduleId?: string }

export function parseDeviceRoute(route: string): DeviceRoute | undefined {
  const [id, section, item, ...rest] = route.split('/')
  const device = DEVICES_BY_ID[id]
  if (!device || device.id === 'octatrack' || rest.length) return undefined
  if (section === undefined) return { device, view: 'library' }
  if (section === 'configuration' && item === undefined) return { device, view: 'configuration' }
  if (section === 'module' && item) return { device, view: 'module', moduleId: item }
  if (item === undefined && section) return { device, view: 'library', category: section }
  return undefined
}

/** The Model:Cycles' own page (ModelCyclesUnit.tsx), beside its machine page. */
export const MC_UNIT_ROUTE = 'model-cycles/unit'
/** The Analog Rytm MKII's own page (ModelCyclesUnit.tsx's RytmUnit), beside its machine page. */
export const RYTM_UNIT_ROUTE = 'analog-rytm-mkii/unit'
/** The Digitakt II's own page (Dt2Hub.tsx), beside its machine page: Status here, its set at DT2_SET_ROUTE. Without
 * beta access both show the page under the beta gate (Dt2BetaGate.tsx). */
export const DT2_UNIT_ROUTE = 'digitakt-ii/unit'
export const DT2_SET_ROUTE = 'digitakt-ii/set'
/** The Syntakt's Status page (SyntaktStatus.tsx), beside its machine page. */
export const SYNTAKT_UNIT_ROUTE = 'syntakt/unit'

/** Routes the build gives a static page at `<route>/` (scripts/site-pages.ts, scripts/forum-pages.ts), so search engines can index them; src/routing.ts moves a bare hash link to one to its path. */
export const PATH_PAGES: readonly string[] = ['submit', 'support', 'news', 'library', 'faq', 'forum', ...DEVICES.filter(device => hasDeviceModulePages(device.id)).map(device => device.id)]

// Not part of the beta unit pages under #octatrack/: everyone may open it.
export const OCTATRACK_CATEGORIES = 'octatrack/categories'

export function deviceHref(id: string, path = '') {
  // The Octatrack's machine page is its categories; the sidebar's Module library stays the full list (#library).
  if (id === 'octatrack') return '#' + (path === 'configuration' ? 'octatrack/set' : !path ? OCTATRACK_CATEGORIES : LIBRARY_CATEGORIES.includes(path as ModuleCategory) ? 'octatrack/' + path : path)
  if (id === ALL_MACHINES) return '#all'
  if (hasDeviceModulePages(id) && /^module\/[a-z0-9-]+$/.test(path)) return assetUrl(deviceModulePath(id, path.slice(7)))
  return '#' + id + (path ? '/' + path : '')
}
