// SPDX-License-Identifier: GPL-3.0-or-later
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runtimeEffect, runtimeEffects } from './digitakt-ii-fx-packages.mjs'
import { fxRecordsSource } from './dt2-effects.mjs'

const roots = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function isolated(id, change = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dt2-package-'))
  roots.push(root)
  const source = runtimeEffects().find(item => item.folder === id)
  const folder = join(root, id === 'scat-johnson' ? 'sdk/digitakt-ii' : 'sdk/effects', id)
  cpSync(source.path, folder, { recursive: true })
  const file = join(folder, 'effect.json')
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), ...change }))
  return root
}

describe('one Digitakt II sound engine without the base or other modules', () => {
  it('accepts a package version without changing the controls or runtime ID', () => {
    const version = '0.1.1-experimental'
    const updated = runtimeEffect('mackity', isolated('mackity', { version }))
    expect(updated.doc.version).toBe(version)
    expect(fxRecordsSource([updated])).toBe(fxRecordsSource([runtimeEffect('mackity')]))
  })

  it('keeps the fixed slot for a package-only engine', () => {
    expect(runtimeEffect('scat-johnson', isolated('scat-johnson', { version: '1.0.0' })).doc)
      .toMatchObject({ tag: 'SCAT', version: '1.0.0', trackOnly: true })
  })

  it('refuses an unknown ID or two folders with the same ID', () => {
    const root = isolated('mackity')
    expect(() => runtimeEffect('../mackity', root)).toThrow('Unknown Digitakt II effect')
    expect(() => runtimeEffect('phaser', root)).toThrow('exactly one')
    cpSync(join(root, 'sdk/effects/mackity'), join(root, 'sdk/digitakt-ii/mackity'), { recursive: true })
    expect(() => runtimeEffect('mackity', root)).toThrow('exactly one')
  })

  it.each([{ tag: 'FUZZ' }, { sendOnly: true }, { trackOnly: true }, { sound: null }])(
    'rejects a changed slot contract %j', change => {
      const root = isolated('mackity', change)
      expect(() => runtimeEffect('mackity', root)).toThrow('identity or placement')
    })

  it.each(['../1.0.0', '01.2.3', '1.2.3-other', null, 2])('rejects invalid package version %j', version => {
    const root = isolated('mackity', { version })
    expect(() => runtimeEffect('mackity', root)).toThrow(/version/i)
  })
})
