// One source of truth for local checks, PR compilation and release scheduling.
import { execFileSync } from 'node:child_process'
import { readFileSync, lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { manifestBuildFields } from './module-source.mjs'
import { alternation, moduleFolders } from './machine-folders.mjs'
import { touchesBaseSize } from './base-size.mjs'
import { diffEntries } from './diff-entries.mjs'

// The machine registry names each machine's module folder: the Octatrack's, the elemod machines' (compiled firmware)
// and the Zoom pedals' (prebuilt effect files, no compile job).
const ELEMOD = alternation(moduleFolders('elemod')), LISTED = alternation(moduleFolders().filter(folder => folder !== 'octatrack'))
const moduleFolder = new RegExp(`^sdk\\/(${alternation(moduleFolders())})\\/modules\\/[^/]+\\/`)
const manifest = new RegExp(`^sdk\\/(octatrack|${ELEMOD})\\/modules\\/[^/]+\\/(octamod|modwerk)\\.module\\.json$`)
const digiManifest = new RegExp(`^sdk\\/(${LISTED})\\/modules\\/[^/_][^/]*\\/modwerk\\.module\\.json$`)
const catalogs = new Set(['src/catalog/module-documents.json'])
const json = text => text === null ? null : JSON.parse(text)
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item)

/** Everything beyond these presentation fields remains a code/behaviour change. */
export function withoutDocumentation(document) {
  if (!document) return document
  const result = { ...document }
  for (const key of ['presentation', 'access', 'controls', 'tests', 'media']) delete result[key]
  return result
}
function catalogIdentity(value) {
  if (Array.isArray(value)) return value.map(catalogIdentity)
  if (!value || typeof value !== 'object') return value
  if (value.id && value.version) return withoutDocumentation(value)
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, catalogIdentity(item)]))
}
export function isDocumentationPath(path) {
  return /^src\/community\/module-changelogs\/[a-z0-9-]+\.json$/.test(path) || /\.md$/i.test(path) || !!(moduleFolder.test(path) && /^(media|presentation|evidence)\//.test(path.replace(moduleFolder, '')) && /\.(png|svg|jpe?g|webp|gif|wav|mp3|flac|ogg|mp4|webm|json|txt)$/i.test(path))
    || moduleFolder.test(path) && path.endsWith('/qualification.example.json')
    || /^docs\/.*\.(png|svg|jpe?g|webp|gif)$/i.test(path)
}
export function isDocumentationChange({ path, before, after, regular = true }) {
  if (!regular) return false
  if (isDocumentationPath(path)) return true
  if (before === null || after === null) return false // New/removed modules and catalogs are never prose edits.
  if (manifest.test(path)) return canonical(withoutDocumentation(json(before))) === canonical(withoutDocumentation(json(after)))
  if (catalogs.has(path)) return canonical(catalogIdentity(json(before))) === canonical(catalogIdentity(json(after)))
  return false
}

/** Whether a change needs no new module version. A Digitakt/Digitone manifest edit that changes only documentation,
 * compatibility.conflicts or how the module and its author are credited (the display name, author.name and
 * author.credits, license.declaration) needs none, as on the Octatrack, whose version rule compares build fields only:
 * flags are compatibility metadata that a newer module's arrival can change, and credits are displayed text. The
 * author's GitHub login, maintainers and licence stay versioned. It still runs every check. */
export function isVersionNeutralChange(change) {
  const { path, before, after } = change
  if (!digiManifest.test(path) || before === null || after === null) return isDocumentationChange(change)
  const strip = text => {
    const document = withoutDocumentation(json(text))
    return { ...document, name: null, author: { ...document.author, name: null, credits: null },
      license: document.license && { ...document.license, declaration: null }, compatibility: { ...document.compatibility, conflicts: null },
      // 'elemod' is the format's former name: a manifest that only adopts the current spelling links nothing new.
      platform: document.platform && { ...document.platform, kind: document.platform.kind === 'elemod' ? 'modwerk' : document.platform.kind } }
  }
  return canonical(strip(before)) === canonical(strip(after))
}

function digiFirmwareFields(text) {
  const document = json(text)
  if (!document) return null
  // Version/credit/title changes alter displayed metadata, not the linked firmware.
  const result = withoutDocumentation(document)
  for (const key of ['version', 'name', 'category', 'author', 'maintainers', 'license', 'evidence']) delete result[key]
  return result
}
function nativeChange(change, machine) {
  const { path, before, after } = change
  if (isDocumentationPath(path)) return false
  const match = path.match(manifest)
  if (match) {
    if ((machine === 'octatrack') !== (match[1] === 'octatrack')) return false
    if (before === null || after === null) return true
    return machine === 'octatrack' ? manifestBuildFields(before) !== manifestBuildFields(after)
      : canonical(digiFirmwareFields(before)) !== canonical(digiFirmwareFields(after))
  }
  if (path === 'sdk/catalog.json' && machine === 'octatrack' && before !== null && after !== null) {
    const identity = text => { const value = json(text); return { sourceRevision: value.sourceRevision, modules: value.modules.map(({ id, version }) => ({ id, version })) } }
    return canonical(identity(before)) !== canonical(identity(after))
  }
  const common = /^sdk\/(build|runtime)\//.test(path)
  if (machine === 'octatrack') return common || /^sdk\/octatrack\/modules\//.test(path) || /^sdk\/octabam\/(platform|tools|dsp|licenses)\//.test(path)
    || /^sdk\/(?:machines\/octatrack|firmware_codec)\//.test(path) || /^public\/octatrack-modules\//.test(path)
    || ['sdk/tests/test_base_bound.py', 'scripts/test-base-bound.sh', 'scripts/mirror-octatrack-modules.mjs'].includes(path)
    || path === 'sdk/catalog.json' || /^src\/engine\/assets\/(?!elemod\/)/.test(path)
    || /^scripts\/(build-module-packages\.py|build-utility-packages\.py|build-usb-audio-packages\.py|build-modules-isolated\.sh|import-module-build\.mjs|module-source\.mjs)$/.test(path)
  return common || new RegExp(`^sdk\\/(${ELEMOD}|elemod|machines)\\/`).test(path) || /^vendor\/elekloader\/(catalog\/|elekloader\.lock\.json$|upstream-catalog\.json$)/.test(path) || /^sdk\/imports\/elekloader-[^/]+\.json$/.test(path)
    || /^sdk\/octabam\/(scripts\/vendor\.sh|tools\/patches\/|tools\/harness\/dsp_host)/.test(path)
    || /^scripts\/(build-elemod[^/]*|elemod-elf\.mjs|verify-elemod-source-parity\.mjs|package-elemod-recipe\.mjs|verify-elemod-release-exports\.mjs)$/.test(path)
    || /^src\/engine\/(assets\/elemod|elektron)\//.test(path) || /^vendor\/elekloader\/kit\//.test(path)
    || /^sdk\/imports\/packages\/.*\.elemod$/.test(path)
    || /^src\/catalog\/(?:module-contract(?:-v3)?|module-folder|module-authors|versions|zoom-effect-ids|elemod-site-recipe)\.ts$/.test(path)
    || /^src\/devices\/(?:machine-contract\.ts|machines\.generated\.json)$/.test(path)
    || /^scripts\/(?:elemod-audio-stack|elemod-compiler-flags|elemod-dependencies|machine-folders|python)\.mjs$/.test(path)
}
function compilerJob(text, name) {
  const lines = text?.split('\n') ?? [], start = lines.indexOf('  ' + name + ':')
  if (start < 0) return ''
  let end = start + 1
  while (end < lines.length && !/^ {2}[a-z][\w-]*:$/.test(lines[end])) end++
  return lines.slice(start, end).filter(line => !/^ {4}(needs|if):/.test(line)).join('\n').trimEnd()
}
function workerCatalog(value) {
  const modules = Array.isArray(value.modules) ? value.modules : Object.values(value.modules ?? value)
  return modules.map(module => ({ id: module.id, machine: module.machine, name: module.name, version: module.version,
    author: module.author, maintainers: module.maintainers, summary: module.presentation?.summary, evidence: module.evidence?.tier,
    testSummary: module.tests?.summary })).sort((a, b) => String(a.id).localeCompare(String(b.id)))
}
// Whole trees the Worker compiles from: a test checks that every file worker.ts imports falls under these, so a new
// import cannot silently miss the deploy. A few frontend-only files here only cause a harmless extra deploy.
const workerTrees = /^(server|migrations|src\/(community|catalog|devices|config|legal))\//
const workerFiles = ['worker.ts', 'wrangler.worker.jsonc', 'package-lock.json', 'src/hosting.ts', 'src/support.ts', 'src/news/news-threads.ts', 'src/components/base-releases.ts', 'sdk/machines/octatrack/base-releases.json', 'sdk/catalog.json', 'sdk/approvals/zoom-release-waivers.json', 'docs/news/008-beta-invitation.draft.json', '.github/workflows/worker.yml', '.github/module-authors.json', 'sdk/machines/octatrack/base-versions.json']
function workerChange({ path, before, after }) {
  if (catalogs.has(path) && before !== null && after !== null) return canonical(workerCatalog(json(before))) !== canonical(workerCatalog(json(after)))
  // The Worker bundles the generated (uncommitted) list of every machine's modules but the Octatrack's
  // (src/catalog/machine-modules.json), which follows these manifests.
  if (digiManifest.test(path)) return before === null || after === null || canonical(workerCatalog({ modules: [json(before)] })) !== canonical(workerCatalog({ modules: [json(after)] }))
  if (/\.test\.ts$/.test(path) || /\.tsx$/.test(path) || isDocumentationPath(path)) return false
  return workerTrees.test(path) || workerFiles.includes(path)
}

export function classifyChanges(changes) {
  const scope = { documentation: changes.length > 0 && changes.every(isDocumentationChange), modules: false, elemod: false, windows: false, worker: false, logger: false }
  for (const change of changes) {
    scope.modules ||= nativeChange(change, 'octatrack')
    scope.elemod ||= nativeChange(change, 'elemod')
    if (change.path === '.github/workflows/module-pr.yml') {
      scope.modules ||= compilerJob(change.before, 'octatrack-source') !== compilerJob(change.after, 'octatrack-source')
      scope.elemod ||= compilerJob(change.before, 'elemod-source') !== compilerJob(change.after, 'elemod-source')
    }
    if (change.path === '.github/workflows/pages.yml') scope.modules ||= compilerJob(change.before, 'source-packages') !== compilerJob(change.after, 'source-packages')
    scope.worker ||= workerChange(change)
    scope.logger ||= change.path.startsWith('sdk/runtime/logging/') && !isDocumentationPath(change.path)
    // modules:check and what it imports: its path handling runs on Windows too (module-pr.yml, module-paths-windows).
    scope.windows ||= /^src\/catalog\/module-folder\.|^scripts\/(modules|module-cpu-price|machine-modules|module-qualification|changed-modules|aggregate-rows|owed|check-policy|base-snapshot)\.mjs$|^scripts\/check-policy\.json$/.test(change.path)
      || /^scripts\/(prepare-runtime-spans|runtime_private_paths)\.py$|^sdk\/tests\/test_runtime_spans\.py$/.test(change.path)
      || /^scripts\/frontend-mcp(?:-private-host)?\.mjs$|^sdk\/tests\/test_frontend_mcp_host\.py$/.test(change.path)
  }
  scope.windows ||= scope.modules || scope.elemod
  return scope
}

// Site, Worker and release-note paths the SDK suite (sdk:check) never reads: no test, builder or script it runs names
// them (change-scope.test.mjs enforces it), and an audited run (26 Oct 2026) opened none. Everything else reaches it,
// src/engine, src/catalog and src/config included. Keep the list short and certain; a path left off only costs time.
const outsideSdkSuite = /^(?:src\/(?:components|hooks|projects|legal|overview|storage)\/|src\/community\/(?!module-|ot-log|octatrack-diagnostics)|src\/(?:devices\/)?[^/]+\.(?:tsx|css|test\.ts)$|server\/|worker\.ts$|changelog\/|docs\/.+\.md$)/
export const reachesSdkSuite = path => !outsideSdkSuite.test(path)
/** Whether a changed path can alter the own-builder parity tests (sdk/tests/test_own_builder_*.py): they judge sdk/firmware_builder
 * alone, and with the owner's stock files take over fifteen minutes, so npm run check leaves them out of sdk:check otherwise. */
export const reachesOwnBuilder = path => /^sdk\/(?:firmware_builder\/|tests\/test_own_builder_)/.test(path)

/** Compare exact Git trees; local checks also include unstaged and untracked edits (scripts/diff-entries.mjs, which the changed
 * set reads too). `warn` hears when the base is not an ancestor of the head. */
export function readChangeScope({ root, base, head = null, includeFiles = false, warn = console.warn }) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 })
  const difference = diffEntries({ root, base, head, warn }), commit = difference.commit
  const names = difference.entries.map(entry => entry.path)
  const read = (ref, path) => {
    if (!ref) {
      try { return { text: readFileSync(resolve(root, path), 'utf8'), regular: lstatSync(resolve(root, path)).isFile() } }
      catch (error) { if (error.code === 'ENOENT') return { text: null, regular: true }; throw error }
    }
    const entry = git('ls-tree', ref, '--', path).trim()
    if (!entry) return { text: null, regular: true }
    return { text: git('show', ref + ':' + path), regular: entry.startsWith('100644 ') || entry.startsWith('100755 ') }
  }
  const files = [...new Set(names)]
  let wide = false
  if (includeFiles) {
    // Include both sides of renames and changes of file type. An import graph for the
    // new checkout cannot recover all consumers of a deleted source or linked tree.
    wide = difference.entries.some(entry => entry.status === 'D' || [entry.oldMode, entry.newMode].some(mode => mode === '120000' || mode === '160000'))
    if (!head && !wide) wide = files.some(path => { try { return !lstatSync(resolve(root, path)).isFile() } catch { return true } })
  }
  const sdk = names.length === 0 || names.some(reachesSdkSuite)
  return { ...classifyChanges(files.map(path => {
    // Only manifests/catalogs/workflows need their contents; never dump image or firmware bytes.
    const inspect = manifest.test(path) || digiManifest.test(path) || catalogs.has(path) || path === 'sdk/catalog.json' || /^\.github\/workflows\/(module-pr|pages)\.yml$/.test(path)
    if (!inspect) return { path, before: '', after: '', regular: true }
    const before = read(commit, path), after = read(difference.head, path)
    return { path, before: before.text, after: after.text, regular: before.regular && after.regular }
  })), sdk, base: names.some(touchesBaseSize), ...(includeFiles ? { files, wide } : {}) }
}

export function scopeFromArgs(args, includeFiles = false) {
  const get = flag => args[args.indexOf(flag) + 1]
  if (!args.includes('--base') || !get('--base')) throw new Error('Pass --base <commit> [--head <commit>]')
  const root = fileURLToPath(new URL('..', import.meta.url))
  return readChangeScope({ root, base: get('--base'), head: args.includes('--head') ? get('--head') : null, includeFiles })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [key, value] of Object.entries(scopeFromArgs(process.argv.slice(2)))) console.log(key + '=' + value)
}
