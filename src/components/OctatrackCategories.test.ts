import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { deviceHref } from '../devices/registry'
import { OctatrackCategories } from './OctatrackCategories'

describe('Octatrack categories page', () => {
  it('is the machine page, while the sidebar library stays the full list', () => {
    expect(deviceHref('octatrack')).toBe('#octatrack/categories')
    expect(deviceHref('octatrack', 'effects')).toBe('#octatrack/effects')
  })
  it('lists only categories with modules, biggest first, and links to the full list', () => {
    const html = renderToStaticMarkup(createElement(OctatrackCategories, { modules: [
      { id: 'echo', name: 'Echo', category: 'effects' }, { id: 'verb', name: 'Verb', category: 'effects' }, { id: 'steps', name: 'Steps', category: 'sequencing' },
    ], selected: ['verb', 'other'] }))
    expect(html.indexOf('href="#octatrack/effects"')).toBeLessThan(html.indexOf('href="#octatrack/sequencing"'))
    expect(html).not.toContain('href="#octatrack/machines"')
    expect(html).toContain('category-sleeves/effects.svg')
    expect(html).toContain('href="#library"')
    // The title names the machine and both models, as the library's machine name does.
    expect(html).toContain('<h1>Octatrack MKI / MKII</h1>')
    // The set's picks show on their category and on no other.
    expect(html.match(/1 selected/g)).toHaveLength(1)
    expect(html.indexOf('1 selected')).toBeLessThan(html.indexOf('href="#octatrack/sequencing"'))
  })
  it('marks Machines, and no other category, as Experimental', () => {
    const html = renderToStaticMarkup(createElement(OctatrackCategories, { modules: [
      { id: 'echo', name: 'Echo', category: 'effects' }, { id: 'synth', name: 'Synth', category: 'machines' },
    ] }))
    expect(html.match(/Experimental/g)).toHaveLength(1)
    expect(html.split('href="#octatrack/machines"')[1]).toContain('Experimental')
  })
})
