// SPDX-License-Identifier: GPL-3.0-or-later
// The switches that change what blocks a merge, and how local sessions share the computer, in scripts/check-policy.json. Each
// ships at its conservative value, the one that keeps today's verdicts and runs (a new gate ships reporting, not failing), and
// is the owner's to flip (docs/CHECKS.md):
//
//   scope        "library": the module gates judge every module on every pull request.
//                "changed": they judge the modules the pull request changed and those that name them.
//   draftOwed    false: on a draft, a missing CPU price, TESTING.md or board claim is red, as on a ready pull request.
//                true: a draft owes them (scripts/owed.mjs) and is red for them once it is ready.
//   hostTestCap  "report": a module host test over its CPU cap is reported.
//                "fail": it fails that module's pull request.
//   sleevePrice  "report": a sleeve that renders above its CPU cap (scripts/checks.mjs, build:bundle) is reported.
//                "fail": it fails the build that renders it.
//   budget       "report": a count of work that breaks scripts/checks.mjs (scripts/work-units.mjs) is printed as a Budget line.
//                "fail": it fails the check (scripts/check.mjs) that counted it.
//   selectionShadow  "off": nothing of decisions D2, D3 and D9 (narrower Vitest, SDK and package-deletion selections) is computed.
//                "report": every check run with a base also computes them, prints which failed test or job they would have
//                skipped and keeps a record (scripts/test-selection.mjs). It changes nothing that blocks either way; the
//                narrowing values come with the pull request that flips a decision.
//   sessions     "slots": a local heavy check takes one of the computer's slots (scripts/machine-slots.mjs), as before.
//                "shared": it leases the memory its steps declare (scripts/checks.mjs) and runs beside other sessions' checks
//                while that fits, sized to what is free. CI and MODWERK_SLOTS keep slot mode either way.
//
// A key or value this file does not know is refused, so a typing error never selects the lenient reading.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const VALUES = { scope: ['library', 'changed'], draftOwed: [false, true], hostTestCap: ['report', 'fail'], sleevePrice: ['report', 'fail'], budget: ['report', 'fail'], selectionShadow: ['off', 'report'], sessions: ['slots', 'shared'] }
/** The value every switch ships with. */
export const CONSERVATIVE = Object.freeze({ scope: 'library', draftOwed: false, hostTestCap: 'report', sleevePrice: 'report', budget: 'report', selectionShadow: 'off', sessions: 'slots' })
export const POLICY_PATH = 'scripts/check-policy.json'

/** The policy a parsed check-policy.json holds; throws for an unknown or missing key and for a value outside the list. */
export function parsePolicy(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(POLICY_PATH + ': expected an object with ' + Object.keys(VALUES).join(', '))
  for (const key of Object.keys(value)) if (!Object.hasOwn(VALUES, key)) throw new Error(POLICY_PATH + ': unknown key ' + JSON.stringify(key) + '. The switches are ' + Object.keys(VALUES).join(', ') + '.')
  for (const [key, allowed] of Object.entries(VALUES)) {
    if (!Object.hasOwn(value, key)) throw new Error(POLICY_PATH + ': missing ' + key + '. Set it to ' + JSON.stringify(CONSERVATIVE[key]) + '.')
    if (!allowed.includes(value[key])) throw new Error(POLICY_PATH + ': ' + key + ' is ' + JSON.stringify(value[key]) + '; it takes ' + allowed.map(item => JSON.stringify(item)).join(' or ') + '.')
  }
  return Object.freeze({ ...value })
}

const read = new Map()
/** The policy of the checkout at `root` (this one by default), read once. */
export function policy(root = fileURLToPath(new URL('..', import.meta.url))) {
  const path = resolve(root, POLICY_PATH)
  if (!read.has(path)) {
    let text
    try { text = readFileSync(path, 'utf8') } catch (error) { throw new Error(POLICY_PATH + ': cannot read it (' + error.code + '). Restore it from main: git checkout origin/main -- ' + POLICY_PATH, { cause: error }) }
    let value
    try { value = JSON.parse(text) } catch (error) { throw new Error(POLICY_PATH + ': not JSON (' + error.message + ')', { cause: error }) }
    read.set(path, parsePolicy(value))
  }
  return read.get(path)
}
