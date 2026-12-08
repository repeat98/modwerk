// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { changedModules, moduleMachines, reachesGates } from './changed-modules.mjs'
import { GATE_INPUTS } from './checks.mjs'
import { diffEntries } from './diff-entries.mjs'
import { readWorkUnits } from './work-units.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const json = value => JSON.stringify(value, null, 2) + '\n'

// The module gates whose imports GATE_INPUTS (scripts/checks.mjs) answers for.
const GATE_ENTRIES = ['scripts/modules.mjs', 'scripts/machine-modules.mjs']
const IMPORT = /\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3|\bimport\s*\(\s*([^)]*?)\s*\)|\bnew URL\(\s*([^,)]*?)\s*,\s*import\.meta\.url\s*\)/g
/** The files under `root` the entries reach through relative imports; the folders they read a computed file of through
 * new URL('<folder>/' + name, import.meta.url); and the imports the walk cannot follow (a path that is no literal, or names
 * no file and none Git ignores). All sorted. Packages are not followed; a literal folder (new URL('..', import.meta.url)) is no input. */
function importClosure(root, entries) {
  const seen = new Set(), queue = [...entries], unfollowed = [], folders = new Set()
  const kind = path => { try { return statSync(join(root, path)) } catch { return null } }
  const file = path => [path, path + '.ts', path + '.tsx', path + '.mjs', path + '.js', path + '/index.ts'].find(candidate => kind(candidate)?.isFile())
  while (queue.length) {
    const path = queue.pop()
    if (seen.has(path)) continue
    seen.add(path)
    if (!/\.(?:[cm]?js|tsx?)$/.test(path)) continue
    for (const match of readFileSync(join(root, path), 'utf8').matchAll(IMPORT)) {
      const written = match[5] ?? match[6]
      const literal = written === undefined ? match[2] ?? match[4] : /^(['"`])([^'"`$]*)\1$/.exec(written)?.[2]
      if (literal === undefined) {
        // Data read by a computed name: the folder its literal start names. Code imported by one cannot be walked.
        const folder = match[6] !== undefined && /^(?:(['"])([^'"]*\/)\1\s*\+|`([^`$]*\/))/.exec(written)
        if (folder) folders.add(posix.normalize(posix.join(posix.dirname(path), folder[2] ?? folder[3])))
        else unfollowed.push(path + ': ' + (match[5] !== undefined ? 'import(' + written + ')' : 'new URL(' + written + ', import.meta.url)'))
        continue
      }
      if (!literal.startsWith('.')) continue
      const target = posix.normalize(posix.join(posix.dirname(path), literal)).replace(/\/$/, '')
      if (kind(target)?.isDirectory()) continue
      const found = file(target)
      if (found) queue.push(found)
      // A file Git ignores is generated (npm ci's prepare writes src/community/module-changelogs.json) and never in a diff.
      else if (spawnSync('git', ['check-ignore', '--quiet', target], { cwd: root }).status !== 0) unfollowed.push(path + ': ' + literal)
    }
  }
  return { files: [...seen].sort(), folders: [...folders].sort(), unfollowed: unfollowed.sort() }
}

// A library small enough to read: two Octatrack modules, an id two machines share, the pair of names
// "digitakt-ii-foo" can mean, a Zoom effect, two drafts and a submission, with the aggregates that list them.
const MACHINES = [
  { id: 'octatrack', sdk: { platform: 'octabam', modules: 'sdk/octatrack/modules' } },
  { id: 'digitakt', sdk: { platform: 'elemod', modules: 'sdk/digitakt/modules' } },
  { id: 'digitakt-ii', sdk: { platform: 'elemod', modules: 'sdk/digitakt-ii/modules' } },
  { id: 'zoom-ms-70cdr', sdk: { platform: 'zdl', modules: 'sdk/zoom/modules' } },
  { id: 'syntakt' },
]
const catalog = versions => json({ schemaVersion: 1, sourceRevision: 'r1', modules: Object.entries(versions).map(([id, version]) => ({ id, version })) })
const build = (versions, { commit = 'c1', compiler = 'k1' } = {}) => json({
  schemaVersion: 1, kind: 'module-build', sourceCommit: commit, nativeRevision: 'n1', sourceTreeSha256: 't-' + commit, compilerSha256: compiler,
  moduleVersions: versions, files: { 'dsp-packages.json': { bytes: 1, sha256: 'f-' + commit } }, approval: null, qualification: null,
})
const recipes = ports => json({ schema: 1, ports })
const FILES = {
  'src/devices/machines.generated.json': json(MACHINES),
  'sdk/octatrack/modules/alpha/octamod.module.json': json({ id: 'alpha' }),
  'sdk/octatrack/modules/alpha/src/alpha.c': 'int alpha;\n',
  'sdk/octatrack/modules/alpha/evidence/run-1.json': json({ run: 1 }),
  'sdk/octatrack/modules/beta/octamod.module.json': json({ id: 'beta' }),
  'sdk/octatrack/modules/beta/src/beta.c': 'int beta;\n',
  'sdk/octatrack/modules/gamma/octamod.module.json': json({ id: 'gamma' }),
  'sdk/octatrack/modules/gamma/src/gamma.c': 'int gamma;\n',
  'sdk/octatrack/modules/shared-id/octamod.module.json': json({ id: 'shared-id' }),
  'sdk/octatrack/modules/_submissions/sub/octamod.module.json': json({ id: 'sub' }),
  'sdk/octatrack/modules/_submissions/sub/src/sub.c': 'int sub;\n',
  'sdk/octatrack/modules/_shared/helper.h': '/* shared */\n',
  'sdk/digitakt/modules/shared-id/modwerk.module.json': json({ id: 'shared-id', machine: 'digitakt' }),
  'sdk/digitakt/modules/ii-foo/modwerk.module.json': json({ id: 'ii-foo', machine: 'digitakt' }),
  'sdk/digitakt-ii/modules/foo/modwerk.module.json': json({ id: 'foo', machine: 'digitakt-ii' }),
  'sdk/digitakt-ii/modules/solo/modwerk.module.json': json({ id: 'solo', machine: 'digitakt-ii' }),
  'sdk/zoom/modules/fuzz/modwerk.module.json': json({ id: 'fuzz', machine: 'zoom-ms-70cdr' }),
  'sdk/drafts/sketch/octamod.module.json': json({ id: 'sketch' }),
  'sdk/drafts/sketch/src/sketch.c': 'int sketch;\n',
  'sdk/drafts/dt-sketch/modwerk.module.json': json({ id: 'dt-sketch', machine: 'digitakt' }),
  'sdk/drafts/dt-sketch/main.c': 'int sketch;\n',
  'sdk/drafts/loose/notes.txt': 'no manifest here\n',
  'sdk/catalog.json': catalog({ alpha: '0.1.0', beta: '0.1.0' }),
  'src/engine/assets/module-build.json': build({ alpha: '0.1.0', beta: '0.1.0' }),
  'sdk/machines/octatrack/module-adapters/standalone-recipes.json': recipes({ alpha: { image: 'a1' }, beta: { image: 'b1' } }),
  'sdk/machines/octatrack/module-adapters/adapter.py': '# adapter\n',
  'sdk/machines/octatrack/unused-hooks.json': json({ hooks: [] }),
  'sdk/approvals/alpha-build-approval.json': json({ approved: 1 }),
  'sdk/approvals/sketch-build-approval.json': json({ approved: 1 }),
  'sdk/imports/alpha-0.1.0.json': json({ module: 'alpha' }),
  'sdk/imports/pack-1.json': json({ modules: ['beta', { module: 'digitakt-ii/foo' }] }),
  'sdk/imports/rooted.json': json({ root: 'sdk/octabam/modules/gamma' }),
  'sdk/imports/catalog-1.json': json({ mods: ['alpha'] }),
  'sdk/imports/packages/shared-id/a.bin': 'a\n',
  'sdk/imports/packages/nobody/a.bin': 'a\n',
  'public/octatrack-modules/alpha/alpha.bin': 'a\n',
  'public/octatrack-modules/foo/foo.bin': 'a\n',
  'public/zoom-effects/fuzz/fuzz.zdl': 'a\n',
  'public/module-sleeves/alpha.svg': '<svg/>\n',
  'public/module-sleeves/digitakt-ii-foo.svg': '<svg/>\n',
  'public/module-sleeves/digitakt-ii-solo.svg': '<svg/>\n',
  'public/module-sleeves/mystery.svg': '<svg/>\n',
  'src/community/module-changelogs/beta.json': json({ entries: [] }),
  'src/pages/Home.tsx': 'export const home = 1\n',
  'docs/NOTES.md': '# Notes\n',
  'sdk/notes.txt': 'notes\n',
  'sdk/keep.txt': 'kept\n',
  'package.json': json({ name: 'fixture' }),
}

// Windows makes symbolic links only for some accounts; the cases that need one are skipped where it cannot.
const canLink = (() => {
  const probe = mkdtempSync(join(tmpdir(), 'changed-modules-link-'))
  try { symlinkSync('target', join(probe, 'link')); return true } catch { return false } finally { rmSync(probe, { recursive: true, force: true }) }
})()

let dir, first
const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const write = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
const remove = path => rmSync(join(dir, path), { recursive: true })
/** Back to the first commit with nothing else in the working tree. */
const reset = () => { git('checkout', '--quiet', '--force', '--detach', first); git('reset', '--quiet', '--hard', first); git('clean', '--quiet', '-fdx') }
const commit = message => { git('add', '--all'); git('commit', '--quiet', '--message', message); return git('rev-parse', 'HEAD') }
/** The changed set of the working tree against the first commit, after `change` has edited it. */
const after = (change, options = {}) => {
  reset()
  change()
  const warnings = []
  const result = changedModules({ root: dir, base: first, warn: message => warnings.push(message), ...options })
  return { ...result, ids: result.modules.map(module => module.machine + '/' + module.id), warnings }
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'changed-modules-'))
  git('init', '--quiet', '--initial-branch=main')
  git('config', 'user.email', 'test@example.invalid')
  git('config', 'user.name', 'Test')
  git('config', 'commit.gpgsign', 'false')
  for (const [path, text] of Object.entries(FILES)) write(path, text)
  first = commit('library')
})
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }) })

describe('the machines that take modules', () => {
  it('come from the registry of the checkout', () => {
    expect(moduleMachines(dir)).toEqual([
      { id: 'octatrack', platform: 'octabam', folder: 'sdk/octatrack/modules', manifest: 'octamod.module.json' },
      { id: 'digitakt', platform: 'elemod', folder: 'sdk/digitakt/modules', manifest: 'modwerk.module.json' },
      { id: 'digitakt-ii', platform: 'elemod', folder: 'sdk/digitakt-ii/modules', manifest: 'modwerk.module.json' },
      { id: 'zoom-ms-70cdr', platform: 'zdl', folder: 'sdk/zoom/modules', manifest: 'modwerk.module.json' },
    ])
  })

  it('are read for this repository too, the Octatrack among them', () => {
    const machines = moduleMachines(repo)
    expect(machines.find(machine => machine.id === 'octatrack')).toEqual({ id: 'octatrack', platform: 'octabam', folder: 'sdk/octatrack/modules', manifest: 'octamod.module.json' })
    expect(machines.length).toBeGreaterThan(5)
  })
})

describe('a change inside module folders', () => {
  it('names the module whose file changed', () => {
    const result = after(() => write('sdk/octatrack/modules/alpha/src/alpha.c', 'int alpha = 2;\n'))
    expect(result).toMatchObject({ all: false, reason: null, behind: false })
    expect(result.modules).toEqual([{ machine: 'octatrack', id: 'alpha', folder: 'sdk/octatrack/modules/alpha', draft: false }])
  })

  it('names each module of several machines, sorted by folder', () => {
    const result = after(() => {
      write('sdk/zoom/modules/fuzz/fuzz.c', 'int fuzz;\n')
      write('sdk/digitakt-ii/modules/foo/modwerk.module.json', json({ id: 'foo', machine: 'digitakt-ii', version: '0.2.0' }))
      write('sdk/octatrack/modules/beta/src/beta.c', 'int beta = 2;\n')
    })
    expect(result.all).toBe(false)
    expect(result.ids).toEqual(['digitakt-ii/foo', 'octatrack/beta', 'zoom-ms-70cdr/fuzz'])
  })

  it('counts an untracked file as a change of its module', () => {
    const result = after(() => write('sdk/octatrack/modules/beta/TESTING.md', '# Testing\n'))
    expect(result).toMatchObject({ all: false, ids: ['octatrack/beta'] })
  })

  it('names a new module by its untracked folder', () => {
    const result = after(() => {
      write('sdk/octatrack/modules/delta/octamod.module.json', json({ id: 'delta' }))
      write('sdk/octatrack/modules/delta/src/delta.c', 'int delta;\n')
    })
    expect(result).toMatchObject({ all: false, ids: ['octatrack/delta'] })
  })

  it('names the module whose evidence file was deleted', () => {
    const result = after(() => remove('sdk/octatrack/modules/alpha/evidence/run-1.json'))
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha'] })
  })

  it('marks both modules when a file moves from one to the other', () => {
    const result = after(() => { git('mv', 'sdk/octatrack/modules/alpha/src/alpha.c', 'sdk/octatrack/modules/beta/src/alpha.c') })
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha', 'octatrack/beta'] })
  })

  it('names drafts with the machine their manifest gives, and a submission as a draft', () => {
    const result = after(() => {
      write('sdk/drafts/sketch/src/sketch.c', 'int sketch = 2;\n')
      write('sdk/drafts/dt-sketch/main.c', 'int sketch = 2;\n')
      write('sdk/octatrack/modules/_submissions/sub/src/sub.c', 'int sub = 2;\n')
    })
    expect(result.all).toBe(false)
    expect(result.modules).toEqual([
      { machine: 'digitakt', id: 'dt-sketch', folder: 'sdk/drafts/dt-sketch', draft: true },
      { machine: 'octatrack', id: 'sketch', folder: 'sdk/drafts/sketch', draft: true },
      { machine: 'octatrack', id: 'sub', folder: 'sdk/octatrack/modules/_submissions/sub', draft: true },
    ])
  })

  it.each([
    ['a deleted manifest', () => remove('sdk/octatrack/modules/alpha/octamod.module.json'), 'the module folder or its manifest was removed'],
    ['a removed folder', () => remove('sdk/octatrack/modules/gamma'), 'the module folder or its manifest was removed'],
    ['a removed draft folder', () => remove('sdk/drafts/sketch'), 'the module folder or its manifest was removed'],
    ['a folder without a manifest', () => write('sdk/drafts/loose/notes.txt', 'still none\n'), 'the folder holds no module manifest'],
    ['a new folder without a manifest', () => write('sdk/digitakt/modules/empty/main.c', 'int x;\n'), 'the folder holds no module manifest'],
    ['a folder name that is no id', () => write('sdk/drafts/Bad_Name/octamod.module.json', '{}\n'), 'not a module folder name'],
    ['a shared folder beside the modules', () => write('sdk/octatrack/modules/_shared/helper.h', '/* changed */\n'), 'no module owns this path'],
    ['a module folder of a machine the registry does not know', () => write('sdk/syntakt/modules/thing/modwerk.module.json', '{}\n'), 'no module owns this path'],
  ])('judges the whole library for %s', (_, change, why) => {
    const result = after(change)
    expect(result.all).toBe(true)
    expect(result.reason).toContain(why)
  })
})

describe('a file a module owns by its name', () => {
  it.each([
    ['its build approval', 'sdk/approvals/alpha-build-approval.json', ['octatrack/alpha']],
    ['a draft\'s build approval', 'sdk/approvals/sketch-build-approval.json', ['octatrack/sketch']],
    ['an import record with a module field', 'sdk/imports/alpha-0.1.0.json', ['octatrack/alpha']],
    ['an import record with a modules list', 'sdk/imports/pack-1.json', ['digitakt-ii/foo', 'octatrack/beta']],
    ['an import record whose root is the former Octatrack folder', 'sdk/imports/rooted.json', ['octatrack/gamma']],
    ['its USB package', 'public/octatrack-modules/alpha/alpha.bin', ['octatrack/alpha']],
    ['its Zoom effect', 'public/zoom-effects/fuzz/fuzz.zdl', ['zoom-ms-70cdr/fuzz']],
    ['its sleeve', 'public/module-sleeves/alpha.svg', ['octatrack/alpha']],
    ['a sleeve named <machine>-<id>', 'public/module-sleeves/digitakt-ii-solo.svg', ['digitakt-ii/solo']],
    ['its release notes', 'src/community/module-changelogs/beta.json', ['octatrack/beta']],
  ])('names the module for %s', (_, path, ids) => {
    const result = after(() => write(path, path.endsWith('.json') ? json({ ...JSON.parse(FILES[path]), changed: true }) : 'changed\n'))
    expect(result).toMatchObject({ all: false, reason: null, ids })
  })

  it('still names the module when the owned file is deleted', () => {
    const result = after(() => { remove('sdk/approvals/alpha-build-approval.json'); remove('public/module-sleeves/alpha.svg'); remove('sdk/imports/alpha-0.1.0.json') })
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha'] })
  })

  it('marks every module a name can mean: digitakt-ii-foo is foo on the Digitakt II and ii-foo on the Digitakt', () => {
    const result = after(() => write('public/module-sleeves/digitakt-ii-foo.svg', '<svg id="new"/>\n'))
    expect(result).toMatchObject({ all: false, ids: ['digitakt-ii/foo', 'digitakt/ii-foo'] })
  })

  it('marks an id on every machine that has it, for an imported package folder', () => {
    const result = after(() => write('sdk/imports/packages/shared-id/a.bin', 'b\n'))
    expect(result).toMatchObject({ all: false, ids: ['digitakt/shared-id', 'octatrack/shared-id'] })
  })

  it('reads an import record at both ends, so a record that changes hands marks both modules', () => {
    const result = after(() => write('sdk/imports/alpha-0.1.0.json', json({ module: 'beta' })))
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha', 'octatrack/beta'] })
  })

  it.each([
    ['a sleeve whose name is no module', () => write('public/module-sleeves/mystery.svg', '<svg id="new"/>\n'), 'the file name names no module folder'],
    ['a new sleeve whose name is no module', () => write('public/module-sleeves/digitakt-ii-nothing.svg', '<svg/>\n'), 'the file name names no module folder'],
    ['release notes whose name is no module', () => write('src/community/module-changelogs/zoom-fuzz.json', '{}\n'), 'the file name names no module folder'],
    ['an approval for no module', () => write('sdk/approvals/nobody-build-approval.json', '{}\n'), 'the approval names no module folder'],
    ['an approval for another machine\'s module', () => write('sdk/approvals/foo-build-approval.json', '{}\n'), 'the approval names no module folder'],
    ['a USB package folder that is no Octatrack module', () => write('public/octatrack-modules/foo/foo.bin', 'b\n'), 'the package folder names no module folder'],
    ['an imported package folder for no module', () => write('sdk/imports/packages/nobody/a.bin', 'b\n'), 'the package folder names no module folder'],
    ['a Zoom effect folder that is no Zoom module', () => write('public/zoom-effects/alpha/alpha.zdl', 'b\n'), 'the effect folder names no module folder'],
    ['an import record that names no module', () => write('sdk/imports/catalog-1.json', json({ mods: ['alpha', 'beta'] })), 'the import record names no module'],
    ['an import record that names a module without a folder', () => write('sdk/imports/new.json', json({ module: 'nobody' })), 'the import record names no module'],
    ['an import record that is not JSON', () => write('sdk/imports/alpha-0.1.0.json', 'not json\n'), 'the import record names no module'],
    ['an import record whose root is outside the module folders', () => write('sdk/imports/rooted.json', json({ root: 'sdk/elsewhere/gamma' })), 'the import record names no module'],
  ])('judges the whole library for %s', (_, change, why) => {
    const result = after(change)
    expect(result.all).toBe(true)
    expect(result.reason).toContain(why)
  })
})

describe('a listed aggregate', () => {
  it('names the owners of the rows that changed', () => {
    const result = after(() => write('sdk/catalog.json', catalog({ alpha: '0.1.0', beta: '0.2.0' })))
    expect(result).toMatchObject({ all: false, reason: null, ids: ['octatrack/beta'] })
  })

  it('names an added row\'s module, a draft included', () => {
    const result = after(() => write('sdk/catalog.json', catalog({ alpha: '0.1.0', beta: '0.1.0', sketch: '0.0.1' })))
    expect(result).toMatchObject({ all: false, ids: ['octatrack/sketch'] })
  })

  it('takes the build stamp for what it is: the rows name the modules, the stamp nobody', () => {
    const result = after(() => write('src/engine/assets/module-build.json', build({ alpha: '0.2.0', beta: '0.1.0' }, { commit: 'c2' })))
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha'] })
    expect(after(() => write('src/engine/assets/module-build.json', build({ alpha: '0.1.0', beta: '0.1.0' }, { commit: 'c2' })))).toMatchObject({ all: false, ids: [] })
  })

  it('names the ports of the stand-alone recipes, although the file lies under module-adapters', () => {
    const result = after(() => write('sdk/machines/octatrack/module-adapters/standalone-recipes.json', recipes({ alpha: { image: 'a2' }, beta: { image: 'b1' } })))
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha'] })
  })

  it.each([
    ['a header edit', () => write('sdk/catalog.json', catalog({ alpha: '0.1.0', beta: '0.1.0' }).replace('"r1"', '"r2"')), 'sdk/catalog.json: the header changed'],
    ['a header edit of the build file (the compiler)', () => write('src/engine/assets/module-build.json', build({ alpha: '0.1.0', beta: '0.1.0' }, { compiler: 'k2' })), 'the header changed'],
    ['a key the table does not know', () => write('sdk/catalog.json', catalog({ alpha: '0.1.0', beta: '0.1.0' }).replace('"modules"', '"extra": [],\n  "modules"')), 'unknown key "extra"'],
    ['rows in another order', () => write('sdk/catalog.json', catalog({ beta: '0.1.0', alpha: '0.1.0' })), 'rows changed order'],
    ['a row whose owner is no module', () => write('sdk/catalog.json', catalog({ alpha: '0.1.0', beta: '0.1.0', nobody: '0.1.0' })), 'the row of nobody names no module folder'],
    ['a row owned by another machine\'s module', () => write('sdk/catalog.json', catalog({ alpha: '0.1.0', beta: '0.1.0', foo: '0.1.0' })), 'the row of foo names no module folder'],
    ['an aggregate that stops being JSON', () => write('sdk/catalog.json', '{ "schemaVersion": 1, \n'), 'sdk/catalog.json: '],
    ['a deleted aggregate', () => remove('sdk/catalog.json'), 'a deleted file that no module owns'],
  ])('judges the whole library for %s', (_, change, why) => {
    const result = after(change)
    expect(result.all).toBe(true)
    expect(result.reason).toContain(why)
  })
})

describe('every other path', () => {
  it('is inert when the planner runs no module gate for it', () => {
    const result = after(() => { write('src/pages/Home.tsx', 'export const home = 2\n'); write('changelog/2026-12-08-x.md', 'x\n') })
    expect(result).toMatchObject({ all: false, reason: null, modules: [] })
  })

  it('does not hide the modules of the same change', () => {
    const result = after(() => { write('src/pages/Home.tsx', 'export const home = 2\n'); write('sdk/octatrack/modules/alpha/src/alpha.c', 'int a = 3;\n') })
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha'] })
  })

  it.each([
    ['a path under module-adapters', () => write('sdk/machines/octatrack/module-adapters/adapter.py', '# changed\n'), 'sdk/machines/octatrack/module-adapters/adapter.py: no module owns this path'],
    ['a new path under module-adapters', () => write('sdk/machines/octatrack/module-adapters/new.py', '# new\n'), 'no module owns this path'],
    ['an unknown file under sdk/', () => write('sdk/notes.txt', 'changed\n'), 'sdk/notes.txt: no module owns this path and no listed aggregate holds it'],
    ['a register of the base', () => write('sdk/machines/octatrack/unused-hooks.json', json({ hooks: [1] })), 'no module owns this path'],
    ['a guide', () => write('docs/NOTES.md', '# Changed\n'), 'docs/NOTES.md: no module owns this path'],
    ['a path the planner runs everything for', () => write('package.json', json({ name: 'changed' })), 'package.json: the planner runs every check for this path'],
    ['a deleted file outside the modules', () => remove('sdk/keep.txt'), 'sdk/keep.txt: a deleted file that no module owns'],
    ['a deleted site file', () => remove('src/pages/Home.tsx'), 'a deleted file that no module owns'],
  ])('judges the whole library for %s', (_, change, why) => {
    const result = after(change)
    expect(result.all).toBe(true)
    expect(result.reason).toContain(why)
  })

  // Inside a module folder, where every other file would name the module.
  it.skipIf(!canLink).each([
    ['an untracked symbolic link', () => symlinkSync('alpha.c', join(dir, 'sdk/octatrack/modules/alpha/src/link.c')), 'not a regular file'],
    ['a staged symbolic link', () => { symlinkSync('alpha.c', join(dir, 'sdk/octatrack/modules/alpha/src/link.c')); git('add', '--all') }, 'a symbolic link or a submodule'],
    ['a file that became a symbolic link', () => { remove('sdk/octatrack/modules/alpha/src/alpha.c'); symlinkSync('../octamod.module.json', join(dir, 'sdk/octatrack/modules/alpha/src/alpha.c')); git('add', '--all') }, 'an unmerged path or a change of file type'],
  ])('judges the whole library for %s', (_, change, why) => {
    const result = after(change)
    expect(result.all).toBe(true)
    expect(result.reason).toContain(why)
    expect(result.ids).toEqual([])
  })

  // src/release/author-updates.ts decides whether an owner-approved update is valid for every module, and the planner runs no
  // gate for it alone: it must never pass for a path the gates ignore.
  it('knows every file the module gates import that the planner misses', () => {
    // GATE_INPUTS is kept by hand; the walk keeps it whole. A gate that starts importing a file the planner runs no gate for
    // fails here until the file is listed, and a listed file no gate reaches any more is named too.
    const { files, folders, unfollowed } = importClosure(repo, GATE_ENTRIES)
    expect(unfollowed, 'the walk cannot follow these imports: write them as literal relative paths').toEqual([])
    expect(files.length).toBeGreaterThan(50)
    // A computed name stays inside its folder; GATE_INPUTS lists files, so such a folder must be one the planner runs the gates for.
    expect(folders.filter(folder => !reachesGates(folder + 'x')), 'the module gates read files by a computed name here and the planner runs no gate for them: read them by literal paths and list those in GATE_INPUTS').toEqual([])
    expect(files.filter(path => !reachesGates(path) && !GATE_INPUTS.includes(path)), 'the module gates import these and the planner runs no gate for them: add them to GATE_INPUTS in scripts/checks.mjs').toEqual([])
    expect(GATE_INPUTS.filter(path => !files.includes(path)), 'no module gate imports these any more: remove them from GATE_INPUTS in scripts/checks.mjs').toEqual([])
  })

  it('walks static imports, re-exports, literal dynamic imports and import.meta.url paths, and names the rest', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'gate-closure-'))
    try {
      const files = {
        'scripts/gate.mjs': "import { a } from './a.mjs'\nimport './side.mjs'\nexport * from '../src/b'\nconst c = await import('./c.mjs')\nconst d = new URL('../src/d.json', import.meta.url)\nconst root = new URL('..', import.meta.url)\nimport('node:fs')\nawait import(name)\nawait import('./' + name)\nnew URL(other, import.meta.url)\nnew URL('../data/' + id + '.json', import.meta.url)\nnew URL(`./more/${id}`, import.meta.url)\n",
        'scripts/a.mjs': "import x from 'yaml'\nexport const a = 1\n", 'scripts/side.mjs': '', 'src/b.ts': "export type { E } from './e'\n", 'src/e.tsx': '',
        'scripts/c.mjs': "import './missing.mjs'\n", 'src/d.json': '{}', 'src/unused.ts': '',
      }
      for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(scratch, path)), { recursive: true }); writeFileSync(join(scratch, path), text) }
      expect(importClosure(scratch, ['scripts/gate.mjs'])).toEqual({
        files: ['scripts/a.mjs', 'scripts/c.mjs', 'scripts/gate.mjs', 'scripts/side.mjs', 'src/b.ts', 'src/d.json', 'src/e.tsx'],
        folders: ['data/', 'scripts/more/'],
        unfollowed: ['scripts/c.mjs: ./missing.mjs', "scripts/gate.mjs: import('./' + name)", 'scripts/gate.mjs: import(name)', 'scripts/gate.mjs: new URL(other, import.meta.url)'],
      })
    } finally { rmSync(scratch, { recursive: true, force: true }) }
  })

  it('judges the whole library for a file the module gates import that the planner misses', () => {
    expect(GATE_INPUTS).toContain('src/release/author-updates.ts')
    for (const path of GATE_INPUTS) {
      const result = after(() => { write(path, 'export const changed = 1\n'); write('sdk/octatrack/modules/alpha/src/alpha.c', 'int a = 9;\n') })
      expect(result.all, path).toBe(true)
      expect(result.reason, path).toBe(path + ': the module gates import this file')
    }
  })

  it('keeps what it recognised and counts the other reasons', () => {
    const result = after(() => { write('sdk/octatrack/modules/alpha/src/alpha.c', 'int a = 4;\n'); write('sdk/notes.txt', 'changed\n'); write('docs/NOTES.md', '# Changed\n') })
    expect(result.all).toBe(true)
    expect(result.reason).toMatch(/ \(and 1 more\)$/)
    expect(result.ids).toEqual(['octatrack/alpha'])
  })
})

describe('the base and the head', () => {
  it('judges the whole library without a base', () => {
    expect(changedModules({ root: dir })).toEqual({ all: true, reason: 'no base to compare with', modules: [], behind: null })
    expect(changedModules({ root: dir, base: '' }).all).toBe(true)
  })

  it('judges the whole library when nothing changed, as the planner does', () => {
    const result = after(() => {})
    expect(result).toMatchObject({ all: true, reason: 'no changed files: the planner runs every check', modules: [], behind: false })
  })

  it('refuses a base that is no commit', () => {
    reset()
    expect(() => changedModules({ root: dir, base: 'no-such-commit', warn: () => {} })).toThrow()
  })

  it('compares two commits when a head is given, whatever the working tree holds', () => {
    reset()
    write('sdk/octatrack/modules/beta/src/beta.c', 'int beta = 5;\n')
    const head = commit('beta')
    write('sdk/notes.txt', 'not part of the head\n')
    const result = changedModules({ root: dir, base: first, head, warn: () => {} })
    expect(result).toMatchObject({ all: false, behind: false })
    expect(result.modules.map(module => module.id)).toEqual(['beta'])
    expect(diffEntries({ root: dir, base: first, head }).entries).toEqual([{ path: 'sdk/octatrack/modules/beta/src/beta.c', status: 'M', oldMode: '100644', newMode: '100644', untracked: false }])
  })

  it('warns when the base is not an ancestor: what the base changed since shows up as the branch\'s', () => {
    reset()
    write('sdk/octatrack/modules/beta/src/beta.c', 'int beta = 6;\n')
    const base = commit('the base moves on')
    const result = after(() => write('sdk/octatrack/modules/alpha/src/alpha.c', 'int alpha = 6;\n'), { base })
    expect(result.behind).toBe(true)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('is not an ancestor of HEAD')
    expect(result).toMatchObject({ all: false, ids: ['octatrack/alpha', 'octatrack/beta'] })
  })

  it('lists untracked files last, marked, and leaves ignored files out', () => {
    reset()
    write('.gitignore', 'ignored.txt\n')
    write('ignored.txt', 'x\n')
    write('sdk/octatrack/modules/alpha/src/alpha.c', 'int alpha = 7;\n')
    const { entries, behind } = diffEntries({ root: dir, base: first })
    expect(behind).toBe(false)
    expect(entries).toEqual([
      { path: 'sdk/octatrack/modules/alpha/src/alpha.c', status: 'M', oldMode: '100644', newMode: '100644', untracked: false },
      { path: '.gitignore', status: 'A', oldMode: '000000', newMode: null, untracked: true },
    ])
  })
})

describe('what Git tells and what it costs', () => {
  it('cannot tell the order in a shallow clone whose history stops before the base, and says so instead of "behind"', () => {
    reset()
    write('sdk/octatrack/modules/beta/src/beta.c', 'int beta = 8;\n')
    git('branch', '--force', 'shallow-head', commit('past the shallow boundary'))
    const clone = mkdtempSync(join(tmpdir(), 'changed-modules-shallow-'))
    try {
      // main still stands at the first commit, so the clone holds it, one commit deep, beside the head.
      execFileSync('git', ['clone', '--quiet', '--depth', '1', '--no-single-branch', '--branch', 'shallow-head', pathToFileURL(dir).href, clone], { stdio: 'ignore' })
      expect(execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: clone, encoding: 'utf8' }).trim()).toBe('true')
      const warnings = []
      const result = diffEntries({ root: clone, base: first, warn: message => warnings.push(message) })
      expect(result.behind).toBeNull()
      expect(warnings).toEqual([expect.stringContaining('(a shallow clone?)')])
      expect(result.entries.map(entry => entry.path)).toEqual(['sdk/octatrack/modules/beta/src/beta.c'])
    } finally {
      rmSync(clone, { recursive: true, force: true })
      reset()
      git('branch', '--delete', '--force', 'shallow-head')
    }
  })

  it('counts every Git process as gitSpawns, under the step that asked', () => {
    const units = mkdtempSync(join(tmpdir(), 'changed-modules-units-')), file = join(units, 'units.jsonl')
    const saved = [process.env.MODWERK_WORK_UNITS, process.env.MODWERK_WORK_STEP]
    const spawns = () => readWorkUnits(file).filter(record => record.step === 'modules:check' && record.unit === 'gitSpawns').reduce((sum, record) => sum + record.n, 0)
    try {
      process.env.MODWERK_WORK_UNITS = file
      process.env.MODWERK_WORK_STEP = 'modules:check'
      reset()
      write('sdk/catalog.json', catalog({ alpha: '0.1.0', beta: '0.2.0' }))
      // rev-parse, diff, ls-files and merge-base.
      diffEntries({ root: dir, base: first })
      expect(spawns()).toBe(4)
      // The same four, and the reads of the base's catalogue.
      expect(changedModules({ root: dir, base: first, warn: () => {} }).modules.map(module => module.id)).toEqual(['beta'])
      expect(spawns()).toBeGreaterThan(8)
    } finally {
      ['MODWERK_WORK_UNITS', 'MODWERK_WORK_STEP'].forEach((name, index) => { if (saved[index] === undefined) delete process.env[name]; else process.env[name] = saved[index] })
      rmSync(units, { recursive: true, force: true })
    }
  })
})

describe('the command', () => {
  const script = join(repo, 'scripts/changed-modules.mjs')
  it('asks for a base', () => {
    const run = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8' })
    expect(run.status).toBe(2)
    expect(run.stderr).toContain('--base')
  })

  it('prints one JSON document for this checkout', () => {
    const run = spawnSync(process.execPath, [script, '--base', 'HEAD', '--head', 'HEAD', '--json'], { cwd: repo, encoding: 'utf8' })
    expect(run.status).toBe(0)
    expect(JSON.parse(run.stdout)).toEqual({ all: true, reason: 'no changed files: the planner runs every check', modules: [], behind: false })
  })

  it('fails on a base that is no commit', () => {
    const run = spawnSync(process.execPath, [script, '--base', 'no-such-commit'], { cwd: repo, encoding: 'utf8' })
    expect(run.status).toBe(1)
  })
})

// Real releases, replayed from the merge commit against its first parent. They need the history: a shallow clone skips them.
const has = commitId => spawnSync('git', ['cat-file', '-e', commitId + '^{commit}'], { cwd: repo, stdio: 'ignore' }).status === 0
const shallow = spawnSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: repo, encoding: 'utf8' }).stdout.trim() !== 'false'
const RELEASES = [
  // Scat Johnson 0.1.1. Euclid and Tape Echo are the two ports whose stand-alone recipe rows changed with it.
  { pr: 2806, commit: '19a7e9ff7346ac2ff19041ae8d48a704b3b6bfa2', all: false, modules: ['octatrack/euclid', 'octatrack/scat-johnson', 'octatrack/tapeecho'] },
  { pr: 2792, commit: '3994f8fb3ba1ad3bccf629d2f64c864ba7352594', all: false, modules: ['octatrack/songbook'] },
  { pr: 2775, commit: '2ba4261dac04f5c7c7fb96aa0a91f263f07543b5', all: false, modules: ['octatrack/euclid', 'octatrack/scat-johnson', 'octatrack/tapeecho'] },
  { pr: 2653, commit: 'f1f8f371886cc322c9043e20815f90345e8830b5', all: false, modules: ['octatrack/euclid', 'octatrack/fuzzbox', 'octatrack/tapeecho'] },
  // This release also rewrote the base's register of unused hooks, which no module owns: the whole library, by design.
  { pr: 2799, commit: '0b89871002fcbb0ba35335ba05c4f48eada59cea', all: true, reason: 'sdk/machines/octatrack/unused-hooks.json: no module owns this path and no listed aggregate holds it' },
]
describe('real module releases', () => {
  for (const release of RELEASES) {
    it.skipIf(shallow || !has(release.commit) || !has(release.commit + '^1'))('#' + release.pr + ' gives ' + (release.all ? 'the whole library' : release.modules.join(', ')), () => {
      const result = changedModules({ root: repo, base: release.commit + '^1', head: release.commit, warn: () => {} })
      console.log('#' + release.pr + ': all=' + result.all + (result.all ? ' (' + result.reason + ')' : ' ' + result.modules.map(module => module.machine + '/' + module.id).join(' ')))
      expect(result.all).toBe(release.all)
      expect(result.behind).toBe(false)
      if (release.all) expect(result.reason).toBe(release.reason)
      else {
        expect(result.reason).toBeNull()
        expect(result.modules.map(module => module.machine + '/' + module.id)).toEqual(release.modules)
        expect(result.modules.every(module => !module.draft)).toBe(true)
      }
    })
  }
})
