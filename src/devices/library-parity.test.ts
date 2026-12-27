import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AVAILABLE_MODULES } from '../catalog/availability'
import { LibraryTools } from '../components/LibraryTools'
import { ModuleComparison } from '../components/ModuleComparison'
import { MODULE_COMPARE_ENABLED } from '../components/module-compare'
import { DEFAULT_MODULE_SORT } from '../community/module-statistics'
import { DEVICES_BY_ID } from './registry'
import { DIGI_MODS, type DigiMod } from './digi-mods'
import { withDigitoneTwin } from './digi-twin.fixture'
import { MachineLibrary } from './MachinePages'
import { digiDownloadsEnabled, isCoreBuildPreview } from '../engine/elekloader/protocol'

const noop = () => {}
// The all-machines library is the machine library without a device; a Digi library is the same view with that machine's selection.
const AllMachinesLibrary = MachineLibrary
type DigiDevice = NonNullable<Parameters<typeof MachineLibrary>[0]['device']> & { id: DigiMod['device'] }
type DigiProps = { device: DigiDevice; selectedIds: string[]; onToggle: (id: string) => void } & Omit<Parameters<typeof MachineLibrary>[0], 'device' | 'octatrackModules' | 'octatrackSelected' | 'onToggleOctatrack' | 'digiSelected' | 'onToggleDigi' | 'viewedModuleVersions' | 'moduleBaseline'>
function DigiLibrary({ device, selectedIds, onToggle, ...rest }: DigiProps) {
  return createElement(MachineLibrary, { ...rest, device, octatrackModules: [], octatrackSelected: [], onToggleOctatrack: noop, digiSelected: { digitakt: device.id === 'digitakt' ? selectedIds : [], 'digitakt-ii': device.id === 'digitakt-ii' ? selectedIds : [], digitone: device.id === 'digitone' ? selectedIds : [], 'analog-rytm-mkii': device.id === 'analog-rytm-mkii' ? selectedIds : [], 'model-cycles': device.id === 'model-cycles' ? selectedIds : [] }, onToggleDigi: (_: string, id: string) => onToggle(id), viewedModuleVersions: {}, moduleBaseline: null })
}
// Likes and downloads show the number beside an icon; the word is there for screen readers only.
const count = (value: string, word: string) => value + '<span class="sr-only"> ' + word + '</span>'
const props = {
  query: '', octatrackModules: AVAILABLE_MODULES, octatrackSelected: ['miniverb'],
  onToggleOctatrack: noop, digiSelected: { digitakt: [], 'digitakt-ii': [], digitone: [], 'analog-rytm-mkii': [], 'model-cycles': [] }, onToggleDigi: noop,
  family: 'all', onFamilyChange: noop, sort: 'collection', onSortChange: noop,
  statistics: [{module_id: 'miniverb', average: 4.5, count: 2, likes: 7, downloads: 12, worksReports: 5, downloadsStarted: null}],
  comparison: ['miniverb'], onCompare: noop, onOpenComparison: noop,
  viewedModuleVersions: {}, moduleBaseline: AVAILABLE_MODULES.map(module=>module.id),
}

describe('machine switching layout', () => {
  it('omits the stack roadmap on Digitakt II and keeps it on other developing machines', () => {
    const library = (id: string) => renderToStaticMarkup(createElement(MachineLibrary, { ...props, device: DEVICES_BY_ID[id] }))
    const dt2 = library('digitakt-ii')
    expect(dt2).toContain('class="module-grid"')
    expect(dt2).not.toContain('device-stack')
    expect(library('digitakt')).toContain('device-stack')
  })

  it.each(['octatrack', 'digitakt', 'digitone', 'syntakt'])('keeps the search tools and build action in the %s library without the local-build banner', id => {
    const html = renderToStaticMarkup(createElement(MachineLibrary, {...props, device: DEVICES_BY_ID[id]}))
    const results = html.indexOf(id === 'syntakt' ? 'class="device-page"' : 'class="module-grid"')
    expect(html).toContain('class="discovery-tools"')
    expect(html.indexOf('class="discovery-tools"')).toBeLessThan(results)
    expect(html).not.toContain('Explore the collection')
    expect(html).toMatch(/<h1[^>]*>Module library<\/h1>/)
    expect(html).toContain('Collection order')
    expect(html).toContain('Build firmware</a>')
    expect(html).not.toContain('device-preview-note')
    expect(html).not.toContain('firmware locally with your original OS file')
    if (id === 'syntakt') {
      expect(html).toContain('aria-disabled="true"')
      expect(html).not.toContain('href="#syntakt/configuration"')
      expect(html).toContain('Be the first to mod the')
    } else expect(html).toContain('href="' + (id === 'octatrack' ? '#octatrack/set' : '#' + id + '/configuration') + '"')
  })
})

describe('Digitakt II library', () => {
  it('lists its library modules for OS 1.17, leaves the core build preview and keeps downloads off', () => {
    expect(DEVICES_BY_ID['digitakt-ii'].status).toBe('preview')
    expect(isCoreBuildPreview('digitakt-ii')).toBe(false)
    expect(digiDownloadsEnabled('digitakt-ii')).toBe(false)
    const mods = DIGI_MODS.filter(mod => mod.device === 'digitakt-ii')
    expect(mods.length).toBeGreaterThan(0)
    for (const mod of mods) expect(mod.releases).toEqual(['1.17'])
  })
})

// Its page is for beta testers only: everyone else gets the way into the beta where the build button was (beta-join.ts).
describe('Digitakt II library for a visitor without beta access', () => {
  const dt2 = { device: {...DEVICES_BY_ID['digitakt-ii'], id: 'digitakt-ii' as const}, category: undefined, query: '', selectedIds: [], onToggle: noop, family: 'all', onFamilyChange: noop, sort: 'collection', onSortChange: noop, statistics: props.statistics, comparison: [], onCompare: noop, onOpenComparison: noop, buildHref: '#digitakt-ii/configuration', buildLabel: 'Build firmware for Digitakt II' }
  const action = (html: string) => html.match(/<div class="discovery-actions">.*?<\/a>/)?.[0] ?? ''

  it('reads Join beta with the places taken in the pool and leads to the beta join page', () => {
    const button = action(renderToStaticMarkup(createElement(DigiLibrary, {...dt2, betaPlaces: { placesLeft: 100, limit: 140 }})))
    expect(button).toContain('href="#beta/join/public"')
    expect(button).toContain('aria-label="Join beta, 40 of 140 places taken, to load modules onto your Digitakt II"')
    expect(button).toContain('title="Join beta, 40 of 140 places taken, to load modules onto your Digitakt II"')
    expect(button).toMatch(/>Join beta 40\/140<\/a>$/)
    expect(button).not.toContain('aria-disabled')
  })

  it('reads Beta full, disabled and explained, when no place is open, and Join beta without numbers while they load', () => {
    const full = action(renderToStaticMarkup(createElement(DigiLibrary, {...dt2, betaPlaces: { placesLeft: 0, limit: 140 }})))
    expect(full).toMatch(/>Beta full<\/a>$/)
    expect(full).toContain('aria-disabled="true"')
    expect(full).toContain('tabindex="-1"')
    expect(full).not.toContain('href=')
    expect(full).toContain('title="Beta full: no beta places are open right now. The Digitakt II page is for beta testers; places open again when testers leave or a new round starts."')
    const loading = action(renderToStaticMarkup(createElement(DigiLibrary, {...dt2, betaPlaces: null})))
    expect(loading).toMatch(/>Join beta<\/a>$/)
    expect(loading).toContain('href="#beta/join/public"')
    expect(loading).toContain('aria-label="Join beta to load modules onto your Digitakt II"')
  })

  it('keeps Build firmware for testers, while the session loads and on other machines', () => {
    for (const html of [
      renderToStaticMarkup(createElement(DigiLibrary, {...dt2, betaUi: true, betaPlaces: { placesLeft: 100, limit: 140 }})),
      renderToStaticMarkup(createElement(DigiLibrary, dt2)),
    ]) {
      const button = action(html)
      expect(button).toContain('href="#digitakt-ii/configuration"')
      expect(button).toContain('aria-label="Build firmware for Digitakt II"')
      expect(button).toMatch(/>Build firmware<\/a>$/)
    }
    const digitakt = action(renderToStaticMarkup(createElement(DigiLibrary, {...dt2, device: {...DEVICES_BY_ID.digitakt, id: 'digitakt' as const}, buildHref: '#digitakt/configuration', buildLabel: 'Build firmware for Digitakt', betaPlaces: { placesLeft: 100, limit: 140 }})))
    expect(digitakt).toContain('href="#digitakt/configuration"')
    expect(digitakt).toMatch(/>Build firmware<\/a>$/)
  })

  it('offers Join beta in the Digitakt II row of all mods, and Build firmware in every other machine row', () => {
    const html = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, statistics: null, betaPlaces: { placesLeft: 100, limit: 140 }}))
    const row = html.slice(html.indexOf('id="machine-digitakt-ii"'), html.indexOf('</div></div>', html.indexOf('id="machine-digitakt-ii"')))
    expect(row).toContain('href="#beta/join/public"')
    expect(row).toContain('>Join beta 40/140</a>')
    expect(html).not.toContain('href="#digitakt-ii/configuration"')
    expect(html.match(/aria-label="Build firmware for/g)).toHaveLength(5)
    for (const id of ['digitakt', 'digitone', 'analog-rytm-mkii', 'model-cycles']) expect(html).toContain('href="#' + id + '/configuration"')
  })

  it('offers Join beta in the all mods header while the active set is a Digitakt II set, and the set page to testers', () => {
    const header = (html: string) => html.slice(html.indexOf('class="discovery-tools"'), html.indexOf('id="machine-octatrack"'))
    const dt2Set = {...props, buildDevice: DEVICES_BY_ID['digitakt-ii'], buildHref: '#digitakt-ii/set', buildLabel: 'Build firmware for Digitakt II'}
    const visitor = header(renderToStaticMarkup(createElement(AllMachinesLibrary, {...dt2Set, betaPlaces: { placesLeft: 100, limit: 140 }})))
    expect(visitor).toContain('href="#beta/join/public"')
    expect(visitor).toContain('>Join beta 40/140</a>')
    expect(visitor).not.toContain('href="#digitakt-ii/set"')
    const tester = header(renderToStaticMarkup(createElement(AllMachinesLibrary, dt2Set)))
    expect(tester).toContain('href="#digitakt-ii/set"')
    expect(tester).toContain('Build firmware</a>')
    // An Octatrack set keeps Build firmware for everyone.
    const octatrack = header(renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, buildDevice: DEVICES_BY_ID.octatrack, buildHref: '#octatrack/set', betaPlaces: { placesLeft: 100, limit: 140 }})))
    expect(octatrack).toContain('href="#octatrack/set"')
    expect(octatrack).not.toContain('Join beta')
  })
})

describe('Analog Rytm MKII library', () => {
  // Derived from the module folders, so two Rytm module pull requests never conflict on a hand-kept list.
  it('lists every Rytm module folder at its version for OS 1.74, and leaves the core build preview once a module is in the library', () => {
    expect(DEVICES_BY_ID['analog-rytm-mkii'].status).toBe('preview')
    expect(isCoreBuildPreview('analog-rytm-mkii')).toBe(false)
    const folder = 'sdk/analog-rytm-mkii/modules/'
    const folders = readdirSync(folder).filter(id => existsSync(folder + id + '/modwerk.module.json')).sort()
      .map(id => [id, (JSON.parse(readFileSync(folder + id + '/modwerk.module.json', 'utf8')) as { version: string }).version.replace(/-experimental$/, ''), ['1.74']])
    expect(folders.length).toBeGreaterThan(20)
    expect(DIGI_MODS.filter(mod => mod.device === 'analog-rytm-mkii').map(mod => [mod.id, mod.version, mod.releases])).toEqual(folders)
  })
})

describe('All machines library parity', () => {
  it('keeps the Octatrack build, sort, popularity and comparison controls', () => {
    const html = renderToStaticMarkup(createElement(AllMachinesLibrary, props))
    const tools = renderToStaticMarkup(createElement(LibraryTools, {
      family: 'all', families: [], onFamilyChange: noop, sort: 'collection', onSortChange: noop,
      comparisonCount: 1, onCompare: noop,
    }))
    for (const value of ['updated', 'collection', 'recent', 'name', 'author', 'working', 'liked', 'downloaded']) {
      const option = `<option value="${value}"`
      expect(html).toContain(option)
      expect(tools).toContain(option)
    }
    expect(html).toContain('href="#octatrack/set"')
    expect(html).toContain('Build firmware')
    expect(html).toMatch(/<h1[^>]*>All mods<\/h1>/)
    expect(html.slice(html.indexOf('class="discovery-tools"'), html.indexOf('id="machine-octatrack"'))).toContain('Build firmware')
    expect(html.slice(html.indexOf('id="machine-octatrack"'),html.indexOf('id="machine-digitakt"'))).not.toContain('Build firmware')
    expect(html).toContain('aria-label="Build firmware for Octatrack"')
    expect(html).toContain('aria-label="5 members report this module working, across versions"')
    expect(html).not.toContain('4.5 (2)')
    expect(html).toContain(count('7', 'bookmarks'))
    expect(html).toContain(count('12', 'downloads'))
    expect(html).toContain('Remove Mini Verb from configuration')
    if (MODULE_COMPARE_ENABLED) expect(html).toContain('type="checkbox" checked=""')
    else expect(tools).not.toContain('Compare')
  })


  it('keeps unavailable counts distinct from zero and offers a build link for each machine', () => {
    const html = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, statistics: null}))
    expect(html).toContain(count('—', 'bookmarks'))
    expect(html).toContain(count('—', 'downloads'))
    expect(html).not.toContain(count('0', 'downloads'))
    expect(html.match(/aria-label="Build firmware for/g)).toHaveLength(6)
    expect(html).toContain('href="#digitakt/configuration"')
    expect(html).toContain('href="#digitakt-ii/configuration"')
    expect(html).toContain('href="#digitone/configuration"')
    expect(html).toContain('href="#analog-rytm-mkii/configuration"')
    expect(html).toContain('href="#model-cycles/configuration"')
  })

  it('applies type and alphabetical sorting to the Digi groups', () => {
    const html = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props,
      octatrackModules: [], family: 'MIDI control', sort: 'name',
    }))
    expect(html).toContain('CC Recall')
    expect(html).toContain('FX Track')
    expect(html.indexOf('View CC Recall')).toBeLessThan(html.indexOf('View FX Track'))
    expect(html).not.toContain('View STRING')
    expect(html).not.toContain('View Digi Perform')
  })
})


describe('the foot of the library', () => {
  // The grade, download-counting and experimental-build notices were removed from every library view.
  const gone = ['popularity-note', 'library-note', 'Popularity counts are currently unavailable', 'grade at the foot of each card', 'do not prove hardware reliability', 'experimental build', 'Review each module before preparing', 'pinned public release']
  it.each(['octatrack', 'digitakt', 'digitone', 'syntakt'])('shows no stats or catalog notice under the %s library, only its link to other projects where it has one', id => {
    for (const statistics of [props.statistics, null]) {
      const html = renderToStaticMarkup(createElement(MachineLibrary, {...props, statistics, device: DEVICES_BY_ID[id]}))
      for (const text of gone) expect(html, text).not.toContain(text)
    }
  })

  it('shows no such notice in the all-machines library either', () => {
    for (const statistics of [props.statistics, null]) {
      const html = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, statistics}))
      for (const text of gone) expect(html, text).not.toContain(text)
    }
  })

  it('keeps the link to other projects and the note that a machine cannot sort by addition date', () => {
    const octatrack = renderToStaticMarkup(createElement(MachineLibrary, {...props, device: DEVICES_BY_ID.octatrack}))
    expect(octatrack).toContain('Other projects for Octatrack')
    const dates = 'Addition dates are not available yet; this sort uses name order.'
    expect(renderToStaticMarkup(createElement(MachineLibrary, {...props, sort: 'recent', device: DEVICES_BY_ID.digitone}))).toContain('<p class="popularity-note">' + dates + '</p>')
    expect(renderToStaticMarkup(createElement(MachineLibrary, {...props, sort: 'recent', device: DEVICES_BY_ID.octatrack}))).not.toContain(dates)
    expect(renderToStaticMarkup(createElement(MachineLibrary, {...props, sort: 'collection', device: DEVICES_BY_ID.digitone}))).not.toContain(dates)
  })
})

describe('download periods in the library', () => {
  it('shows the period beside Most downloaded and counts that period on the cards', () => {
    const statistics = [{module_id: 'miniverb', average: 4.5, count: 2, likes: 7, downloads: 12, downloads7: 0, downloads30: 3, downloads90: 9, worksReports: 5, downloadsStarted: null, dailyStarted: '2026-10-06T21:44:12Z'}]
    const html = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, statistics, sort: 'downloaded-30'}))
    expect(html).toContain('<option value="downloaded" selected="">Most downloaded</option>')
    expect(html).toContain('<option value="downloaded-30" selected="">Last 30 days</option>')
    expect(html).toContain('3<span class="sr-only"> downloads in the last 30 days</span>')
    // The period is explained on the count itself, in its tooltip, not in a note at the foot of the page.
    expect(html).toContain('title="Counts firmware download requests in the last 30 days.')
    const plain = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, statistics, sort: 'liked'}))
    expect(plain).not.toContain('Last 30 days')
    expect(plain).toContain('12<span class="sr-only"> downloads</span>')
  })
})


describe('Digi library parity', () => {
  it('selects Recently updated and sorts releases consistently in both libraries without popularity data', () => {
    const releases = new Map(DIGI_MODS.map(mod => [mod, mod.updatedAt]))
    try {
      for (const mod of DIGI_MODS.filter(mod => mod.device === 'digitakt')) {
        if (mod.id === 'digistring') mod.updatedAt = '2026-10-08T00:00:00Z'
        if (mod.id === 'live-looper') mod.updatedAt = '2026-10-07T00:00:00Z'
        if (mod.id === 'digiperform') mod.updatedAt = '2026-10-01T00:00:00Z'
      }
      const all = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, sort: DEFAULT_MODULE_SORT, statistics: null}))
      const digitakt = renderToStaticMarkup(createElement(DigiLibrary, {...props, device: {...DEVICES_BY_ID.digitakt, id: 'digitakt'}, selectedIds: [], onToggle: noop, sort: DEFAULT_MODULE_SORT, statistics: null}))
      for (const html of [all, digitakt]) {
        expect(html).toContain('<option value="updated" selected="">Recently updated</option>')
        expect(html.indexOf('View STRING')).toBeLessThan(html.indexOf('View Live Looper'))
        expect(html.indexOf('View Live Looper')).toBeLessThan(html.indexOf('View Digi Perform'))
      }
    } finally {
      for (const [mod, date] of releases) mod.updatedAt = date
    }
  })

  const digiProps = { device: {...DEVICES_BY_ID.digitakt, id: 'digitakt' as const}, category: undefined, query: '', selectedIds: [], onToggle: noop, family: 'all', onFamilyChange: noop, sort: 'collection', onSortChange: noop, statistics: props.statistics, comparison: [], onCompare: noop, onOpenComparison: noop }

  it.each(['liked', 'downloaded', 'working'])('shows and sorts %s statistics in both libraries without sharing counts across machines', sort => withDigitoneTwin(() => {
    const statistics = [
      {module_id: 'digitakt-digistring', average: 4.8, count: 5, likes: 19, downloads: 42, worksReports: 9, downloadsStarted: '2026-10-01T00:00:00Z'},
      {module_id: 'digitakt-digiperform', average: 3.2, count: 2, likes: 8, downloads: 11, worksReports: 4, downloadsStarted: '2026-10-01T00:00:00Z'},
      {module_id: 'digitone-digiperform', average: 2.5, count: 4, likes: 3, downloads: 7, worksReports: 2, downloadsStarted: '2026-10-01T00:00:00Z'},
    ]
    const all = renderToStaticMarkup(createElement(AllMachinesLibrary, {...props, sort, statistics}))
    const digitakt = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, sort, statistics}))
    for (const html of [all, digitakt]) {
      expect(html.indexOf('View STRING')).toBeLessThan(html.indexOf('View Digi Perform'))
      for (const value of ['aria-label="9 members report this module working, across versions"', count('19', 'bookmarks'), count('42', 'downloads'), 'aria-label="4 members report this module working, across versions"', count('8', 'bookmarks'), count('11', 'downloads')]) expect(html).toContain(value)
      expect(html).not.toContain('4.8 (5)')
      expect(html).not.toContain('counts are not available yet')
    }
    const digitone = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, device: {...DEVICES_BY_ID.digitone, id: 'digitone'}, statistics}))
    for (const html of [all.slice(all.indexOf('id="machine-digitone"')), digitone]) {
      for (const value of ['aria-label="2 members report this module working, across versions"', count('3', 'bookmarks'), count('7', 'downloads')]) expect(html).toContain(value)
      expect(html).not.toContain(count('8', 'bookmarks'))
      expect(html).not.toContain(count('11', 'downloads'))
    }
  }))

  it('hides a loaded zero total and shows a dash for an unavailable service', () => {
    const statistics = DIGI_MODS.map(mod => ({module_id: mod.device + '-' + mod.id, average: 0, count: 0, likes: 0, downloads: 0, downloadsStarted: null}))
    for (const device of ['digitakt', 'digitone'] as const) {
      const machine = {...DEVICES_BY_ID[device], id: device}
      const loaded = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, device: machine, statistics}))
      const unavailable = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, device: machine, statistics: null}))
      expect(loaded).not.toContain(count('0', 'bookmarks'))
      expect(loaded).not.toContain(count('0', 'downloads'))
      expect(loaded).not.toContain(count('—', 'bookmarks'))
      expect(loaded).not.toContain(count('—', 'downloads'))
      expect(unavailable).toContain(count('—', 'bookmarks'))
      expect(unavailable).toContain(count('—', 'downloads'))
      expect(unavailable).not.toContain(count('0', 'downloads'))
    }
  })

  it('uses the OT toolbar and sends each machine to its own builder', () => {
    for (const device of ['digitakt', 'digitone'] as const) {
      const html = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, device: {...DEVICES_BY_ID[device], id: device}}))
      const toolbar = renderToStaticMarkup(createElement(LibraryTools, { ...digiProps, families: Array.from(new Set(DIGI_MODS.filter(mod=>mod.device===device).map(mod=>mod.category))), comparisonCount: 0, buildHref: '#'+device+'/configuration', buildLabel: 'Build firmware for '+DEVICES_BY_ID[device].name }))
      expect(html).toContain(toolbar)
      if (MODULE_COMPARE_ENABLED) expect(html).toContain('Compare<span class="sr-only">')
      else expect(html).not.toContain('type="checkbox"')
      expect(html).not.toContain('href="#octatrack/set"')
    }
  })

  it('filters type together with search and sorts the Digi library by name', () => {
    const html = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, family: 'MIDI control', sort: 'name'}))
    expect(html).toContain('View CC Recall')
    expect(html.indexOf('View CC Recall')).toBeLessThan(html.indexOf('View FX Track'))
    expect(html).not.toContain('View STRING')
    expect(html).not.toContain('View Digi Perform')
    const search = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, family: 'MIDI control', query: 'remap'}))
    expect(search).toContain('View CC Remap')
    expect(search).not.toContain('View CC Recall')
    const switched = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, family: 'Octatrack-only type'}))
    expect(switched).toContain('View STRING')
  })

  it('finds STRING by its developer in both libraries', () => {
    for (const query of ['Alez22', 'alez22']) {
      const digi = renderToStaticMarkup(createElement(DigiLibrary, { ...digiProps, query }))
      const all = renderToStaticMarkup(createElement(AllMachinesLibrary, { ...props, query, octatrackModules: [] }))
      for (const html of [digi, all]) {
        expect(html).toContain('View STRING')
        expect(html).toContain('>Alez22</a>')
        expect(html).not.toContain('View Digi Perform')
        expect(html).not.toContain('>soejrd</a>')
      }
    }
  })

  it('limits comparison to three cards while permitting removal and scopes matching module IDs by machine', () => withDigitoneTwin(() => {
    if (MODULE_COMPARE_ENABLED) {
      const html = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, comparison: ['digitakt-digiperform','digitone-digiperform','miniverb']}))
      expect(html).toContain('Compare (3)')
      expect(html).toContain('type="checkbox" checked=""')
      expect(html).toContain('type="checkbox" disabled=""')
      const other = renderToStaticMarkup(createElement(DigiLibrary, {...digiProps, comparison: ['digitone-digiperform']}))
      expect(other).not.toContain('type="checkbox" checked=""')
    }
    const dialog = renderToStaticMarkup(createElement(ModuleComparison, {ids:['digitakt-digiperform','digitone-digiperform'], selected: [], digiSelected:{digitakt:['digiperform'],'digitakt-ii':[],digitone:[],'analog-rytm-mkii':[],'model-cycles':[]}, onToggle:noop,onToggleDigi:noop,onClose:noop}))
    expect(dialog).toContain('href="/digitakt/module/digiperform/"')
    expect(dialog).toContain('href="/digitone/module/digiperform/"')
    expect(dialog).toContain('aria-pressed="true"')
    expect(dialog).toContain('aria-pressed="false"')
    expect(dialog).toContain('Not measured')
  }))
})
