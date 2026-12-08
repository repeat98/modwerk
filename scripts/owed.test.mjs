// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CONSERVATIVE, policy } from './check-policy.mjs'
import { OWED_KINDS, draft, markDraft, owedOrProblem, printOwed } from './owed.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const NAMES = ['MODWERK_EVIDENCE_PENDING', 'GITHUB_ACTIONS']
let saved, roots

/** A checkout whose policy has this draftOwed switch. */
const rootWith = draftOwed => {
  const root = mkdtempSync(join(tmpdir(), 'owed-'))
  mkdirSync(join(root, 'scripts'))
  writeFileSync(join(root, 'scripts/check-policy.json'), JSON.stringify({ ...CONSERVATIVE, draftOwed }, null, 2) + '\n')
  return root
}
beforeAll(() => { roots = { false: rootWith(false), true: rootWith(true) } })
afterAll(() => { for (const root of Object.values(roots)) rmSync(root, { recursive: true, force: true }) })
beforeEach(() => { saved = NAMES.map(name => process.env[name]); for (const name of NAMES) delete process.env[name] })
afterEach(() => NAMES.forEach((name, index) => { if (saved[index] === undefined) delete process.env[name]; else process.env[name] = saved[index] }))

describe('draft', () => {
  it('is a run with MODWERK_EVIDENCE_PENDING set to 1, and nothing else', () => {
    expect(draft()).toBe(false)
    for (const value of ['0', '', 'true', 'yes', ' 1', '01']) { process.env.MODWERK_EVIDENCE_PENDING = value; expect(draft(), JSON.stringify(value)).toBe(false) }
    process.env.MODWERK_EVIDENCE_PENDING = '1'
    expect(draft()).toBe(true)
  })
})

describe('owedOrProblem', () => {
  const ALWAYS = ['qualification', 'module-cost', 'procedure-record'], SWITCHED = ['cpu-price', 'testing-md', 'board-claim']

  it('knows the kinds that are lenient today and the three behind the switch', () => {
    expect(OWED_KINDS).toEqual({ qualification: 'draft', 'module-cost': 'draft', 'procedure-record': 'draft', 'cpu-price': 'draftOwed', 'testing-md': 'draftOwed', 'board-claim': 'draftOwed' })
    expect(Object.isFrozen(OWED_KINDS)).toBe(true)
  })

  // Every kind, on a draft and on a ready pull request, with the switch off and on.
  const table = []
  for (const kind of [...ALWAYS, ...SWITCHED]) for (const isDraft of [false, true]) for (const draftOwed of [false, true]) {
    table.push({ kind, isDraft, draftOwed, owed: isDraft && (ALWAYS.includes(kind) || draftOwed) })
  }
  it.each(table)('$kind, draft $isDraft, draftOwed $draftOwed: owed $owed', ({ kind, isDraft, draftOwed, owed }) => {
    if (isDraft) process.env.MODWERK_EVIDENCE_PENDING = '1'
    expect(owedOrProblem(kind, 'the message', { root: roots[draftOwed] })).toEqual({ kind, message: 'the message', owed })
  })

  it('is never lenient on a ready pull request, whatever the switch says', () => {
    process.env.MODWERK_EVIDENCE_PENDING = '0'
    for (const kind of Object.keys(OWED_KINDS)) expect(owedOrProblem(kind, 'm', { root: roots.true }).owed, kind).toBe(false)
  })

  it('uses this checkout\'s policy by default, which ships with the switch off', () => {
    expect(policy().draftOwed).toBe(false)
    process.env.MODWERK_EVIDENCE_PENDING = '1'
    for (const kind of ALWAYS) expect(owedOrProblem(kind, 'm').owed, kind).toBe(true)
    for (const kind of SWITCHED) expect(owedOrProblem(kind, 'm').owed, kind).toBe(false)
  })

  it('refuses a kind it does not know, on a draft too', () => {
    process.env.MODWERK_EVIDENCE_PENDING = '1'
    expect(() => owedOrProblem('qualifcation', 'm')).toThrow('Unknown kind of owed finding: qualifcation')
    expect(() => owedOrProblem('toString', 'm')).toThrow('Unknown kind')
    expect(() => owedOrProblem(undefined, 'm')).toThrow('Unknown kind')
  })

  it('fails closed on a policy it cannot read', () => {
    const root = mkdtempSync(join(tmpdir(), 'owed-none-'))
    try {
      process.env.MODWERK_EVIDENCE_PENDING = '1'
      expect(() => owedOrProblem('cpu-price', 'm', { root })).toThrow()
      // The kinds that are lenient without the switch do not ask the policy.
      expect(owedOrProblem('qualification', 'm', { root }).owed).toBe(true)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })
})

describe('printOwed', () => {
  const list = [
    { kind: 'qualification', message: 'alpha 0.2.0 has no hardware run', owed: true },
    { kind: 'cpu-price', message: 'alpha declares no CPU price', owed: false },
    { kind: 'module-cost', message: 'alpha has no instance curve', owed: true },
  ]

  it('prints the owed findings as a draft\'s run shows them and returns their number', () => {
    const lines = []
    expect(printOwed(list, line => lines.push(line))).toBe(2)
    expect(lines).toEqual([
      'Owed before ready (2):',
      'Release evidence still to come (draft): alpha 0.2.0 has no hardware run',
      'Release evidence still to come (draft): alpha has no instance curve',
    ])
  })

  it('prints them as warnings on GitHub', () => {
    process.env.GITHUB_ACTIONS = 'true'
    const lines = []
    printOwed(list, line => lines.push(line))
    expect(lines.slice(1)).toEqual([
      '::warning title=Release evidence still to come::alpha 0.2.0 has no hardware run',
      '::warning title=Release evidence still to come::alpha has no instance curve',
    ])
  })

  it('prints nothing when nothing is owed', () => {
    const lines = []
    expect(printOwed(list.filter(item => !item.owed), line => lines.push(line))).toBe(0)
    expect(printOwed([], line => lines.push(line))).toBe(0)
    expect(lines).toEqual([])
  })
})

describe('markDraft', () => {
  it('makes this run and the processes it starts a draft\'s', () => {
    expect(draft()).toBe(false)
    markDraft()
    expect(draft()).toBe(true)
    expect(execFileSync(process.execPath, ['-e', 'process.stdout.write(process.env.MODWERK_EVIDENCE_PENDING)'], { encoding: 'utf8' })).toBe('1')
  })
})

describe('the draft switch', () => {
  // scripts/owed.mjs is to be the only file that reads or sets MODWERK_EVIDENCE_PENDING, so one place decides what a draft may
  // owe. The two below did so before this file; take each out of the list when it moves to owed.mjs (pr-ready.mjs sets it
  // with markDraft()), and add none. Tests, guides and the workflows that set it for a run are not readers.
  const STILL_DIRECT = ['scripts/modules.mjs', 'scripts/pr-ready.mjs']
  it('is read by owed.mjs and by no file that did not read it before, anywhere in the tree', () => {
    const mentions = execFileSync('git', ['grep', '--untracked', '-l', 'MODWERK_EVIDENCE_PENDING', '--', '.', ':!*.test.mjs', ':!*.test.ts', ':!*.node-test.mjs', ':!*.md', ':!docs/', ':!.github/workflows/'],
      { cwd: repo, encoding: 'utf8' }).split('\n').filter(Boolean).sort()
    expect(mentions).toEqual(['scripts/owed.mjs', ...STILL_DIRECT].sort())
  })
})
