import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { MODULES } from './modules'
import { CATEGORY_INKS, MODULE_SLEEVES, SLEEVE_INK, SLEEVE_PAPER } from './module-sleeves'

const folder = fileURLToPath(new URL('../../public/module-sleeves/', import.meta.url))

describe('module sleeves', () => {
  it('lists exactly the covers in public/module-sleeves, each for a catalog module', () => {
    expect(readdirSync(folder).map(name => name.replace(/\.svg$/, '')).sort()).toEqual([...MODULE_SLEEVES].sort())
    for (const id of MODULE_SLEEVES) expect(MODULES.some(module => module.id === id), id).toBe(true)
  })
  it('prints every sleeve by the recipe: paper, ink and its category ink, grain, no text or outside files', () => {
    for (const id of MODULE_SLEEVES) {
      const svg = readFileSync(folder + id + '.svg', 'utf8'), ink = CATEGORY_INKS[MODULES.find(module => module.id === id)!.category]
      // #000 and #fff only cut masks.
      for (const colour of svg.match(/#[0-9a-f]{3,8}\b/gi) ?? []) expect([SLEEVE_PAPER, SLEEVE_INK, ink, '#000', '#fff'], id + ' prints ' + colour).toContain(colour.toLowerCase())
      expect(svg, id).toContain(ink)
      expect(svg, id).toContain('viewBox="-130 -14 560 200"')
      expect(svg, id).toMatch(/feTurbulence[^>]*baseFrequency="0\.75"/)
      expect(svg, id).not.toMatch(/<(text|image|script|foreignObject)\b|href=|url\((?!#)/i)
    }
  })
})
