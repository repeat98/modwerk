// SPDX-License-Identifier: GPL-3.0-or-later
// What a draft pull request may still owe. A draft is work before its unit test (docs/DEVELOPER_WORKFLOW.md): its missing
// release evidence is reported, not failed, so every later check still runs; marking it ready judges it in full.
//
// This file is the only reader and writer of MODWERK_EVIDENCE_PENDING (set to 1 by a draft's CI run and by
// `npm run pr:ready -- --draft`), so one place decides what is lenient:
//
//   draft()                        whether this run judges a draft
//   markDraft()                    judge this run and the processes it starts as a draft
//   owedOrProblem(kind, message)   { kind, message, owed }: owed on a draft for a kind that may be owed, a problem otherwise
//   printOwed(list)                the owed findings, as the lines a draft's run shows
import { policy } from './check-policy.mjs'

/** The findings a draft may owe: 'draft' always (each one exactly where scripts/modules.mjs is lenient on a draft today),
 * 'draftOwed' only with that switch of scripts/check-policy.json (decision D4). Nothing else becomes owed through a kind:
 * a finding not named here stays a problem on a draft. */
export const OWED_KINDS = Object.freeze({
  // The folder's qualification and the publication captures checked in the same try (requireFolderQualification and
  // requireModuleUiForPublication in modules.mjs's folder loop); not the captures of a module newly in the catalogue,
  // and nothing in machine-modules.mjs.
  qualification: 'draft',
  'module-cost': 'draft', // the instance curve and the cost at rest (frameCostStatus, atRestStatus in modules.mjs)
  'procedure-record': 'draft', // the test procedure's record for the released version (procedureRecordProblem)
  'cpu-price': 'draftOwed', // D4: the module's declared CPU price (cpuPriceProblems)
  // D4: a missing TESTING.md for the version (testingVersionProblem) only. Evidence a manifest claims from a commit not on the
  // base (evidenceOnBaseProblem) stays a problem on a draft.
  'testing-md': 'draftOwed',
  'board-claim': 'draftOwed', // D4: the branch's claim on the agent board
})

export const draft = () => process.env.MODWERK_EVIDENCE_PENDING === '1'
/** For `pr:ready -- --draft`: the checks it starts then judge a draft, as a draft's CI run does. */
export const markDraft = () => { process.env.MODWERK_EVIDENCE_PENDING = '1' }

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
