// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readChangeScope } from './change-scope.mjs'
import { changedModules } from './changed-modules.mjs'
import { diffEntries } from './diff-entries.mjs'
import { planPrChecks, testCandidates } from './pr-check-plan.mjs'
import { ANNOTATION, RECORD_PREFIX, annotationRecords, d2Selection, d2Why, d3Selection, d3Why, d9Misses, eslintFiles, findHubs, fitRecord, gateNpmScripts, hubSources,
  jobMisses, judgeShadow, libraryName, narrowed, reportLines, selectionHash, selectionShadow, shadowLines, vitestMisses, wideReasons } from './test-selection.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const reading = files => path => Object.hasOwn(files, path) ? files[path] : null
const module = id => ({ machine: 'octatrack', id, folder: 'sdk/octatrack/modules/' + id })

describe('what reads the library', () => {
  it('is a catalogue file, a module tree, published module data or a glob over module folders, read from the text', () => {
    expect(libraryName("import docs from './module-documents.json'")).toBe('module-documents.json')
    expect(libraryName("readFileSync(join(root, 'sdk/octatrack/modules', id))")).toBe('sdk/octatrack/modules')
    expect(libraryName('const dir = `sdk/${machine}/modules`')).toBe('sdk/${machine}/modules')
    expect(libraryName("const records = import.meta.glob<Price>(\n  '../../sdk/octatrack/modules/*/evidence/price.json', { eager: true })")).toBe('sdk/octatrack/modules')
    expect(libraryName("const all = import.meta.glob(['../x/modules/*.json'])")).toBe('import.meta.glob over /modules/')
    expect(libraryName("readFileSync(ROOT / 'public/octatrack-modules/everb/0.1.2.mwrm')")).toBe('public/octatrack-modules')
    expect(libraryName("const art = import.meta.glob('./zoom-previews/*.webp')")).toBeNull()
    expect(libraryName("import { sum } from './math'")).toBeNull()
  })

  it('finds hubs one hop away from a test, never two', () => {
    const files = {
      'src/catalog/documents.ts': "import docs from './module-documents.json'\nexport default docs\n",
      'src/lib/wrapper.ts': "export { default } from '../catalog/documents'\n",
      'src/lib/plain.ts': 'export const one = 1\n',
      'src/a/direct.test.ts': "import docs from '../catalog/documents.js'\n",
      'src/a/two-hops.test.ts': "import docs from '../lib/wrapper'\n",
    }
    const read = reading(files), hubs = findHubs(['src/catalog/documents.ts', 'src/lib/wrapper.ts', 'src/lib/plain.ts'], read)
    expect(hubs).toEqual(['src/catalog/documents.ts'])
    const { selected, skipped } = d2Selection({ candidates: ['src/a/direct.test.ts', 'src/a/two-hops.test.ts'], read, hubs, gateTests: [], npmGates: [], modules: [], files: [] })
    expect(selected).toEqual(['src/a/direct.test.ts'])
    expect(skipped).toEqual(['src/a/two-hops.test.ts'])
  })
})

describe('D2', () => {
  const quiet = { all: false, reason: null, modules: [module('alpha')], inert: ['changelog/2026-12-09-x.md'] }
  it('applies only when every path outside the modules is a release note and no module folder holds changed code', () => {
    expect(d2Why(quiet, ['sdk/octatrack/modules/alpha/src/alpha.c', 'changelog/2026-12-09-x.md'])).toBeNull()
    expect(d2Why({ ...quiet, inert: ['docs/x.md'] }, [])).toBe('docs/x.md is no module path and no release note')
    expect(d2Why({ ...quiet, inert: ['src/a.test.ts'] }, [])).toBe('src/a.test.ts is no module path and no release note')
    expect(d2Why(quiet, ['sdk/octatrack/modules/alpha/ui/panel.ts'])).toBe('sdk/octatrack/modules/alpha/ui/panel.ts is code in a module folder')
    expect(d2Why({ all: true, reason: 'package.json: the planner runs every check for this path', modules: [] }, [])).toBe('package.json: the planner runs every check for this path')
  })

  const files = {
    'src/catalog/documents.ts': "import docs from './module-documents.json'\n",
    'src/a/imports-hub.test.ts': "import docs from '../catalog/documents'\n",
    'src/a/reads.test.ts': "const dir = 'sdk/octatrack/modules'\n",
    'scripts/gate.test.mjs': "const gate = new URL('./modules.mjs', import.meta.url)\n",
    'scripts/npm.test.mjs': "spawnSync('npm', ['run', 'modules:check'])\n",
    'src/a/names-id.test.ts': "expect(ids).toContain('alpha')\n",
    'src/a/near-miss.test.ts': "expect(ids).toContain('alpha-two')\n",
    'src/a/names-path.test.ts': "readFileSync('docs/data/thing.json')\n",
    'scripts/module-doctor.test.mjs': 'it("runs", () => {})\n',
    'src/a/unrelated.test.ts': "expect(add(1, 2)).toBe(3) // alphabet, machine-modules.mjs.orig\n",
  }
  const select = () => d2Selection({ candidates: Object.keys(files).filter(path => path.includes('.test.')), read: reading(files), hubs: ['src/catalog/documents.ts'],
    gateTests: ['scripts/module-doctor.test.mjs'], npmGates: gateNpmScripts({ 'modules:check': 'node scripts/modules.mjs', lint: 'eslint .', prepare: 'node scripts/mirror-octatrack-modules.mjs' }),
    modules: [module('alpha')], files: ['docs/data/thing.json'] })

  it('selects by each of its five rules and skips the rest', () => {
    expect(gateNpmScripts({ 'modules:check': 'node scripts/modules.mjs', lint: 'eslint .', prepare: 'node scripts/mirror-octatrack-modules.mjs' })).toEqual(['modules:check'])
    expect(select()).toEqual({
      selected: ['scripts/gate.test.mjs', 'scripts/module-doctor.test.mjs', 'scripts/npm.test.mjs', 'src/a/imports-hub.test.ts', 'src/a/names-id.test.ts', 'src/a/names-path.test.ts', 'src/a/reads.test.ts'],
      skipped: ['src/a/near-miss.test.ts', 'src/a/unrelated.test.ts'],
    })
  })

  it('gives the same selection for the same input', () => {
    expect(JSON.stringify(select())).toBe(JSON.stringify(select()))
    expect(selectionHash(select().selected)).toBe(selectionHash([...select().selected].reverse()))
  })
})

describe('D3', () => {
  const files = {
    'sdk/tests/test_free.py': 'import unittest\n',
    'sdk/tests/test_listed.py': 'import unittest\n',
    'sdk/tests/test_names.py': "MODULES = ROOT / 'sdk/octatrack/modules'\n",
    'sdk/tests/test_helper.py': 'from module_helper import load\n',
    'sdk/tests/module_helper.py': "def load(): return ROOT / 'sdk' / 'octatrack' / 'modules'\n",
    'sdk/tests/test_module_compat.py': 'import unittest\n',
    'sdk/octatrack/modules/alpha/test_own.py': 'import unittest\n',
    'sdk/octatrack/modules/beta/test_reads_alpha.py': "PEER = 'sdk/octatrack/modules/alpha'\n",
    'sdk/octatrack/modules/gamma/test_reference.py': 'import unittest\n',
    'sdk/octatrack/modules/delta/test_catalog.py': "json.load(open('sdk/catalog.json'))\n",
  }
  const rows = { 'test_listed.py': 'reads nothing', 'test_names.py': 'wrong', 'test_helper.py': 'wrong too', 'test_module_compat.py': 'a gate cannot be skipped' }

  it('skips the honoured rows and the other modules\' host tests, and prints each row it does not honour', () => {
    expect(d3Selection({ jobs: Object.keys(files).filter(path => /test_[^/]+$/.test(path)).map(path => path.startsWith('sdk/tests/') ? path.slice('sdk/tests/'.length) : path),
      rows, read: reading(files), modules: [module('alpha')] })).toEqual({
      selected: ['sdk/octatrack/modules/alpha/test_own.py', 'sdk/octatrack/modules/beta/test_reads_alpha.py', 'sdk/octatrack/modules/delta/test_catalog.py', 'test_free.py', 'test_helper.py',
        'test_module_compat.py', 'test_names.py'],
      skipped: ['sdk/octatrack/modules/gamma/test_reference.py', 'test_listed.py'],
      ignored: [
        { job: 'test_names.py', why: 'it names sdk/octatrack/modules' },
        { job: 'test_helper.py', why: "sdk/tests/module_helper.py names 'modules'" },
        { job: 'test_module_compat.py', why: 'it is a gate (scripts/checks.mjs VERDICT_FILES)' },
      ],
    })
  })

  it('applies only when every changed path the SDK suite reads belongs to a changed module', () => {
    expect(d3Why({ all: false, modules: [module('alpha')], inert: ['changelog/2026-12-09-x.md', 'src/components/A.tsx'] })).toBeNull()
    expect(d3Why({ all: false, modules: [module('alpha')], inert: ['src/release/x.ts'] })).toBe('src/release/x.ts reaches the SDK suite and belongs to no module')
    expect(d3Why({ all: true, reason: 'no base to compare with', modules: [] })).toBe('no base to compare with')
  })

  it('holds rows that are one sorted key per line, for jobs sdk:check runs', () => {
    const text = readFileSync(join(repo, 'scripts/sdk-reach.json'), 'utf8'), rowsHere = JSON.parse(text)
    expect(Object.keys(rowsHere)).toEqual(Object.keys(rowsHere).sort())
    expect(text).toBe('{\n' + Object.entries(rowsHere).map(([key, value]) => '  ' + JSON.stringify(key) + ': ' + JSON.stringify(value)).join(',\n') + '\n}\n')
    for (const [job, why] of Object.entries(rowsHere)) {
      expect(job, 'an sdk/tests job by the name sdk:check gives it').toMatch(/^test[^/]*\.py$/)
      expect(why.length, job).toBeGreaterThan(10)
    }
  })
})

describe('misses', () => {
  it('are the failed files outside the selection, tagged when they passed alone', () => {
    expect(vitestMisses({ passed: false, failed: ['a.test.ts', 'b.test.ts'], flaky: ['b.test.ts'], selection: new Set(['a.test.ts']), skipsAny: true }))
      .toEqual({ missed: ['b.test.ts'], flaky: ['b.test.ts'], unattributed: false })
    expect(vitestMisses({ passed: true, failed: [], selection: new Set(), skipsAny: true })).toEqual({ missed: [], flaky: [], unattributed: false })
  })

  it('count a red run that names no file for an arm that skips any', () => {
    expect(vitestMisses({ passed: false, failed: [], selection: new Set(), skipsAny: true }).unattributed).toBe(true)
    expect(vitestMisses({ passed: false, failed: [], selection: new Set(), skipsAny: false }).unattributed).toBe(false)
  })

  it('leave D3 not computed for a red sdk:check whose jobs all passed (a preflight)', () => {
    expect(jobMisses({ passed: false, results: [], selection: new Set() })).toEqual({ notComputed: 'sdk:check failed before or outside its jobs' })
    expect(jobMisses({ passed: false, results: [{ job: 'a', ok: false }, { job: 'b', ok: false }], selection: new Set(['a']) })).toEqual({ missed: ['b'], flaky: [], unattributed: false })
  })

  it('name D9\'s steps: lint and the tests it keeps narrowed, then what the full plan runs and it drops', () => {
    expect(narrowed({ lint: true, types: true, sdk: true, doctorTooling: true }, { lint: true, types: true })).toEqual(['lint', 'test', 'sdk', 'doctorTooling'])
    expect(narrowed({ lint: false, types: true }, { types: true })).toEqual(['test'])
  })

  it('build D9\'s import graph only for a red test step', async () => {
    const graph = vi.fn(async () => ['src/in.test.ts'])
    const arm = { lint: true, lintFiles: ['src/x.ts'] }, base = { narrowed: ['lint', 'test', 'doctorTooling'], arm, failedSteps: [], graph }
    expect(await d9Misses({ ...base, lint: { passed: true, output: '' }, test: { passed: true, failed: [], flaky: [] } })).toEqual({ missed: [], flaky: [], unattributed: false })
    expect(graph).not.toHaveBeenCalled()
    expect(await d9Misses({ ...base, test: { passed: false, failed: ['src/in.test.ts', 'src/out.test.ts'], flaky: ['src/out.test.ts'] } })).toEqual({ missed: ['src/out.test.ts'], flaky: ['src/out.test.ts'], unattributed: false })
    expect(graph).toHaveBeenCalledTimes(1)
    expect(await d9Misses({ ...base, failedSteps: ['draft doctor', 'test'] })).toEqual({ missed: ['draft doctor (dropped)'], flaky: [], unattributed: false })
  })

  it('judge a red lint by the files ESLint names', async () => {
    const output = '\x1b[4m/repo/src/x.ts\x1b[24m\n  1:1  error  bad\n/repo/src/y.ts\n  2:2  error  bad\n\n✖ 2 problems\n'
    expect(eslintFiles(output, '/repo')).toEqual(['src/x.ts', 'src/y.ts'])
    const lint = passed => ({ narrowed: ['lint', 'test'], arm: { lint: true, lintFiles: ['src/x.ts'] }, failedSteps: [], graph: async () => [], lint: { passed, output, root: '/repo' } })
    expect((await d9Misses(lint(false))).missed).toEqual(['lint: src/y.ts'])
    expect((await d9Misses({ ...lint(false), lint: { passed: false, output: 'Oops\n', root: '/repo' } })).unattributed).toBe(true)
  })
})

describe('the record and the lines', () => {
  const record = {
    v: 1, at: '2026-12-09T10:00:00.000Z', where: 'ci', run: '1', job: 'test:1/2', pr: 2806, base: 'b'.repeat(40), head: 'h'.repeat(40), verdict: 'failed',
    changed: { all: false, modules: ['octatrack/euclid'], inert: 0 },
    d2: { applies: true, why: null, candidates: 516, selected: 287, selection: 'x'.repeat(64), missed: Array.from({ length: 50 }, (_, i) => 'src/long/path/to/a/test/file-' + i + '.test.ts'), flaky: [], unattributed: false },
    d3: { applies: false, why: 'no SDK job ran in this part' }, d9: { applies: false, why: 'no deleted package' }, notComputed: null, cost: { ms: 900, cpuMs: 800, gitSpawns: 14, filesScanned: 1300 },
  }

  it('stays under 2 KB, and its CI notice carries it whole', () => {
    const fitted = fitRecord(record)
    expect(Buffer.byteLength(JSON.stringify(fitted))).toBeLessThanOrEqual(2048)
    expect(fitted.d2.truncated).toBe(true)
    expect(JSON.parse(JSON.stringify(fitted))).toEqual(fitted)
    const lines = shadowLines(record, { ci: true })
    expect(lines).toHaveLength(5)
    expect(lines[0]).toMatch(/^::notice title=Selection shadow::selection shadow \(report only; the full run is the verdict\): D2 would run 287 of 516 Vitest files, D3 does not apply/)
    expect(lines.at(-1)).toBe('::warning title=Selection shadow::and 47 more')
    expect(annotationRecords([{ title: ANNOTATION, message: lines[0].slice(lines[0].indexOf('::', 2) + 2) }], 'https://x/job/1')).toEqual([{ ...fitted, link: 'https://x/job/1' }])
  })

  it('say locally what each decision would have done and what it would have missed', () => {
    const local = { ...record, where: 'local', d2: { ...record.d2, missed: ['src/a.test.ts'], flaky: ['src/a.test.ts'] }, d9: { applies: true, why: null, deleted: ['public/octatrack-modules/x/1.mwrm'], narrowed: ['lint', 'test'], missed: [] } }
    expect(shadowLines(local)).toEqual([
      'selection shadow (report only; the full run is the verdict): D2 would run 287 of 516 Vitest files, D3 does not apply (no SDK job ran in this part), D9 would narrow lint, test (1 deleted package); 1 miss below.',
      'selection shadow: D2 would have missed src/a.test.ts (failed here, passed alone)',
    ])
    expect(shadowLines({ ...local, notComputed: 'no base' })[0]).toBe('selection shadow (report only; the full run is the verdict): not computed (no base).')
    expect(shadowLines({ ...local, d2: { applies: false, why: 'x' }, d9: { notComputed: 'git grep failed' } })[0]).toMatch(/D2 does not apply \(x\), D3 does not apply \(no SDK job ran in this part\), D9 not computed \(git grep failed\); none of the skipped failed\.$/)
  })

  it('reports one record per PR head and job, the newest winning, with every red run and miss', () => {
    const older = { ...record, at: '2026-12-09T09:00:00.000Z', d2: { ...record.d2, missed: [] }, link: 'L0' }
    const newer = { ...record, d2: { ...record.d2, missed: ['src/a.test.ts'] }, link: 'L1' }
    const lines = reportLines([older, newer, { ...record, where: 'local', job: 'whole', verdict: 'passed', d2: { ...record.d2, missed: [] } }])
    expect(lines[0]).toBe('CI: 1 record, 0 not computed as a whole')
    expect(lines[1]).toBe('  D2: applied on 1 head of 1 PR (1 with module changes; machines: octatrack), judged in 1 part run, not computed in 0, median skipped 229')
    expect(lines).toContain('    red: #2806 test:1/2 L1: MISSED')
    expect(lines).toContain('    miss: #2806 test:1/2 src/a.test.ts L1')
    expect(lines).toContain('Local: 1 record, 0 not computed as a whole')
  })
})

// A small clone: one Octatrack module with a published package, its approval and sleeve, and an imported elemod.
const FILES = {
  'src/devices/machines.generated.json': JSON.stringify([{ id: 'octatrack', sdk: { platform: 'octabam', modules: 'sdk/octatrack/modules' } }]),
  'sdk/octatrack/modules/alpha/octamod.module.json': '{ "id": "alpha" }\n',
  'sdk/octatrack/modules/alpha/src/alpha.c': 'int alpha;\n',
  'sdk/octatrack/modules/alpha/TESTING.md': 'Ran public/octatrack-modules/alpha/0.1.0.mwrm\n',
  'sdk/octatrack/modules/alpha/evidence/hardware.md': 'alpha/0.1.0.mwrm on the unit\n',
  'sdk/octatrack/modules/alpha/evidence/run.json': '{ "package": "alpha/0.1.0.mwrm" }\n',
  'public/octatrack-modules/alpha/0.1.0.mwrm': 'package 1\n',
  'sdk/approvals/alpha-build-approval.json': '{}\n',
  'public/module-sleeves/alpha.svg': '<svg/>\n',
  'vendor/elekloader/catalog/beta-0.1.0.elemod': 'elemod\n',
  'scripts/sdk-reach.json': '{\n  "test_free.py": "reads nothing"\n}\n',
  'sdk/tests/test_free.py': 'import unittest\n',
}
describe('on a clone', () => {
  let dir
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const write = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
  const remove = path => rmSync(join(dir, path), { force: true })
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'test-selection-'))
    git('init', '-q'); git('config', 'user.name', 't'); git('config', 'user.email', 't@t')
    for (const [path, text] of Object.entries(FILES)) write(path, text)
    git('add', '-A'); git('commit', '-qm', 'base'); git('tag', 'base')
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  /** The D9 decision for a release on top of the base, made by `change`, and whether wideReasons agrees with readChangeScope. */
  async function release(change) {
    git('reset', '-q', '--hard', 'base'); git('clean', '-qfdx')
    remove('public/octatrack-modules/alpha/0.1.0.mwrm')
    write('public/octatrack-modules/alpha/0.2.0.mwrm', 'package 2\n')
    write('sdk/octatrack/modules/alpha/src/alpha.c', 'int alpha = 2;\n')
    change()
    git('add', '-A'); git('commit', '-qm', 'release')
    const head = 'HEAD', scope = readChangeScope({ root: dir, base: 'base', head, includeFiles: true, warn: () => {} })
    expect(wideReasons(diffEntries({ root: dir, base: 'base', head, warn: () => {} }).entries, []).length > 0, 'wideReasons agrees with readChangeScope').toBe(scope.wide)
    return (await judgeShadow({ root: dir, base: 'base', head, scope, plan: planPrChecks(scope) })).d9
  }

  it('applies D9 to a release that replaces its own package, named elsewhere only in Markdown and its evidence', async () => {
    expect(await release(() => {})).toMatchObject({ applies: true, deleted: ['public/octatrack-modules/alpha/0.1.0.mwrm'], narrowed: ['lint', 'test', 'doctorTooling'] })
  })

  it.each([
    ['a test that names the deleted package', () => write('scripts/x.test.mjs', "read('public/octatrack-modules/alpha/0.1.0.mwrm')\n"), 'scripts/x.test.mjs names alpha/0.1.0.mwrm'],
    ['no new package', () => remove('public/octatrack-modules/alpha/0.2.0.mwrm'), 'public/octatrack-modules/alpha/0.1.0.mwrm: no new package in the same folder'],
    ['a deleted build approval', () => remove('sdk/approvals/alpha-build-approval.json'), 'sdk/approvals/alpha-build-approval.json (deleted) stays wide'],
    ['a deleted sleeve', () => remove('public/module-sleeves/alpha.svg'), 'public/module-sleeves/alpha.svg (deleted) stays wide'],
    ['a deleted source file', () => remove('sdk/octatrack/modules/alpha/src/alpha.c'), 'sdk/octatrack/modules/alpha/src/alpha.c (deleted) stays wide'],
    ['a deleted elemod in the vendor catalogue', () => remove('vendor/elekloader/catalog/beta-0.1.0.elemod'), 'vendor/elekloader/catalog/beta-0.1.0.elemod (deleted) stays wide'],
    ['a symbolic link', () => symlinkSync('alpha.c', join(dir, 'sdk/octatrack/modules/alpha/src/link.c')), 'sdk/octatrack/modules/alpha/src/link.c (a symbolic link or submodule) stays wide'],
  ])('keeps a release with %s wide', async (_, change, why) => {
    expect(await release(change)).toEqual({ applies: false, why })
  })

  it('says why for a change that deletes nothing, and agrees with readChangeScope on the working tree', async () => {
    git('reset', '-q', '--hard', 'base')
    write('sdk/octatrack/modules/alpha/src/alpha.c', 'int alpha = 3;\n')
    const scope = readChangeScope({ root: dir, base: 'base', includeFiles: true, warn: () => {} })
    expect((await judgeShadow({ root: dir, base: 'base', head: null, scope, plan: planPrChecks(scope) })).d9).toEqual({ applies: false, why: 'no deleted package' })
    symlinkSync('alpha.c', join(dir, 'sdk/octatrack/modules/alpha/src/link.c'))
    const linked = readChangeScope({ root: dir, base: 'base', includeFiles: true, warn: () => {} })
    expect(linked.wide).toBe(true)
    expect(wideReasons(diffEntries({ root: dir, base: 'base', warn: () => {} }).entries, ['sdk/octatrack/modules/alpha/src/link.c'])).toEqual([{ path: 'sdk/octatrack/modules/alpha/src/link.c', reason: 'not a regular file' }])
  })

  it('leaves an arm that throws not computed, and the others computed', async () => {
    git('reset', '-q', '--hard', 'base'); git('clean', '-qfdx')
    write('sdk/octatrack/modules/alpha/src/alpha.c', 'int alpha = 4;\n')
    const results = join(dir, '.git', 'jobs.jsonl')
    writeFileSync(results, JSON.stringify({ job: 'test_free.py', ok: true, seconds: 1 }) + '\n{ broken\n')
    const scope = readChangeScope({ root: dir, base: 'base', includeFiles: true, warn: () => {} })
    const arms = await judgeShadow({ root: dir, base: 'base', head: null, scope, plan: planPrChecks(scope), sdk: { passed: true, results } })
    expect(arms.d3.notComputed).toMatch(/JSON/)
    expect(arms.d9).toEqual({ applies: false, why: 'no deleted package' })
    expect(arms.changed).toEqual({ all: false, modules: ['octatrack/alpha'], inert: 0 })
  })

  it('prints a summary and keeps a record under the common Git directory; it never throws', async () => {
    git('reset', '-q', '--hard', 'base'); git('clean', '-qfdx')
    const lines = []
    const record = await selectionShadow({ root: dir, base: 'nonsense', head: null, scope: null, plan: planPrChecks(null), part: null, tree: 'abc', verdict: true, env: {}, log: line => lines.push(line) })
    expect(record.notComputed).toMatch(/nonsense/)
    expect(lines[0]).toMatch(/^selection shadow \(report only; the full run is the verdict\): not computed \(/)
    const kept = readFileSync(join(dir, '.git', 'modwerk-cache', 'selection-shadow.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
    expect(kept.at(-1)).toMatchObject({ v: 1, where: 'local', head: 'tree:abc', verdict: 'passed', notComputed: record.notComputed })
  })
})

// Real releases, replayed from the merge commit against its first parent. They need the history: a shallow clone skips them.
const shallow = spawnSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: repo, encoding: 'utf8' }).stdout.trim() !== 'false'
const has = commit => spawnSync('git', ['cat-file', '-e', commit + '^{commit}'], { cwd: repo }).status === 0
const MERGES = { 2806: '19a7e9ff7346ac2ff19041ae8d48a704b3b6bfa2', 2799: '0b89871002fcbb0ba35335ba05c4f48eada59cea', 2792: '3994f8fb3ba1ad3bccf629d2f64c864ba7352594',
  2775: '2ba4261dac04f5c7c7fb96aa0a91f263f07543b5', 2653: 'f1f8f371886cc322c9043e20815f90345e8830b5', 2635: 'ef36ccc17a49918de86e54459539557ba23b0fed', 2618: '2cdf36c1ce20ce4bdaa4ba89670131f34b467548',
  2640: 'e202fa6fe6f64680be4e7cb299cee5954b2f40df', 2639: '49b19f51fa177912d815e6e49c6aaea8ca5f5b63', 2588: 'fd43c9b3699935f6a38b43418f9afeb8abd421e1',
  2585: '694df9f00d81d6a6778c9299ab846cd2ec92d05b', 2584: '5b254a9f0465f7f18ff12b9ffa5a47df75e258cc', 2581: 'e5551fba19e0f446eb48788a72434c514903f2ca', 2719: '6fe915e6c9066af9c273edb3255f7ad746d3f26c' }
// #2763 fixed #2580 (a deleted sleeve still read elsewhere): its revert is that break.
const FIX_2763 = '7e94b103ff810cb983a5bad9610c356a104a914d'
describe.skipIf(shallow || !Object.values(MERGES).every(has) || !has(FIX_2763))('real releases', () => {
  const read = path => { try { return readFileSync(join(repo, path), 'utf8') } catch { return null } }
  it('find the seven hubs of the first design', () => {
    expect(findHubs(hubSources(repo), read)).toEqual(expect.arrayContaining(['src/catalog/documents.ts', 'src/catalog/modules.ts', 'src/catalog/octatrack-resource-measurements.ts',
      'src/catalog/resource-indicators.ts', 'src/engine/dsp-package.ts', 'src/engine/module-build.ts', 'src/engine/elekloader/set-package.ts']))
  })

  // #2799 also changed sdk/machines/octatrack/unused-hooks.json, which no module owns: the whole library, so neither applies.
  it.each([2806, 2792, 2775, 2653])('apply D2 and D3 to #%s, D2 with the gate tests and the module-set memory test', pr => {
    const changed = changedModules({ root: repo, base: MERGES[pr] + '^1', head: MERGES[pr], warn: () => {} })
    const files = execFileSync('git', ['diff', '--name-only', '--no-renames', MERGES[pr] + '^1', MERGES[pr]], { cwd: repo, encoding: 'utf8' }).split('\n').filter(Boolean)
    expect(d2Why(changed, files)).toBeNull()
    expect(d3Why(changed)).toBeNull()
    const { selected } = d2Selection({ candidates: testCandidates(repo), read, hubs: findHubs(hubSources(repo), read), gateTests: planPrChecks({ files }).gateTests,
      npmGates: gateNpmScripts(JSON.parse(read('package.json')).scripts), modules: changed.modules, files })
    expect(selected).toEqual(expect.arrayContaining(['scripts/module-doctor.test.mjs', 'scripts/module-pages.test.mjs', 'src/catalog/module-publication.test.ts', 'src/engine/elekloader/module-set-memory.test.ts']))
  }, 30_000)

  it.each([...[2806, 2799, 2792, 2653, 2635, 2618].map(pr => [pr, true]), ...[2775, 2639, 2640, 2581, 2584, 2585, 2588, 2719].map(pr => [pr, false])])('decides D9 for #%s: applies %s', async (pr, applies) => {
    const base = MERGES[pr] + '^1', head = MERGES[pr], scope = readChangeScope({ root: repo, base, head, includeFiles: true, warn: () => {} })
    expect((await judgeShadow({ root: repo, base, head, scope, plan: planPrChecks(scope) })).d9.applies).toBe(applies)
  }, 30_000)

  it('keeps the #2580 break (the revert of #2763) wide', async () => {
    const scope = readChangeScope({ root: repo, base: FIX_2763, head: FIX_2763 + '^1', includeFiles: true, warn: () => {} })
    expect((await judgeShadow({ root: repo, base: FIX_2763, head: FIX_2763 + '^1', scope, plan: planPrChecks(scope) })).d9.applies).toBe(false)
  }, 30_000)
})

// The real entry point on a small checkout: a release deletes a file of its module, so the plan is full while the changed set is
// that one module. Under "report" the shadow prints and keeps its record; the verdict, exit code and last-run record stay "off"'s.
describe('the entry point', () => {
  const runner = new URL('./check.mjs', import.meta.url)
  let folder, tools
  const git = (...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8', stdio: 'pipe' }).trim()
  const put = (path, text) => { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), text) }
  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'test-selection-entry.'))
    tools = mkdtempSync(join(tmpdir(), 'test-selection-tools.'))
    // As src/tooling/check.test.ts does: the runner's root is its own folder, its imports the checkout's scripts.
    put('scripts/check.mjs', readFileSync(runner, 'utf8').replace(/from '(\.\/[^']+)'/g, (_, specifier) => 'from ' + JSON.stringify(new URL(specifier, runner).href)))
    for (const file of ['module-documents.json', 'machine-modules.json']) put('src/catalog/' + file, JSON.stringify({ modules: [] }))
    mkdirSync(join(folder, 'src/community/module-changelogs'), { recursive: true })
    for (const file of ['sdk/machines/octatrack/base-sizes.json', 'sdk/machines/octatrack/base-binding.json', 'sdk/machines/octatrack/base-versions.json', 'sdk/machines/octatrack/elekloader/flash.h',
      'sdk/machines/octatrack/elekloader/build_core.py', 'src/engine/assets/octatrack-module-packages.json', '.gitignore']) put(file, readFileSync(join(repo, file), 'utf8'))
    put('package.json', '{}\n')
    put('src/devices/machines.generated.json', FILES['src/devices/machines.generated.json'])
    put('sdk/octatrack/modules/zzmod/octamod.module.json', '{ "id": "zzmod" }\n')
    put('sdk/octatrack/modules/zzmod/src/old.c', 'int old;\n')
    put('src/a.test.ts', "it('waits out a reply timer', () => {})\n")
    put('sdk/tests/test_x.py', 'import unittest\n')
    put('scripts/sdk-reach.json', '{\n  "test_x.py": "reads nothing"\n}\n')
    git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
    // The policy stays out of Git, so both settings leave the same tree in the last-run record.
    writeFileSync(join(folder, '.git/info/exclude'), 'scripts/check-policy.json\n')
    git('add', '.'); git('commit', '-qm', 'base')
    git('rm', '-q', 'sdk/octatrack/modules/zzmod/src/old.c'); git('commit', '-qm', 'release')
    writeFileSync(join(tools, 'npm.mjs'), `
      import { appendFileSync } from 'node:fs'
      const name = process.argv[3], args = process.argv.slice(5)
      process.exitCode = 0
      if (name === 'sdk:check' && process.env.MODWERK_JOB_RESULTS) appendFileSync(process.env.MODWERK_JOB_RESULTS, JSON.stringify({ job: 'test_x.py', ok: true, seconds: 1 }) + '\\n')
      if (name === 'test' && process.env.CHECK_TEST_FLAKY && !args.includes('-t')) { console.log(' FAIL  src/a.test.ts > waits out a reply timer'); process.exitCode = 1 }
    `)
  })
  afterAll(() => { for (const dir of [folder, tools]) rmSync(dir, { recursive: true, force: true }) })

  const run = (selectionShadow, env = {}) => {
    put('scripts/check-policy.json', JSON.stringify({ scope: 'library', draftOwed: false, hostTestCap: 'report', sleevePrice: 'report', budget: 'report', selectionShadow }))
    rmSync(join(folder, '.git/modwerk-cache'), { recursive: true, force: true })
    const result = spawnSync(process.execPath, [join(folder, 'scripts/check.mjs'), '--base', 'HEAD~1'], { encoding: 'utf8',
      env: { ...process.env, npm_execpath: join(tools, 'npm.mjs'), MODWERK_SLOTS: '0', GITHUB_ACTIONS: '', GITHUB_EVENT_PATH: '', MODWERK_EVIDENCE_PENDING: '', CHECK_TEST_FLAKY: '', ...env } })
    if (result.error) throw result.error
    const out = result.stdout, verdict = out.slice(out.search(/^(?:Check|Documentation check) (?:passed|FAILED) in /m))
    const kept = join(folder, '.git/modwerk-cache/selection-shadow.jsonl')
    return { status: result.status, out, verdict: verdict.replace(/ in \d+\.\d+s/, ' in Ns'), last: readFileSync(join(folder, '.git/modwerk-check-last.json'), 'utf8'),
      records: existsSync(kept) ? readFileSync(kept, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [],
      units: readFileSync(join(folder, '.git/modwerk-check-units.jsonl'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) }
  }

  it.each([['green', {}], ['red', { CHECK_TEST_FLAKY: 'again' }]])('leaves a %s run\'s verdict, exit code and last-run record as "off" leaves them', (_, env) => {
    const off = run('off', env), report = run('report', env)
    expect(off.status).toBe(_ === 'green' ? 0 : 1)
    expect(report.status).toBe(off.status)
    expect(report.verdict).toBe(off.verdict)
    expect(report.last).toBe(off.last)
    // "off" computes, prints and keeps nothing.
    expect(off.out).not.toContain('selection shadow')
    expect(off.records).toEqual([])
    expect(off.units.filter(item => item.step === 'selection-shadow')).toEqual([])
    expect(report.out).toMatch(/^selection shadow \(report only; the full run is the verdict\): D2 would run 0 of 1 Vitest files, D3 would run 0 of 1 SDK jobs, D9 does not apply \(sdk\/octatrack\/modules\/zzmod\/src\/old\.c \(deleted\) stays wide\)/m)
    expect(report.records).toHaveLength(1)
    expect(report.records[0]).toMatchObject({ v: 1, where: 'local', job: 'whole', verdict: _ === 'green' ? 'passed' : 'failed', changed: { all: false, modules: ['octatrack/zzmod'], inert: 0 }, notComputed: null })
    expect(report.units.filter(item => item.step === 'selection-shadow').map(item => item.unit)).toEqual(expect.arrayContaining(['gitSpawns', 'graphBuilds']))
    if (_ === 'red') {
      expect(report.out).toContain('selection shadow: D2 would have missed src/a.test.ts (failed here)')
      expect(report.records[0].d2.missed).toEqual(['src/a.test.ts'])
    } else expect(report.out).toMatch(/; none of the skipped failed\.$/m)
  }, 60_000)
})

describe('who reads the shadow', () => {
  it('is the entry point and this test alone; nothing else names its record or annotation', () => {
    const grep = (...args) => spawnSync('git', ['grep', '-l', '--untracked', ...args], { cwd: repo, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort()
    expect(grep('-E', "from '\\./test-selection\\.mjs'|test-selection\\.mjs'\\)")).toEqual(['scripts/check.mjs', 'scripts/test-selection.test.mjs'])
    expect(grep('-F', '-e', 'selection-shadow.jsonl', '-e', RECORD_PREFIX.trim())).toEqual(['scripts/test-selection.mjs', 'scripts/test-selection.test.mjs'])
  })
})
