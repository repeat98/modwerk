// SPDX-License-Identifier: GPL-3.0-or-later
// What a draft pull request may still owe. A draft is work before its unit test (docs/DEVELOPER_WORKFLOW.md): its missing
// release evidence is reported, not failed, so every later check still runs; marking it ready judges it in full.
//
// This file is the only reader of MODWERK_EVIDENCE_PENDING (set to 1 by a draft's CI run and by `npm run pr:ready -- --draft`),
// so one place decides what is lenient:
//
//   draft()                        whether this run judges a draft
//   owedOrProblem(kind, message)   { kind, message, owed }: owed on a draft for a kind that may be owed, a problem otherwise
//   printOwed(list)                the owed findings, as the lines a draft's run shows
import { policy } from './check-policy.mjs'

/** The findings a draft may owe: 'draft' always (as before this file), 'draftOwed' only with that switch of scripts/check-policy.json. */
export const OWED_KINDS = Object.freeze({
  qualification: 'draft', // hardware qualification, publication screenshots and access instructions, the build approval
  'module-cost': 'draft', // the instance curve and the cost at rest a release carries
  'procedure-record': 'draft', // the test procedure's record for the released version
  'cpu-price': 'draftOwed', // the module's declared CPU price
  'testing-md': 'draftOwed', // TESTING.md for the version, and evidence that is not on the base yet
  'board-claim': 'draftOwed', // the branch's claim on the agent board
})

export const draft = () => process.env.MODWERK_EVIDENCE_PENDING === '1'

/** Whether a finding of this kind is owed (reported) or a problem (red) in this run. An unknown kind is refused: a typing
 * error must not make a finding lenient. `root` selects the checkout whose policy applies (this one by default). */
export function owedOrProblem(kind, message, { root } = {}) {
  if (!Object.hasOwn(OWED_KINDS, kind)) throw new Error('Unknown kind of owed finding: ' + kind + '. The kinds are ' + Object.keys(OWED_KINDS).join(', ') + ' (scripts/owed.mjs).')
  const owed = draft() && (OWED_KINDS[kind] === 'draft' || policy(root).draftOwed === true)
  return { kind, message, owed }
}

/** Prints the owed findings of a list (problems are the caller's to fail on) and returns how many there were. */
export function printOwed(list, log = console.warn) {
  const owed = list.filter(item => item.owed)
  if (!owed.length) return 0
  log('Owed before ready (' + owed.length + '):')
  for (const item of owed) log((process.env.GITHUB_ACTIONS ? '::warning title=Release evidence still to come::' : 'Release evidence still to come (draft): ') + item.message)
  return owed.length
}
