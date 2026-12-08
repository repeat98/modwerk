import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { deviceHref } from '../devices/registry'
import { OctatrackCategories } from './OctatrackCategories'

describe('Octatrack categories page', () => {
  it('is the machine page, while the sidebar library stays the full list', () => {
    expect(deviceHref('octatrack')).toBe('#octatrack/categories')
    expect(deviceHref('octatrack', 'effects')).toBe('#effects')
  })
  it('lists only categories with modules, biggest first, and links to the full list', () => {
    const html = renderToStaticMarkup(createElement(OctatrackCategories, { modules: [
      { name: 'Echo', category: 'effects' }, { name: 'Verb', category: 'effects' }, { name: 'Steps', category: 'sequencing' },
    ] }))
    expect(html.indexOf('href="#effects"')).toBeLessThan(html.indexOf('href="#sequencing"'))
    expect(html).not.toContain('href="#machines"')
    expect(html).toContain('category-sleeves/effects.svg')
    expect(html).toContain('href="#library"')
  })
})
