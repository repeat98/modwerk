// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CommunityContext, emptySession } from '../community/context'
import { DIGI_MODS } from './digi-mods'
import { DigiModDetail } from './DigiModDetail'
import { DEVICES_BY_ID } from './registry'

// The normal suite runs without private packages. Exercise the missing
// community entry there too, using a local copy with a distinct ID.
vi.mock('../engine/elektron/dt2-preview', async importOriginal => {
  const actual = await importOriginal<typeof import('../engine/elektron/dt2-preview')>()
  if (actual.dt2Preview) return actual
  const { default: catalog } = await import('../catalog/machine-modules.json')
  const template = catalog.modules.find(mod => mod.machine === 'digitakt-ii')!
  const preview = { ...template, id: 'local-effect', platform: { ...template.platform, build: 'effect.json' } }
  return { dt2Preview: { modules: [preview], images: {}, packages: [] } }
})

const modules = DIGI_MODS.filter(mod => mod.device === 'digitakt-ii')
const session = { session: emptySession, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} }

describe('Digitakt II module pages', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  })
  afterEach(() => { vi.unstubAllGlobals() })
  it.each(modules)('opens $id with its controls and guide', async mod => {
    const div = document.createElement('div')
    document.body.append(div)
    const root = createRoot(div)
    try {
      await act(() => root.render(createElement(CommunityContext.Provider, { value: session },
        createElement(DigiModDetail, { device: { ...DEVICES_BY_ID['digitakt-ii'], id: 'digitakt-ii' }, mod, selected: false, onToggle() {} }))))
      expect(div.textContent).toContain(mod.title)
      expect(div.textContent).toContain('Find it on your Digitakt II')
      expect(div.querySelector('.controls-section')).toBeTruthy()
      if (mod.fxPackage) {
        const links = Array.from(div.querySelectorAll<HTMLAnchorElement>('a'), a => a.href)
        const base = '/sdk/digitakt-ii/modules/' + mod.id + '/'
        for (const doc of ['effect.json', 'LICENSE.txt']) expect(links.some(link => link.endsWith(base + doc))).toBe(true)
      }
      for (const tab of div.querySelectorAll<HTMLButtonElement>('[role=tab]')) {
        await act(() => tab.click())
        expect(div.querySelector('[role=tabpanel]')?.getAttribute('aria-labelledby')).toBe(tab.id)
      }
      if (mod.fxPackage) expect(div.textContent).toContain('Issue reports will open')
      else expect(div.querySelector('.issue-report summary')).toBeTruthy()
    } finally { await act(() => root.unmount()); div.remove() }
  })
})
