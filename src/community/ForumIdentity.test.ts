import { describe, expect, it } from 'vitest'
import { sleeveAvatar } from './ForumIdentity'

describe('sleeveAvatar', () => {
  const svg = (name: string) => decodeURIComponent(sleeveAvatar(name).slice('url("data:image/svg+xml,'.length, -2))

  it('draws the same member the same way every time, as an SVG image', () => {
    expect(sleeveAvatar('repeat98')).toBe(sleeveAvatar('repeat98'))
    expect(svg('repeat98')).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^]*<\/svg>$/)
  })

  it('prints only in paper, ink and the sleeves’ category inks, and uses all four styles across members', () => {
    const allowed = new Set(['#1e1c1a', '#cfc6b5', '#e0543a', '#e3a428', '#7d8f2c', '#138a7a', '#2f8fcf', '#3a52c4', '#7d58b0', '#dc5a8a', '#ffffff52'])
    const names = Array.from({ length: 200 }, (_, index) => 'member' + index)
    for (const name of names) for (const colour of svg(name).match(/#[0-9a-f]{6,8}\b/g) ?? []) expect(allowed).toContain(colour)
    const styles = new Set(names.map(name => svg(name).match(/<g clip-path="url\(#c\)"><rect width="64" height="64" fill="(#[0-9a-f]{6})"/)?.[1] + (svg(name).includes('url(#d)') ? 'dots' : '') + (svg(name).includes('stroke="#ffffff52"') ? 'ring' : '')))
    expect([...styles].some(style => style.endsWith('dots'))).toBe(true)
    expect([...styles].some(style => style.endsWith('ring'))).toBe(true)
    expect(styles.size).toBeGreaterThan(4)
  })
})
