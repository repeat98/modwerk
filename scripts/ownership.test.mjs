// SPDX-License-Identifier: GPL-3.0-or-later
// Every tracked path has an area in the planner (scripts/pr-check-plan.mjs), chosen by a rule or listed as full, and the areas of
// the paths tracked on 8 December 2026 (scripts/area-snapshot.json, from c19125398) stay what they were.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { areaRule } from './pr-check-plan.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const snapshot = JSON.parse(readFileSync(new URL('./area-snapshot.json', import.meta.url), 'utf8'))
// The only paths whose area this table moved: two device tools that planned every check for no reason (full -> tooling).
const MOVED = { 'scripts/device.mjs': 'tooling', 'scripts/test-procedure.mjs': 'tooling' }

describe('the areas of the planner', () => {
  it('give every tracked path an area', () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 ** 2 }).split('\0').filter(Boolean)
    expect(tracked.length).toBeGreaterThan(10000)
    const missed = tracked.filter(path => areaRule(path) === null)
    expect(missed, 'no area rule claims these paths: give each an area in areaRule() in scripts/pr-check-plan.mjs, or list it in FULL there if every check must run for it').toEqual([])
  })

  it('keep the area every path had on 8 December 2026, but for the two device tools', () => {
    const changed = []
    let count = 0
    for (const [area, paths] of Object.entries(snapshot.areas)) for (const path of paths) {
      count++
      const now = areaRule(path) ?? 'none'
      if (now !== (MOVED[path] ?? area)) changed.push(path + ': ' + area + ' then, ' + now + ' now')
    }
    expect(count).toBe(10347)
    expect(changed, 'a path changed area: a narrower area plans fewer checks for it, which is the owner\'s decision; move it back in scripts/pr-check-plan.mjs').toEqual([])
    for (const [path, area] of Object.entries(MOVED)) {
      expect(snapshot.areas.full, path).toContain(path)
      expect(areaRule(path), path).toBe(area)
    }
  })

  it('is the tree it says it is, where the history holds it', ({ skip }) => {
    const listed = spawnSync('git', ['ls-tree', '-r', '-z', '--name-only', snapshot.commit], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 ** 2 })
    if (listed.status !== 0) skip('a shallow clone does not hold ' + snapshot.commit)
    const paths = Object.values(snapshot.areas).flat().sort()
    expect(paths).toEqual(listed.stdout.split('\0').filter(Boolean).sort())
    for (const list of Object.values(snapshot.areas)) expect([...list].sort((a, b) => a < b ? -1 : a > b ? 1 : 0)).toEqual(list)
  })
})
