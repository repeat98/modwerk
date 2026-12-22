// SPDX-License-Identifier: GPL-3.0-or-later
// Every file the module gates read makes the planner run them. A gate test (scripts/checks.mjs, test:gate-closure): it runs
// whenever a path the gates are planned for changes, so a gate that starts reading a new file fails in that pull request.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { classifyChanges } from './change-scope.mjs'
import { reachesGates } from './changed-modules.mjs'
import { GATE_INPUTS } from './checks.mjs'
import { planPrChecks } from './pr-check-plan.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))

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
  // The source as TypeScript prints it without comments, so prose such as "a dynamic import (which ...)" is no import.
  // shortcut: text inside a string or template that reads like an import still counts (a loud red, never a silent pass); walk the syntax tree if that bites.
  const printer = ts.createPrinter({ removeComments: true })
  const code = path => printer.printFile(ts.createSourceFile(path, readFileSync(join(root, path), 'utf8'), ts.ScriptTarget.Latest, true))
  while (queue.length) {
    const path = queue.pop()
    if (seen.has(path)) continue
    seen.add(path)
    if (!/\.(?:[cm]?js|tsx?)$/.test(path)) continue
    for (const match of code(path).matchAll(IMPORT)) {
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

/** The repository paths a script names as a whole string literal ('sdk/...', "src/..."), sorted: what it reads by name. */
function pathConstants(source) {
  return [...new Set([...source.matchAll(/(['"])((?:sdk|src|scripts|public|docs|vendor|server|LICENSES)\/[\w./-]*?)\/?\1/g)].map(match => match[2]))].sort()
}
// The plan for a change to this path alone, read as a new file: a manifest or catalogue then counts as code, never as prose.
const planFor = path => planPrChecks({ ...classifyChanges([{ path, before: null, after: '', regular: true }]), files: [path] })
// A name without a file type is a folder the script reads files of: a file in it must run the gate too.
const inside = path => /\.[\w]+$/.test(path) ? path : path + '/x.json'

describe('the module gates', () => {
  // src/release/author-updates.ts decides whether an owner-approved update is valid for every module: it must never pass for a
  // path the gates ignore.
  it('are planned for every file they import', () => {
    // GATE_INPUTS is kept by hand; the walk keeps it whole. A gate that starts importing a file the planner runs no gate for
    // fails here until the file is listed, and a listed file no gate reaches any more is named too.
    const { files, folders, unfollowed } = importClosure(repo, GATE_ENTRIES)
    expect(unfollowed, 'the walk cannot follow these imports: write them as literal relative paths').toEqual([])
    expect(files.length).toBeGreaterThan(50)
    // A computed name stays inside its folder; GATE_INPUTS lists files, so such a folder must be one the planner runs the gates for.
    expect(folders.filter(folder => !reachesGates(folder + 'x')), 'the module gates read files by a computed name here and the planner runs no gate for them: read them by literal paths and list those in GATE_INPUTS').toEqual([])
    // The planner runs the gates for GATE_INPUTS (scripts/pr-check-plan.mjs), so reachesGates holds for them.
    expect(files.filter(path => !reachesGates(path)), 'the module gates import these and the planner runs no gate for them: add them to GATE_INPUTS in scripts/checks.mjs').toEqual([])
    expect(GATE_INPUTS.filter(path => !files.includes(path)), 'no module gate imports these any more: remove them from GATE_INPUTS in scripts/checks.mjs').toEqual([])
  })

  it('are planned for every file their compatibility, DSP source and CPU price scripts read by name', () => {
    // scripts/module-compat.py runs as modules:compat (plan.native); the other two run inside modules:check (plan.metadata).
    const read = {
      'scripts/module-compat.py': plan => plan.native,
      'scripts/dsp-source-gates.py': plan => plan.metadata,
      'scripts/module-cpu-price.mjs': plan => plan.metadata,
    }
    for (const [script, runs] of Object.entries(read)) {
      const paths = pathConstants(readFileSync(join(repo, script), 'utf8'))
      expect(paths.length, script + ' names the files it reads').toBeGreaterThan(2)
      expect(paths.filter(path => !runs(planFor(inside(path)))), script + ' reads these and the planner does not run it for them: give them the module or tooling area in areaRule() in scripts/pr-check-plan.mjs').toEqual([])
    }
  })

  it('walk static imports, re-exports, literal dynamic imports and import.meta.url paths, and name the rest', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'gate-closure-'))
    try {
      const files = {
        'scripts/gate.mjs': "import { a } from './a.mjs'\nimport './side.mjs'\nexport * from '../src/b'\nconst c = await import('./c.mjs')\nconst d = new URL('../src/d.json', import.meta.url)\nconst root = new URL('..', import.meta.url)\nimport('node:fs')\nawait import(name)\nawait import('./' + name)\nnew URL(other, import.meta.url)\nnew URL('../data/' + id + '.json', import.meta.url)\nnew URL(`./more/${id}`, import.meta.url)\n",
        'scripts/a.mjs': "import x from 'yaml'\n// Parsed here, not by a dynamic import (which a bundler would split), nor from './gone.mjs'.\n/** import (name) */\nexport const a = 1 // or import (b)\nconst glob = 'sdk/**/*.json'\nimport('./after-glob.mjs')\n",
        'scripts/after-glob.mjs': '', 'scripts/side.mjs': '', 'src/b.ts': "export type { E } from './e'\n", 'src/e.tsx': '',
        'scripts/c.mjs': "import './missing.mjs'\n", 'src/d.json': '{}', 'src/unused.ts': '',
      }
      for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(scratch, path)), { recursive: true }); writeFileSync(join(scratch, path), text) }
      expect(importClosure(scratch, ['scripts/gate.mjs'])).toEqual({
        files: ['scripts/a.mjs', 'scripts/after-glob.mjs', 'scripts/c.mjs', 'scripts/gate.mjs', 'scripts/side.mjs', 'src/b.ts', 'src/d.json', 'src/e.tsx'],
        folders: ['data/', 'scripts/more/'],
        unfollowed: ['scripts/c.mjs: ./missing.mjs', "scripts/gate.mjs: import('./' + name)", 'scripts/gate.mjs: import(name)', 'scripts/gate.mjs: new URL(other, import.meta.url)'],
      })
    } finally { rmSync(scratch, { recursive: true, force: true }) }
  })

  it('read the names a script gives as whole literals, not prose or links', () => {
    expect(pathConstants("APP / 'sdk/machines/octatrack/events.json'\nGUIDE = 'docs/module-guides/README.md#cross-compatibility'\nraise Exception('sdk/catalog.json is stale, run x')\nresolve(root, \"src/community/module-changelogs\")\nx = 'sdk/octabam/modules/'"))
      .toEqual(['sdk/machines/octatrack/events.json', 'sdk/octabam/modules', 'src/community/module-changelogs'])
  })
})
