import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { checkBaseSources, elemodStale, octatrackStale } from './base-sources.mjs'

const sha = text => createHash('sha256').update(text).digest('hex')
let root
afterEach(() => rmSync(root, { recursive: true, force: true }))
/** A tree with a shared loader.c, the Octatrack's record of it, and one elemod machine's base package that compiled it. */
function tree(loader = 'int a;\n') {
  root = mkdtempSync(join(tmpdir(), 'base-sources-'))
  const write = (path, text) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text) }
  write('sdk/runtime/loader/loader.c', loader)
  write('src/engine/assets/octatrack-base-sources.json', JSON.stringify({ folders: ['sdk/runtime/loader'], sources: { 'sdk/runtime/loader/loader.c': sha('int a;\n') } }))
  write('sdk/machines/model-cycles/elekloader/base.json', JSON.stringify({ common: { shared: { base: ['sdk/runtime/loader/loader.c'] } }, dev: { shared: { base: [] } } }))
  write('sdk/machines/model-cycles/base-binding.json', JSON.stringify({ identity: 'dda53ffd' + '0'.repeat(56) }))
  write('sdk/imports/packages/modwerk-base-model-cycles/modwerk-base-model-cycles-dda53ffd.elemod', JSON.stringify({ build: { sources: { 'loader.c': sha('int a;\n') } } }))
  return write
}

it('passes a tree the committed bases were built from', () => {
  tree()
  expect(checkBaseSources(root)).toBe('Base sources: the committed bases match this tree')
})

it('names the Octatrack base release and the elemod rebuild when a shared source changes, a licence line included', () => {
  tree('// SPDX-License-Identifier: GPL-2.0-or-later\nint a;\n')
  expect(octatrackStale(root)).toEqual(['sdk/runtime/loader/loader.c'])
  expect(elemodStale(root)).toEqual([{ machine: 'model-cycles', identity: 'dda53ffd' + '0'.repeat(56), stale: ['sdk/runtime/loader/loader.c'] }])
  expect(() => checkBaseSources(root)).toThrow(/new Octatrack base: raise .*base-version\.json.*owner's work.*model-cycles base dda53ffd/s)
})

it('names a new file in a folder the Octatrack base scans', () => {
  const write = tree()
  write('sdk/runtime/loader/extra.h', '')
  expect(octatrackStale(root)).toEqual(['sdk/runtime/loader/extra.h'])
})

it('says so when the tree has no base record (a partial checkout)', () => {
  root = mkdtempSync(join(tmpdir(), 'base-sources-'))
  expect(checkBaseSources(root)).toBe('Base sources: no base record in this tree')
})
