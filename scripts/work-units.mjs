// SPDX-License-Identifier: GPL-3.0-or-later
// Work units: what a check did, counted where it does it, so a step that starts one Git process per module again fails
// in the pull request that adds it. Counts do not vary with the machine, unlike seconds.
//
//   count('gitSpawns')            in a check: one more of that unit (count('pairs', 2278) for many at once)
//   verifyWorkUnits(records, …)   in the entry point, after the run: the counts that break scripts/checks.mjs
//
// The entry point names a file in MODWERK_WORK_UNITS for the run and the step in MODWERK_WORK_STEP for each step it starts;
// count() appends one JSON line { step, unit, n } to that file, and does nothing when the file is not named. A step's
// children inherit both, so what a test starts is counted under the test's step. scripts/work_units.py is the same in Python.
import { appendFileSync, readFileSync } from 'node:fs'
import { CHECKS } from './checks.mjs'

export function count(unit, n = 1) {
  const file = process.env.MODWERK_WORK_UNITS
  if (!file) return
  appendFileSync(file, JSON.stringify({ step: process.env.MODWERK_WORK_STEP ?? null, unit, n }) + '\n')
}

/** The records of a run's file; [] when no step counted anything. */
export function readWorkUnits(file) {
  let text
  try { text = readFileSync(file, 'utf8') } catch (error) { if (error.code === 'ENOENT') return []; throw error }
  return text.split('\n').filter(Boolean).map(line => JSON.parse(line))
}

/** The value of an expression of numbers, names, + - * / and brackets; throws for a name without a value. */
export function evaluate(expression, values = {}) {
  const tokens = expression.match(/\s*(\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|[-+*/()])/gy)?.map(token => token.trim()) ?? []
  if (tokens.join('') !== expression.replace(/\s+/g, '')) throw new Error('cannot read the expression ' + JSON.stringify(expression))
  let at = 0
  const primary = () => {
    const token = tokens[at++]
    if (token === '(') { const value = sum(); if (tokens[at++] !== ')') throw new Error('unbalanced brackets in ' + JSON.stringify(expression)); return value }
    if (token === '-') return -primary()
    if (/^\d/.test(token ?? '')) return Number(token)
    if (/^[A-Za-z_]/.test(token ?? '')) {
      if (typeof values[token] !== 'number' || !Number.isFinite(values[token])) throw new Error(token + ' has no value')
      return values[token]
    }
    throw new Error('cannot read the expression ' + JSON.stringify(expression))
  }
  const product = () => { let value = primary(); while (tokens[at] === '*' || tokens[at] === '/') value = tokens[at++] === '*' ? value * primary() : value / primary(); return value }
  const sum = () => { let value = product(); while (tokens[at] === '+' || tokens[at] === '-') value = tokens[at++] === '+' ? value + product() : value - product(); return value }
  const value = sum()
  if (at !== tokens.length) throw new Error('cannot read the expression ' + JSON.stringify(expression))
  return value
}

/** A formula of the table: an exact count, or an upper bound when it starts with "<=". */
export function parseFormula(formula) {
  const bound = /^\s*<=\s*/.exec(formula)
  return { atMost: !!bound, expression: bound ? formula.slice(bound[0].length) : formula }
}

/**
 * The counts of a run that break the table: [{ step, unit, count, allowed, formula, problem }], [] when all hold.
 * `scope` is 'library' or 'changed' (what the gates judged), N the number of modules, `changed` the number the change changed.
 * `ran` lists the steps that ran; without it, the steps that left a record. A unit the table declares for a step that ran
 * and that left no record is a problem too: a check that stops counting must not pass for it. A formula may use N,
 * changed, the row's constants and the step's other counts.
 */
export function verifyWorkUnits(records, { changed, N, scope, ran = null } = {}) {
  if (scope !== 'library' && scope !== 'changed') throw new Error('scope is library or changed')
  const totals = new Map()
  for (const { step, unit, n } of records) {
    if (typeof step !== 'string' || typeof unit !== 'string' || typeof n !== 'number') continue
    if (!totals.has(step)) totals.set(step, {})
    totals.get(step)[unit] = (totals.get(step)[unit] ?? 0) + n
  }
  const steps = new Set(ran ?? totals.keys()), broken = []
  for (const row of CHECKS) {
    if (!row.units || !steps.has(row.id)) continue
    const counted = totals.get(row.id) ?? {}
    for (const [unit, formulas] of Object.entries(row.units)) {
      const formula = formulas[scope], counts = counted[unit]
      if (counts === undefined) { broken.push({ step: row.id, unit, count: null, allowed: null, formula, problem: 'the step ran and counted no ' + unit }); continue }
      const { atMost, expression } = parseFormula(formula)
      let allowed
      try { allowed = evaluate(expression, { ...counted, ...Object.fromEntries(Object.entries(row.constants ?? {}).filter(([, value]) => value !== null)), N, changed }) }
      catch (error) { broken.push({ step: row.id, unit, count: counts, allowed: null, formula, problem: 'cannot work out the allowed count: ' + error.message }); continue }
      if (atMost ? counts > allowed : counts !== allowed) broken.push({ step: row.id, unit, count: counts, allowed, formula, problem: counts + ' ' + unit + ', ' + (atMost ? 'at most ' : 'exactly ') + allowed + ' allowed' })
    }
  }
  return broken
}
