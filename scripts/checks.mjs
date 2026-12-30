// SPDX-License-Identifier: GPL-3.0-or-later
// The one table of checks: every step `npm run check` (scripts/check.mjs) or a workflow runs, the paths it covers, what
// kind of check it is, how its work grows with the library and what it may cost. This file imports nothing, so the
// planner, the entry point, the gates and the tests can all read it. How to add a check: docs/CHECKS.md.
//
// A row:
//   id        the npm script, or a name for a step that is not one ("base:size", "ci:octatrack-source")
//   class     pr       correctness of the changed paths; red blocks the pull request
//             owed     evidence, a record or a claim a draft may still owe (scripts/owed.mjs); red once it is ready
//             release  verification of what ships, run on main
//             library  whole-library integrity that runs only when a check, this table or a budget changes
//             report   prints and records; never changes the verdict (scripts/check-policy.json switches it on)
//   covers    globs of the paths whose change selects the step ("**" crosses folders, "*" stays in one, a leading "!"
//             takes paths out again, the last matching glob decides). A full plan selects every step whatever they say.
//   scaling   how the step's work grows with the number of modules N when it judges the whole library, and when it
//             judges the changed modules only: '1' (not at all), 'changed', 'N' or 'N^2'
//   units     what the step counts while it runs (scripts/work-units.mjs), each with the count allowed per scope: a
//             number or an expression of N, changed and the step's other counts, an upper bound when it starts with "<="
//   perUnit   the CPU price of one unit in milliseconds as measured, and the cap above which the run fails
//   memoryMb  the most memory the step's process tree may hold, in MB: its measured peak (scripts/check-measured.json, mb)
//             plus 25 %, rounded up to 100; with memoryPerWorkerMb (test) more per Vitest worker, with memoryPerJob
//             (sdk:check) more per SDK job, priced by sdkJobReserve (scripts/machine-slots.mjs). A step that runs inside the
//             entry process declares none: ENTRY_MEMORY_MB covers it. Checks of several sessions lease it (runNeed)
//   twinOf    for a step only main or one CI job runs: the pull-request step that checks the same thing
//   gateTest  a test file that is itself a gate: planned whenever its covers match, whatever the import graph says

const MODULE_FOLDERS = ['sdk/*/modules/**', 'sdk/drafts/**']
// What the planner calls the module area (scripts/pr-check-plan.mjs): module sources and everything served or generated from them.
const MODULE_AREA = ['sdk/**', 'vendor/**', 'public/licenses/**', 'public/octatrack-modules/**', 'public/digitakt-ii-modules/**', 'public/zoom-effects/**', 'public/module-media/**',
  'public/module-*.json', 'src/catalog/**', 'src/engine/assets/**', 'src/devices/machine-contract.*', 'src/devices/machines.generated.*',
  'src/devices/registry.*', '.github/module-authors.json', 'src/community/module-changelogs/**', 'src/community/module-changelogs.ts']
// ... and the tooling area: the scripts that build, judge and import modules.
const TOOLING_AREA = ['scripts/module**', 'scripts/machine**', 'scripts/build-**', 'scripts/verify-**', 'scripts/import-**', 'scripts/sdk-**',
  'scripts/base-**', 'scripts/octatrack**', 'scripts/elemod**', 'scripts/elekloader**', 'scripts/dsp-**', 'scripts/package-**', 'scripts/mirror-**',
  'scripts/prepare-**', 'scripts/frontend-mcp**', 'scripts/runtime**', 'scripts/license**', 'scripts/perf-**', 'scripts/firmware-**',
  'scripts/stock-**', 'scripts/zoom-**', 'scripts/digitakt-ii-**', 'scripts/device.mjs', 'scripts/test-procedure.mjs', '!scripts/module-pages.*', '!scripts/verify-merge-**', '!scripts/machine-slots.mjs']
const SHARED_SOURCE = ['src/engine/**', 'src/catalog/**', 'src/config/**', 'src/devices/**', '!src/**/*.tsx']
const TESTS = ['!src/**/*.test.ts', '!scripts/**/*.test.mjs', '!desktop/src/**/*.test.mjs']
// Paths the change scope (scripts/change-scope.mjs: elemod, windows) makes native whatever their area, tests and pages included.
const FLAGGED = ['src/engine/elektron/**', 'src/engine/assets/elemod/**', 'src/catalog/module-folder.*']
const NATIVE = [...MODULE_AREA, ...TOOLING_AREA, ...SHARED_SOURCE, ...TESTS, ...FLAGGED]
const PROSE = ['**/*.md', 'docs/**', '!changelog/*.md']
// What scripts/change-scope.mjs calls documentation besides prose (isDocumentationPath): a module's media, presentation and evidence.
const DOCUMENTATION = [...PROSE, 'sdk/*/modules/*/media/**', 'sdk/*/modules/*/presentation/**', 'sdk/*/modules/*/evidence/**', 'sdk/*/modules/*/qualification.example.json',
  'src/community/module-changelogs/*.json']

/** Files the module gates (scripts/modules.mjs, scripts/machine-modules.mjs) import outside the module and tooling areas: the planner
 * runs the gates for each of them (scripts/pr-check-plan.mjs), and scripts/changed-modules.mjs judges the whole library for them.
 * scripts/gate-closure.test.mjs walks the gates' imports (static, literal dynamic, URLs from import.meta.url) and fails when a file
 * they reach runs no gate and is missing here, or a listed one is no longer reached. */
export const GATE_INPUTS = [
  'src/community/module-release-notes.ts',
  'src/release/author-updates.ts',
]
const METADATA = [...NATIVE, ...PROSE, ...GATE_INPUTS]
/** What the licence check reads besides the module area (scripts/platform-licenses.mjs): the backend and the frontend from their
 * entry points, and every script, site and SDK source for an import of an ELv2 pipeline file. An edit can add such an import, as #2132 did,
 * so a change to one of these plans licenses:check, not only an added file. */
export const LICENCE_INPUTS = ['scripts', 'src', 'sdk', 'server', 'functions'].flatMap(folder => ['ts', 'tsx', 'mts', 'mjs', 'js', 'py', 'sh'].map(type => folder + '/**/*.' + type))
  .concat('worker.ts', 'server/LICENSE')
/** What the three draft doctor tests that scaffold a fresh draft read besides the gates: their run is planned when one changes. */
export const DOCTOR_TOOLING = ['scripts/draft-stage.mjs', 'scripts/module-doctor.mjs', 'scripts/module-doctor.test.mjs', 'scripts/scaffold-module.mjs', 'sdk/templates/**']
// What pages.yml's stamp step (scripts/stamp-module-build.mjs) reads: the committed packages, their build record, the catalogue, both
// compilers and the module source the fingerprint hashes. scripts/module-source.test.mjs and scripts/utility-releases.test.mjs hold the
// same identities on a pull request.
const STAMP = ['sdk/**', 'src/engine/assets/**', 'scripts/stamp-module-build.mjs', 'scripts/module-source.mjs', 'scripts/release-approval.mjs',
  'scripts/build-module-packages.py', 'scripts/build-utility-packages.py']
const CODE = ['**/*.js', '**/*.cjs', '**/*.mjs', '**/*.ts', '**/*.tsx', '!vendor/**']
// The areas come first where a list names single files after them: the last matching glob decides.
const SITE = [...MODULE_AREA, ...TOOLING_AREA, 'src/**', 'public/**', 'index.html', 'redirect/**', 'scripts/module-pages.*', 'scripts/forum-pages.*', 'scripts/site-pages.*',
  'scripts/page-html.*', 'scripts/seo.*', 'scripts/seo-content.*', 'scripts/retain-module-media.*']
// What scripts/module-pages.test.mjs reads by name besides its imports (the import graph finds those): the catalogue, the sleeves and
// the page renderer.
const PAGES = [...MODULE_AREA, 'public/module-sleeves/**', 'index.html', 'scripts/module-pages.*', 'scripts/sleeve-cache.*', 'scripts/page-html.*', 'scripts/seo.*', 'scripts/seo-content.*']
const DOCTOR = [...NATIVE, ...DOCTOR_TOOLING]
// What the SDK suite reads (sdk:check), and so the ColdFire cases CI runs beside it (ci:coldfire-cases).
const SDK_SUITE = ['**', '!src/components/**', '!src/hooks/**', '!src/projects/**', '!src/legal/**', '!src/overview/**', '!src/storage/**', '!server/**', '!worker.ts', '!changelog/**', '!docs/**/*.md']

export const CHECKS = [
  { id: 'prepare', class: 'pr', covers: ['**'], scaling: { library: 'N', changed: 'N' }, memoryMb: 300 },
  { id: 'licenses:check', class: 'pr', covers: [...METADATA, ...LICENCE_INPUTS], scaling: { library: 'N', changed: 'N' }, memoryMb: 600 },
  { id: 'machines:check', class: 'pr', covers: METADATA, scaling: { library: '1', changed: '1' }, memoryMb: 100 },
  { id: 'modules:check', class: 'pr', covers: METADATA, scaling: { library: 'N', changed: 'N' }, memoryMb: 400,
    // Every folder is parsed and the set-wide rules run in both scopes; Git is asked a fixed number of questions.
    units: { gitSpawns: { library: '<= 30', changed: '<= 30' }, judgedFolders: { library: 'N', changed: 'changed + referrers' } } },
  { id: 'elekloader:check', class: 'pr', covers: NATIVE, scaling: { library: '1', changed: '1' }, memoryMb: 200 },
  { id: 'modules:compat', class: 'pr', covers: NATIVE, scaling: { library: 'N^2', changed: 'N' }, memoryMb: 300,
    // Unordered pairs, as the script walks them: under "changed", each pair with a changed module once, two changed ones included.
    units: { pairs: { library: 'N * (N - 1) / 2', changed: 'changed * (N - 1) - changed * (changed - 1) / 2' } },
    // 1.05 ms a pair (5.1 s for 68 modules, 99 % of it in ledger_findings); the cap is three times the measurement.
    perUnit: { pairs: { cpuMs: 1.05, capCpuMs: 3.15 } } },
  { id: 'base:size', class: 'pr', covers: ['sdk/**', 'src/engine/assets/**', 'scripts/base-size.mjs'], scaling: { library: '1', changed: '1' } },
  { id: 'base:bound', class: 'pr', covers: ['sdk/**', 'src/engine/assets/**', 'public/octatrack-modules/**', 'scripts/base-size.mjs'], scaling: { library: '1', changed: '1' } },
  // Everything but documentation; release notes alone are no documentation change.
  { id: 'base:sources', class: 'pr', covers: ['**', '!**/*.md', 'changelog/*.md'], scaling: { library: '1', changed: '1' } },
  { id: 'licenses:generate', class: 'pr', covers: [...METADATA, ...SITE], scaling: { library: '1', changed: '1' }, memoryMb: 100 },
  { id: 'machines:generate', class: 'pr', covers: [...METADATA, ...SITE], scaling: { library: '1', changed: '1' }, memoryMb: 100 },
  { id: 'modules:generate', class: 'pr', covers: [...METADATA, ...SITE], scaling: { library: 'N', changed: 'N' }, memoryMb: 400 },
  { id: 'changelog:modules', class: 'pr', covers: METADATA, scaling: { library: 'N', changed: 'N' } },
  { id: 'changelog:app', class: 'pr', covers: ['**'], scaling: { library: '1', changed: '1' } },
  { id: 'docs', class: 'pr', covers: [...PROSE, 'docs/**', '.github/ISSUE_TEMPLATE/**', ...MODULE_AREA, ...TOOLING_AREA], scaling: { library: '1', changed: '1' } },
  { id: 'module-scope', class: 'pr', covers: [...MODULE_FOLDERS], scaling: { library: '1', changed: '1' } },
  // The branch's claims on the agent board: a claim someone else holds is the developer's to settle before the PR is ready.
  { id: 'board', class: 'owed', covers: ['**'], scaling: { library: '1', changed: '1' }, memoryMb: 200 },
  { id: 'sdk:imports:check', class: 'pr', covers: DOCUMENTATION, scaling: { library: 'N', changed: 'N' }, memoryMb: 200 },
  { id: 'lint', class: 'pr', covers: CODE, scaling: { library: '1', changed: '1' }, memoryMb: 1700 },
  { id: 'typecheck', class: 'pr', covers: [...MODULE_AREA, ...TOOLING_AREA, '**/*.ts', '**/*.tsx', 'src/**/*.json', 'server/**/*.json', 'functions/**/*.json'], scaling: { library: '1', changed: '1' }, memoryMb: 2400 },
  { id: 'build:bundle', class: 'pr', covers: SITE, scaling: { library: 'N', changed: 'N' }, memoryMb: 1800,
    // A page per module is still written in both scopes; a sleeve is rendered only when its picture or the renderer changed.
    units: { sleeveRenders: { library: '<= changedSleeves', changed: '<= changedSleeves' } },
    // 0.7 CPU-seconds a render since #2634 (0.05 before, and nothing noticed): the cap names the next such step.
    perUnit: { sleeveRenders: { cpuMs: 700, capCpuMs: { local: 2000, ci: 6000 } } } },
  { id: 'test', class: 'pr', covers: ['**'], scaling: { library: 'N', changed: 'N' }, memoryMb: 600, memoryPerWorkerMb: 1300,
    // Tests that start a whole gate: the cost of each is a library-wide run. K is the first counted run (8 December 2026, full
    // plan, draft doctor included: two modules:check and four modules:compat runs on the whole library).
    units: { gateRunsInTests: { library: '<= K', changed: '<= K' } }, constants: { K: 6 } },
  { id: 'sdk:check', class: 'pr', covers: SDK_SUITE,
    scaling: { library: 'N^2', changed: 'N^2' }, memoryMb: 100, memoryPerJob: 'sdkJobReserve',
    // sdk/tests/test_module_compat.py runs the all-pairs check three times, whatever the scope: quadratic until those
    // tests are narrowed (decision D3). K is the first counted run (8 December 2026: eight check() runs on the whole library).
    units: { gateRunsInTests: { library: '<= K', changed: '<= K' }, pairsInTests: { library: '<= 3 * N * (N - 1) / 2', changed: '<= 3 * N * (N - 1) / 2' } }, constants: { K: 8 } },
  { id: 'module:doctor', class: 'pr', covers: DOCTOR, scaling: { library: 'N^2', changed: 'N' },
    // One run of each gate (modules:check, modules:compat), never one per module.
    units: { gateRuns: { library: '<= 2', changed: '<= 2' } } },
  // Test files that are gates themselves: a change to what they cover runs them even where no import leads there.
  { id: 'test:module-doctor', class: 'pr', covers: DOCTOR, scaling: { library: 'N^2', changed: 'N' }, twinOf: 'test', gateTest: 'scripts/module-doctor.test.mjs' },
  { id: 'test:module-pages', class: 'pr', covers: PAGES, scaling: { library: 'N', changed: 'N' }, twinOf: 'test', gateTest: 'scripts/module-pages.test.mjs' },
  { id: 'test:module-publication', class: 'pr', covers: METADATA, scaling: { library: 'N', changed: 'N' }, twinOf: 'test', gateTest: 'src/catalog/module-publication.test.ts' },
  // The gates' import closure and the paths their Python and price scripts read: each one is a module or tooling path or a gate input.
  { id: 'test:gate-closure', class: 'pr', covers: [...NATIVE, ...GATE_INPUTS], scaling: { library: '1', changed: '1' }, twinOf: 'test', gateTest: 'scripts/gate-closure.test.mjs' },
  // pages.yml's stamp step on a pull request: the same compiler and source-tree identities (MAIN_ONLY, scripts/stamp-module-build.mjs).
  { id: 'test:module-source', class: 'pr', covers: STAMP, scaling: { library: 'N', changed: 'N' }, twinOf: 'test', gateTest: 'scripts/module-source.test.mjs' },
  { id: 'test:utility-releases', class: 'pr', covers: STAMP, scaling: { library: '1', changed: '1' }, twinOf: 'test', gateTest: 'scripts/utility-releases.test.mjs' },
  // The budget (scripts/check-budget.mjs): when a check, this table, the policy or a budget changes; its probe runs the gates once a change.
  { id: 'test:check-budget', class: 'library', covers: ['scripts/check*', 'scripts/observe*units.*', 'scripts/work*units.*', 'scripts/pr-check-plan.mjs', 'scripts/change-scope.mjs', 'scripts/pr-file-lists.json', 'scripts/modules.mjs', 'scripts/machine-modules.mjs', 'scripts/module-compat.py', 'scripts/changed-modules.mjs', 'scripts/diff-entries.mjs', 'scripts/aggregate-rows.mjs', 'scripts/base-snapshot.mjs', 'scripts/module-qualification.mjs', 'scripts/module-cpu-price.mjs', 'scripts/retained-evidence.mjs', 'scripts/published-elemod-rollback.mjs', 'scripts/dsp-source-gates.py', 'scripts/mirror-octatrack-modules.mjs', 'scripts/conflict-ids.mjs', 'scripts/elekloader-vendor.ts', 'scripts/elemod-dependencies.mjs', 'scripts/engine-asset.mjs', 'scripts/module-coverage.mjs', 'scripts/module-documentation.mjs', 'scripts/synth-release.mjs', 'scripts/zdl-binaries.mjs', 'src/catalog/module-folder.ts', 'src/catalog/resource-impact.ts', 'src/devices/retired-digi-modules.ts', 'src/engine/aplib.ts', 'src/engine/elektron/builder-catalog.ts', 'src/engine/elektron/coldfire-isa.ts', 'src/engine/elektron/ele3.ts', 'src/engine/elektron/elemod.ts', 'src/engine/elektron/hash.ts', 'src/engine/elektron/odd-jumps.ts', 'src/engine/elektron/sysex.ts', 'src/engine/zoom/zoom-protocol.ts', 'src/release/author-updates.ts', 'sdk/octabam/tools/remix/*.py', 'sdk/octabam/tools/build/norep.py', 'sdk/octabam/tools/build/nolabelprefix.py', 'sdk/machines/octatrack/events.py', 'sdk/machines/octatrack/module-adapters/machine_ports.py'], scaling: { library: 'N', changed: 'N' }, twinOf: 'test', gateTest: 'scripts/check-budget.test.mjs' },
  // Jobs of module-pr.yml that are not steps of npm run check.
  // `commands`: what the job starts itself (a script by its path, or `npx <program>`), for the test that reads the workflows.
  { id: 'ci:scope', class: 'pr', covers: ['**'], scaling: { library: '1', changed: '1' }, commands: ['scripts/pr-check-plan.mjs'] },
  { id: 'ci:core-logger-host', class: 'pr', covers: ['sdk/runtime/logging/**'], scaling: { library: '1', changed: '1' }, commands: ['sdk/runtime/logging/tests/run_host.sh'] },
  // The two compiler jobs run on the scope's elemod and modules flags (scripts/change-scope.mjs, nativeChange).
  { id: 'ci:elemod-source', class: 'pr', covers: ['sdk/**', 'vendor/elekloader/**', 'scripts/build-elemod**', 'scripts/elemod**', 'scripts/verify-elemod-**', 'scripts/package-elemod-recipe.mjs',
    'scripts/machine-folders.mjs', 'src/engine/assets/elemod/**', 'src/engine/elektron/**', 'src/catalog/module-contract.ts', 'src/catalog/module-contract-v3.ts', 'src/catalog/module-folder.ts',
    'src/catalog/module-authors.ts', 'src/catalog/versions.ts', 'src/catalog/zoom-effect-ids.ts', 'src/catalog/elemod-site-recipe.ts', 'src/devices/machine-contract.ts', 'src/devices/machines.generated.json'],
    scaling: { library: 'N', changed: 'N' }, commands: ['scripts/build-elemod-isolated.sh', 'scripts/verify-elemod-release-exports.mjs'] },
  { id: 'ci:octatrack-source', class: 'pr', covers: ['sdk/**', 'public/octatrack-modules/**', 'src/engine/assets/**', 'scripts/build-module-packages.py', 'scripts/build-utility-packages.py',
    'scripts/build-usb-audio-packages.py', 'scripts/build-modules-isolated.sh', 'scripts/import-module-build.mjs', 'scripts/mirror-octatrack-modules.mjs', 'scripts/module-source.mjs', 'scripts/test-base-bound.sh'],
    scaling: { library: 'N', changed: 'N' }, commands: ['scripts/build-modules-isolated.sh', 'scripts/test-base-bound.sh', 'scripts/import-module-build.mjs'] },
  // sdk:check's cases that skip without m68k-elf-gcc, in the pinned image wherever the suite runs: every one in scripts/coldfire-cases.json must pass.
  { id: 'ci:coldfire-cases', class: 'pr', covers: SDK_SUITE, scaling: { library: 'N', changed: 'N' }, commands: ['scripts/test-coldfire-cases.sh'] },
  // Decisions D2, D3 and D9 beside every check run with a base, under "selectionShadow": "report" (scripts/test-selection.mjs): what
  // the narrower selections would have skipped, and whether any of it failed. memoryMb is the estimate (8 December 2026), unmeasured.
  { id: 'selection-shadow', class: 'report', covers: ['**'], scaling: { library: '1', changed: '1' }, memoryMb: 150,
    units: { gitSpawns: { library: '<= 30', changed: '<= 30' }, graphBuilds: { library: '<= 1', changed: '<= 1' } } },
  // What main runs before it deploys (pages.yml): the same steps on the whole library, and the build.
  { id: 'build', class: 'release', covers: ['**'], scaling: { library: 'N', changed: 'N' }, twinOf: 'build:bundle' },
]

/** `npm run` commands a workflow may call that have no row: the entry point itself. */
export const ENTRY_POINTS = ['check']
/** What only main runs (an `npm run` name or a script path), each with the reason no pull request runs it. Every command of
 * pages.yml and module-pr.yml is a row of CHECKS, one of a row's `commands`, an entry point or listed here: checks.test.mjs
 * reads the workflows, so a command added to one of them without a pull-request twin fails there. */
export const MAIN_ONLY = {
  'scripts/change-scope.mjs': 'decides what main rebuilds since the last successful release; a pull request is planned by scripts/pr-check-plan.mjs from the same rules',
  'scripts/release-site-headers.mjs': 'verifies the live framing headers and sign-in route after Pages publishes the site on the configured production domain',
  'scripts/retain-module-media.mjs': 'copies the media the release drops from the live site into the deploy',
  'scripts/stamp-module-build.mjs': 'confirms on main that the committed packages match their source and records the approval; on a pull request scripts/module-source.test.mjs and scripts/utility-releases.test.mjs hold the same compiler and source-tree fingerprints',
  'scripts/sync-module-releases.mjs': 'queues release notifications after the deploy',
  'scripts/verify-merge-approval.mjs': 'reads the approval of the merged pull request, which exists only after the merge',
}

/** The (step, unit, scope) counts that still grow with the square of the library. This list only shrinks: a new quadratic
 * count fails the budget test, and an entry leaves when its decision is taken (D1: the gates judge changed modules only;
 * D3: a module pull request runs only the SDK jobs declared to read the library). */
export const QUADRATIC_WAIVED = [
  { step: 'module:doctor', unit: null, scope: 'library', until: 'D1' },
  { step: 'modules:compat', unit: 'pairs', scope: 'library', until: 'D1' },
  { step: 'sdk:check', unit: 'pairsInTests', scope: 'changed', until: 'D3' },
  { step: 'sdk:check', unit: 'pairsInTests', scope: 'library', until: 'D3' },
  { step: 'test:module-doctor', unit: null, scope: 'library', until: 'D1' },
]

/** The CPU one module host test may take in sdk:check (decision D10), local and on CI (three times, as for the sleeves). Over it
 * sdk:check prints the test; it fails only while scripts/check-policy.json sets hostTestCap to "fail". `exceptions`: the tests
 * over the cap when it was set (8 December 2026: the six pure-Python reference models, 13 to 113 CPU-seconds each on a 16 GB
 * Mac, 12 to 243 s on CI). This list only shrinks: a test leaves it when it is made faster, none joins it. */
export const HOST_TEST_CAP = {
  capCpuMs: { local: 10000, ci: 30000 },
  exceptions: [
    'sdk/octatrack/modules/cassettebox/test_reference.py',
    'sdk/octatrack/modules/fuzzbox/test_reference.py',
    'sdk/octatrack/modules/glitchbox/test_reference.py',
    'sdk/octatrack/modules/grainbox/test_reference.py',
    'sdk/octatrack/modules/loopbox/test_reference.py',
    'sdk/octatrack/modules/mackity/test_reference.py',
  ],
}

/** The files that decide a verdict, one sorted path per line (a path ending in "/" is a folder). `full`: a change plans every
 * check (the planner's checker pattern). `gate`: a pull request that adds or changes a module may not edit it (GATE in
 * scripts/pr-ready.mjs). Both patterns are generated from this list, so two pull requests that each add a file here touch two lines. */
export const VERDICT_FILES = [
  { path: '.github/workflows/', full: true, gate: true },
  { path: 'scripts/aggregate-rows.mjs', full: true, gate: true },
  { path: 'scripts/author-update-git.mjs', gate: true },
  { path: 'scripts/base-snapshot.mjs', gate: true },
  { path: 'scripts/change-scope.mjs', full: true, gate: true },
  { path: 'scripts/changed-modules.mjs', full: true, gate: true },
  { path: 'scripts/check-entry.mjs', full: true, gate: true },
  { path: 'scripts/check-measured.json', full: true, gate: true },
  { path: 'scripts/check-policy.json', full: true, gate: true },
  { path: 'scripts/check-policy.mjs', full: true, gate: true },
  { path: 'scripts/check.mjs', full: true, gate: true },
  { path: 'scripts/checks.mjs', full: true, gate: true },
  { path: 'scripts/diff-entries.mjs', full: true, gate: true },
  { path: 'scripts/dsp-register-contract.py', gate: true },
  { path: 'scripts/dsp-source-gates.py', gate: true },
  { path: 'scripts/machine-folders.mjs', gate: true },
  { path: 'scripts/machine-modules.mjs', gate: true },
  { path: 'scripts/machine-slots.mjs', full: true },
  { path: 'scripts/module-changelogs.mjs', gate: true },
  { path: 'scripts/module-compat.py', gate: true },
  { path: 'scripts/module-cpu-price.mjs', gate: true },
  { path: 'scripts/module-doctor.mjs', gate: true },
  { path: 'scripts/module-pairs.py', gate: true },
  { path: 'scripts/module-qualification.mjs', gate: true },
  { path: 'scripts/modules.mjs', gate: true },
  { path: 'scripts/octatrack-qualify.py', gate: true },
  { path: 'scripts/owed.mjs', full: true, gate: true },
  { path: 'scripts/perf-audit-analysis.mjs', gate: true },
  { path: 'scripts/perf-audit.mjs', gate: true },
  { path: 'scripts/pr-check-plan.mjs', full: true, gate: true },
  { path: 'scripts/pr-ready.mjs', full: true, gate: true },
  { path: 'scripts/pr-triage.mjs', gate: true },
  { path: 'scripts/sdk-reach.json', full: true, gate: true },
  { path: 'scripts/test-selection.mjs', full: true, gate: true },
  { path: 'scripts/work-units.mjs', full: true, gate: true },
  { path: 'scripts/work_units.py', full: true, gate: true },
  { path: 'sdk/machines/octatrack/compatibility.json', gate: true },
  { path: 'sdk/tests/test_dsp_register_contract.py', gate: true },
  { path: 'sdk/tests/test_dsp_source_gates.py', gate: true },
  { path: 'sdk/tests/test_module_compat.py', gate: true },
  // The compatibility gate's scope (decision D1): findings that touch a changed module are the same in both scopes.
  { path: 'sdk/tests/test_module_compat_scope.py', gate: true },
  { path: 'sdk/tests/test_module_pairs.py', gate: true },
]

const patterns = new Map()
function pattern(glob) {
  if (!patterns.has(glob)) {
    let source = ''
    for (let i = 0; i < glob.length; i++) {
      const char = glob[i]
      if (char === '*' && glob[i + 1] === '*') {
        // "**/" also matches no folder at all, so "**/*.md" covers README.md.
        if (glob[i + 2] === '/') { source += '(?:.*/)?'; i += 2 } else { source += '.*'; i++ }
      } else if (char === '*') source += '[^/]*'
      else source += char.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    }
    patterns.set(glob, new RegExp('^' + source + '$'))
  }
  return patterns.get(glob)
}
/** Whether a list of globs covers a path: the last glob that matches decides, and one that starts with "!" takes the path out. */
export function covered(globs, path) {
  let result = false
  for (const glob of globs) {
    const negative = glob.startsWith('!')
    if (pattern(negative ? glob.slice(1) : glob).test(path)) result = !negative
  }
  return result
}
/** The row of a step, or undefined. */
export const check = id => CHECKS.find(row => row.id === id)
/** The steps whose covers match one of the changed paths. */
export const checksCovering = paths => CHECKS.filter(row => paths.some(path => covered(row.covers, path))).map(row => row.id)

/** scripts/check-measured.json as text: one step per line, sorted, so two pull requests that each record a step touch two lines.
 * A step holds seconds: `ci` the median of its CI step, `local` its wall time on the reference computer, `cpu` its CPU time;
 * and `mb`, the peak of its process tree's summed RSS in MB at 2 Vitest workers and 2 SDK jobs; null where nothing was measured. */
export function measuredText(table) {
  const number = value => value === null || value === undefined ? 'null' : String(value)
  const lines = Object.keys(table).sort().map(step => '  ' + JSON.stringify(step) + ': { "ci": ' + number(table[step].ci) + ', "local": ' + number(table[step].local) + ', "cpu": ' + number(table[step].cpu) + ', "mb": ' + number(table[step].mb) + ' }')
  return '{\n' + lines.join(',\n') + '\n}\n'
}

/** The memory the entry process (scripts/check.mjs) holds itself, in MB, with the steps it runs in process. */
export const ENTRY_MEMORY_MB = 200
/** The deferred draft doctor in runSteps: `test` on one worker, after the stages. */
export const DRAFT_DOCTOR_STEP = 'draft-doctor'

/** The steps scripts/check.mjs may start for a plan, as it starts them: `serial` one after another (gates, generators, the
 * documentation tests, the deferred draft doctor) and `lanes`, which run side by side or one after another, each lane's steps in
 * order. A step the run may still skip (carried, no affected files) is listed, so a need built on it is an upper bound. */
export function runSteps(plan, { part = null, build = false, base = null } = {}) {
  const suiteOnly = !!part && part !== 'contract', serial = ['prepare'], lanes = []
  if (!build && !suiteOnly) serial.push(...plan.licenses ? ['licenses:check'] : [], ...plan.metadata ? ['machines:check', 'modules:check'] : [], ...plan.native ? ['elekloader:check', 'modules:compat'] : [])
  if (!plan.docs && (plan.metadata || plan.bundle)) serial.push('licenses:generate', 'machines:generate', 'modules:generate')
  if (!suiteOnly && base) serial.push('board')
  if (!suiteOnly && plan.docContracts && !plan.sdk) serial.push('sdk:imports:check')
  if (!suiteOnly && plan.docs) serial.push('test')
  if (!plan.docs) {
    if (build) lanes.push(['typecheck', 'build:bundle'])
    else if (part?.startsWith('sdk')) lanes.push(['sdk:check'])
    else if (suiteOnly) lanes.push(['test'])
    else {
      if (plan.lint) lanes.push(['lint'])
      if (plan.types || plan.bundle) lanes.push([...plan.types ? ['typecheck'] : [], ...plan.bundle ? ['build:bundle'] : []])
      if (part === 'contract' && plan.inline) lanes.push(['test'])
      if (!part) lanes.push(['test', ...plan.sdk ? ['sdk:check'] : []])
    }
    if (!build && !suiteOnly && (plan.doctor || plan.doctorTooling)) serial.push(DRAFT_DOCTOR_STEP)
  }
  return { serial, lanes }
}
