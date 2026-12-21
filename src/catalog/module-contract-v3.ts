import { compareModuleVersions } from './versions.ts'
import { parseModuleContributors, type ModuleContributor } from './module-authors.ts'
import type { MachineProfile } from '../devices/machine-contract.ts'
import { CLASHING_EFFECT_IDS, LOCAL_IDS, SHIPPED_EFFECT_IDS } from './zoom-effect-ids.ts'

// Module contract v3 (modwerk.module.json): one shared core for every machine, plus the machine's platform section.
// Octatrack modules keep contract v2 (octamod.module.json) until their next version; this file adds the shared core and
// the elemod platform used by the Digitakt and Digitone, and the zdl platform of the Zoom MultiStomp pedals' effect files
// (docs/ZDL_MODULE_CONTRACT.md). No source is executed and no firmware is read.

export const MODULE_V3_CATEGORIES = ['effects', 'playback', 'machines', 'scenes', 'midi-usb', 'system', 'standalone'] as const
export const EVIDENCE_TIERS = ['none', 'emulator', 'author-hardware', 'owner-verified'] as const
export const EVIDENCE_METHODS = ['unmeasured', 'static', 'emulator', 'hardware'] as const
export type EvidenceTier = typeof EVIDENCE_TIERS[number]
export type EvidenceMethod = typeof EVIDENCE_METHODS[number]

export type ElemodPlatform = { kind: 'elemod'; core: string; build: string; events: string[]; claims: string[] }
export const ZDL_SCREENS = ['static', 'live'] as const
export const ZDL_PEDAL_STATUSES = ['confirmed', 'reported', 'untested'] as const
/** A Zoom effect file: its name and effect ID on the pedal, the author's release file it comes from (pinned), and how
 * far each pedal is tested. */
export type ZdlPlatform = {
  kind: 'zdl'; file: string; effectId: { gid: number; fxid: number }; effectVersion: string; dspCost: number
  binary: { sha256: string; bytes: number; release: { repository: string; tag: string; asset: string } }
  screen: typeof ZDL_SCREENS[number]
  pedals: { machine: string; firmware: string; status: typeof ZDL_PEDAL_STATUSES[number]; report: string | null }[]
}
export type ModwerkModule = {
  schemaVersion: 3
  id: string; name: string; version: string; machine: string; category: typeof MODULE_V3_CATEGORIES[number]
  // Standalone firmware replaces the whole OS image: it is exclusive and never combines with other modules.
  exclusive: boolean
  author: { github: string; name?: string; contributors?: ModuleContributor[]; credits: string[] }
  maintainers: string[]
  source?: { repository: string; revision: string; path: string }
  presentation: { label: string; family: string; summary: string; overview: string; highlights: string[]; usage: string[] }
  access: { location: string; steps: string[]; screenshots: string[] } | { noUiReason: string }
  controls: { name: string; default: number | null; doc: string; labels: string[] | null }[]
  compatibility: { releases: string[]; requires: string[]; conflicts: string[]; limitations: string[] }
  platform: ElemodPlatform | ZdlPlatform
  resources: { memoryBytes: number | null; fastBytes: number | null; kitDataBytes?: number | null; load: { display: string; method: EvidenceMethod; conditions: string } }
  evidence: {
    tier: EvidenceTier; moduleVersion: string; sourceSha256: string | null; reports: string[]
    hardware: { model: string; release: string; testedOn: string; tester: string; durationMinutes: number | null; summary: string; limitations: string[] } | null
    verifiedBy: string | null
  }
  tests: { report: string; summary: string; documentation?: { tutorial: { title: string; steps: string[] }; screenshots: string[]; captureRecord: string; retainedUiVersion?: string } }
  license: { spdx: string; file: string; declaration: string }
  media: { path: string; kind: 'thumbnail' | 'screenshot' | 'audio'; caption: string; alt: string; credit: string; license: string; source: string; capture?: { type?: 'emulator' | 'hardware'; release: string; moduleVersion: string; imageSha256: string; setup: string } }[]
}

function fail(path: string, message: string): never { throw new Error(path + ': ' + message) }
function object(value: unknown, path: string, keys: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected an object')
  const item = value as Record<string, unknown>
  for (const key of Object.keys(item)) if (!keys.includes(key) && !optional.includes(key)) fail(path + '.' + key, 'unknown field')
  for (const key of keys) if (!(key in item)) fail(path + '.' + key, 'required field is missing')
  return item
}
function text(value: unknown, path: string, maximum = 4000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || Array.from(value).some(character => character.charCodeAt(0) < 32 && ![9, 10, 13].includes(character.charCodeAt(0)))) fail(path, 'expected nonempty plain text within ' + maximum + ' characters')
  return value.trim()
}
function choice<T extends string>(value: unknown, path: string, choices: readonly T[]): T {
  if (!choices.includes(value as T)) fail(path, 'expected one of ' + choices.join(', '))
  return value as T
}
function list(value: unknown, path: string, minimum: number, maximum: number): unknown[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) fail(path, 'expected ' + minimum + '–' + maximum + ' items')
  return value
}
function texts(value: unknown, path: string, minimum: number, maximum: number, length = 4000): string[] { return list(value, path, minimum, maximum).map((item, index) => text(item, path + '[' + index + ']', length)) }
function count(value: unknown, path: string): number | null {
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) fail(path, 'expected a non-negative integer or null')
  return value
}
function login(value: unknown, path: string): string {
  const item = text(value, path, 39)
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(item)) fail(path, 'expected a GitHub login')
  return item
}
function sha256(value: unknown, path: string): string {
  const item = text(value, path, 64)
  if (!/^[a-f0-9]{64}$/.test(item)) fail(path, 'expected a SHA-256 identity')
  return item
}
// Module-relative paths only: no parent directories, no absolute paths and no firmware or executables.
export function modulePath(value: unknown, path: string): string {
  const item = text(value, path, 200)
  if (item.startsWith('/') || item.includes('\\') || item.split('/').some(part => !part || part === '.' || part === '..')) fail(path, 'expected a path inside the module folder')
  if (/\.(bin|syx|elemod|exe|dll|so|dylib|zip|img|hex)$/i.test(item)) fail(path, 'firmware, build outputs and binaries are not accepted in module folders')
  return item
}
// Core versions are short release numbers such as 2.1 or 2.2a.
function coreVersion(value: unknown, path: string): string {
  const item = text(value, path, 20)
  if (!/^\d+(\.\d+){0,2}[a-z]?$/.test(item)) fail(path, 'expected a core release such as 2.1')
  return item
}
export function compareCoreVersions(a: string, b: string) {
  const parts = (value: string) => value.match(/\d+/g)!.map(Number)
  const left = parts(a), right = parts(b)
  for (let index = 0; index < Math.max(left.length, right.length); index++) if ((left[index] ?? 0) !== (right[index] ?? 0)) return (left[index] ?? 0) - (right[index] ?? 0)
  return a.localeCompare(b)
}
function version(value: unknown, path: string): string {
  const item = text(value, path, 80)
  try { compareModuleVersions(item, item) } catch { fail(path, 'expected a semantic version') }
  return item
}

export function parseModwerkModule(value: unknown, machines: readonly MachineProfile[]): ModwerkModule {
  const item = object(value, 'module', ['schemaVersion', 'id', 'name', 'version', 'machine', 'category', 'exclusive', 'author', 'maintainers', 'presentation', 'access', 'controls', 'compatibility', 'platform', 'resources', 'evidence', 'tests', 'license', 'media'], ['source'])
  if (item.schemaVersion !== 3) fail('module.schemaVersion', 'expected 3')
  const id = text(item.id, 'module.id', 60)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) fail('module.id', 'expected lowercase kebab-case')
  const machine = machines.find(profile => profile.id === item.machine)
  if (!machine) fail('module.machine', 'expected a machine from sdk/machines')
  if (machine.sdk?.platform !== 'elemod' && machine.sdk?.platform !== 'zdl') fail('module.machine', machine.name + ' modules use its own platform contract (' + (machine.sdk?.platform ?? 'no SDK yet') + ')')
  const moduleVersion = version(item.version, 'module.version')

  const authorValue = object(item.author, 'module.author', ['github', 'credits'], ['name', 'contributors'])
  const author: ModwerkModule['author'] = { github: login(authorValue.github, 'module.author.github'), credits: texts(authorValue.credits, 'module.author.credits', 1, 20, 300) }
  if (authorValue.name !== undefined) author.name = text(authorValue.name, 'module.author.name', 80)
  if ('contributors' in authorValue) author.contributors = parseModuleContributors(authorValue.contributors, author.github, 'module.author.contributors')
  const maintainers = list(item.maintainers, 'module.maintainers', 1, 10).map((entry, index) => login(entry, 'module.maintainers[' + index + ']'))
  if (!maintainers.includes(author.github)) fail('module.maintainers', 'include the author, who maintains the module until they hand it over')
  if (new Set(maintainers).size !== maintainers.length) fail('module.maintainers', 'list each maintainer once')

  const presentationValue = object(item.presentation, 'module.presentation', ['label', 'family', 'summary', 'overview', 'highlights', 'usage'])
  const presentation = {
    label: text(presentationValue.label, 'module.presentation.label', 40), family: text(presentationValue.family, 'module.presentation.family', 40),
    summary: text(presentationValue.summary, 'module.presentation.summary', 240), overview: text(presentationValue.overview, 'module.presentation.overview'),
    highlights: texts(presentationValue.highlights, 'module.presentation.highlights', 1, 8, 200), usage: texts(presentationValue.usage, 'module.presentation.usage', 1, 8, 300),
  }

  const accessValue = item.access as Record<string, unknown> | null
  const access: ModwerkModule['access'] = accessValue && typeof accessValue === 'object' && 'noUiReason' in accessValue
    ? { noUiReason: text(object(accessValue, 'module.access', ['noUiReason']).noUiReason, 'module.access.noUiReason', 400) }
    : (() => { const value = object(item.access, 'module.access', ['location', 'steps', 'screenshots']); return { location: text(value.location, 'module.access.location', 200), steps: texts(value.steps, 'module.access.steps', 1, 12, 300), screenshots: list(value.screenshots, 'module.access.screenshots', 0, 8).map((path, index) => modulePath(path, 'module.access.screenshots[' + index + ']')) } })()

  const controls = list(item.controls, 'module.controls', 0, 64).map((entry, index) => {
    const path = 'module.controls[' + index + ']', control = object(entry, path, ['name', 'default', 'doc', 'labels'])
    if (control.default !== null && (typeof control.default !== 'number' || !Number.isFinite(control.default))) fail(path + '.default', 'expected a number or null')
    return { name: text(control.name, path + '.name', 40), default: control.default as number | null, doc: text(control.doc, path + '.doc', 600), labels: control.labels === null ? null : texts(control.labels, path + '.labels', 1, 128, 40) }
  })

  const compatibilityValue = object(item.compatibility, 'module.compatibility', ['releases', 'requires', 'conflicts', 'limitations'])
  const supported = machine.firmware?.releases.map(release => release.version) ?? []
  const releases = texts(compatibilityValue.releases, 'module.compatibility.releases', 1, 12, 20)
  for (const release of releases) if (!supported.includes(release)) fail('module.compatibility.releases', release + ' is not a ' + machine.name + ' OS release in its machine profile')
  const compatibility = { releases, requires: texts(compatibilityValue.requires, 'module.compatibility.requires', 0, 20, 60), conflicts: texts(compatibilityValue.conflicts, 'module.compatibility.conflicts', 0, 20, 60), limitations: texts(compatibilityValue.limitations, 'module.compatibility.limitations', 0, 20, 400) }

  if ((item.platform as { kind?: unknown } | null)?.kind !== machine.sdk.platform) fail('module.platform.kind', 'expected ' + machine.sdk.platform + ', the ' + machine.name + '’s platform')
  const platform = machine.sdk.platform === 'zdl' ? parseZdl(item.platform, machine, machines, id, author.github) : (() => {
    const platformValue = object(item.platform, 'module.platform', ['kind', 'core', 'build', 'events', 'claims'])
    const core = coreVersion(platformValue.core, 'module.platform.core')
    if (machine.sdk.core && /^\d/.test(machine.sdk.core.version) && compareCoreVersions(core, machine.sdk.core.version) > 0) fail('module.platform.core', 'needs core ' + core + ', newer than the machine’s core ' + machine.sdk.core.version)
    const elemod: ElemodPlatform = { kind: 'elemod', core, build: modulePath(platformValue.build, 'module.platform.build'), events: texts(platformValue.events, 'module.platform.events', 0, 16, 40), claims: texts(platformValue.claims, 'module.platform.claims', 0, 32, 80) }
    for (const event of elemod.events) if (!/^ev_[a-z_]+$/.test(event)) fail('module.platform.events', 'expected core event names such as ev_draw')
    return elemod
  })()

  const resourcesValue = object(item.resources, 'module.resources', ['memoryBytes', 'fastBytes', 'load'], ['kitDataBytes'])
  const loadValue = object(resourcesValue.load, 'module.resources.load', ['display', 'method', 'conditions'])
  const resources: ModwerkModule['resources'] = { memoryBytes: count(resourcesValue.memoryBytes, 'module.resources.memoryBytes'), fastBytes: count(resourcesValue.fastBytes, 'module.resources.fastBytes'), load: { display: text(loadValue.display, 'module.resources.load.display', 120), method: choice(loadValue.method, 'module.resources.load.method', EVIDENCE_METHODS), conditions: text(loadValue.conditions, 'module.resources.load.conditions', 600) } }
  if (resourcesValue.kitDataBytes !== undefined) resources.kitDataBytes = count(resourcesValue.kitDataBytes, 'module.resources.kitDataBytes')
  // An effect file's memory is the file the pedal keeps in its effect area.
  if (platform.kind === 'zdl' && resources.memoryBytes !== null && resources.memoryBytes !== platform.binary.bytes) fail('module.resources.memoryBytes', 'is the effect file’s size, ' + platform.binary.bytes + ' bytes')
  for (const [field, name] of [['memoryBytes', 'Shared mod memory'], ['fastBytes', 'Fast SRAM for code']] as const) {
    const budget = machine.sdk.budgets.find(entry => entry.name === name), value = resources[field]
    if (budget && value !== null && value > budget.value) fail('module.resources.' + field, value + ' bytes exceed the ' + machine.name + ' budget of ' + budget.value)
  }

  const evidence = parseEvidence(item.evidence, moduleVersion)
  const testsValue = object(item.tests, 'module.tests', ['report', 'summary'], ['documentation'])
  const tests: ModwerkModule['tests'] = { report: modulePath(testsValue.report, 'module.tests.report'), summary: text(testsValue.summary, 'module.tests.summary', 600) }
  if (testsValue.documentation !== undefined) {
    const docs = object(testsValue.documentation, 'module.tests.documentation', ['tutorial', 'screenshots', 'captureRecord'], ['retainedUiVersion'])
    const tutorial = object(docs.tutorial, 'module.tests.documentation.tutorial', ['title', 'steps'])
    const screenshots = list(docs.screenshots, 'module.tests.documentation.screenshots', 1, 24).map((value, index) => modulePath(value, 'module.tests.documentation.screenshots[' + index + ']'))
    if (new Set(screenshots).size !== screenshots.length) fail('module.tests.documentation.screenshots', 'duplicate screenshot')
    tests.documentation = { tutorial: { title: text(tutorial.title, 'module.tests.documentation.tutorial.title', 100), steps: texts(tutorial.steps, 'module.tests.documentation.tutorial.steps', 3, 8, 300) }, screenshots, captureRecord: modulePath(docs.captureRecord, 'module.tests.documentation.captureRecord') }
    // An owner-waived update may keep the captures of an earlier version whose screens it did not change (requireDigiReleaseWaiver).
    if (docs.retainedUiVersion !== undefined) tests.documentation.retainedUiVersion = version(docs.retainedUiVersion, 'module.tests.documentation.retainedUiVersion')
  }

  const licenseValue = object(item.license, 'module.license', ['spdx', 'file', 'declaration'])
  const license = { spdx: text(licenseValue.spdx, 'module.license.spdx', 120), file: modulePath(licenseValue.file, 'module.license.file'), declaration: text(licenseValue.declaration, 'module.license.declaration', 600) }

  const media = list(item.media, 'module.media', 1, 24).map((entry, index) => {
    const path = 'module.media[' + index + ']', value = object(entry, path, ['path', 'kind', 'caption', 'alt', 'credit', 'license', 'source'], ['capture'])
    const result: ModwerkModule['media'][number] = { path: modulePath(value.path, path + '.path'), kind: choice(value.kind, path + '.kind', ['thumbnail', 'screenshot', 'audio'] as const), caption: text(value.caption, path + '.caption', 200), alt: text(value.alt, path + '.alt', 300), credit: text(value.credit, path + '.credit', 200), license: text(value.license, path + '.license', 120), source: text(value.source, path + '.source', 300) }
    if (value.capture !== undefined) {
      const capture = object(value.capture, path + '.capture', ['release', 'moduleVersion', 'imageSha256', 'setup'], ['type'])
      const release = text(capture.release, path + '.capture.release', 20)
      if (!supported.includes(release)) fail(path + '.capture.release', 'expected a supported OS release')
      result.capture = { ...(capture.type === undefined ? {} : { type: choice(capture.type, path + '.capture.type', ['emulator', 'hardware'] as const) }), release, moduleVersion: version(capture.moduleVersion, path + '.capture.moduleVersion'), imageSha256: sha256(capture.imageSha256, path + '.capture.imageSha256'), setup: text(capture.setup, path + '.capture.setup', 600) }
    }
    if (result.kind === 'screenshot' && !result.capture) fail(path + '.capture', 'screenshots record the OS release, module version, image and setup they show')
    return result
  })
  if (!media.some(entry => entry.kind === 'thumbnail')) fail('module.media', 'include an original thumbnail')
  if ('screenshots' in access) for (const screenshot of access.screenshots) if (!media.some(entry => entry.path === screenshot && entry.kind === 'screenshot')) fail('module.access.screenshots', screenshot + ' must be declared as a screenshot in media')

  if (tests.documentation) {
    if (JSON.stringify(tests.documentation.tutorial.steps) !== JSON.stringify(presentation.usage)) fail('module.tests.documentation.tutorial.steps', 'must match presentation.usage in order')
    const shown = tests.documentation.retainedUiVersion ?? moduleVersion
    if (tests.documentation.retainedUiVersion !== undefined && compareModuleVersions(shown, moduleVersion) >= 0) fail('module.tests.documentation.retainedUiVersion', 'must name a version earlier than ' + moduleVersion)
    for (const path of tests.documentation.screenshots) {
      const screenshot = media.find(entry => entry.path === path && entry.kind === 'screenshot')
      if (!screenshot?.capture?.type || screenshot.capture.moduleVersion !== shown) fail('module.tests.documentation.screenshots', 'declare each current-version hardware/emulator screenshot in media')
    }
  }

  const document: ModwerkModule = {
    schemaVersion: 3, id, name: text(item.name, 'module.name', 60), version: moduleVersion, machine: machine.id, category: choice(item.category, 'module.category', MODULE_V3_CATEGORIES), exclusive: item.exclusive as boolean,
    author, maintainers, presentation, access, controls, compatibility, platform, resources, evidence, tests, license, media,
  }
  if (typeof item.exclusive !== 'boolean') fail('module.exclusive', 'expected true or false')
  if (item.exclusive !== (document.category === 'standalone')) fail('module.exclusive', 'standalone firmware, and only standalone firmware, is exclusive')
  if (document.exclusive && (platform.kind !== 'elemod' || platform.events.length || platform.claims.length)) fail('module.platform', 'standalone firmware does not link with the core: leave events and claims empty')
  if (item.source !== undefined) {
    const source = object(item.source, 'module.source', ['repository', 'revision', 'path'])
    const repository = text(source.repository, 'module.source.repository', 200), revision = text(source.revision, 'module.source.revision', 40)
    if (!/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)) fail('module.source.repository', 'expected a GitHub repository URL')
    if (!/^[a-f0-9]{40}$/.test(revision)) fail('module.source.revision', 'pin an exact 40-character commit')
    document.source = { repository, revision, path: text(source.path, 'module.source.path', 200) }
  }
  return document
}

function parseZdl(value: unknown, machine: MachineProfile, machines: readonly MachineProfile[], moduleId: string, author: string): ZdlPlatform {
  const item = object(value, 'module.platform', ['kind', 'file', 'effectId', 'effectVersion', 'dspCost', 'binary', 'screen', 'pedals'])
  const budget = (name: string) => machine.sdk!.budgets.find(entry => entry.name === name)?.value ?? Infinity
  const file = text(item.file, 'module.platform.file', 40)
  if (!/^[A-Za-z0-9_]{1,8}\.ZDL$/.test(file)) fail('module.platform.file', 'expected the name on the pedal: at most 8 letters, digits or underscores, then .ZDL')
  const id = object(item.effectId, 'module.platform.effectId', ['gid', 'fxid']), gid = id.gid, fxid = id.fxid
  if (gid !== 8 || typeof fxid !== 'number' || !Number.isInteger(fxid) || fxid < 403 || fxid >= LOCAL_IDS.first) fail('module.platform.effectId', 'added effects use group 8 and IDs 403 to ' + (LOCAL_IDS.first - 1) + ' (' + LOCAL_IDS.first + ' to ' + LOCAL_IDS.last + ' are the pedal page’s local IDs)')
  const clash = CLASHING_EFFECT_IDS.find(entry => entry.gid === gid && entry.fxid === fxid)
  if (clash) fail('module.platform.effectId', gid + '/' + fxid + ' was shipped by ' + clash.files + ' for different effects; take another ID')
  const shipped = SHIPPED_EFFECT_IDS.find(entry => entry.gid === gid && entry.author !== author && entry.ranges.some(([first, last]) => fxid >= first && fxid <= last))
  if (shipped && shipped.listed[moduleId] !== fxid) fail('module.platform.effectId', gid + '/' + fxid + ' is inside the IDs ' + shipped.collection + ' ship; take an ID outside every other author’s range')
  const effectVersion = text(item.effectVersion, 'module.platform.effectVersion', 4)
  if (!/^\d\.\d\d$/.test(effectVersion)) fail('module.platform.effectVersion', 'expected the version in the file’s header, such as 0.03')
  const dspCost = item.dspCost
  if (typeof dspCost !== 'number' || !(dspCost > 0) || dspCost > budget('Patch DSP')) fail('module.platform.dspCost', 'expected the DSP cost the pedal adds up, above 0 and within the patch budget of ' + budget('Patch DSP'))
  const binaryValue = object(item.binary, 'module.platform.binary', ['sha256', 'bytes', 'release'])
  const bytes = binaryValue.bytes
  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 1 || bytes > budget('Effect file')) fail('module.platform.binary.bytes', 'expected the file size, at most ' + budget('Effect file') + ' bytes (the largest effect proven to load)')
  const releaseValue = object(binaryValue.release, 'module.platform.binary.release', ['repository', 'tag', 'asset'])
  const repository = text(releaseValue.repository, 'module.platform.binary.release.repository', 200)
  if (!/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)) fail('module.platform.binary.release.repository', 'expected a GitHub repository URL')
  const tag = text(releaseValue.tag, 'module.platform.binary.release.tag', 100), asset = text(releaseValue.asset, 'module.platform.binary.release.asset', 100)
  if (!/\.zdl$/i.test(asset) || /[/\\]/.test(asset) || /[/\\]|\.\./.test(tag)) fail('module.platform.binary.release', 'expected a release tag and the .ZDL asset attached to it')
  const pedals = list(item.pedals, 'module.platform.pedals', 1, 8).map((entry, index) => {
    const path = 'module.platform.pedals[' + index + ']', pedal = object(entry, path, ['machine', 'firmware', 'status', 'report'])
    const profile = machines.find(other => other.id === pedal.machine && other.family === 'zoom')
    if (!profile) fail(path + '.machine', 'expected a Zoom pedal from sdk/machines')
    const firmware = text(pedal.firmware, path + '.firmware', 20)
    if (!profile.firmware?.releases.some(release => release.version === firmware)) fail(path + '.firmware', firmware + ' is not a ' + profile.name + ' release in its machine profile')
    const status = choice(pedal.status, path + '.status', ZDL_PEDAL_STATUSES), report = pedal.report === null ? null : modulePath(pedal.report, path + '.report')
    if (status !== 'untested' && !report) fail(path + '.report', status + ' needs the report behind it')
    return { machine: profile.id, firmware, status, report }
  })
  if (!pedals.some(pedal => pedal.machine === machine.id)) fail('module.platform.pedals', 'include ' + machine.name + ', the pedal the module is developed and tested on')
  if (new Set(pedals.map(pedal => pedal.machine + '@' + pedal.firmware)).size !== pedals.length) fail('module.platform.pedals', 'list each pedal and firmware once')
  return { kind: 'zdl', file, effectId: { gid, fxid }, effectVersion, dspCost, binary: { sha256: sha256(binaryValue.sha256, 'module.platform.binary.sha256'), bytes, release: { repository, tag, asset } }, screen: choice(item.screen, 'module.platform.screen', ZDL_SCREENS), pedals }
}

function parseEvidence(value: unknown, moduleVersion: string): ModwerkModule['evidence'] {
  const item = object(value, 'module.evidence', ['tier', 'moduleVersion', 'sourceSha256', 'reports', 'hardware', 'verifiedBy'])
  const tier = choice(item.tier, 'module.evidence.tier', EVIDENCE_TIERS)
  const evidence: ModwerkModule['evidence'] = {
    tier, moduleVersion: version(item.moduleVersion, 'module.evidence.moduleVersion'),
    sourceSha256: item.sourceSha256 === null ? null : sha256(item.sourceSha256, 'module.evidence.sourceSha256'),
    reports: list(item.reports, 'module.evidence.reports', 0, 12).map((path, index) => modulePath(path, 'module.evidence.reports[' + index + ']')),
    hardware: null, verifiedBy: item.verifiedBy === null ? null : login(item.verifiedBy, 'module.evidence.verifiedBy'),
  }
  if (item.hardware !== null) {
    const hardware = object(item.hardware, 'module.evidence.hardware', ['model', 'release', 'testedOn', 'tester', 'durationMinutes', 'summary', 'limitations'])
    const testedOn = text(hardware.testedOn, 'module.evidence.hardware.testedOn', 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(testedOn)) fail('module.evidence.hardware.testedOn', 'expected YYYY-MM-DD')
    evidence.hardware = { model: text(hardware.model, 'module.evidence.hardware.model', 60), release: text(hardware.release, 'module.evidence.hardware.release', 20), testedOn, tester: text(hardware.tester, 'module.evidence.hardware.tester', 80), durationMinutes: count(hardware.durationMinutes, 'module.evidence.hardware.durationMinutes'), summary: text(hardware.summary, 'module.evidence.hardware.summary', 1200), limitations: texts(hardware.limitations, 'module.evidence.hardware.limitations', 0, 20, 400) }
  }
  // Each tier claims exactly what it shows: evidence beyond "none" belongs to this version and its source.
  if (tier === 'none' && (evidence.hardware || evidence.verifiedBy)) fail('module.evidence.tier', 'raise the tier to record hardware or owner verification')
  if (tier !== 'none') {
    if (evidence.moduleVersion !== moduleVersion) fail('module.evidence.moduleVersion', 'evidence must be for this module version')
    if (!evidence.sourceSha256) fail('module.evidence.sourceSha256', 'bind the evidence to the tested source')
    if (!evidence.reports.length) fail('module.evidence.reports', 'include the text reports behind the tier')
  }
  if ((tier === 'author-hardware' || tier === 'owner-verified') && !evidence.hardware) fail('module.evidence.hardware', 'hardware tiers need the hardware report')
  if (tier === 'owner-verified' && !evidence.verifiedBy) fail('module.evidence.verifiedBy', 'name the owner who verified the actual report')
  if (tier !== 'owner-verified' && evidence.verifiedBy) fail('module.evidence.verifiedBy', 'only owner-verified evidence names a verifier')
  return evidence
}

// Tiered release gate: published versions measure their memory and load and carry the author's hardware report.
type ZoomReleaseApprovals = {
  machine: string; firmware: string; sourceRepository: string
  modules: Record<string, { version: string; binarySha256: string; sourceRevision: string; sourcePath: string }>
}

function hasZoomReleaseWaiver(document: ModwerkModule, zoomApprovals?: ZoomReleaseApprovals): boolean {
  const { platform, evidence, source } = document
  if (!zoomApprovals || platform.kind !== 'zdl' || document.machine !== zoomApprovals.machine ||
      !Object.hasOwn(zoomApprovals.modules, document.id)) return false

  const pin = zoomApprovals.modules[document.id]
  const [pedal] = platform.pedals
  return document.version === pin.version && source?.repository === zoomApprovals.sourceRepository &&
    source.revision === pin.sourceRevision && source.path === pin.sourcePath &&
    platform.binary.sha256 === pin.binarySha256 && evidence.sourceSha256 === pin.binarySha256 &&
    evidence.tier === 'emulator' && evidence.moduleVersion === pin.version && evidence.hardware === null &&
    evidence.verifiedBy === null && evidence.reports.length > 0 &&
    platform.pedals.length === 1 && pedal.machine === document.machine && pedal.firmware === zoomApprovals.firmware &&
    pedal.status === 'untested' && pedal.report === null
}

// The owner's release waivers for Digitakt, Digitone and other elemod modules (sdk/approvals/digi-release-waivers.json): one entry
// per module binds one exact version and package. It lists what it waives: 'author-hardware' publishes emulator evidence, which the
// library shows as hardware untested; 'current-version-screenshots' keeps the captures of retainedUiVersion, whose screens the update
// did not change. Anything it does not list is still required.
export const DIGI_WAIVABLE = ['author-hardware', 'current-version-screenshots'] as const
export type DigiReleaseWaivers = {
  approvedBy: string
  modules: Record<string, { version: string; approvedOn: string; packageSha256: string; waived: (typeof DIGI_WAIVABLE)[number][]; retainedUiVersion?: string; ownerStatement: string }>
}

/** The waiver entry that covers this exact version, or null. `packageSha256` is the SHA-256 of the module's built package. */
export function digiReleaseWaiver(document: ModwerkModule, waivers: DigiReleaseWaivers | undefined, packageSha256: string | null) {
  const pin = waivers?.modules[document.machine + '/' + document.id]
  if (!pin || document.platform.kind !== 'elemod' || waivers?.approvedBy !== 'repeat98') return null
  if (pin.version !== document.version || pin.packageSha256 !== packageSha256 || !pin.ownerStatement.trim() || !pin.waived.length || pin.waived.some(item => !DIGI_WAIVABLE.includes(item))) return null
  if (pin.waived.includes('current-version-screenshots') !== (pin.retainedUiVersion !== undefined)) return null
  return pin
}

/** A retained UI version and emulator evidence each need the owner's waiver for this exact version and package. */
export function requireDigiReleaseWaiver(document: ModwerkModule, pin: ReturnType<typeof digiReleaseWaiver>) {
  const retained = document.tests.documentation?.retainedUiVersion
  if (retained !== undefined && (!pin?.waived.includes('current-version-screenshots') || pin.retainedUiVersion !== retained)) fail(document.id + '.tests.documentation.retainedUiVersion', 'keeping earlier captures needs the owner’s waiver for this exact version and package in sdk/approvals/digi-release-waivers.json')
  const { evidence } = document
  if (pin?.waived.includes('author-hardware') && (evidence.tier !== 'emulator' || evidence.moduleVersion !== document.version || evidence.hardware !== null || evidence.verifiedBy !== null || !evidence.reports.length)) fail(document.id + '.evidence', 'a waived hardware test publishes this version’s emulator evidence and its report, and claims no hardware')
}

export function requireModwerkPublication(document: ModwerkModule, zoomApprovals?: ZoomReleaseApprovals, digiWaiver?: ReturnType<typeof digiReleaseWaiver>) {
  if (document.resources.memoryBytes === null) fail(document.id + '.resources.memoryBytes', 'measure the module’s memory before publication')
  if (document.resources.load.method === 'unmeasured') fail(document.id + '.resources.load.method', 'measure the audio and CPU load before publication')
  const waived = hasZoomReleaseWaiver(document, zoomApprovals) || Boolean(digiWaiver?.waived.includes('author-hardware'))
  if (!waived && EVIDENCE_TIERS.indexOf(document.evidence.tier) < EVIDENCE_TIERS.indexOf('author-hardware')) fail(document.id + '.evidence.tier', 'publication needs at least author-hardware evidence')
  if ('screenshots' in document.access && !document.access.screenshots.length) fail(document.id + '.access.screenshots', 'publication needs actual screenshots of where the mod appears')
  if (!waived && document.platform.kind === 'zdl' && !document.platform.pedals.some(pedal => pedal.machine === document.machine && pedal.status === 'confirmed')) fail(document.id + '.platform.pedals', 'publication needs a confirmed hardware report on ' + document.machine)
}

// The elemod build spec (build.json): what Modwerk's toolchain compiles and links. Stock bytes never appear here:
// each patch site names its address, length and the SHA-256 of the stock bytes it expects in the owner's own file.
export const ELEMOD_SITE_OPS = ['jmp', 'jsr', 'keep2', 'ptr', 'lea', 'bytes'] as const
type ElemodSiteGuard = { addr: string; len: number; stockSha256: string }
export type ElemodSite = ElemodSiteGuard & (
  { op: 'jmp' | 'jsr' | 'keep2' | 'ptr'; target: string } |
  { op: 'lea'; target: string; register: number } |
  { op: 'bytes'; new: string; kind: 'code' | 'data'; relocs?: ElemodSiteReloc[]; target?: never }
)
/** An absolute 32-bit address of a module symbol, written at byte `at` of a `bytes` site. */
export type ElemodSiteReloc = { at: number; target: string }
export type ElemodRelease = { defsym: Record<string, string>; cflags: string[]; sites: ElemodSite[] }
export type ElemodBuildSpec = {
  strings: Record<string, string>
  schemaVersion: 1; sources: string[]; defsym: Record<string, string>; cflags: string[]; weak: string[]
  subscribe: { event: string; fn: string; order: number }[]
  contribute: { to: string; order: number; data: string; relocs: [number, 'abs32' | 'pc32' | 'pc16', string, number][] }[]
  collections: Record<string, number>; copied: { lo: string; hi: string; to: string }[]; regions: { name: string; lo: string; hi: string }[]
  storage: { sym: string; scope: 'sound' | 'kit' | 'global' | 'track' | 'pattern' | 'project'; bits: number }[]   // mod storage fields, for a core that keeps them
  claims: string[]; requires: string[]
  // A Digitakt II machine module's sound-chip player: its source, assembled into the package's build.dt2_sharc, and
  // the machine types (7-10, each claimed as machine:<type>) whose voices it plays from which entry label.
  sharc?: { source: string; players: { type: number; entry: string }[] }
  // Steps that need the stock OS run only during the owner's local build, never in CI.
  derive: { kind: string; note: string; release: string; releases: string[]; block: [string, string]; sram: [string, string]; callSites: { addr: string; len: number; stockSha256: string; target: string }[] } | null
  releases: Record<string, ElemodRelease>
}
const symbol = (value: unknown, path: string) => { const item = text(value, path, 80); if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(item)) fail(path, 'expected a C symbol'); return item }
const address = (value: unknown, path: string) => { const item = text(value, path, 10); if (!/^0x[0-9a-f]{8}$/.test(item)) fail(path, 'expected a 32-bit address such as 0x4000a770'); return item }
const hexBytes = (value: unknown, path: string) => { const item = text(value, path, 512); if (!/^([0-9a-f]{2})+$/.test(item)) fail(path, 'expected the module’s own bytes as lowercase hex'); return item }
function defines(value: unknown, path: string): Record<string, string> {
  const item = object(value, path, Object.keys((value ?? {}) as object))
  return Object.fromEntries(Object.entries(item).map(([key, entry]) => [symbol(key, path + '.' + key), text(String(entry), path + '.' + key, 40)]))
}
/** Also validate compiled recipes at their consumption boundary, not just build.json. */
export function parseElemodSite(value: unknown, path = 'site'): ElemodSite {
  const entry = object(value, path, ['addr', 'len', 'stockSha256', 'op'], ['target', 'register', 'new', 'kind', 'relocs'])
  const op = choice(entry.op, path + '.op', ELEMOD_SITE_OPS)
  const required = op === 'bytes' ? ['new', 'kind'] : op === 'lea' ? ['target', 'register'] : ['target']
  const site = object(value, path, ['addr', 'len', 'stockSha256', 'op', ...required], op === 'bytes' ? ['relocs'] : [])
  const len = count(site.len, path + '.len')
  if (!len || len > 64) fail(path + '.len', 'expected a length of 1–64 bytes')
  const guard = { addr: address(site.addr, path + '.addr'), len, stockSha256: sha256(site.stockSha256, path + '.stockSha256') }
  if (op === 'bytes') {
    const bytes = hexBytes(site.new, path + '.new'), kind = choice(site.kind, path + '.kind', ['code', 'data'] as const)
    if (bytes.length !== len * 2 || kind === 'code' && (len % 2 || Number(guard.addr) % 2)) fail(path, 'invalid authored byte patch length or alignment')
    if (!('relocs' in site)) return { ...guard, op, new: bytes, kind }
    // Each reloc fills four zero bytes of `new` with a symbol's address; the stock hash still guards the whole site.
    const relocs = list(site.relocs, path + '.relocs', 1, 16).map((value, index) => {
      const where = path + '.relocs[' + index + ']', reloc = object(value, where, ['at', 'target'])
      const at = count(reloc.at, where + '.at')
      if (at === null || at + 4 > len || kind === 'code' && (at < 2 || at % 2)) fail(where + '.at', kind === 'code' ? 'expected an even offset past the opcode word, inside the site' : 'expected an offset inside the site')
      if (bytes.slice(at * 2, at * 2 + 8) !== '00000000') fail(where + '.at', 'expected the four bytes the address fills to be 00000000 in new')
      return { at, target: symbol(reloc.target, where + '.target') }
    }).sort((a, b) => a.at - b.at)
    relocs.forEach((reloc, index) => { if (index && reloc.at < relocs[index - 1].at + 4) fail(path + '.relocs', 'relocations overlap') })
    return { ...guard, op, new: bytes, kind, relocs }
  }
  if (op === 'ptr' ? len !== 4 : op === 'keep2' || op === 'lea' ? len !== 6 : len < 6 || len % 2) fail(path, 'invalid explicit patch length')
  if (op !== 'ptr' && Number(guard.addr) % 2) fail(path, 'code patch must be aligned')
  const target = symbol(site.target, path + '.target')
  if (op === 'lea') {
    const register = count(site.register, path + '.register')
    if (register === null || register > 7) fail(path + '.register', 'expected address register 0–7')
    return { ...guard, op, target, register }
  }
  return { ...guard, op, target }
}
function sites(value: unknown, path: string): ElemodSite[] {
  return list(value, path, 0, 256).map((entry, index) => parseElemodSite(entry, path + '[' + index + ']'))
}
function range(value: unknown, path: string): [string, string] {
  const pair = list(value, path, 2, 2), lo = address(pair[0], path + '[0]'), hi = address(pair[1], path + '[1]')
  if (parseInt(lo, 16) >= parseInt(hi, 16)) fail(path, 'expected a start below its end')
  return [lo, hi]
}

export function parseElemodBuild(value: unknown, document: Pick<ModwerkModule, 'platform' | 'compatibility'>): ElemodBuildSpec {
  const platform = document.platform
  if (platform.kind !== 'elemod') fail('build', 'only elemod modules have a build.json')
  const keys = ['schemaVersion', 'sources', 'defsym', 'cflags', 'weak', 'subscribe', 'contribute', 'collections', 'copied', 'regions', 'claims', 'requires', 'derive', 'releases'] as const
  const item = object(value, 'build', keys, ['strings', 'storage', 'sharc'])
  if (item.schemaVersion !== 1) fail('build.schemaVersion', 'expected 1')
  const sources = list(item.sources, 'build.sources', 1, 64).map((path, index) => {
    const file = modulePath(path, 'build.sources[' + index + ']')
    if (!/^src\/.+\.(c|s|S)$/.test(file)) fail('build.sources[' + index + ']', 'expected C or assembly under src/')
    return file
  })
  const subscribe = list(item.subscribe, 'build.subscribe', 0, 32).map((entry, index) => {
    const at = 'build.subscribe[' + index + ']', value = object(entry, at, ['event', 'fn', 'order'])
    const event = text(value.event, at + '.event', 40)
    if (!/^ev_[a-z_]+$/.test(event)) fail(at + '.event', 'expected a core event such as ev_draw')
    return { event, fn: symbol(value.fn, at + '.fn'), order: count(value.order, at + '.order') ?? 0 }
  })
  const contribute = list(item.contribute, 'build.contribute', 0, 32).map((entry, index) => {
    const at = 'build.contribute[' + index + ']', value = object(entry, at, ['to', 'order', 'data', 'relocs'])
    const relocs = list(value.relocs, at + '.relocs', 0, 32).map((reloc, r) => {
      const parts = list(reloc, at + '.relocs[' + r + ']', 4, 4)
      return [count(parts[0], at + '.relocs[' + r + '][0]') ?? 0, choice(parts[1], at + '.relocs[' + r + '][1]', ['abs32', 'pc32', 'pc16'] as const), text(parts[2], at + '.relocs[' + r + '][2]', 80), typeof parts[3] === 'number' && Number.isSafeInteger(parts[3]) ? parts[3] : fail(at + '.relocs[' + r + '][3]', 'expected an integer addend')] as [number, 'abs32' | 'pc32' | 'pc16', string, number]
    })
    return { to: symbol(value.to, at + '.to'), order: count(value.order, at + '.order') ?? 0, data: hexBytes(value.data, at + '.data'), relocs }
  })
  const collectionsValue = object(item.collections, 'build.collections', Object.keys((item.collections ?? {}) as object))
  const collections = Object.fromEntries(Object.entries(collectionsValue).map(([name, entry]) => [symbol(name, 'build.collections.' + name), count(entry, 'build.collections.' + name) ?? 0]))
  const copied = list(item.copied, 'build.copied', 0, 8).map((entry, index) => { const at = 'build.copied[' + index + ']', value = object(entry, at, ['lo', 'hi', 'to']); const [lo, hi] = range([value.lo, value.hi], at); return { lo, hi, to: address(value.to, at + '.to') } })
  const regions = list(item.regions, 'build.regions', 0, 8).map((entry, index) => { const at = 'build.regions[' + index + ']', value = object(entry, at, ['name', 'lo', 'hi']); const [lo, hi] = range([value.lo, value.hi], at); return { name: text(value.name, at + '.name', 80), lo, hi } })
  const storage = list(item.storage ?? [], 'build.storage', 0, 32).map((entry, index) => {
    const at = 'build.storage[' + index + ']', value = object(entry, at, ['sym', 'scope', 'bits'])
    const bits = count(value.bits, at + '.bits') ?? 0
    if (bits < 1 || bits > 32) fail(at + '.bits', 'expected 1 to 32')
    return { sym: symbol(value.sym, at + '.sym'), scope: choice(value.scope, at + '.scope', ['sound', 'kit', 'global', 'track', 'pattern', 'project'] as const), bits }
  })
  if (new Set(storage.map(field => field.sym)).size !== storage.length) fail('build.storage', 'each field once')
  const claims = texts(item.claims, 'build.claims', 0, 32, 80)
  if ([...claims].sort().join('\n') !== [...platform.claims].sort().join('\n')) fail('build.claims', 'must match module.platform.claims')
  const events = new Set([...subscribe.map(entry => entry.event), ...contribute.map(entry => entry.to).filter(name => name.startsWith('ev_'))])
  if ([...events].sort().join('\n') !== [...platform.events].sort().join('\n')) fail('build.subscribe', 'the events the build subscribes to must match module.platform.events')
  const requires = texts(item.requires, 'build.requires', 0, 16, 60)
  for (const id of requires) if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) fail('build.requires', 'expected module ids')
  let derive: ElemodBuildSpec['derive'] = null
  if (item.derive !== null) {
    const value = object(item.derive, 'build.derive', ['kind', 'note', 'release', 'block', 'sram', 'callSites'], ['releases'])
    derive = {
      kind: symbol(value.kind, 'build.derive.kind'), note: text(value.note, 'build.derive.note', 600), release: text(value.release, 'build.derive.release', 20),
      releases: texts(value.releases ?? [value.release], 'build.derive.releases', 1, 16, 20),
      block: range(value.block, 'build.derive.block'), sram: range(value.sram, 'build.derive.sram'),
      callSites: list(value.callSites, 'build.derive.callSites', 0, 64).map((entry, index) => { const at = 'build.derive.callSites[' + index + ']', site = object(entry, at, ['addr', 'len', 'stockSha256', 'target']); return { addr: address(site.addr, at + '.addr'), len: count(site.len, at + '.len') ?? 0, stockSha256: sha256(site.stockSha256, at + '.stockSha256'), target: address(site.target, at + '.target') } }),
    }
  }
  const releasesValue = object(item.releases, 'build.releases', document.compatibility.releases)
  const releases = Object.fromEntries(document.compatibility.releases.map(release => {
    const at = 'build.releases.' + release, value = object(releasesValue[release], at, ['defsym', 'cflags', 'sites'])
    return [release, { defsym: defines(value.defsym, at + '.defsym'), cflags: texts(value.cflags, at + '.cflags', 0, 16, 60), sites: sites(value.sites, at + '.sites') }]
  }))
  if (derive && !document.compatibility.releases.includes(derive.release)) fail('build.derive.release', 'expected a supported release')
  if (derive && (derive.releases.some(release => !document.compatibility.releases.includes(release)) || !derive.releases.includes(derive.release))) fail('build.derive.releases', 'expected supported releases including the base release')
  const stringsValue = object(item.strings ?? {}, 'build.strings', Object.keys((item.strings ?? {}) as object))
  const strings = Object.fromEntries(Object.entries(stringsValue).map(([name, value]) => [symbol(name, 'build.strings.' + name), text(value, 'build.strings.' + name, 120)]))
  let sharc: ElemodBuildSpec['sharc']
  if (item.sharc !== undefined) {
    const value = object(item.sharc, 'build.sharc', ['source', 'players'])
    const source = modulePath(value.source, 'build.sharc.source')
    if (!/^src\/.+\.sharc$/.test(source)) fail('build.sharc.source', 'expected a .sharc source under src/')
    const players = list(value.players, 'build.sharc.players', 1, 4).map((entry, index) => {
      const at = 'build.sharc.players[' + index + ']', player = object(entry, at, ['type', 'entry'])
      const type = count(player.type, at + '.type')
      if (type === null || type < 7 || type > 10) fail(at + '.type', 'expected an added machine type, 7 to 10')
      if (!claims.includes('machine:' + type)) fail(at + '.type', 'claim the machine type as machine:' + type)
      return { type: type!, entry: symbol(player.entry, at + '.entry') }
    })
    if (new Set(players.map(player => player.type)).size !== players.length) fail('build.sharc.players', 'one player per machine type')
    sharc = { source, players }
  }
  return { schemaVersion: 1, sources, strings, defsym: defines(item.defsym, 'build.defsym'), cflags: texts(item.cflags, 'build.cflags', 0, 16, 60), weak: list(item.weak, 'build.weak', 0, 64).map((name, index) => symbol(name, 'build.weak[' + index + ']')), subscribe, contribute, collections, copied, regions, storage, claims, requires, derive, releases, ...(sharc ? { sharc } : {}) }
}

// Framework sources are compiled and resolved, but are not library/UI modules.
export function parseElemodDependency(value: unknown, machine: MachineProfile) {
  const item = object(value, 'dependency', ['schemaVersion', 'document'])
  if (item.schemaVersion !== 1) fail('dependency.schemaVersion', 'expected 1')
  const d = object(item.document, 'dependency.document', ['id', 'version', 'name', 'machine', 'presentation', 'category', 'author', 'license', 'compatibility', 'platform'])
  const id = text(d.id, 'dependency.id', 60)
  if (!/^[a-z][a-z0-9-]*$/.test(id) || d.machine !== machine.id || d.category !== 'system') fail('dependency', 'invalid framework identity')
  const c = object(d.compatibility, 'dependency.compatibility', ['releases', 'requires', 'conflicts'])
  const releases = texts(c.releases, 'dependency.releases', 1, 12, 20)
  if (new Set(releases).size !== releases.length || releases.some(release => !machine.firmware?.releases.some(r => r.version === release))) fail('dependency.releases', 'expected unique supported releases')
  const ids = (v: unknown, path: string) => texts(v, path, 0, 20, 60).map(id => { if (!/^[a-z][a-z0-9-]*$/.test(id)) fail(path, 'invalid module id'); return id })
  // A framework names the oldest core it links with when that is older than the machine's newest (Core 2.1 for the Digitakt's).
  const platform = object(d.platform, 'dependency.platform', ['build', 'events', 'claims'], ['core'])
  return {
    id, version: coreVersion(d.version, 'dependency.version'), name: text(d.name, 'dependency.name', 60), machine: machine.id,
    category: 'system', exclusive: false,
    presentation: { summary: text(object(d.presentation, 'dependency.presentation', ['summary']).summary, 'dependency.summary', 1200) },
    author: { github: login(object(d.author, 'dependency.author', ['github']).github, 'dependency.author.github') },
    license: { spdx: text(object(d.license, 'dependency.license', ['spdx']).spdx, 'dependency.license.spdx', 120) },
    compatibility: { releases, requires: ids(c.requires, 'dependency.requires'), conflicts: ids(c.conflicts, 'dependency.conflicts'), limitations: [] },
    platform: { kind: 'elemod' as const, core: platform.core === undefined ? machine.sdk?.core?.version ?? '1.0' : coreVersion(platform.core, 'dependency.platform.core'), build: modulePath(platform.build, 'dependency.build'), events: texts(platform.events, 'dependency.events', 0, 32, 40), claims: texts(platform.claims, 'dependency.claims', 0, 32, 80) },
  }
}
