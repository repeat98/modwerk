import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { datedReleases } from './base-releases.mjs'

const committed = readFileSync(new URL('../sdk/machines/octatrack/base-releases.json', import.meta.url), 'utf8')
const text = JSON.stringify({ schema: 1, $comment: 'note', releases: { '0.8.3': '2026-11-26', '0.8.4': '2026-11-27' } }, null, 1) + '\n'

describe('base release days', () => {
  it('dates a version main does not have yet with the build day, keeping the rest of the file', () => {
    const fresh = JSON.parse(datedReleases(text, '0.8.5', false, '2026-11-30'))
    expect(fresh).toEqual({ schema: 1, $comment: 'note', releases: { '0.8.3': '2026-11-26', '0.8.4': '2026-11-27', '0.8.5': '2026-11-30' } })
    expect(Object.keys(fresh.releases).at(-1)).toBe('0.8.5')
  })
  it('moves a draft’s date when --write builds it again, and never one main already has', () => {
    expect(JSON.parse(datedReleases(text, '0.8.4', false, '2026-11-30', true)).releases).toEqual({ '0.8.3': '2026-11-26', '0.8.4': '2026-11-30' })
    expect(datedReleases(text, '0.8.4', false, '2026-11-30')).toBe(text)
    expect(datedReleases(text, '0.8.4', true, '2026-11-30', true)).toBe(text)
    expect(datedReleases(text, '0.7.3', true, '2026-11-30')).toBe(text)
  })
  it('writes the committed file’s layout, so --write adds one line and a rebuild without it still matches', () => {
    expect(datedReleases(committed, '9.9', false, '2099-01-01')).toBe(committed.replace(/"\n }\n}\n$/, '",\n  "9.9": "2099-01-01"\n }\n}\n'))
  })
  it('refuses a day that is not YYYY-MM-DD', () => {
    expect(() => datedReleases(text, '0.8.5', false, '30.11.2026')).toThrow('Not a UTC day')
  })
})
