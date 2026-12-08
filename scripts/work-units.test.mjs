// SPDX-License-Identifier: GPL-3.0-or-later
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHECKS, check } from './checks.mjs'
import { pythonCommand } from './python.mjs'
import { count, evaluate, parseFormula, readWorkUnits, verifyWorkUnits } from './work-units.mjs'

const scripts = fileURLToPath(new URL('.', import.meta.url))
const NAMES = ['MODWERK_WORK_UNITS', 'MODWERK_WORK_STEP']
let dir, file, saved

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'work-units-'))
  file = join(dir, 'units.jsonl')
  saved = NAMES.map(name => process.env[name])
  for (const name of NAMES) delete process.env[name]
})
afterEach(() => {
  NAMES.forEach((name, index) => { if (saved[index] === undefined) delete process.env[name]; else process.env[name] = saved[index] })
  rmSync(dir, { recursive: true, force: true })
})

describe('count', () => {
  it('does nothing when the run names no file', () => {
    count('gitSpawns')
    expect(readWorkUnits(file)).toEqual([])
  })

  it('appends one line per call, with the step of the moment', () => {
    process.env.MODWERK_WORK_UNITS = file
    count('gitSpawns')
    process.env.MODWERK_WORK_STEP = 'modules:check'
    count('gitSpawns')
    count('judgedFolders', 180)
    expect(readFileSync(file, 'utf8')).toBe('{"step":null,"unit":"gitSpawns","n":1}\n{"step":"modules:check","unit":"gitSpawns","n":1}\n{"step":"modules:check","unit":"judgedFolders","n":180}\n')
    expect(readWorkUnits(file)).toEqual([
      { step: null, unit: 'gitSpawns', n: 1 },
      { step: 'modules:check', unit: 'gitSpawns', n: 1 },
      { step: 'modules:check', unit: 'judgedFolders', n: 180 },
    ])
  })

  it('writes the same lines from Python', () => {
    const python = pythonCommand()
    const program = 'import sys\nsys.path.insert(0, sys.argv[1])\nfrom work_units import count\ncount("pairs", 2278)\ncount("gateRuns")\n'
    const run = env => spawnSync(python, ['-c', program, scripts], { encoding: 'utf8', env: { ...process.env, ...env } })
    const silent = run({})
    expect(silent.status, silent.stderr).toBe(0)
    expect(readWorkUnits(file)).toEqual([])
    const counted = run({ MODWERK_WORK_UNITS: file, MODWERK_WORK_STEP: 'modules:compat' })
    expect(counted.status, counted.stderr).toBe(0)
    const fromPython = readFileSync(file, 'utf8')
    writeFileSync(file, '')
    process.env.MODWERK_WORK_UNITS = file
    process.env.MODWERK_WORK_STEP = 'modules:compat'
    count('pairs', 2278)
    count('gateRuns')
    expect(fromPython).toBe(readFileSync(file, 'utf8'))
    expect(fromPython).toBe('{"step":"modules:compat","unit":"pairs","n":2278}\n{"step":"modules:compat","unit":"gateRuns","n":1}\n')
    delete process.env.MODWERK_WORK_STEP
    const stepless = run({ MODWERK_WORK_UNITS: file })
    expect(stepless.status, stepless.stderr).toBe(0)
    expect(readWorkUnits(file).at(-1)).toEqual({ step: null, unit: 'gateRuns', n: 1 })
  })
})

describe('formulas', () => {
  it('evaluates numbers, names, the four operations and brackets', () => {
    expect(evaluate('30')).toBe(30)
    expect(evaluate('N * (N - 1) / 2', { N: 68 })).toBe(2278)
    expect(evaluate('changed * (N - 1)', { N: 68, changed: 3 })).toBe(201)
    expect(evaluate('changed + referrers', { changed: 1, referrers: 2 })).toBe(3)
    expect(evaluate('3*N*(N-1)/2', { N: 4 })).toBe(18)
    expect(evaluate('2 + 3 * 4 - 6 / 3')).toBe(12)
    expect(evaluate('-(2 + 1) * 2')).toBe(-6)
    expect(evaluate('1.5 * 2')).toBe(3)
  })

  it('refuses what it cannot read and a name without a value', () => {
    expect(() => evaluate('N * 2', {})).toThrow('N has no value')
    expect(() => evaluate('K', { K: null })).toThrow('K has no value')
    expect(() => evaluate('K', { K: NaN })).toThrow('K has no value')
    for (const broken of ['', '2 +', '(2', '2 3', 'N ** 2', 'process.exit(1)', '2; 3', 'a.b', '"2"']) expect(() => evaluate(broken, { N: 1, a: 1, b: 1 }), broken).toThrow()
  })

  it('reads an upper bound from "<="', () => {
    expect(parseFormula('<= 30')).toEqual({ atMost: true, expression: '30' })
    expect(parseFormula('N * (N - 1) / 2')).toEqual({ atMost: false, expression: 'N * (N - 1) / 2' })
  })

  it('can read every formula of the table', () => {
    const values = { N: 180, changed: 2, referrers: 1, changedSleeves: 1, K: 5 }
    for (const row of CHECKS) for (const [unit, formulas] of Object.entries(row.units ?? {})) for (const scope of ['library', 'changed']) {
      expect(Number.isFinite(evaluate(parseFormula(formulas[scope]).expression, values)), row.id + ' ' + unit + ' ' + scope).toBe(true)
    }
  })
})

describe('verifyWorkUnits', () => {
  const record = (step, unit, n) => ({ step, unit, n })
  const settings = { N: 68, changed: 1, scope: 'library' }
  const ran = (...steps) => ({ ...settings, ran: steps })

  it('passes the counts that keep to the table and sums a unit\'s lines', () => {
    const records = [
      ...Array.from({ length: 27 }, () => record('modules:check', 'gitSpawns', 1)),
      record('modules:check', 'judgedFolders', 60), record('modules:check', 'judgedFolders', 8),
      record('modules:compat', 'pairs', 2278),
      record('module:doctor', 'gateRuns', 2),
    ]
    expect(verifyWorkUnits(records, ran('modules:check', 'modules:compat', 'module:doctor', 'lint'))).toEqual([])
  })

  it('names the step, the unit, the count and the formula that broke', () => {
    const records = [...Array.from({ length: 31 }, () => record('modules:check', 'gitSpawns', 1)), record('modules:check', 'judgedFolders', 68)]
    expect(verifyWorkUnits(records, ran('modules:check'))).toEqual([
      { step: 'modules:check', unit: 'gitSpawns', count: 31, allowed: 30, formula: '<= 30', problem: '31 gitSpawns, at most 30 allowed' },
    ])
  })

  it('holds an exact formula to its value in both directions', () => {
    const judged = n => verifyWorkUnits([record('modules:check', 'gitSpawns', 1), record('modules:check', 'judgedFolders', n)], ran('modules:check'))
    expect(judged(68)).toEqual([])
    expect(judged(67)).toEqual([{ step: 'modules:check', unit: 'judgedFolders', count: 67, allowed: 68, formula: 'N', problem: '67 judgedFolders, exactly 68 allowed' }])
    expect(judged(69)[0].problem).toBe('69 judgedFolders, exactly 68 allowed')
  })

  it('uses the scope\'s formula, the changed count and the step\'s other counts', () => {
    const changed = { N: 68, changed: 2, scope: 'changed', ran: ['modules:check', 'modules:compat'] }
    const records = referrers => [record('modules:check', 'gitSpawns', 4), record('modules:check', 'judgedFolders', 5), ...(referrers === null ? [] : [record('modules:check', 'referrers', referrers)]),
      record('modules:compat', 'pairs', 133)]
    expect(verifyWorkUnits(records(3), changed)).toEqual([])
    expect(verifyWorkUnits(records(1), changed)).toEqual([{ step: 'modules:check', unit: 'judgedFolders', count: 5, allowed: 3, formula: 'changed + referrers', problem: '5 judgedFolders, exactly 3 allowed' }])
    expect(verifyWorkUnits(records(null), changed)).toEqual([{ step: 'modules:check', unit: 'judgedFolders', count: 5, allowed: null, formula: 'changed + referrers', problem: 'cannot work out the allowed count: referrers has no value' }])
  })

  it('counts each pair with a changed module once, a pair of two changed modules too', () => {
    const changed = (count, n) => verifyWorkUnits([record('modules:compat', 'pairs', count)], { N: 68, changed: n, scope: 'changed', ran: ['modules:compat'] })
    // Two changed of 68: 67 pairs each, less the one pair they share. Three (#2806): 3 x 67 - 3 = 198.
    expect(changed(133, 2)).toEqual([])
    expect(changed(198, 3)).toEqual([])
    expect(changed(134, 2)[0]).toMatchObject({ allowed: 133, problem: '134 pairs, exactly 133 allowed' })
    // Every module changed is every pair, as under "library".
    expect(changed(2278, 68)).toEqual([])
  })

  it('fails a step that ran and stopped counting a unit the table declares', () => {
    expect(verifyWorkUnits([], ran('modules:compat'))).toEqual([
      { step: 'modules:compat', unit: 'pairs', count: null, allowed: null, formula: 'N * (N - 1) / 2', problem: 'the step ran and counted no pairs' },
    ])
    expect(verifyWorkUnits([record('modules:check', 'gitSpawns', 3)], ran('modules:check'))).toEqual([
      { step: 'modules:check', unit: 'judgedFolders', count: null, allowed: null, formula: 'N', problem: 'the step ran and counted no judgedFolders' },
    ])
  })

  it('needs the steps that ran, by their ids in the table', () => {
    // Without the list a step that stopped counting altogether would pass, and so would a misspelt one.
    expect(() => verifyWorkUnits([], settings)).toThrow('ran lists the steps that ran')
    expect(() => verifyWorkUnits([], ran('modules-compat', 'lint'))).toThrow('ran names steps scripts/checks.mjs does not know: modules-compat')
    expect(verifyWorkUnits([], ran())).toEqual([])
    expect(verifyWorkUnits([record('lint', 'files', 9999)], ran('lint'))).toEqual([])
  })

  it('fails a count it cannot give to a step that ran, instead of leaving it out of a total', () => {
    expect(verifyWorkUnits([record('modules:compat', 'pairs', 9999)], ran('lint'))).toEqual([
      { step: 'modules:compat', unit: 'pairs', count: 9999, allowed: null, formula: null, problem: 'counted under modules:compat, which is not among the steps that ran: {"step":"modules:compat","unit":"pairs","n":9999}' },
    ])
    const problems = records => verifyWorkUnits(records, ran('modules:compat')).map(item => item.problem.split(':')[0])
    expect(problems([record('modules:compat', 'pairs', 2278), record(null, 'pairs', 9999)])).toEqual(['counted with no step'])
    expect(problems([record('modules:compat', 'pairs', 2278), record('no-such-step', 'pairs', 1)])).toEqual(['counted under no-such-step, which is not among the steps that ran'])
    for (const bad of [{ step: 'modules:compat', unit: 'pairs', n: '2278' }, record('modules:compat', 'pairs', -1), record('modules:compat', 'pairs', 0.5), record('modules:compat', null, 1)]) {
      expect(problems([record('modules:compat', 'pairs', 2278), bad]), JSON.stringify(bad)).toEqual(['not a count of a named unit'])
    }
    expect(problems([record('modules:compat', 'pairs', 2278), {}, null])).toEqual(['counted with no step', 'counted with no step'])
  })

  it('ignores units the table does not declare', () => {
    expect(verifyWorkUnits([record('modules:compat', 'pairs', 2278), record('modules:compat', 'other', 5)], ran('modules:compat'))).toEqual([])
  })

  it('takes the sleeves a build may render from the caller, never from the step', () => {
    // A bundle that rendered every sleeve and reported each as changed is held to the sleeves the diff changed.
    const all = [record('build:bundle', 'sleeveRenders', 134), record('build:bundle', 'changedSleeves', 134)]
    expect(verifyWorkUnits(all, { ...ran('build:bundle'), changedSleeves: 1 })).toEqual([
      { step: 'build:bundle', unit: 'sleeveRenders', count: 134, allowed: 1, formula: '<= changedSleeves', problem: '134 sleeveRenders, at most 1 allowed' },
    ])
    expect(verifyWorkUnits(all, { ...ran('build:bundle'), changedSleeves: 134 })).toEqual([])
    expect(verifyWorkUnits(all, ran('build:bundle'))).toEqual([
      { step: 'build:bundle', unit: 'sleeveRenders', count: 134, allowed: null, formula: '<= changedSleeves', problem: 'cannot work out the allowed count: changedSleeves has no value' },
    ])
    // N and changed are the caller's too.
    expect(verifyWorkUnits([record('modules:compat', 'pairs', 6), record('modules:compat', 'N', 4)], ran('modules:compat'))[0]).toMatchObject({ allowed: 2278 })
  })

  it('cannot pass a bound whose constant has no value yet', () => {
    // K is the number of gate runs the suite may start; it gets its value from the first counted run. Until then a run that
    // counts them is told so instead of passing against no bound.
    expect(check('test').constants).toEqual({ K: null })
    expect(verifyWorkUnits([record('test', 'gateRunsInTests', 3)], ran('test'))).toEqual([
      { step: 'test', unit: 'gateRunsInTests', count: 3, allowed: null, formula: '<= K', problem: 'cannot work out the allowed count: K has no value' },
    ])
    // Nor can the step give K a value by counting under its name.
    for (const step of ['test', 'sdk:check']) {
      expect(verifyWorkUnits([record(step, 'gateRunsInTests', 500), record(step, 'pairsInTests', 0), record(step, 'K', 1000)], ran(step))).toEqual([
        { step, unit: 'gateRunsInTests', count: 500, allowed: null, formula: '<= K', problem: 'cannot work out the allowed count: K has no value' },
      ])
    }
  })

  it('asks for the scope the gates judged', () => {
    expect(() => verifyWorkUnits([], { N: 1, changed: 1, ran: [] })).toThrow('scope is library or changed')
    expect(() => verifyWorkUnits([], { N: 1, changed: 1, scope: 'module', ran: [] })).toThrow('scope is library or changed')
  })
})
