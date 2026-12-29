// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { deviceQueue } from './agent-device-queue.mjs'

const page = (kind, nodes) => ({ data: { repository: { [kind]: { nodes } } } })
const item = (number, fields) => ({
  number, title: 'USB issue', body: '', updatedAt: '2026-12-01', labels: { nodes: [] }, comments: { nodes: [] }, ...fields,
})
const queue = (machine, issues, prs = [], files = []) => deviceQueue(machine, (endpoint, flag, query) => {
  if (endpoint !== 'graphql') return files
  if (query.includes('pullRequests(')) return [page('pullRequests', prs)]
  return issues.map(issue => page('issues', [issue]))
})

describe('device maintenance queue', () => {
  it('combines pages, drafts, branches and changed files by activity, newest first', () => {
    const issues = [
      item(1, { title: 'Digitakt mk1' }), item(2, { title: 'DTII kit', updatedAt: '2026-12-13' }),
      item(3, { body: '| Device | Digitakt II · OS 1.17 |', updatedAt: '2026-12-17' }),
    ]
    const prs = [
      item(4, { isDraft: true, baseRefName: 'base/digitakt-ii-next', files: { nodes: [] } }),
      item(5, { files: { nodes: [{ path: 'sdk/effects/resonator/src/main.c' }] }, updatedAt: '2026-12-14' }),
      item(6, { files: { nodes: [{ path: 'sdk/machines/digitone-ii/copies/core-dt2/mod.json' }] } }),
    ]
    const { items, scanned } = queue('digitakt-ii', issues, prs)
    expect(scanned).toEqual({ issues: 3, prs: 3 })
    expect(items.map(i => i.number)).toEqual([3, 5, 2, 4])
    expect(items.at(-1)).toMatchObject({ isDraft: true, match: 'branch' })
  })

  it('uses the reported model even when the discussion mentions another device', () => {
    const issues = [
      item(1, { body: '| Device | Octatrack MKI |\nSame as DT2?', title: '[resonator] Noise' }),
      item(2, { title: 'Analog Rytm MKI base' }), item(3, { title: 'AR2 performance' }),
      item(4, { title: 'CPU cycles' }), item(5, { comments: { nodes: [{ body: 'On my Model:Cycles' }] } }),
      item(6, { labels: { nodes: [{ name: 'module:analog-rytm-mkii-dice-lock' }] } }),
    ]
    const numbers = machine => queue(machine, issues).items.map(i => i.number)
    expect(numbers('octatrack')).toEqual([1])
    expect(numbers('digitakt-ii')).toEqual([])
    expect(numbers('analog-rytm-mkii')).toEqual([3, 6])
    expect(numbers('model-cycles')).toEqual([5])
  })

  it('reads the module ids when the Device row names no instrument', () => {
    const body = '| Device | MKII · OS 1.74 |', comments = { nodes: [{ body: 'Same on my Octatrack?' }] }
    const list = id => body + '\n\n### Modules in this configuration\n\n- `' + id + '` 0.1.0\n\nReported for the whole configuration.'
    const issues = [
      item(1, { body, comments, title: '[analog-rytm-mkii-rave-stab] CPU light blinks' }),
      item(2, { body: list('analog-rytm-mkii-sample-rate'), title: '[configuration] Freezes' }),
      item(3, { body, comments, title: '[rave-stab] CPU light blinks' }),
      item(4, { body: '| Device | Not sure · OS 1.40B |', title: '[resonator] Same as on the Rytm' }),
      item(5, { body: list('analog-four-mkii-euclid-notes'), title: '[configuration] Like on the AR MKII' }),
    ]
    expect(queue('analog-rytm-mkii', issues).items.map(i => [i.number, i.match])).toEqual([[1, 'module'], [2, 'module']])
    expect(queue('octatrack', issues).items).toEqual([])
  })

  it('follows long file lists and calls out unresolved coverage', () => {
    const prs = [item(7, { files: { nodes: [] }, changedFiles: 2 }), item(8, { files: { nodes: [] }, changedFiles: 3500, url: 'large' })]
    const result = queue('octatrack', [], prs, [[{ filename: 'README.md' }], [{ filename: 'sdk/octabam/core/main.c' }]])
    expect(result.items.map(i => i.number)).toEqual([7])
    expect(result.incomplete).toEqual(['large'])
  })

  it('never substitutes an empty queue for a failed read or an unknown machine', () => {
    expect(() => deviceQueue('octatrack', () => { throw new Error('offline') })).toThrow('offline')
    expect(() => queue('toString', [])).toThrow('Choose a machine')
  })
})
