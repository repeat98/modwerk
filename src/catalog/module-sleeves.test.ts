import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DIGI_MODS } from '../devices/digi-mods'
import { MODULES, type ModuleCategory } from './modules'
import { CATEGORY_INKS, SLEEVE_INK, SLEEVE_PAPER } from './module-sleeves'

const folder = fileURLToPath(new URL('../../public/module-sleeves/', import.meta.url))
// Every module whose card shows a sleeve, by the id its file carries. Zoom effects keep their author's own previews.
const listed: Record<string, ModuleCategory> = Object.fromEntries([
  ...MODULES.map(module => [module.id, module.category]),
  ...DIGI_MODS.map(mod => [mod.device + '-' + mod.id, mod.libraryCategory]),
])

describe('module sleeves', () => {
  it('has one cover in public/module-sleeves for every listed module, and no other', () => {
    expect(readdirSync(folder).map(name => name.replace(/\.svg$/, '')).sort()).toEqual(Object.keys(listed).sort())
  })
  it.each(Object.entries(listed))('prints the %s sleeve by the recipe: paper, ink and its category ink, grain, no text or outside files', (id, category) => {
    const svg = readFileSync(folder + id + '.svg', 'utf8'), ink = CATEGORY_INKS[category]
    // #000 and #fff only cut masks.
    for (const colour of svg.match(/#[0-9a-f]{3,8}\b/gi) ?? []) expect([SLEEVE_PAPER, SLEEVE_INK, ink, '#000', '#fff'], 'prints ' + colour).toContain(colour.toLowerCase())
    expect(svg).toContain(ink)
    expect(svg).toContain('viewBox="-200 -39 700 250"')
    expect(svg).toMatch(/feTurbulence[^>]*baseFrequency="0\.75"/)
    expect(svg).not.toMatch(/<(text|image|script|foreignObject)\b|href=|url\((?!#)/i)
  })
})

describe('category sleeves', () => {
  const categories = fileURLToPath(new URL('../../public/category-sleeves/', import.meta.url))
  it('has one cover and its mono copy in public/category-sleeves for every library category, and no other', () => {
    expect(readdirSync(categories).sort()).toEqual(Object.keys(CATEGORY_INKS).flatMap(category => [category + '-mono.svg', category + '.svg']).sort())
  })
  it.each(Object.keys(CATEGORY_INKS))('prints the %s mono copy as the cover with its accent in grey', category => {
    const ink = readFileSync(categories + category + '.svg', 'utf8'), mono = readFileSync(categories + category + '-mono.svg', 'utf8')
    expect(mono).toBe(ink.replace(/\.s\{fill:#[0-9a-f]{6};/, '.s{fill:' + CATEGORY_INKS.system + ';'))
  })
  it.each(Object.entries(CATEGORY_INKS))('prints the %s category sleeve by the recipe', (category, ink) => {
    const svg = readFileSync(categories + category + '.svg', 'utf8')
    for (const colour of svg.match(/#[0-9a-f]{3,8}\b/gi) ?? []) expect([SLEEVE_PAPER, SLEEVE_INK, ink], 'prints ' + colour).toContain(colour.toLowerCase())
    expect(svg).toContain(ink)
    expect(svg).toMatch(/feTurbulence[^>]*baseFrequency="0\.75"/)
    expect(svg).not.toMatch(/<(text|image|script|foreignObject)\b|href=|url\((?!#)/i)
  })
})
