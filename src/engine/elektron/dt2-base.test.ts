import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DT2_BASE_VERSION, DT2_FX_BASE, dt2BaseHasFx, dt2BaseOutdated } from './dt2-base'

describe('the Digitakt II base the site offers', () => {
  it('is the version the base reports (version.c)', () => {
    const source = readFileSync(new URL('../../../sdk/machines/digitakt-ii/elekloader/base/version.c', import.meta.url), 'utf8')
    const part = (name: string) => Number(new RegExp('#define ' + name + ' (\\d+)').exec(source)![1])
    expect([part('MAJOR'), part('MINOR'), part('PATCH')].join('.')).toBe(DT2_BASE_VERSION)
  })
  it('asks an older base to update', () => {
    expect(dt2BaseOutdated('digitakt-ii@0.1')).toBe(true)
    expect(dt2BaseOutdated('digitakt-ii@' + DT2_BASE_VERSION)).toBe(false)
    expect(dt2BaseOutdated('digitakt-ii@9.0.0')).toBe(false)
    expect(dt2BaseOutdated(undefined)).toBe(false)
  })
  it('has the insert and send effects only from the base that releases them', () => {
    expect(dt2BaseHasFx('0.2.1')).toBe(false) // built into the development variant only
    if (!DT2_FX_BASE) {
      expect(dt2BaseHasFx('99.0.0')).toBe(false)
    } else {
      const [major, minor, patch] = DT2_FX_BASE.split('.').map(Number)
      expect(dt2BaseHasFx(DT2_FX_BASE)).toBe(true)
      expect(dt2BaseHasFx([major, minor + 1, 0].join('.'))).toBe(true)
      if (patch) expect(dt2BaseHasFx([major, minor, patch - 1].join('.'))).toBe(false)
    }
  })
})
