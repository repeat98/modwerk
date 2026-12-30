// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATEGORY_INKS } from '../catalog/module-sleeves'
import { BrandMark } from './BrandMark'

let root: Root, container: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals() })
const render = (category?: string) => act(() => root.render(createElement(BrandMark, { category, size: 34 })))
const mark = () => container.querySelector('svg')!
const shapes = (svg: Element) => [...svg.querySelectorAll('path, rect')].map(shape => [shape.tagName, ...['d', 'x', 'y', 'width', 'height', 'rx'].map(name => shape.getAttribute(name))].join(' '))

describe('the logo in the sidebar', () => {
  it.each(Object.entries(CATEGORY_INKS))('prints its mod tile in the %s ink', async (category, ink) => {
    await render(category)
    expect(mark().style.getPropertyValue('--mark-tile')).toBe(ink)
  })

  it('keeps the brand red outside a category, and for a route that is none', async () => {
    await render()
    expect(mark().style.getPropertyValue('--mark-tile')).toBe('')
    await render('configuration')
    expect(mark().style.getPropertyValue('--mark-tile')).toBe('')
  })

  it('is decorative, as the image it replaces was', async () => {
    await render('sequencing')
    expect(mark().getAttribute('aria-hidden')).toBe('true')
    expect(mark().getAttribute('width')).toBe('34')
  })

  it('leaves its tiles unstroked, whatever styles.css strokes every svg with', async () => {
    await render('sequencing')
    const filled = [...mark().querySelectorAll('rect')].map(rect => rect.closest('[stroke]')?.getAttribute('stroke'))
    expect(filled).toEqual(Array(9).fill('none'))
    expect(mark().querySelector('path')?.getAttribute('stroke')).toBe('#e9e3d6')
  })

  it('draws the shapes of public/modwerk-mark.svg', async () => {
    await render()
    const file = new DOMParser().parseFromString(readFileSync(join(__dirname, '../../public/modwerk-mark.svg'), 'utf8'), 'image/svg+xml').documentElement
    expect(shapes(mark())).toEqual(shapes(file))
    expect(mark().getAttribute('viewBox')).toBe(file.getAttribute('viewBox'))
    expect(mark().querySelector('.brand-mark-tile')?.getAttribute('fill')).toBe(file.querySelector(':scope > rect')?.getAttribute('fill'))
  })
})
