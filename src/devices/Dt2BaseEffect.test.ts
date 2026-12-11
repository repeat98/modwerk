import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { catalogNeighbors } from '../catalog/catalog-browse'
import { CommunityContext, emptySession } from '../community/context'
import { canonicalRouteUrl, routeFromUrl } from '../routing'
import { DIGI_MODS } from './digi-mods'
import { DT2_BASE_EFFECTS, dt2EffectControls, dt2EffectPrice, dt2EffectUsage } from './dt2-base-effects'
import { BaseEffectDetail } from './Dt2BaseEffect'
import { MachineLibrary } from './MachinePages'
import { DEVICES_BY_ID } from './registry'

const noop = () => {}
const render = (page: ReactNode) => renderToStaticMarkup(createElement(CommunityContext.Provider, { value: { session: emptySession, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } }, page))
const library = (props: Record<string, unknown> = {}) => render(createElement(MachineLibrary, {
  device: DEVICES_BY_ID['digitakt-ii'], query: '', octatrackModules: [], octatrackSelected: [], onToggleOctatrack: noop,
  digiSelected: { digitakt: [], 'digitakt-ii': [], digitone: [], 'analog-rytm-mkii': [], 'model-cycles': [] }, onToggleDigi: noop,
  family: 'all', onFamilyChange: noop, sort: 'collection', onSortChange: noop, statistics: null, comparison: [], onCompare: noop, onOpenComparison: noop,
  viewedModuleVersions: {}, moduleBaseline: null, ...props,
}))
const flanger = DT2_BASE_EFFECTS.find(effect => effect.id === 'flanger')!

describe('a Digitakt II effect built into the base, in the library', () => {
  it('has a page with its controls, price, insert and send lines and licence, and nothing to add, support or update', () => {
    const html = render(createElement(BaseEffectDetail, { effect: flanger }))
    expect(html).toContain('<h1 id="module-title">' + flanger.title + '</h1>')
    for (const control of dt2EffectControls(flanger)) expect(html).toContain(control.name + '<span>' + control.start + '</span>')
    expect(html).toContain(dt2EffectPrice(flanger).first)
    for (const line of dt2EffectUsage(flanger)) expect(html).toContain(line)
    expect(html).toContain('On any track as an insert, and on any send.')
    expect(html).toContain('href="https://github.com/repeat98/modwerk/blob/main/sdk/effects/flanger/LICENSE"')
    expect(html).toContain('>by ' + flanger.authorName + ' ↗</a>')
    for (const absent of ['module-configure-action', 'Add to', 'ko-fi', 'Ko-fi', 'creator-support', 'module-update', 'role="tablist"', 'Works for me', 'Bookmark']) expect(html).not.toContain(absent)
  })

  it('lists one Built in card a listed effect after the Digitakt II modules, with no Add, and only on its own pages', () => {
    const html = library()
    expect(html.match(/class="module-card is-built-in"/g)).toHaveLength(DT2_BASE_EFFECTS.length)
    expect(html).toContain('href="/digitakt-ii/module/flanger/"')
    expect(html).not.toContain('aria-label="Add ' + flanger.title)
    expect(html.indexOf('module-card is-built-in')).toBeGreaterThan(html.lastIndexOf('aria-label="Add '))
    expect(library({ query: 'no such effect anywhere' })).not.toContain('is-built-in')
    expect(library({ bookmarked: ['digitakt-ii-flanger'] })).not.toContain('is-built-in')
    expect(library({ device: DEVICES_BY_ID.digitakt })).not.toContain('is-built-in')
  })

  it('pages between modules and built-in effects, and keeps its public path on a share and a reload', () => {
    const mod = DIGI_MODS.find(item => item.device === 'digitakt-ii')!
    const navigation = catalogNeighbors({ route: 'digitakt-ii', query: '', family: 'all', sort: 'collection', ids: ['digitakt-ii-' + mod.id, flanger.key] }, flanger.key)
    expect(navigation).toMatchObject({ position: 2, total: 2, previous: { id: 'digitakt-ii-' + mod.id } })
    expect(catalogNeighbors({ route: 'digitakt-ii', query: '', family: 'all', sort: 'collection', ids: ['digitakt-ii-' + mod.id, flanger.key] }, 'digitakt-ii-' + mod.id)?.next?.name).toBe(flanger.title + ' · Digitakt II')
    const appUrl = new URL('https://modwerk.app/')
    expect(canonicalRouteUrl(new URL('#digitakt-ii/module/flanger', appUrl), appUrl, []).href).toBe('https://modwerk.app/digitakt-ii/module/flanger/')
    expect(routeFromUrl(new URL('digitakt-ii/module/flanger/', appUrl), appUrl)).toBe('digitakt-ii/module/flanger')
  })
})
