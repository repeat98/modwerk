// SPDX-License-Identifier: GPL-3.0-or-later
// Every machine builds through Modwerk's firmware builder (src/engine/elektron/builder.ts). A machine extends its
// catalogue and core, not the builder; carried-devices.ts adds the machines the builder's table lacks, in the page
// and in the worker.
import CATALOG_JSON from '../../../vendor/elekloader/catalog/catalog.json' with { type: 'json' }
import DT2_BASE from '../../../sdk/machines/digitakt-ii/base-binding.json' with { type: 'json' }
import RYTM_BASE from '../../../sdk/machines/analog-rytm-mkii/base-binding.json' with { type: 'json' }
import A4_BASE from '../../../sdk/machines/analog-four-mkii/base-binding.json' with { type: 'json' }
import CYCLES_BASE from '../../../sdk/machines/model-cycles/base-binding.json' with { type: 'json' }
import RYTM_FX_IDS from '../../../sdk/machines/analog-rytm-mkii/fx-ids.json' with { type: 'json' }
import RYTM_VOICE_MODULES from '../../../sdk/machines/analog-rytm-mkii/voice-modules.json' with { type: 'json' }
import {
  PROTOCOL, buildLogText as engineBuildLogText, createBuilder, parseCatalog, planBuild as kitPlanBuild, prepare, releases,
  type Builder, type Catalog, type Plan, type Prepared,
} from '../elektron/builder.ts'
import { VERSION as BUILDER_VERSION } from '../elektron/builder-version.ts'
import { sha } from '../elektron/bytes.ts'
import { DT2_PIN } from '../elektron/dt2-base-catalog.ts'
import dt2Modules from '../assets/digitakt-ii-module-packages.json' with { type: 'json' }
import { localInstall } from '../elektron/dt2-local-install.ts'
import { checkLock, type Lock } from '../elektron/store.ts'
import type { BuilderResult } from './protocol'
import { BETA_BASES, withoutBetaBases } from './beta-bases.ts'
import { carryDevices } from './carried-devices.ts'
import { kitBudget, kitCapacityProblem, kitLimit } from './kit-budget.ts'
import { storageBudget, storageProblem } from './mod-storage-budget.ts'

export { buildStep } from '../elektron/builder.ts'
export type { Builder }
export const MACHINE_DEVICE = { octatrack: 'octatrack', digitakt: 'digitakt-mk1', 'digitakt-ii': 'digitakt-mk2', digitone: 'digitone-mk1', 'analog-rytm-mkii': 'analog-rytm-mk2', 'analog-four-mkii': 'analog-four-mk2', 'model-cycles': 'model-cycles' } as const
export type ElekloaderMachine = keyof typeof MACHINE_DEVICE
carryDevices()
// Old saved selections can still request the pinned base from the shared planner.
// Setup and USB sync have their own Modwerk catalogues. Never fall back to another core.
const sharedCatalog = parseCatalog(CATALOG_JSON)
export const BUILDER_CATALOG: Catalog = sharedCatalog.cores.some(row => row.sha256 === DT2_PIN.sha256)
  ? sharedCatalog : { ...sharedCatalog, cores: [...sharedCatalog.cores, DT2_PIN] }
export const BUILDER_SOURCE = { repository: 'https://github.com/repeat98/modwerk/tree/main/src/engine/elektron', version: BUILDER_VERSION, protocol: PROTOCOL, catalogRevision: BUILDER_CATALOG.revision }

export function createMachineBuilder(folder = 'elekloader/'): Builder {
  return createBuilder({
    base: new URL(folder, document.baseURI).href,
    worker: () => new Worker(new URL('./kit-worker.ts', import.meta.url), { type: 'module' }),
  })
}

/** A machine whose site builds use Modwerk's own base: its variants by identity (base-binding.json; one per OS where the
 * base has one per OS), and the variant a selection needs. The catalogue lists every variant as a core of the same
 * version; the build takes only that one. A `beta` base is taken only with the beta interface (hasBetaUi): other builds
 * take the catalogue's cores as before (beta-bases.ts). */
const MODWERK_BASES: Partial<Record<ElekloaderMachine, { variants: Record<string, string | readonly string[]>; variant: (moduleIds: readonly string[]) => string; beta?: true }>> = {
  digitakt: { variants: { base: Object.values(BETA_BASES.digitakt.identities) }, variant: () => 'base', beta: true },
  digitone: { variants: { base: Object.values(BETA_BASES.digitone.identities) }, variant: () => 'base', beta: true },
  'digitakt-ii': {
    variants: { base: DT2_BASE.identity },
    variant: () => 'base',
  },
  'analog-rytm-mkii': {
    variants: RYTM_BASE.variants,
    variant: moduleIds => rytmVariant(moduleIds, Object.values(RYTM_FX_IDS.ids), RYTM_VOICE_MODULES.ids),
  },
  'analog-four-mkii': {
    variants: { base: A4_BASE.identity },
    variant: () => 'base',
  },
  // The Model:Cycles base, Modwerk's own source, with ev_key_leds (sdk/machines/model-cycles/elekloader/README.md).
  'model-cycles': {
    variants: { base: CYCLES_BASE.identity },
    variant: () => 'base',
  },
}
/** The Rytm base variant a selection needs. A send effect contributes to the send-bus variant's FX list, and a digital
 * voice machine to the voices (mw_voices, ev_sound_applied) that send-bus and voices both carry; modules:check ties every
 * one to fx-ids.json or voice-modules.json. A set with a send effect builds on send-bus, one with a voice machine and no
 * send effect on voices, which has no send bus, pages, clock or FX list, and any other on plain, Modwerk's own core
 * with the machine list's sections: each pays only for what it uses. */
export function rytmVariant(moduleIds: readonly string[], fxIds: readonly string[], voiceIds: readonly string[]) {
  if (moduleIds.some(id => fxIds.includes(id))) return 'send-bus'
  return moduleIds.some(id => voiceIds.includes(id)) ? 'voices' : 'plain'
}
/** The Modwerk base variant a selection builds on, or undefined for a machine that builds on a catalogue core. */
export function baseVariant(machine: ElekloaderMachine, moduleIds: readonly string[], betaUi = false) {
  const base = MODWERK_BASES[machine]
  return base && (!base.beta || betaUi) ? base.variant(moduleIds) : undefined
}
/** The catalogue with this machine's cores cut to the base variant the selection needs (by identity): none when the
 * catalogue does not serve it, so the build fails closed. Other machines' cores and every mod stay. Without the beta
 * interface, no beta base and none of its companions. */
export function selectionCatalog(machine: ElekloaderMachine, moduleIds: readonly string[], catalog: Catalog = BUILDER_CATALOG, betaUi = false): Catalog {
  const base = MODWERK_BASES[machine]
  if (!base) return catalog
  if (base.beta && !betaUi) return withoutBetaBases(catalog)
  // The loopback installer has its own pin. Only that exact, base-only catalog
  // can select it. Published builds and all module selections keep their bindings.
  const rehearsal = machine === 'digitakt-ii' && !moduleIds.length && catalog === localInstall?.catalog
  const identities = rehearsal ? [catalog.cores[0].sha256] : [base.variants[base.variant(moduleIds)]].flat()
  return { ...catalog, cores: catalog.cores.filter(core => core.device !== MACHINE_DEVICE[machine] || identities.includes(core.sha256)) }
}

export function planBuild(machine: ElekloaderMachine, release: string, moduleIds: readonly string[], catalog: Catalog = BUILDER_CATALOG, betaUi = false): Plan {
  return kitPlanBuild(selectionCatalog(machine, moduleIds, catalog, betaUi), MACHINE_DEVICE[machine], release, moduleIds)
}

export function builderReleases(machine: ElekloaderMachine, moduleId: string, catalog: Catalog = BUILDER_CATALOG) {
  if (machine === 'digitakt-ii' && catalog === BUILDER_CATALOG && dt2Modules.packages.some(row => row.id === moduleId))
    return [DT2_PIN.os]
  return releases(catalog, MACHINE_DEVICE[machine], moduleId)
}

export type PreparedBuild = Prepared
/** The kit's prepare on the newest core new enough; if the mods do not combine with it, again on each older core in turn,
 * since a newer core can take a stock place an older mod patches (elekloader 0.11's pick_core). Refused on every core,
 * it answers the newest core's refusal. */
export async function prepareBuild(builder: Builder, input: { machine: ElekloaderMachine; release: string; stock: File; moduleIds: readonly string[]; betaUi?: boolean }, catalog: Catalog = BUILDER_CATALOG): Promise<PreparedBuild> {
  const device = MACHINE_DEVICE[input.machine], forOs = (core: Catalog['cores'][number]) => core.device === device && core.os === input.release
  let cut = selectionCatalog(input.machine, input.moduleIds, catalog, input.betaUi), first: PreparedBuild | undefined
  const limit = kitLimit(input.machine)
  if (limit !== undefined) {
    const plan = kitPlanBuild(cut, device, input.release, input.moduleIds)
    const problem = kitCapacityProblem(kitBudget(plan.mods, limit))
    if (problem) return { ok: false, error: problem }
  }
  {
    // Mod storage on the core the plan takes (the site's Rytm and Analog Four catalogues keep one core a variant, so
    // the loop below has no other to fall back to): say who takes what before the builder runs.
    const problem = storageProblem(storageBudget(device, kitPlanBuild(cut, device, input.release, input.moduleIds)), device)
    if (problem) return { ok: false, error: problem }
  }
  for (;;) {
    const prepared = await prepare(builder, { catalog: cut, device, os: input.release, stock: input.stock, ids: input.moduleIds, exactPackages: input.machine === 'digitakt-ii' })
    if (prepared.ok || !prepared.check) return prepared.ok ? prepared : first ?? prepared
    first ??= prepared
    const tried = kitPlanBuild(cut, device, input.release, input.moduleIds).core
    cut = { ...cut, cores: cut.cores.filter(core => core !== tried) }
    if (!tried || !cut.cores.some(forOs)) return first
  }
}

/** Private source-port qualification uses the same worker, with locally compiled, pinned .elemods.
 * This does not add these files to the public catalogue or change publication/qualification gates. */
export async function prepareLocalBuild(builder: Builder, input: { machine: ElekloaderMachine; release: string; stock: File; mods: readonly { file: File; sha256: string }[] }): Promise<PreparedBuild> {
  for (const mod of input.mods) {
    const bytes = new Uint8Array(await mod.file.arrayBuffer())
    if (!/^[a-f0-9]{64}$/.test(mod.sha256) || sha(bytes) !== mod.sha256)
      return { ok: false, error: mod.file.name + ' does not match its private source-build pin.' }
    try {
      if (JSON.parse(new TextDecoder().decode(bytes)).elemod !== 2)
        return { ok: false, error: 'Machine extensions require linkable format-2 .elemods, not a wrapped firmware composition.' }
    } catch { return { ok: false, error: mod.file.name + ' is not a readable .elemod.' } }
  }
  const ready = await builder.load()
  if (ready.protocol !== PROTOCOL) return { ok: false, error: 'The builder uses a different protocol.' }
  const stock = await builder.setStock(input.stock)
  if (!stock.ok) return { ok: false, error: stock.error }
  if (stock.dev.key !== MACHINE_DEVICE[input.machine] || stock.os !== input.release)
    return { ok: false, error: 'The stock firmware does not match the selected machine and OS.', device: stock.dev }
  const paths: string[] = []
  for (const mod of input.mods) {
    const added = await builder.addMod(mod.file)
    if (!added.ok) return { ok: false, error: added.error, device: stock.dev }
    if (paths.includes(added.mod.path))
      return { ok: false, error: 'Local packages must have distinct file names; one package replaced another.', device: stock.dev }
    paths.push(added.mod.path)
  }
  let enabled = [...paths]
  for (const path of paths) enabled = await builder.tick(enabled, path)
  if (enabled.some(path => !paths.includes(path)))
    return { ok: false, error: 'Include a pinned local file for every dependency and the core; this selection picked a file outside the private build.', device: stock.dev }
  const check = await builder.check(enabled)
  return check.ok ? { ok: true, enabled, check, device: stock.dev } : { ok: false, error: check.headline ?? 'These mods cannot be built together.', check, device: stock.dev }
}

export { buildWithLock, builtLock } from '../elektron/builder-steps.ts'
/** A lockfile from a backup, checked as the kit checks it for this machine. Throws with the kit's reason. */
export function checkStorageLock(machine: ElekloaderMachine, value: unknown): Lock {
  checkLock(value, MACHINE_DEVICE[machine])
  return value
}

export function buildLogText(input: { device: string; release: string; version: string; enabled: readonly string[]; result: BuilderResult }) {
  return engineBuildLogText({ title: 'Modwerk build log', device: input.device, os: input.release, version: input.version, enabled: input.enabled, result: input.result,
    builder: `Modwerk builder ${BUILDER_VERSION} (protocol ${PROTOCOL}), catalog ${BUILDER_CATALOG.revision}` })
}
