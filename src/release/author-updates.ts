import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { compareModuleVersions } from '../catalog/versions.ts'

export const AUTHOR_RELEASE_REQUEST = 'Automatically merge and publish my module update after checks pass.'
export const AUTHOR_RELEASE_EVIDENCE = 'I verified the source, licences, UI and qualification reports, including instance isolation and Part/project/reboot persistence where applicable; no required acceptance check is failed or untested; projects saved with the published version keep their controls and sound, apart from the fixes the release notes name.'
export const ACTIONS_BOT_ID = 41898282
export type AuthorRegistry = { schemaVersion: 1; accounts: Record<string, number> }
export type AuthorModule = { folder: string; document: Record<string, unknown> }
export type AuthorChange = { path: string; before: string | null; after: string | null; regular: boolean }
/** The served elekloader catalog (upstream plus every module record) at the base and at the head, assembled by trusted code. */
export type AuthorVendor = { catalog: Record<string, unknown>; next: Record<string, unknown>; lock: Record<string, unknown>; artifacts: Record<string, Record<string, unknown>> }
const CATALOG_RECORD = /^sdk\/imports\/elekloader-[a-z0-9][a-z0-9.-]*\.json$/
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]))
  return value
}
export function parseAuthorRegistry(value: unknown): AuthorRegistry {
  const registry = object(value), accounts = object(registry.accounts)
  if (registry.schemaVersion !== 1 || Object.keys(registry).sort().join(',') !== 'accounts,schemaVersion' || !Object.keys(accounts).length) throw new Error('Invalid module author registry.')
  for (const [login, id] of Object.entries(accounts)) if (!/^[a-z0-9-]{1,39}$/.test(login) || !Number.isSafeInteger(id) || Number(id) < 1) throw new Error('Pin each module author to an immutable GitHub account ID.')
  return registry as AuthorRegistry
}
// Authors the owner trusts to approve and release their own modules' updates (owner, 2 December 2026). The file sits under
// sdk/approvals/, so neither an author update nor a maintainer's merge can change it (release-approval.mjs GATE_PATHS).
export const TRUSTED_AUTHORS_FILE = 'sdk/approvals/trusted-authors.json'
/** The owner's trusted authors: lowercased login -> immutable account id. */
export function parseTrustedAuthors(value: unknown) {
  const file = object(value), result = new Map<string, number>()
  if (file.schemaVersion !== 1 || !Array.isArray(file.authors)) throw new Error('Invalid ' + TRUSTED_AUTHORS_FILE + '.')
  for (const item of file.authors) {
    const entry = object(item)
    if (typeof entry.login !== 'string' || !/^[A-Za-z0-9-]{1,39}$/.test(entry.login) || !Number.isSafeInteger(entry.id) || Number(entry.id) < 1 || entry.approvedBy !== 'repeat98' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(String(entry.approvedOn)) || typeof entry.ownerStatement !== 'string' || !entry.ownerStatement.trim()) throw new Error('Invalid author in ' + TRUSTED_AUTHORS_FILE + '.')
    result.set(entry.login.toLowerCase(), Number(entry.id))
  }
  return result
}
export function readTrustedAuthors(root: string) {
  try { return parseTrustedAuthors(JSON.parse(readFileSync(join(root, TRUSTED_AUTHORS_FILE), 'utf8'))) }
  catch (error) { if ((error as { code?: string }).code === 'ENOENT') return new Map<string, number>(); throw error }
}
const moduleHandles = (document: Record<string, unknown>) => [object(document.author).github, ...(Array.isArray(document.maintainers) ? document.maintainers : [])]
  .filter((handle): handle is string => typeof handle === 'string').map(handle => handle.toLowerCase())
/** Who may sign sdk/approvals/<id>-build-approval.json: the owner, or a trusted author the module names as author or maintainer. */
export function mayApprove(approvedBy: unknown, document: Record<string, unknown>, trusted: ReadonlyMap<string, number>) {
  if (approvedBy === 'repeat98') return true
  const login = typeof approvedBy === 'string' ? approvedBy.toLowerCase() : ''
  return trusted.has(login) && moduleHandles(document).includes(login)
}
function checked(body: unknown, text: string) {
  return typeof body === 'string' && body.split(/\r?\n/).some(line => /^\s*- \[[xX]\] /.test(line) && line.replace(/^\s*- \[[xX]\] /, '').trim() === text)
}
export function authorRequestedRelease(body: unknown) { return checked(body, AUTHOR_RELEASE_REQUEST) && checked(body, AUTHOR_RELEASE_EVIDENCE) }
/** Select an event candidate only; live PR ownership, opt-in, scope and exact CI are rechecked before merge. */
export function authorReleaseEvent(value: unknown): { head: string; number?: number; runId?: number; source?: { id: number; branch: string } } {
  const event = object(value), run = object(event.workflow_run), pr = object(event.pull_request)
  const validId = (id: unknown): id is number => Number.isSafeInteger(id) && Number(id) > 0
  const validHead = (head: unknown): head is string => typeof head === 'string' && /^[a-f0-9]{40}$/.test(head)
  if ('workflow_run' in event) {
    if (event.action !== 'completed' || run.event !== 'pull_request' || run.status !== 'completed' || run.conclusion !== 'success' || !validId(run.id) || !validHead(run.head_sha)) throw new Error('Only successful PR workflow completions can request author release.')
    // A description check only asks us to look again. Its id cannot stand in for the required Module PR checks.
    if (run.path === '.github/workflows/pr-description.yml') {
      const id = object(run.head_repository).id
      if (!validId(id) || typeof run.head_branch !== 'string' || !run.head_branch) throw new Error('Missing PR source.')
      return { head: run.head_sha, source: { id, branch: run.head_branch } }
    }
    if (run.path !== '.github/workflows/module-pr.yml') throw new Error('Unexpected author release workflow.')
    return { head: run.head_sha, runId: run.id }
  }
  const head = object(pr.head).sha
  if (event.action !== 'edited' || pr.state !== 'open' || pr.draft || object(pr.base).ref !== 'main' || !validId(pr.number) || !validHead(head)) throw new Error('Only edits to an open main PR can request author release.')
  return { head, number: pr.number }
}
const packageNames = ['dsp-packages', 'coldfire-packages', 'resident-dsp', 'rom-packages', 'bootstrap-package', 'menu-recipes', 'descriptor-recipes', 'platform-writes', 'requested-packages', 'utility-packages', 'usb-audio-packages', 'module-build']
function manifestPath(folder: string) { return folder + '/' + (folder.startsWith('sdk/octatrack/') ? 'octamod' : 'modwerk') + '.module.json' }
export function moduleReleaseId(module: AuthorModule) { return module.folder.startsWith('sdk/octatrack/') ? String(module.document.id) : String(module.document.machine) + '-' + module.document.id }
function ownership(document: Record<string, unknown>) { return { id: document.id, machine: document.machine, author: document.author, maintainers: document.maintainers, license: document.license, exclusive: document.exclusive, effectId: object(document.compatibility).effectId } }
function packageProjection(value: unknown, ids: Set<string>, changedPackages: Set<string>, name: string, depth = 0): unknown {
  if (Array.isArray(value)) return value.filter(item => {
    const row = object(item)
    return !ids.has(String(row.moduleId ?? row.id)) && !(Array.isArray(row.moduleIds) && row.moduleIds.some(id => ids.has(String(id))))
  }).map(item => packageProjection(item, ids, changedPackages, name, depth + 1))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => {
    if (depth === 0 && key === 'sourceCommit') return false
    if (depth === 0 && name === 'module-build' && key === 'sourceTreeSha256') return false
    if (depth === 0 && name === 'requested-packages' && key === 'analog' && ids.has('analog-bassdrum')) return false
    return true
  }).map(([key, item]) => {
    if (depth === 0 && key === 'moduleVersions') return [key, Object.fromEntries(Object.entries(object(item)).filter(([id]) => !ids.has(id)))]
    if (depth === 0 && name === 'module-build' && key === 'files') return [key, Object.fromEntries(Object.entries(object(item)).map(([file, entry]) => [file, changedPackages.has(file) ? null : entry]))]
    return [key, packageProjection(item, ids, changedPackages, name, depth + 1)]
  }))
}
function authorizeVendor(vendor: AuthorVendor | undefined, changes: readonly AuthorChange[], ids: Set<string>, next: Map<string, Record<string, unknown>>) {
  const paths = changes.filter(change => change.path.startsWith('vendor/elekloader/') || CATALOG_RECORD.test(change.path))
  if (!paths.length) return new Set<string>()
  if (!vendor?.next) throw new Error('An author package needs a previously approved elekloader catalog.')
  const catalog = object(vendor.next)
  const oldRows = Array.isArray(vendor.catalog.mods) ? vendor.catalog.mods.map(object) : [], rows = Array.isArray(catalog.mods) ? catalog.mods.map(object) : []
  const id = (row: Record<string, unknown>) => String(row.device).replace(/-mk1$/, '') + '-' + row.id
  const identity = (row: Record<string, unknown>) => [row.id, row.device, row.os, row.license, row.author, row.requires, row.needs_core]
  const project = (value: Record<string, unknown>) => ({ ...value, revision: null, mods: (value.mods as unknown[]).map(object).map(row => ids.has(id(row)) ? identity(row) : row) })
  if (!same(project(vendor.catalog), project(catalog))) throw new Error('Other elekloader modules, cores, OS targets and licences require owner review.')
  // The lock pins the kit and the upstream catalog, so an author update never changes it. A module record may hold
  // only the author's own pins, before and after.
  const permitted = new Set<string>()
  for (const record of paths.filter(change => CATALOG_RECORD.test(change.path))) {
    const pins = [record.before, record.after].flatMap(text => text === null ? [] : Object.values(object(JSON.parse(text))).filter(Array.isArray).flat().map(object))
    if (!pins.length || pins.some(row => !ids.has(id(row)))) throw new Error('Elekloader records of other modules or cores require owner review.')
    permitted.add(record.path)
  }
  for (const row of rows.filter(row => ids.has(id(row)))) {
    const old = oldRows.find(item => same(identity(item), identity(row)))
    if (!old || typeof row.file !== 'string' || typeof old.file !== 'string' || !/^[A-Za-z0-9_.-]+\.elemod$/.test(row.file) || !next.has(id(row))) throw new Error('Invalid author elekloader package identity.')
    if (same(row, old)) throw new Error('Update every approved OS package for each released Digi module.')
    if (![next.get(id(row))?.version, String(next.get(id(row))?.version).split('-')[0]].includes(row.version as string)) throw new Error('The released elekloader package must match the updated module version.')
    const source = object(row.source), moduleSource = object(next.get(id(row))?.source)
    if (source.repo !== object(old.source).repo || 'https://github.com/' + source.repo !== moduleSource.repository || source.commit !== moduleSource.revision || typeof source.commit !== 'string' || !/^[a-f0-9]{40}$/.test(source.commit)) throw new Error('Pin author packages to the approved repository and exact updated module source commit.')
    const file = 'vendor/elekloader/catalog/' + row.file, packageEdit = paths.find(change => change.path === file)
    if (!packageEdit?.after || packageEdit.after === packageEdit.before) throw new Error('A native release must include its updated elekloader package.')
    const pkg = object(JSON.parse(packageEdit.after)), original = vendor.artifacts[old.file]
    if (!original || pkg.elemod !== 2 || pkg.id !== row.id || pkg.version !== row.version || pkg.license !== row.license || pkg.author !== original.author || !same(pkg.target, original.target)) throw new Error('The authored package must retain its approved module, author, licence and stock target.')
    permitted.add(file)
    if (old.file !== row.file) {
      const removed = paths.find(change => change.path === 'vendor/elekloader/catalog/' + old.file)
      if (!removed || removed.after !== null) throw new Error('Remove the obsolete author package when renaming its release.')
      permitted.add(removed.path)
    }
  }
  if (paths.some(change => !permitted.has(change.path))) throw new Error('Elekloader changes outside the author packages require owner review.')
  for (const moduleId of ids) if (/^(digitakt|digitone)-/.test(moduleId) && !rows.some(row => id(row) === moduleId)) throw new Error('Every released Digi module needs matching approved native packages.')
  if (![...permitted].some(path => path.endsWith('.elemod'))) throw new Error('An author package update must change a pinned native package.')
  return permitted
}

/** On the Octatrack the list holds only the drawn controls, packed in slot order, so this sees their order, names,
 * counts and labels but not their slots: keeping each knob on its slot rests on the author's evidence box.
 * shortcut: no slot field in the generated controls; check slots once the generator writes them.
 * Other machines list gestures and pages, matched by name. Appending a control or a labelled value (a new mode
 * after the old ones), or changing a default or description, passes. */
export function changedControls(before: unknown, after: unknown, positional: boolean): string[] {
  const list = (value: unknown) => Array.isArray(value) ? value.map(object) : []
  const next = list(after)
  return list(before).flatMap((control, index) => {
    const name = String(control.name), named = next.find(item => item.name === control.name), now = positional ? next[index] : named
    if (!now) return [name + (positional && index >= next.length ? ' removed' : ' renamed or removed')]
    if (now.name !== control.name) return [name + (named ? ' moved' : ' renamed or replaced')]
    // A stored value is an index into the labels, so labels added after the old ones leave every saved value as it was.
    const appended = Array.isArray(control.labels) && Array.isArray(now.labels) && now.labels.length === now.count && control.labels.every((label, i) => (now.labels as unknown[])[i] === label)
    return appended || same(now.count, control.count) && same(now.labels, control.labels) ? [] : [name + ' range or values changed']
  })
}

/** Base-branch documents and registry are the authority. PR metadata never grants access. */
export function authorizeAuthorUpdate(registry: AuthorRegistry, author: unknown, modules: readonly AuthorModule[], changes: readonly AuthorChange[], vendor?: AuthorVendor, trustedAuthors: ReadonlyMap<string, number> = new Map()) {
  parseAuthorRegistry(registry)
  const account = object(author), login = typeof account.login === 'string' ? account.login.toLowerCase() : ''
  // An unregistered login maps to undefined, so a missing id must not match it.
  if (!Number.isSafeInteger(account.id) || registry.accounts[login] !== account.id || account.type !== 'User') throw new Error('This GitHub account is not a registered module author.')
  const trusted = trustedAuthors.get(login) === account.id
  const touched = modules.filter(module => changes.some(change => change.path.startsWith(module.folder + '/')))
  if (!touched.length) throw new Error('An author release must update an existing published module.')
  const next = new Map<string, Record<string, unknown>>()
  for (const module of touched) {
    if (!moduleHandles(module.document).includes(login)) throw new Error('Another author owns ' + moduleReleaseId(module) + '.')
    const manifest = changes.find(change => change.path === manifestPath(module.folder))
    if (!manifest?.after || !manifest.before) throw new Error('Update the manifest and semantic version for ' + moduleReleaseId(module) + '.')
    const document = object(JSON.parse(manifest.after))
    if (!same(ownership(document), ownership(module.document))) throw new Error('Ownership, licence and module identity changes require owner review.')
    if (typeof document.version !== 'string' || typeof module.document.version !== 'string' || compareModuleVersions(document.version, module.document.version) <= 0) throw new Error('Increase the semantic version for ' + moduleReleaseId(module) + '.')
    // A contributor cannot make a new owner waiver, or carry one into changed runtime code.
    if (object(document.tests).releaseWaiver || object(object(document.tests).qualification).hardware && object(object(object(document.tests).qualification).hardware).kind === 'owner-waived') throw new Error('Owner release waivers require owner review.')
    const controls = changedControls(module.document.controls, document.controls, module.folder.startsWith('sdk/octatrack/'))
    if (controls.length) throw new Error('Changed controls in ' + moduleReleaseId(module) + ' (' + controls.slice(0, 5).join(', ') + '): projects saved with the published version may play differently. Ask the owner to review it, or ship a breaking change as a new module (docs/MODULE_AUTHOR_UPDATES.md#updates-keep-saved-work).')
    next.set(moduleReleaseId(module), document)
  }
  const ids = new Set(touched.map(moduleReleaseId)), octatrack = touched.some(module => module.folder.startsWith('sdk/octatrack/'))
  const changedPackages = new Set(changes.filter(change => change.path.startsWith('src/engine/assets/')).map(change => change.path.slice('src/engine/assets/'.length)))
  const vendorPaths = authorizeVendor(vendor, changes, ids, next)
  let packages = false
  for (const change of changes) {
    if (!change.regular || Array.from(change.path).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) || change.path.split('/').some(part => ['.', '..', '.git', '.github', '.gitattributes', '.gitmodules'].includes(part)) || /\.(bin|syx|zip|exe|dll|dylib)$/i.test(change.path)) throw new Error('Unsafe author update path: ' + change.path)
    const own = touched.find(module => change.path.startsWith(module.folder + '/'))
    if (own) {
      if (change.path === own.folder + '/' + object(own.document.license).file || /^(?:licen[cs]e|copying|notice)(?:[._-]|$)/i.test(change.path.split('/').at(-1) ?? '')) throw new Error('Licence text changes require owner review.')
      continue
    }
    if (vendorPaths.has(change.path)) continue
    if (change.path === 'sdk/catalog.json' || change.path === 'src/catalog/module-documents.json') {
      if (!change.before || !change.after) throw new Error('Catalog removal requires owner review.')
      const before = object(JSON.parse(change.before)), after = object(JSON.parse(change.after))
      const project = (value: Record<string, unknown>) => {
        if (!Array.isArray(value.modules)) throw new Error('Invalid generated catalog.')
        return { ...value, modules: value.modules.map(item => {
          const row = object(item)
          if (!ids.has(String(row.id))) return row
          if (change.path === 'sdk/catalog.json') return { ...row, version: null }
          return { id: row.id, machine: row.machine, ownership: ownership(row) }
        }) }
      }
      if (!same(project(before), project(after))) throw new Error('Catalog changes outside the author modules require owner review.')
      for (const item of after.modules as unknown[]) {
        const row = object(item), id = String(row.id)
        if (ids.has(id) && row.version !== next.get(id)?.version) throw new Error('Stale author module catalog version.')
      }
      continue
    }
    // Each module's release notes are their own file, named by its release ID.
    const notes = change.path.match(/^src\/community\/module-changelogs\/([a-z0-9-]+)\.json$/)
    if (notes) {
      if (!ids.has(notes[1])) throw new Error('Release notes for another module require owner review.')
      if (!change.before || !change.after) throw new Error('Release history cannot be removed.')
      const before: unknown = JSON.parse(change.before), after: unknown = JSON.parse(change.after)
      if (!Array.isArray(before) || !Array.isArray(after)) throw new Error('Invalid release notes for ' + notes[1] + '.')
      if (before.some(note => !after.some(item => same(item, note)))) throw new Error('Preserve published release notes.')
      continue
    }
    if (/^sdk\/imports\/[a-z0-9-]+\.json$/.test(change.path) && !change.before && change.after && octatrack) {
      const record = object(JSON.parse(change.after))
      // Without a root, paths are upstream's (modules/<id>/…); with one, root plus path must stay in the module's folder or its sdk/octabam copy.
      const inside = (file: unknown) => touched.some(module => {
        const raw = String(object(file).path)
        if (typeof record.root !== 'string') return raw.startsWith('modules/' + module.document.id + '/')
        const full = posix.normalize(record.root + '/' + raw)
        return [module.folder, module.folder.replace(/^sdk\/octatrack\//, 'sdk/octabam/')].some(home => full.startsWith(home + '/'))
      })
      if (!Array.isArray(record.modules) || !record.modules.length || record.modules.some(id => !ids.has(String(id))) || !Array.isArray(record.files) || !record.files.every(inside)) throw new Error('Import records must concern only the author modules.')
      continue
    }
    if (octatrack && packageNames.some(name => change.path === 'src/engine/assets/' + name + '.json') && change.before && change.after) {
      // These exact files must reproduce the fixed compiler's output in octatrack-source.
      // No compiler, common runtime, proof-only file or application code is allowed.
      const name = change.path.slice('src/engine/assets/'.length, -5), before = JSON.parse(change.before), after = JSON.parse(change.after)
      if (name !== 'usb-audio-packages' || !ids.has('usb-audio-out-tracks-main-cue')) {
        if (!same(packageProjection(before, ids, changedPackages, name), packageProjection(after, ids, changedPackages, name))) throw new Error('Compiled packages for another module or common runtime require owner review.')
      }
      if (name === 'module-build' && object(after).approval !== null) throw new Error('A PR cannot fabricate release approval.')
      packages = true
      continue
    }
    // A trusted author signs their own Octatrack module's approval and ships its package, the rows of the other modules unchanged.
    // shortcut: CI does not rebuild a .mwrm from source, so this rests on the owner's trust; open it to every author once it does.
    const octatrackIds = new Set(touched.filter(module => module.folder.startsWith('sdk/octatrack/')).map(module => String(module.document.id)))
    const signed = change.path.match(/^sdk\/approvals\/([a-z0-9-]+)-build-approval\.json$/)
    if (trusted && signed && octatrackIds.has(signed[1])) {
      const record = change.after === null ? null : object(JSON.parse(change.after))
      if (record && (record.kind !== 'owner-approved-update' || record.id !== signed[1] || typeof record.approvedBy !== 'string' || record.approvedBy.toLowerCase() !== login)) throw new Error('A trusted author signs only their own module\'s approval, with their own login.')
      continue
    }
    const binary = change.path.match(/^public\/octatrack-modules\/([a-z0-9-]+)\/[^/]+\.mwrm$/)
    if (trusted && binary && octatrackIds.has(binary[1])) { packages = true; continue }
    const rows: Record<string, [string, (value: Record<string, unknown>) => Record<string, unknown>]> = {
      'src/engine/assets/octatrack-module-packages.json': ['packages', value => ({ ...value, packages: (value.packages as unknown[]).filter(row => !octatrackIds.has(String(object(row).id))) })],
      'sdk/machines/octatrack/frame-costs.json': ['costs', value => ({ ...value, costs: Object.fromEntries(Object.entries(object(value.costs)).filter(([id]) => !octatrackIds.has(id))) })],
    }
    if (trusted && rows[change.path] && change.before && change.after) {
      const [field, others] = rows[change.path], before = object(JSON.parse(change.before)), after = object(JSON.parse(change.after))
      if (field === 'packages' && ![before, after].every(value => Array.isArray(value.packages))) throw new Error('Invalid ' + change.path + '.')
      if (!same(others(before), others(after))) throw new Error('Packages and costs of other modules require owner review.')
      if (field === 'packages') for (const row of (after.packages as unknown[]).map(object).filter(row => octatrackIds.has(String(row.id)))) {
        if (row.version !== next.get(String(row.id))?.version || row.path !== 'octatrack-modules/' + row.id + '/' + row.version + '.mwrm') throw new Error('Stale author module package for ' + row.id + '.')
      }
      packages = true
      continue
    }
    throw new Error('Owner review required for ' + change.path + '.')
  }
  return { modules: [...ids].sort(), octatrack, packages, elemod: touched.some(module => !module.folder.startsWith('sdk/octatrack/')), vendorPackages: vendorPaths.size > 0 }
}

/** Job names bind CI to the event's base and head, including fork PRs with no API PR association. */
export function requireAuthorChecks(run: unknown, jobs: readonly unknown[], repository: string, head: string, base: string, workflowId: number, scope: { octatrack: boolean; packages: boolean; elemodCompile: boolean; requireAggregate?: boolean }) {
  const value = object(run)
  if (object(value.repository).full_name !== repository || value.workflow_id !== workflowId || value.path !== '.github/workflows/module-pr.yml' || value.event !== 'pull_request' || value.head_sha !== head || value.status !== 'completed' || value.conclusion !== 'success') throw new Error('Author release requires successful current Module PR checks.')
  const rows = jobs.map(object), required = ['scope / ' + base + ' / ' + head, 'module-contract']
  if (scope.requireAggregate) required.push('module-pr-ok')
  if (scope.octatrack || scope.packages) required.push('octatrack-source')
  if (scope.elemodCompile) required.push('elemod-source')
  for (const name of required) if (rows.filter(job => job.name === name && job.status === 'completed' && job.conclusion === 'success').length !== 1) throw new Error('Missing successful author release check: ' + name)
}
