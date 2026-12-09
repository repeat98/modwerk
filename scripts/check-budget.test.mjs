// SPDX-License-Identifier: GPL-3.0-or-later
// The budget of the checks (scripts/check-budget.mjs). Planned when a check, the table, the policy or a budget changes (the row
// test:check-budget in scripts/checks.mjs) and in every full run. Its own logic is held here as for any script; what it finds in
// the repository is a Budget line, failed only while scripts/check-policy.json sets "budget" to "fail".
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BUDGETS_PATH, budgetsText, growthProblems, observeEnv, probeDue, quadraticCounts, shapeCost, staticFindings, waiverFindings } from './check-budget.mjs'
import { policy } from './check-policy.mjs'
import { CHECKS, check, covered } from './checks.mjs'
import { findPython } from './python.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
/** Budget lines are printed; they fail the test only while the policy says "fail". */
function judge({ problems, notes }) {
  for (const line of notes) console.log(line)
  for (const line of problems) console.warn(line)
  if (policy(root).budget === 'fail') expect(problems).toEqual([])
}

describe('the budget of the checks', () => {
  it('keeps one shape per line, each with a pull request, a place, a part, seconds and a target', () => {
    const text = readFileSync(join(root, BUDGETS_PATH), 'utf8'), table = JSON.parse(text)
    expect(budgetsText(table)).toBe(text)
    expect(Object.keys(table).sort()).toEqual(['module.ci', 'module.local.contract', 'site.ci', 'site.local'])
    for (const [name, shape] of Object.entries(table)) {
      expect(Object.keys(shape), name).toEqual(['pr', 'place', 'part', 'seconds', 'cpu', 'target', 'measured'])
      expect(name.split('.')[1], name + ' place').toBe(shape.place)
      expect(['whole', 'contract'], name).toContain(shape.part)
      for (const key of ['pr', 'seconds', 'target']) expect(shape[key] > 0, name + '.' + key).toBe(true)
      expect(shape.cpu === null || shape.cpu > 0, name + '.cpu').toBe(true)
      // Where a figure comes from, with the kind of computer it was measured on.
      expect(shape.measured.length, name + '.measured').toBeGreaterThan(30)
    }
    expect(budgetsText({ b: { x: 1 }, a: { y: null, z: 'w' } })).toBe('{\n  "a": { "y": null, "z": "w" },\n  "b": { "x": 1 }\n}\n')
  })

  it('adds up a shape from the steps its plan runs where they run', () => {
    const files = ['sdk/octatrack/modules/euclid/engine.asm', 'sdk/octatrack/modules/euclid/octamod.module.json']
    const measured = Object.fromEntries(CHECKS.map(row => [row.id, { ci: 1, local: 1, cpu: 2 }]))
    measured.test = { ci: 100, local: 100, cpu: 100 }
    measured['sdk:check'] = { ci: 50, local: 50, cpu: 50 }
    delete measured['modules:compat']
    const contract = shapeCost({ place: 'local', part: 'contract' }, files, measured)
    expect(contract.steps).toEqual(expect.arrayContaining(['modules:check', 'modules:compat', 'test:module-doctor']))
    for (const id of ['test', 'sdk:check', 'module:doctor', 'ci:octatrack-source']) expect(contract.steps, id).not.toContain(id)
    expect(contract.left).toEqual(expect.arrayContaining(['sdk:check: a suite part of its own', 'test: a suite part of its own']))
    // A step without a figure counts as nothing and is named.
    expect(contract.unmeasured).toEqual(['modules:compat'])
    expect(contract.seconds).toBe(contract.steps.length - 1)
    expect(contract.cpu).toBe(2 * (contract.steps.length - 1))
    // On CI the slowest job decides: the SDK part here, beside a contract job of one second a step.
    const ci = shapeCost({ place: 'ci', part: 'whole' }, files, measured)
    expect(ci.steps).toEqual(expect.arrayContaining(['sdk:check', 'ci:octatrack-source']))
    expect(ci.seconds).toBe(50)
    expect(ci.cpu).toBeNull()
    // A planned test step runs a selection of the suite, so the whole suite's seconds are left out.
    expect(ci.left).toContain('test: a selection of the suite, and scripts/check-measured.json holds the whole suite')
    // A full plan runs the whole suite: on CI its part is the slowest job then.
    expect(shapeCost({ place: 'ci', part: 'whole' }, ['package.json'], measured).seconds).toBe(100)
  })

  it('names each quadratic count with its waiver, and refuses one without', () => {
    const rows = [{ id: 'a', class: 'pr', scaling: { library: 'N^2', changed: 'N' }, units: { pairs: { library: 'N * (N - 1) / 2', changed: 'changed * N' } } },
      { id: 'b', class: 'pr', scaling: { library: 'N', changed: 'N' }, units: { runs: { library: '<= 3 * N * N', changed: '<= 3 * N * N' } } },
      { id: 'c', class: 'release', scaling: { library: 'N^2', changed: 'N^2' } }]
    const found = quadraticCounts(rows)
    expect(found).toEqual([{ step: 'a', unit: null, scope: 'library' }, { step: 'a', unit: 'pairs', scope: 'library' }, { step: 'b', unit: 'runs', scope: 'library' }, { step: 'b', unit: 'runs', scope: 'changed' }])
    const { problems, notes } = waiverFindings(found, [{ step: 'a', unit: 'pairs', scope: 'library', until: 'D1' }, { step: 'b', unit: 'runs', scope: 'changed', until: 'D3' }])
    expect(notes).toEqual(['Waived: a grows with the square of the library under "library", until decision D1 (QUADRATIC_WAIVED in scripts/checks.mjs)',
      'Waived: a (pairs) grows with the square of the library under "library", until decision D1 (QUADRATIC_WAIVED in scripts/checks.mjs)',
      'Waived: b (runs) grows with the square of the library under "changed", until decision D3 (QUADRATIC_WAIVED in scripts/checks.mjs)'])
    expect(problems).toEqual(['Budget: b (runs) grows with the square of the library under "library" and QUADRATIC_WAIVED does not list it. Make it grow no faster than N; only the owner adds a waiver (docs/CHECKS.md).'])
    // sdk:check stays quadratic under "changed" until D3 (its tests pair the whole library): named, not refused.
    expect(waiverFindings().notes).toContain('Waived: sdk:check (pairsInTests) grows with the square of the library under "changed", until decision D3 (QUADRATIC_WAIVED in scripts/checks.mjs)')
  })

  it('refuses a waiver or a host test exception the base did not have', () => {
    const waiver = { step: 'a', unit: 'pairs', scope: 'library', until: 'D1' }, other = { step: 'b', unit: null, scope: 'changed', until: 'D1' }
    const head = { QUADRATIC_WAIVED: [waiver, other], HOST_TEST_CAP: { exceptions: ['x/test_reference.py', 'y/test_reference.py'] } }
    expect(growthProblems({ QUADRATIC_WAIVED: [waiver], HOST_TEST_CAP: { exceptions: ['x/test_reference.py'] } }, head)).toEqual([
      'Budget: QUADRATIC_WAIVED in scripts/checks.mjs gained b under "changed" against the base, and the list only shrinks. Take the entry out and make the count grow no faster than N; only the owner adds a waiver.',
      'Budget: HOST_TEST_CAP.exceptions in scripts/checks.mjs gained y/test_reference.py against the base, and the list only shrinks. Take it out and make the test faster; only the owner adds an exception.'])
    // Shrinking is fine, and a list the base did not have yet is not compared.
    expect(growthProblems({ QUADRATIC_WAIVED: [waiver, other, { ...other, step: 'c' }], HOST_TEST_CAP: { exceptions: head.HOST_TEST_CAP.exceptions } }, head)).toEqual([])
    expect(growthProblems({}, head)).toEqual([])
  })

  it('sees what Node and Python processes start and read, and the pairs compared, without their own counts', () => {
    const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'modwerk-observe-')))
    try {
      // A tree with one module folder, and the observers of this checkout copied into it, as the probe's scratch tree has them.
      mkdirSync(join(scratch, 'tree/sdk/octatrack/modules/a'), { recursive: true })
      mkdirSync(join(scratch, 'tree/scripts'))
      for (const name of ['observe-units.mjs', 'observe_units.py']) writeFileSync(join(scratch, 'tree/scripts', name), readFileSync(join(root, 'scripts', name)))
      writeFileSync(join(scratch, 'tree/sdk/octatrack/modules/a/README.md'), 'a\n')
      const file = join(scratch, 'observed.jsonl'), dir = join(scratch, 'tree')
      writeFileSync(file, '')
      const env = { ...process.env, ...observeEnv({ scratch, dir, file }), MODWERK_WORK_STEP: 'modules:check' }
      const node = spawnSync(process.execPath, ['-e', [
        "const { readFileSync, readdirSync } = require('node:fs'), { execFileSync, spawnSync } = require('node:child_process')",
        "readFileSync('sdk/octatrack/modules/a/README.md'); readdirSync('sdk/octatrack/modules/a'); readFileSync('outside.txt', { flag: 'a+' })",
        "execFileSync('git', ['--version']); spawnSync(process.execPath, ['-e', 'require(\"node:fs\").existsSync(\"sdk/octatrack/modules/a/x\")'])"].join('\n')], { cwd: dir, env, encoding: 'utf8' })
      expect(node.status, node.stderr).toBe(0)
      const python = findPython().command
      const py = spawnSync(python, ['-B', '-c', ['import os, subprocess', "open('sdk/octatrack/modules/a/README.md').read(); os.listdir('sdk/octatrack/modules/a')",
        "subprocess.run(['git', '--version'], capture_output=True)", 'def ledger_findings(selected, platform): return []',
        "ledger_findings(['x', 'y'], {}); ledger_findings(['x', 'y'], {}); ledger_findings(['x', 'y', 'z'], {})"].join('\n')], { cwd: dir, env, encoding: 'utf8' })
      expect(py.status, py.stderr).toBe(0)
      const records = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
      const nodes = records.filter(record => !('pairs' in record)), pythons = records.filter(record => 'pairs' in record)
      // The node process and the one it started, which NODE_OPTIONS loaded the observer into.
      expect(nodes).toHaveLength(2)
      expect(nodes[1]).toMatchObject({ step: 'modules:check', started: [['git', '--version'], [expect.stringMatching(/^node/), '-e']], opened: ['list sdk/octatrack/modules/a', 'read sdk/octatrack/modules/a/README.md'] })
      expect(nodes[0]).toMatchObject({ started: [], opened: ['stat sdk/octatrack/modules/a/x'] })
      expect(pythons).toHaveLength(1)
      expect(pythons[0]).toMatchObject({ step: 'modules:check', started: [['git', '--version']], opened: ['list sdk/octatrack/modules/a', 'read sdk/octatrack/modules/a/README.md'], pairs: 2 })
    } finally { rmSync(scratch, { recursive: true, force: true }) }
  })

  it('holds the table to its budgets', async () => {
    judge(await staticFindings({ root }))
  })

  it('watches what the gates really open and start, when a check, the table, the policy or a budget changed', ({ skip }) => {
    const due = probeDue(root)
    if (!due.due) skip(due.reason)
    // In its own process: the probe judges its scratch change as a draft, which must not reach this one.
    const run = spawnSync(process.execPath, ['scripts/check-budget.mjs', '--probe', '--json'], { cwd: root, encoding: 'utf8', timeout: 540000, maxBuffer: 64 * 1024 * 1024 })
    let found
    try { found = JSON.parse(run.stdout.trim().split('\n').at(-1)) } catch { found = { problems: ['Budget: the probe did not finish (' + (run.error?.message ?? 'exit ' + run.status) + '): ' + (run.stderr || run.stdout).trim().split('\n').slice(-3).join(' ')], notes: [] } }
    found.notes.unshift('The probe ran: ' + due.reason)
    judge(found)
  }, 600000)

  it('is planned for the paths it watches', () => {
    const covers = check('test:check-budget').covers
    expect(check('test:check-budget')).toMatchObject({ class: 'library', gateTest: 'scripts/check-budget.test.mjs' })
    for (const path of ['scripts/checks.mjs', 'scripts/check-policy.json', 'scripts/check-budgets.json', 'scripts/check-measured.json', 'scripts/observe_units.py', 'scripts/work-units.mjs', 'scripts/modules.mjs', 'scripts/module-compat.py'])
      expect(covered(covers, path), path).toBe(true)
    for (const path of ['src/App.tsx', 'sdk/octatrack/modules/euclid/engine.asm', 'docs/CHECKS.md', 'scripts/module-pages.ts']) expect(covered(covers, path), path).toBe(false)
  })

  it('runs the probe only when the change touches what it watches, so a module or site change never meets it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'modwerk-probe-due-'))
    const git = (...args) => spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { encoding: 'utf8' }).stdout.trim()
    try {
      git('init', '-q')
      mkdirSync(join(dir, 'scripts'))
      writeFileSync(join(dir, 'scripts/checks.mjs'), 'a\n'); writeFileSync(join(dir, 'README.md'), 'a\n')
      git('add', '-A'); git('commit', '-q', '-m', 'base')
      const base = git('rev-parse', 'HEAD')
      writeFileSync(join(dir, 'README.md'), 'b\n'); git('commit', '-q', '-a', '-m', 'a change of no check')
      expect(probeDue(dir, base).due).toBe(false)
      writeFileSync(join(dir, 'scripts/checks.mjs'), 'b\n')
      expect(probeDue(dir, base)).toEqual({ due: true, reason: 'scripts/checks.mjs changed' })
      expect(probeDue(dir, null).due).toBe(true)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
