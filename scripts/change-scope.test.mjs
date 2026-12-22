import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyChanges, isVersionNeutralChange, reachesOwnBuilder, reachesSdkSuite, readChangeScope } from './change-scope.mjs'
import { moduleFolders } from './machine-folders.mjs'

const digi = { id: 'demo', machine: 'digitakt', version: '1.0.0', name: 'Demo', author: { github: 'author' }, maintainers: ['author'],
  source: { revision: 'a'.repeat(40) }, platform: { build: 'build.json' }, compatibility: { releases: ['1.53'] }, claims: {},
  presentation: { summary: 'Summary', usage: ['Step'] }, controls: [], access: {}, tests: {}, media: [] }
const ot = { ...digi, key: 'DEMO', build: { status: 'verified' } }
const modulePath = 'sdk/digitakt/modules/demo/modwerk.module.json'
const change = (path, before = '', after = '') => ({ path, before: typeof before === 'string' || before === null ? before : JSON.stringify(before), after: typeof after === 'string' || after === null ? after : JSON.stringify(after) })
const scope = (...changes) => classifyChanges(changes)
const repository = fileURLToPath(new URL('..', import.meta.url))

describe('documentation and firmware scheduling', () => {
  it.each(['scripts/frontend-mcp.mjs', 'scripts/frontend-mcp-private-host.mjs', 'sdk/tests/test_frontend_mcp_host.py'])('checks actual native Windows MCP refusal for %s without firmware compilation', path => {
    expect(scope(change(path))).toMatchObject({ documentation: false, windows: true, modules: false, elemod: false })
  })
  it.each(['scripts/modules.mjs', 'scripts/module-cpu-price.mjs', 'scripts/machine-modules.mjs', 'scripts/module-qualification.mjs'])('runs the Windows module path check for %s, which modules:check runs', path => {
    expect(scope(change(path))).toMatchObject({ windows: true })
  })
  it.each(['scripts/prepare-runtime-spans.py', 'scripts/runtime_private_paths.py', 'sdk/tests/test_runtime_spans.py'])('runs native Windows privacy checks for %s without firmware compilation', path => {
    expect(scope(change(path))).toMatchObject({ documentation: false, windows: true, modules: false, elemod: false })
  })
  it.each(moduleFolders())('skips firmware and app checks for %s prose, screenshots and evidence', machine => {
    const actual = scope(...['README.md', 'media/control.png', 'media/capture.json', 'presentation/thumbnail.svg', 'evidence/report.json'].map(path => change(`sdk/${machine}/modules/demo/${path}`)))
    expect(actual).toEqual({ documentation: true, modules: false, elemod: false, windows: false, worker: false, logger: false })
  })
  it('treats authored changelog data as documentation while retaining app checks for its renderer and validator', () => {
    expect(scope(change('src/community/module-changelogs/euclid.json'))).toEqual({ documentation: true, modules: false, elemod: false, windows: false, worker: false, logger: false })
    for (const path of ['src/community/ModuleChangelog.tsx', 'scripts/module-changelogs.mjs']) {
      expect(scope(change(path))).toEqual({ documentation: false, modules: false, elemod: false, windows: false, worker: false, logger: false })
    }
    // The Worker compiles the changelog loader for module release dates.
    expect(scope(change('src/community/module-changelogs.ts')).worker).toBe(true)
  })
  it('recognizes manifest/gallery/tutorial edits as documentation', () => {
    const updated = { ...digi, presentation: { ...digi.presentation, usage: ['Better tutorial'] }, controls: [{ description: 'Clear label' }], media: [{ path: 'media/control.png' }], tests: { documentation: { tutorial: {} } } }
    const actual = scope(change(modulePath, digi, updated))
    expect(actual.documentation).toBe(true)
    expect(actual.worker).toBe(false)
    expect(actual.elemod).toBe(false)
  })
  it('keeps genuine Worker module fields current without compiling metadata labels', () => {
    const updated = { ...digi, version: '1.0.1', presentation: { summary: 'New summary' } }
    const actual = scope(change(modulePath, digi, updated))
    expect(actual.documentation).toBe(false)
    expect(actual.worker).toBe(true)
    expect(actual.elemod).toBe(false)
    expect(actual.modules).toBe(false)
    expect(scope(change(modulePath, null, digi)).worker).toBe(true)
  })
  it.each(['src/demo.c', 'build.json', 'src/demo.s', 'media/native.c'])('compiles actual Digi firmware input %s', path => {
    const actual = scope(change('sdk/digitakt/modules/demo/' + path))
    expect(actual.elemod).toBe(true)
    expect(actual.modules).toBe(false)
    expect(actual.documentation).toBe(false)
  })
  it('deploys the Worker for a Zoom module manifest, which its module list bundles, and compiles nothing', () => {
    const zoom = { ...digi, machine: 'zoom-ms-70cdr' }, path = 'sdk/zoom/modules/demo/modwerk.module.json'
    expect(scope(change(path, zoom, { ...zoom, version: '1.0.1', presentation: { summary: 'New summary' } }))).toMatchObject({ worker: true, elemod: false, modules: false })
    expect(scope(change(path, null, zoom)).worker).toBe(true)
  })
  it.each(moduleFolders('elemod').flatMap(machine => ['src/demo.s', 'build.json', 'include/demo.inc'].map(path => [machine, path])))('compiles %s firmware input %s', (machine, path) => {
    const actual = scope(change(`sdk/${machine}/modules/demo/` + path))
    expect(actual.elemod).toBe(true)
    expect(actual.modules).toBe(false)
    expect(actual.documentation).toBe(false)
  })
  it.each(['source', 'platform', 'claims', 'compatibility'])('retains compilation for Digi %s changes', key => {
    const actual = scope(change(modulePath, digi, { ...digi, [key]: { changed: true } }))
    expect(actual.elemod).toBe(true)
    expect(actual.documentation).toBe(false)
  })
  it.each(['vendor/elekloader/upstream-catalog.json', 'sdk/imports/elekloader-digihealth-2026-10-14.json', 'vendor/elekloader/catalog/digihealth.elemod', 'vendor/elekloader/elekloader.lock.json'])('compiles and checks downloaded native package input %s', path => {
    expect(scope(change(path))).toMatchObject({ elemod: true, documentation: false })
  })
  it('compiles new/removed modules and refuses invalid manifest JSON', () => {
    for (const item of [change(modulePath, null, digi), change(modulePath, digi, null)]) expect(scope(item).elemod).toBe(true)
    expect(() => scope(change(modulePath, '{}', '{'))).toThrow()
  })
  it('preserves OT compiler identity and isolates app/backend edits from firmware compilation', () => {
    const path = 'sdk/octatrack/modules/demo/octamod.module.json'
    expect(scope(change(path, ot, { ...ot, presentation: { summary: 'Words' } })).modules).toBe(false)
    expect(scope(change(path, ot, { ...ot, version: '1.0.1' })).modules).toBe(true)
    for (const path of ['src/App.tsx', 'server/api.ts', 'AGENTS.md', 'scripts/change-scope.mjs']) {
      const actual = scope(change(path))
      expect(actual.modules).toBe(false)
      expect(actual.elemod).toBe(false)
    }
    expect(scope(change('server/api.ts')).worker).toBe(true)
    expect(scope(change('src/community/usage-pages.ts')).worker).toBe(true)
    expect(scope(change('src/community/module-release-contract.ts')).worker).toBe(true)
    expect(scope(change('src/community/module-release-notes.ts')).worker).toBe(true)
    expect(scope(change('src/community/profile-links.ts')).worker).toBe(true)
    expect(scope(change('src/support.ts')).worker).toBe(true)
    expect(scope(change('.github/module-authors.json')).worker).toBe(true)
    expect(scope(change('src/devices/DigiModDetail.tsx')).worker).toBe(false)
  })
  it('redeploys the Worker for every file it compiles', () => {
    const sources = new Set(), queue = [resolve(repository, 'worker.ts')]
    while (queue.length) {
      const file = queue.pop()
      if (sources.has(file)) continue
      sources.add(file)
      if (!/\.tsx?$/.test(file)) continue
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]/g)) {
        const target = resolve(dirname(file), spec)
        const found = [target, target + '.ts', target + '/index.ts'].find(path => existsSync(path) && statSync(path).isFile())
        if (found) queue.push(found)
      }
    }
    const paths = [...sources].map(file => relative(repository, file).replaceAll('\\', '/'))
    expect(paths.length).toBeGreaterThan(100)
    // Generated catalogs are compared field by field, and authored changelog prose deliberately skips the deploy.
    const missed = paths.filter(path => !['src/catalog/module-documents.json', 'src/catalog/machine-modules.json', 'src/community/module-changelogs.json'].includes(path) && !scope(change(path, readFileSync(resolve(repository, path), 'utf8'), readFileSync(resolve(repository, path), 'utf8'))).worker)
    expect(missed).toEqual([])
  })
  it('never treats an empty change set as documentation only', () => {
    expect(scope().documentation).toBe(false)
  })
  it('compares compiler job bodies while ignoring scheduling-only changes', () => {
    const before = 'jobs:\n  elemod-source:\n    needs: old\n    if: old\n    steps:\n      - run: compile old\n  octatrack-source:\n    steps:\n      - run: compile OT\n'
    const scheduling = before.replace('needs: old', 'needs: scope').replace('if: old', 'if: new')
    expect(scope(change('.github/workflows/module-pr.yml', before, scheduling)).elemod).toBe(false)
    expect(scope(change('.github/workflows/module-pr.yml', before, before.replace('compile old', 'compile new'))).elemod).toBe(true)
    expect(scope(change('.github/workflows/module-pr.yml', before, before.replace('compile OT', 'compile changed'))).modules).toBe(true)
    for (const path of ['sdk/build/Dockerfile', 'scripts/build-module-packages.py']) expect(scope(change(path)).modules).toBe(true)
  })
  it('checks OT catalog maps and firmware pins rather than presentation dates', () => {
    const before = { schemaVersion: 1, modules: { demo: digi } }
    const updated = { ...digi, author: { github: 'other' } }
    expect(scope(change('src/catalog/module-documents.json', before, { ...before, modules: { demo: updated } })).worker).toBe(true)
    const catalog = { sourceRevision: 'a', modules: [{ id: 'demo', version: '1.0.0', addedAt: 'old' }] }
    expect(scope(change('sdk/catalog.json', catalog, { ...catalog, modules: [{ ...catalog.modules[0], addedAt: 'new' }] })).modules).toBe(false)
    expect(scope(change('sdk/catalog.json', catalog, { ...catalog, modules: [{ ...catalog.modules[0], version: '1.0.1' }] })).modules).toBe(true)
  })
  it('uses actual Git trees, additions, removals and untracked local edits; invalid bases fail closed', () => {
    const root = mkdtempSync(resolve(tmpdir(), 'modwerk-scope.'))
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    try {
      git('init'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
      writeFileSync(resolve(root, 'README.md'), 'Old'); git('add', '.'); git('commit', '-m', 'base')
      const base = git('rev-parse', 'HEAD')
      writeFileSync(resolve(root, 'README.md'), 'Better'); git('add', '.'); git('commit', '-m', 'docs')
      expect(readChangeScope({ root, base, head: 'HEAD' }).documentation).toBe(true)
      const zoom = 'sdk/zoom/modules/demo/modwerk.module.json'
      mkdirSync(dirname(resolve(root, zoom)), { recursive: true })
      writeFileSync(resolve(root, zoom), JSON.stringify({ ...digi, machine: 'zoom-ms-70cdr' }))
      git('add', zoom); git('commit', '-m', 'Zoom release')
      expect(readChangeScope({ root, base, head: 'HEAD' })).toMatchObject({ worker: true, modules: false, elemod: false })
      expect(readChangeScope({ root, base: 'HEAD', head: base }).worker).toBe(true)
      mkdirSync(resolve(root, 'sdk/digitakt/modules/demo/src'), { recursive: true })
      writeFileSync(resolve(root, 'sdk/digitakt/modules/demo/src/demo.c'), 'void demo(void) {}')
      expect(readChangeScope({ root, base }).elemod).toBe(true)
      git('add', '.'); git('commit', '-m', 'code')
      const code = git('rev-parse', 'HEAD'); rmSync(resolve(root, 'sdk/digitakt/modules/demo/src/demo.c'))
      expect(readChangeScope({ root, base: code }).elemod).toBe(true)
      expect(readChangeScope({ root, base: code }).base).toBe(false)
      mkdirSync(resolve(root, 'sdk/machines/octatrack'), { recursive: true }); writeFileSync(resolve(root, 'sdk/machines/octatrack/base-binding.json'), '{}')
      expect(readChangeScope({ root, base: code }).base).toBe(true)
      expect(() => readChangeScope({ root, base: 'missing-ref' })).toThrow()
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

describe('SDK suite reach', () => {
  it.each(['src/components/ModuleCard.tsx', 'src/community/Forum.tsx', 'src/hooks/useSheetFocus.ts', 'src/App.tsx', 'src/styles.css',
    'src/devices/MachinePages.tsx', 'src/devices/library-parity.test.ts', 'src/routing.test.ts', 'server/community/routes.ts', 'worker.ts',
    'changelog/2026-10-26-forum.md', 'docs/APP_DEVELOPMENT.md'])('skips the SDK suite for %s', path => {
    expect(reachesSdkSuite(path)).toBe(false)
  })
  it.each(['sdk/tests/test_base_bound.py', 'src/engine/rom-package.ts', 'src/catalog/modules.ts', 'src/config/usb-audio.ts',
    'src/community/module-changelogs.json', 'src/community/module-release-notes.ts', 'src/routing.ts', 'scripts/module-pairs.py',
    'public/octatrack-modules/euclid/0.1.4-experimental.mwrm', 'docs/media/startup/verification.json', 'package-lock.json',
    'src/devices/machines.generated.json', 'src/devices/machine-contract.ts'])('runs the SDK suite for %s', path => {
    expect(reachesSdkSuite(path)).toBe(true)
  })
  it('runs it for every site path the suite itself names', () => {
    const files = execFileSync('git', ['ls-files', '-z', '--', 'sdk', 'scripts/*.py', 'scripts/octatrack-module-page.mjs', 'scripts/sdk-imports.mjs',
      'scripts/sdk-check.mjs', 'scripts/module-tests.mjs', 'scripts/machine-folders.mjs'], { cwd: repository, encoding: 'utf8' })
      .split('\0').filter(path => /\.(py|sh|mjs|cpp|c|h)$/.test(path))
    const named = files.flatMap(path => [...readFileSync(resolve(repository, path), 'utf8').matchAll(/(?<![\w./-])(?:src|server|changelog)\/[\w./-]+|(?<![\w./-])worker\.ts\b/g)].map(match => match[0]))
    expect(named.length).toBeGreaterThan(0)
    expect([...new Set(named)].filter(path => !reachesSdkSuite(path))).toEqual([])
  })
  it('reports the reach of local edits and runs the suite when nothing changed', () => {
    const root = mkdtempSync(resolve(tmpdir(), 'modwerk-scope.'))
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    try {
      git('init'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
      mkdirSync(resolve(root, 'src/components'), { recursive: true }); mkdirSync(resolve(root, 'sdk/tests'), { recursive: true })
      writeFileSync(resolve(root, 'src/components/Card.tsx'), 'old'); git('add', '.'); git('commit', '-m', 'base')
      const base = git('rev-parse', 'HEAD')
      expect(readChangeScope({ root, base }).sdk).toBe(true)
      writeFileSync(resolve(root, 'src/components/Card.tsx'), 'new')
      expect(readChangeScope({ root, base }).sdk).toBe(false)
      git('add', '.'); git('commit', '-m', 'UI')
      expect(readChangeScope({ root, base, head: 'HEAD' }).sdk).toBe(false)
      writeFileSync(resolve(root, 'sdk/tests/test_new.py'), 'untracked')
      expect(readChangeScope({ root, base }).sdk).toBe(true)
      git('add', '.'); git('commit', '-m', 'SDK')
      expect(readChangeScope({ root, base, head: 'HEAD' }).sdk).toBe(true)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

describe('module version rule', () => {
  const flagged = { ...digi, compatibility: { ...digi.compatibility, conflicts: ['other'] } }
  it('needs no new Digitakt version for a conflict flag, yet still runs the full checks', () => {
    expect(isVersionNeutralChange(change(modulePath, { ...digi, compatibility: { ...digi.compatibility, conflicts: [] } }, flagged))).toBe(true)
    expect(scope(change(modulePath, { ...digi, compatibility: { ...digi.compatibility, conflicts: [] } }, flagged)).documentation).toBe(false)
  })
  it('still needs one for any other compatibility or code change', () => {
    expect(isVersionNeutralChange(change(modulePath, flagged, { ...flagged, compatibility: { ...flagged.compatibility, releases: ['1.53', '1.54'] } }))).toBe(false)
    expect(isVersionNeutralChange(change(modulePath, flagged, { ...flagged, platform: { build: 'other.json' } }))).toBe(false)
  })
  it('needs no new version when the manifest only adopts the platform kind spelling "modwerk"', () => {
    const named = kind => ({ ...digi, platform: { kind, build: 'build.json' } })
    expect(isVersionNeutralChange(change(modulePath, named('elemod'), named('modwerk')))).toBe(true)
    expect(isVersionNeutralChange(change(modulePath, named('modwerk'), named('elemod')))).toBe(true)
    expect(isVersionNeutralChange(change(modulePath, named('elemod'), named('other')))).toBe(false)
    expect(isVersionNeutralChange(change('sdk/digitakt/modules/demo/src/demo.c'))).toBe(false)
  })
  it('needs no new version for a new display name or author credit', () => {
    const credited = { ...digi, license: { spdx: 'MIT', file: 'LICENSE', declaration: 'Original code by author.' } }
    const renamed = { ...credited, name: 'Demo Two', author: { github: 'author', name: 'Author Name', credits: ['Author Name: the module.'] },
      license: { ...credited.license, declaration: 'Original code by Author Name (@author).' } }
    expect(isVersionNeutralChange(change(modulePath, credited, renamed))).toBe(true)
  })
  it('still needs one for a new author login, maintainer or licence', () => {
    const credited = { ...digi, license: { spdx: 'MIT', file: 'LICENSE', declaration: 'Original code by author.' } }
    expect(isVersionNeutralChange(change(modulePath, credited, { ...credited, author: { github: 'other' } }))).toBe(false)
    expect(isVersionNeutralChange(change(modulePath, credited, { ...credited, maintainers: ['author', 'other'] }))).toBe(false)
    expect(isVersionNeutralChange(change(modulePath, credited, { ...credited, license: { ...credited.license, spdx: 'GPL-3.0-only' } }))).toBe(false)
  })
})

describe('release export reproduction', () => {
  it('schedules the compiler for the internal imports of its builder and release verifier', () => {
    const files = new Set(), pending = ['scripts/build-elemod-packages.mjs', 'scripts/verify-elemod-release-exports.mjs']
    while (pending.length) {
      const path = pending.pop()
      if (files.has(path)) continue
      files.add(path)
      const source = readFileSync(resolve(repository, path), 'utf8')
      for (const [, spec] of source.matchAll(/^(?:import|export)\s+(?!type\b)[^'";]*?from\s*['"](\.[^'"]+)['"]/gm)) {
        pending.push(relative(repository, resolve(repository, dirname(path), spec)).replaceAll('\\', '/'))
      }
    }
    expect(files.has('scripts/elemod-compiler-flags.mjs')).toBe(true)
    expect([...files].filter(path => !scope(change(path)).elemod)).toEqual([])
  })
  it.each(['sdk/machines/octatrack/base-binding.json', 'sdk/machines/octatrack/module-adapters/base_bound.py',
    'public/octatrack-modules/cc-map/test.mwrm', 'sdk/tests/test_base_bound.py'])(
    'runs the pinned Octatrack rebuild for %s', path => expect(scope(change(path)).modules).toBe(true))
  it('reproduces a changed committed Elemod export', () => {
    expect(scope(change('sdk/imports/packages/demo/demo-1.0.0-os1.54.elemod')).elemod).toBe(true)
  })
  it.each(['scripts/package-elemod-recipe.mjs', 'scripts/verify-elemod-release-exports.mjs'])('recompiles the elemod sources for %s', path =>
    expect(scope(change(path)).elemod).toBe(true))
})

it('runs the own-builder parity tests only for the builder and the tests themselves, and for every one of those tests', () => {
  for (const path of ['sdk/firmware_builder/link.py', 'sdk/firmware_builder/sdk/build.py']) expect(reachesOwnBuilder(path)).toBe(true)
  for (const path of ['sdk/tests/test_machine_base.py', 'sdk/octatrack/modules/euclid/module.json', 'scripts/check.mjs', 'src/App.tsx']) expect(reachesOwnBuilder(path)).toBe(false)
  // sdk-check.mjs leaves out the files named test_own_builder_*: a test of the builder under another name would always run.
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const parity = execFileSync('git', ['grep', '-l', '-E', "(from|import) firmware_builder|'firmware_builder\\.", '--', 'sdk/tests'], { cwd: root, encoding: 'utf8' }).trim().split('\n')
  expect(parity.length).toBeGreaterThan(0)
  for (const path of parity) expect(reachesOwnBuilder(path), path).toBe(true)
  expect(readFileSync(resolve(root, 'scripts/sdk-check.mjs'), 'utf8')).toContain("file.startsWith('test_own_builder_')")
})

describe('the Windows module path check and the Git difference', () => {
  it.each(['scripts/changed-modules.mjs', 'scripts/aggregate-rows.mjs', 'scripts/owed.mjs', 'scripts/check-policy.mjs', 'scripts/check-policy.json', 'scripts/base-snapshot.mjs'])('runs the Windows module path check for %s, which modules:check imports or reads', path => {
    expect(scope(change(path, '{}', '{}'))).toMatchObject({ windows: true })
  })
  it.each(['scripts/changed-modules.test.mjs', 'scripts/owed.md', 'scripts/check-policy.test.mjs'])('does not run it for %s', path => {
    expect(scope(change(path))).toMatchObject({ windows: false })
  })
  it('reads the difference through diffEntries: a base off the branch is said, a deletion or a link is wide', () => {
    const root = mkdtempSync(resolve(tmpdir(), 'modwerk-scope.'))
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    try {
      git('init', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
      writeFileSync(resolve(root, 'README.md'), 'Old'); writeFileSync(resolve(root, 'gone.mjs'), ''); git('add', '.'); git('commit', '-m', 'base')
      const start = git('rev-parse', 'HEAD')
      git('checkout', '-b', 'side'); writeFileSync(resolve(root, 'side.md'), 'Side'); git('add', '.'); git('commit', '-m', 'side')
      const side = git('rev-parse', 'HEAD')
      git('checkout', 'main'); writeFileSync(resolve(root, 'README.md'), 'New'); git('add', '.'); git('commit', '-m', 'docs')
      const heard = [], warn = message => heard.push(message)
      expect(readChangeScope({ root, base: start, head: 'HEAD', includeFiles: true, warn })).toMatchObject({ files: ['README.md'], wide: false })
      expect(heard).toEqual([])
      expect(readChangeScope({ root, base: side, head: 'HEAD', includeFiles: true, warn }).files).toEqual(['README.md', 'side.md'])
      expect(heard).toHaveLength(1)
      expect(heard[0]).toMatch(/^The base [0-9a-f]{9} is not an ancestor of HEAD: .* Merge the base into the branch first\.$/)
      git('rm', '-q', 'gone.mjs'); git('commit', '-m', 'delete')
      expect(readChangeScope({ root, base: start, head: 'HEAD', includeFiles: true, warn })).toMatchObject({ files: ['README.md', 'gone.mjs'], wide: true })
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})
