// The local check and the PR matrix select work from the same diff. A change to the
// checker itself, dependencies, an unknown input or a non-regular file uses every gate.
import { basename, relative, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'

import { fileURLToPath } from 'node:url'
import { isDocumentationPath, reachesSdkSuite, scopeFromArgs } from './change-scope.mjs'
import { CHECKS, DOCTOR_TOOLING, GATE_INPUTS, LICENCE_INPUTS, VERDICT_FILES, check, covered } from './checks.mjs'

const sdkIndependent = new Set(['desktop', 'repository tools', 'site tooling', 'site assets', 'styles', 'database', 'documentation', 'tests', 'release note'])
const testFile = /^(?:src\/.*\.test\.ts|(?:scripts|desktop\/src)\/.*\.test\.mjs)$/
const code = /\.(?:[cm]?js|tsx?)$/
// The checker: every file VERDICT_FILES (scripts/checks.mjs) marks `full`.
const checker = path => VERDICT_FILES.some(item => item.full && (item.path.endsWith('/') ? path.startsWith(item.path) : item.path === path))
const catalog = /^(?:sdk\/|vendor\/|public\/(?:licenses|octatrack-modules|digitakt-ii-modules|zoom-effects|module-media)\/|public\/module-[^/]+\.json$|src\/(?:catalog\/|engine\/assets\/|devices\/(?:machine-contract|machines\.generated|registry)\.)|\.github\/module-authors\.json$)/
const asset = /^(?:public|src)\/.*\.(?:png|webp|jpe?g|gif|svg|ico|woff2?|wav|mp3)$/
// Paths no area rule claims, which plan every check. A tracked path that matches no rule and is not listed here fails
// scripts/ownership.test.mjs: give it an area above, or list it here (scripts/area-snapshot.json pins the areas of 8 Dec 2026).
const FULL = [
  // Repository and editor settings, environment examples.
  '.claude/settings.json', '.dev.vars.example', '.env.discord.example', '.env.example', '.gitattributes', '.gitignore', '.node-version', '.nvmrc', '.vscode/settings.json',
  // Announcements, news, social previews and verification records that are not prose.
  'docs/announcements/*.json', 'docs/media/startup/*.json', 'docs/news/*.html', 'docs/news/*.txt', 'docs/news/*.json', 'docs/social-preview/**',
  'docs/vector-reboot-2026-10-09.json', 'docs/verification/**',
  'public/auth/NOTICE.txt', 'public/machines/*.m4a', 'public/octatrack-base-packages/*.mwrm',
  // Scripts no family names: device and unit tools, renderers, probes, exporters and helpers.
  ...['admin-key.mjs', 'asan-preflight.mjs', 'capture-digi-module-ui.py', 'capture-euclid-filter.py', 'capture-module-ui.py', 'changelog.mjs', 'chooser-name.mjs', 'coldfire-cases.json',
    'community-backup.mjs', 'conflict-ids.mjs', 'cycle-scan.mjs', 'device-panel.mjs', 'device-send.py', 'digi-link-all.ts', 'docs.mjs', 'domain-check.mjs', 'draft-stage.mjs',
    'dt2-effects.mjs', 'dt2-link-preflight.mjs', 'dt2-render-probe.ts', 'engine-asset.mjs', 'export-dsp-packages.py', 'export-module-menus.py', 'export-stock-dsp-metadata.py',
    'forum-preview-seed.mjs', 'fx-audit-analysis.mjs', 'fx-audit.mjs', 'host-compiler.mjs', 'link-image.mjs', 'loader-refusals.mjs', 'm68k-preflight.mjs', 'midistomp-import.ts',
    'platform-licenses.mjs', 'platform-licenses.node-test.mjs', 'pr-body.mjs', 'project-thumbnails.mjs', 'published-elemod-rollback.mjs', 'push-keys.mjs', 'python.mjs',
    'render-email-brand.py', 'render-email-sleeves.ts', 'render-favicon.mjs', 'render-page-preview.mjs', 'render-social-preview.mjs', 'repitch-original-tempo-probe.cpp',
    'require-node.mjs', 'retained-evidence.mjs', 'scaffold-machine.mjs', 'scaffold-module.mjs', 'selache.mjs', 'site-live.mjs', 'social-cards.ts', 'source-runtime-package.py',
    'stamp-module-build.mjs', 'stream-probe.mjs', 'synth-release.mjs', 'test-base-bound.sh', 'test-coldfire-cases.sh', 'unit-queue.mjs', 'unit_turn.py', 'upload-recovery.mjs', 'upstream-tools.py',
    'usb-bench.mjs', 'usb-rollback-confirmation.mjs', 'zdl-binaries.mjs', 'zdl-vendor.ts', 'zoom.ts'].map(name => 'scripts/' + name),
  // The sleeve cache renders beside scripts/module-pages.ts (site tooling); it stays full until the owner moves it there.
  'scripts/sleeve-cache.*', 'scripts/fixtures/**',
  'scripts/check-budget.mjs', 'scripts/check-budgets.json', 'scripts/observe-units.mjs', 'scripts/observe_units.py', // the budget test's script, budgets and observers
  // The planner's own records, read by its tests.
  'scripts/area-snapshot.json', 'scripts/pr-file-lists.json',
  // Test vectors and fixtures read by tests, and the page of the USB development tool.
  'src/dev/octatrack-usb.html', 'src/engine/aplib-large-vectors.json', 'src/engine/aplib-vectors.json', 'src/engine/elektron/codec/codec-vectors.json',
  'src/engine/elektron/store-vectors.json', 'src/engine/test-fixtures/*.json', 'src/projects/thumbnails.json',
]

/** The area a rule gives a path, or null when no rule claims it (it then plans every check, as 'full'). */
export function areaRule(path) {
  if (testFile.test(path)) return 'tests'
  if (checker(path) || path.endsWith('.d.ts') || /^(?:\.github\/workflows\/|LICENSE|eslint\.config\.|vite(?:st)?\.config\.|tsconfig|package(?:-lock)?\.json$)/.test(path)) return 'full'
  if (/^changelog\/[^/]+\.md$/.test(path)) return 'release note'
  if (catalog.test(path) || /^src\/community\/module-changelogs(?:\/|\.ts$)/.test(path)) return 'module'
  if (/^docs\/.*\.(?:png|svg|jpe?g|webp|gif)$/i.test(path) || path.toLowerCase().endsWith('.md') || /^\.github\/ISSUE_TEMPLATE\//.test(path)) return 'documentation'
  if (/^src\/.*\.css$/.test(path)) return 'styles'
  if (/^migrations\/.*\.sql$/.test(path)) return 'database'
  if (/^(?:server\/|functions\/|worker\.ts$|wrangler(?:\.worker)?\.jsonc$)/.test(path)) return 'worker'
  if (/^desktop\//.test(path)) return 'desktop'
  if (/^src\/release\//.test(path)) return 'release'
  if (/^scripts\/(?:maintenance-bot\/|agent-|discord|diagnostics-|lane\.|directory-lock\.|pr-triage\.|retest-queue\.|hosted-bases-)/.test(path)) return 'repository tools'
  if (/^scripts\/(?:module-pages|forum-pages|site-pages|page-html|seo(?:-content)?|retain-module-media)\./.test(path)) return 'site tooling'
  if (/^scripts\/(?:author-|release-|verify-merge-|sync-module-releases|auto-merge-author-)/.test(path)) return 'release'
  if (/^scripts\/(?:module|machine|build-|verify-|import-|sdk-|base-|octatrack|digitakt-ii-|elemod|elekloader|dsp-|package-|mirror-|prepare-|frontend-mcp|runtime|license|perf-|firmware-|stock-|zoom-)/.test(path)
    || /^scripts\/(?:device|test-procedure)\.mjs$/.test(path)) return 'tooling'
  if (asset.test(path) || /^(?:public\/(?:_headers|app-startup\.js|push-sw\.js|manifest\.webmanifest|robots\.txt|auth\/.*\.html)$|redirect\/|index\.html$)/.test(path)) return 'site assets'
  if (/^src\//.test(path) && code.test(path)) return 'frontend'
  return covered(FULL, path) ? 'full' : null
}
const area = path => areaRule(path) ?? 'full'

/** What a pull request runs for a change scope (scripts/change-scope.mjs). `sdkShards` splits the SDK suite's part into
 * sdk:1/n ... sdk:n/n; the default, 1, keeps the single part "sdk" that scripts/check.mjs and module-pr.yml read today. */
export function planPrChecks(scope, { sdkShards = 1 } = {}) {
  if (!Number.isInteger(sdkShards) || sdkShards < 1) throw new Error('sdkShards is a whole number of at least 1, not ' + sdkShards)
  const files = scope?.files ?? []
  const areas = new Set(files.map(area))
  // A manifest with documentation-only changes stays on the existing documentation path.
  const full = !files.length || scope?.wide || areas.has('full')
  const has = (...names) => names.some(name => areas.has(name))
  const notesOnly = areas.size === 1 && has('release note')
  const docs = !full && !!scope?.documentation && !notesOnly
  const docContracts = docs || files.some(file => area(file) !== 'release note' && isDocumentationPath(file))
  const lintFiles = files.filter(file => code.test(file) && !file.startsWith('vendor/'))
  const shared = files.some(file => /^src\/(?:engine|catalog|config|devices)\//.test(file) && !testFile.test(file) && !file.endsWith('.tsx'))
  const native = !docs && (full || has('module', 'tooling') || shared || !!(scope?.modules || scope?.elemod || scope?.windows || scope?.base))
  // The module gates also run for the files they import outside the module and tooling areas (GATE_INPUTS).
  const metadata = native || docContracts || files.some(file => GATE_INPUTS.includes(file))
  // Native-only sources are compiled and qualified by their machine checks. Metadata
  // and published assets can also change what the website imports or serves.
  const moduleWebInputs = files.some(file => area(file) === 'module' && !/\.(?:c|cc|cpp|h|hpp|s|asm|ld|py|sh)$/i.test(file))
  const bundle = full || has('styles', 'frontend', 'site assets', 'site tooling', 'tooling') || moduleWebInputs || files.some(file => file.startsWith('src/release/'))
  const sdk = !docs && (full || files.some(file => reachesSdkSuite(file) && !sdkIndependent.has(area(file))))
  const inline = !full && !docs && !has('module', 'tooling', 'worker', 'database')
  const parts = docs || inline ? [] : ['test:1/2', 'test:2/2']
  if (sdk) parts.push(...(sdkShards === 1 ? ['sdk'] : Array.from({ length: sdkShards }, (_, index) => 'sdk:' + (index + 1) + '/' + sdkShards)))
  return {
    areas: [...areas].sort(), full, docs, docContracts, metadata, native, sdk, inline, parts, bundle,
    lint: full || lintFiles.length > 0, lintFiles,
    types: full || moduleWebInputs || has('tooling') || files.some(file => /\.tsx?$/.test(file) || /^(?:src|server|functions)\/.*\.json$/.test(file)),
    doctor: native || files.includes('scripts/module-doctor.test.mjs'),
    // The three draft doctor tests that scaffold a fresh draft: when what they read changes, and in full plans.
    doctorTooling: full || files.some(file => covered(DOCTOR_TOOLING, file)),
    guides: full || docs || has('documentation', 'module', 'tooling'),
    // An edit anywhere the licence check reads can break it (#2132): a script that starts importing a pipeline file.
    licenses: metadata || files.some(file => covered(LICENCE_INPUTS, file)),
    // Test files that are gates (scripts/checks.mjs, gateTest): planned whenever their paths change, whatever the import graph says.
    gateTests: CHECKS.filter(row => row.gateTest && (full || files.some(file => covered(row.covers, file)))).map(row => row.gateTest).sort(),
  }
}

/** Steps that run for every change: the entry point's own steps and the scope job. */
export const UNCONDITIONAL = ['board', 'changelog:app', 'ci:scope', 'prepare', 'test']
/** The rows of scripts/checks.mjs a plan runs on a pull request, sorted: what scripts/check.mjs and module-pr.yml start for it
 * (pages.yml's own release rows excluded). A gate test counts when it joins the Vitest selection. */
export function plannedSteps(plan, scope) {
  const files = scope?.files ?? [], base = !plan.docs && (!scope || !!scope.base)
  const runs = {
    'licenses:check': plan.licenses, 'machines:check': plan.metadata, 'modules:check': plan.metadata, 'changelog:modules': plan.metadata,
    'elekloader:check': plan.native, 'modules:compat': plan.native, 'base:size': base, 'base:bound': base, 'base:sources': !plan.docs,
    'licenses:generate': !plan.docs && (plan.metadata || plan.bundle), 'machines:generate': !plan.docs && (plan.metadata || plan.bundle),
    'modules:generate': !plan.docs && (plan.metadata || plan.bundle), docs: plan.guides,
    // It runs on every CI contract run, and can only refuse a change that holds a module folder.
    'module-scope': files.some(file => covered(check('module-scope').covers, file)),
    'sdk:imports:check': plan.docContracts && !plan.sdk, lint: plan.lint, typecheck: plan.types, 'build:bundle': plan.bundle, 'sdk:check': plan.sdk,
    'module:doctor': plan.doctor, 'ci:elemod-source': !!scope?.elemod, 'ci:octatrack-source': !!scope?.modules, 'ci:core-logger-host': !!scope?.logger, 'ci:coldfire-cases': plan.sdk,
  }
  return CHECKS.filter(row => row.class !== 'release' && (UNCONDITIONAL.includes(row.id) || (row.gateTest ? plan.gateTests.includes(row.gateTest) : runs[row.id])))
    .map(row => row.id).sort()
}

/** Why a plan cannot be trusted, or null: changed files for which it runs nothing beyond the steps every change runs. Every
 * plan of a non-empty change holds base:sources or, for documentation alone, docs: this answers for a planner edit that breaks that. */
export function emptyPlanProblem(scope, plan) {
  const files = scope?.files ?? []
  if (!files.length || plannedSteps(plan, scope).some(id => !UNCONDITIONAL.includes(id))) return null
  return 'The plan runs no check for ' + files.length + ' changed file' + (files.length === 1 ? '' : 's') + ' (' + files.slice(0, 5).join(', ') + (files.length > 5 ? ', ...' : '')
    + '): the planner is broken. Fix scripts/pr-check-plan.mjs until npx vitest run scripts/pr-check-plan.test.mjs passes.'
}

// Vite knows imports. These additional families cover discovery by directory, generated
// data, subprocesses and public URLs, which an import graph cannot see.
const fileConsumers = {
  module: /^(?:src\/(?:catalog|config|devices|engine|release|tooling)\/|scripts\/(?:module|machine|octatrack|elemod|package-|frontend-mcp|base-|firmware-|fx-|mirror-|stock-|verify-|zdl-|zoom-|synth-|utility-|usb-|perf-|author-|sync-module|loader-))/,
  tooling: /^(?:scripts\/|src\/(?:tooling|release|catalog)\/|desktop\/src\/)/,
  documentation: /^(?:src\/catalog\/|scripts\/(?:docs|module-pages|site-pages)\.test)/,
  'repository tools': /^(?:scripts\/(?:agent-|discord|lane\.|maintenance-bot\/|pr-|diagnostics-|directory-lock\.)|src\/catalog\/agent-board-context\.)/,
  'site tooling': /^scripts\/(?:app-startup|module-pages|site-pages|forum-pages|seo|retain-module-media)\.test/,
  desktop: /^desktop\/src\//,
  release: /^(?:src\/release\/|scripts\/(?:author|verify|module-source|sync-module|pr-|maintenance-bot\/))/,
  'site assets': /^(?:scripts\/(?:app-startup|module-pages|site-pages|seo|redirect|static-security-policy|push-runtime|retain-module-media)\.test|src\/catalog\/)/,
}

/** Every Vitest file of the checkout, tracked or not (ignored ones left out), that exists on disk: what a selection chooses from. */
export function testCandidates(root) {
  const paths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'src', 'scripts', 'desktop/src'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 ** 2 })
  return [...new Set(paths.split('\0').filter(path => testFile.test(path) && existsSync(resolve(root, path))))]
}

export async function affectedTests(checkout, scope, plan) {
  // Vite resolves symlinked worktrees and temporary directories before building its graph.
  const root = realpathSync(checkout)
  const candidates = testCandidates(root)
  const inputs = scope.files
  const inputNames = inputs.filter(path => area(path) !== 'release note')
  const selected = new Set()
  const families = plan.areas.map(name => fileConsumers[name]).filter(Boolean)
  if (plan.docContracts) families.push(fileConsumers.documentation)
  for (const file of candidates) {
    if (inputs.includes(file) || families.some(pattern => pattern.test(file))) {
      selected.add(file)
      continue
    }
    const source = readFileSync(resolve(root, file), 'utf8')
    // Test sources, fixtures and tools also read files by name without importing them.
    if (inputNames.some(path => source.includes(path) || source.includes('/' + basename(path)))) selected.add(file)
  }
  const related = inputs.filter(path => !testFile.test(path) && (code.test(path) || /\.(?:css|json|svg|html)$/.test(path)))
  if (plan.areas.includes('module')) related.push('src/catalog/module-documents.json', 'src/catalog/machine-modules.json', 'src/community/module-changelogs.json')
  if (plan.areas.includes('database')) related.push('src/community/test-server.ts')
  if (inputs.some(path => /^wrangler(?:\.worker)?\.jsonc$/.test(path))) related.push('worker.ts')
  if (inputs.some(path => /^(?:src\/(?:engine|catalog|config|devices|storage)\/|scripts\/frontend-mcp)/.test(path))) {
    for (const file of candidates) if (file.startsWith('scripts/frontend-mcp')) selected.add(file)
  }
  for (const file of plan.gateTests ?? []) if (candidates.includes(file)) selected.add(file)
  if (related.length) {
    const { createVitest } = await import('vitest/node')
    const runner = await createVitest({ root, run: true, watch: false, related: related.map(path => resolve(root, path)) })
    try {
      for (const spec of await runner.getRelevantTestSpecifications()) selected.add(relative(root, spec.moduleId).split('\\').join('/'))
    } finally { await runner.close() }
  }
  return [...selected].sort()
}

// Vitest rejects a shard larger than its file set. Assign scoped files once, including
// the case where a Worker change has only one test. The full suite keeps Vitest's sharding.
export function filesForShard(files, part) {
  if (!part?.startsWith('test:')) return files
  const [index, count] = part.slice(5).split('/').map(Number)
  if (index < 1 || index > count) throw new Error('Invalid test shard: ' + part)
  return files.filter((_, i) => i % count === index - 1)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), shards = args.indexOf('--sdk-shards')
  // module-pr.yml reads these lines from standard output; what goes wrong goes to standard error.
  const scope = scopeFromArgs(args, true), plan = planPrChecks(scope, { sdkShards: shards < 0 ? 1 : Number(args[shards + 1]) })
  const problem = emptyPlanProblem(scope, plan)
  if (problem) {
    console.error(problem)
    process.exit(1)
  }
  console.log('parts=' + JSON.stringify(plan.parts))
  for (const key of ['modules', 'windows', 'elemod', 'logger']) console.log(key + '=' + scope[key])
}
