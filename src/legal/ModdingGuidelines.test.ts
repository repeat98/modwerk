// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { ModdingGuidelines } from './ModdingGuidelines'

it('focuses a linked guideline and closes the phone index after a selection', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const target = 'modding-guidelines/keep-a-way-back'
  try {
    await act(() => root.render(createElement(ModdingGuidelines)))
    const heading = document.getElementById(target)!
    heading.scrollIntoView = vi.fn()
    const button = host.querySelector<HTMLButtonElement>('nav button')!
    await act(() => button.click())
    expect(button.getAttribute('aria-expanded')).toBe('true')
    const link = host.querySelector<HTMLAnchorElement>(`a[href="#${target}"]`)!
    await act(() => link.click())
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await act(() => root.render(createElement(ModdingGuidelines, { activeTopic: target })))
    expect(document.activeElement).toBe(heading)
    expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
    expect(link.getAttribute('aria-current')).toBe('location')
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

it('keeps the highlighted principle tied to a section and index row that exist', async () => {
  // modding-guidelines.css lifts one section and its index row by the heading id; a renamed heading would drop them silently.
  const css = readFileSync('src/legal/modding-guidelines.css', 'utf8')
  const ids = (pattern: RegExp) => new Set([...css.matchAll(pattern)].map(match => match[1]))
  const featured = 'modding-guidelines/respect-the-instrument'
  expect(ids(/section\[aria-labelledby="([^"]+)"\]/g)).toEqual(new Set([featured]))
  expect(ids(/a\[href="#([^"]+)"\]/g)).toEqual(new Set([featured]))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(() => root.render(createElement(ModdingGuidelines)))
    expect(host.querySelector(`section[aria-labelledby="${featured}"] > h2#${CSS.escape(featured)}`)).not.toBeNull()
    expect(host.querySelector(`nav a[href="#${featured}"]`)).not.toBeNull()
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
