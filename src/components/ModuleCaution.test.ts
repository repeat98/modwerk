// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MODULES } from '../catalog/modules'
import { MODULE_DOCUMENTS_BY_ID } from '../catalog/documents'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { classifyCpuCaution, isLiveModule, LIVE_PICKS, liveCheck, MODULE_CAUTIONS, moduleStage } from '../catalog/module-cautions'
import { currentCpuPrice } from '../catalog/octatrack-resource-measurements'
import frameCosts from '../../sdk/machines/octatrack/frame-costs.json'
import type { ModuleStatistics } from '../community/module-statistics'
import { ModuleDetail } from './ModuleDetail'
import { LibraryTools } from './LibraryTools'
import { EARLY_DETAIL, StageBadge, ModuleCard } from './ModuleCard'

// Usage figures that meet the "In regular use" grade, so a module's own evidence decides; `more` changes one figure.
const NOW = Date.parse('2026-12-05T12:00:00Z'), DAY = 86400000
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString()
const figures = (id: string, more: Partial<ModuleStatistics> = {}): ModuleStatistics => ({ module_id: id, average: null, count: 0, likes: 0, downloads: 500, downloadsStarted: null, firstDownloadAt: daysAgo(60), confirmedIssues: 0, lastConfirmedIssueAt: null, ...more })

// A badge follows from a module's own CPU evidence (classifyCpuCaution), so these tests hold the rule and read which modules
// carry one from the catalogue. They once listed the badged modules and their readings by hand: every release that measured a
// module then had to edit this file, and two such pull requests open at once failed each other's checks after the first merged.
const cautioned = Object.keys(MODULE_CAUTIONS), studio = cautioned.find(id => !LIVE_PICKS.includes(id))!
const stage = (id: string, more?: Partial<ModuleStatistics>) => moduleStage(id, figures(id, more), NOW)
const staged = MODULES.filter(module => stage(module.id)).map(module => module.id)
const plain = MODULES.find(module => !stage(module.id))?.id
// `live` earns Live by the rule alone; `picked` is an owner's pick the rule would leave without it.
const live = staged.find(id => !LIVE_PICKS.includes(id) && stage(id)!.stage === 'live')!
const picked = LIVE_PICKS.find(id => !MODULE_CAUTIONS[id] && liveCheck(id, figures(id), NOW).missing.length)!, pickedStudio = LIVE_PICKS.find(id => MODULE_CAUTIONS[id])

describe('Octatrack CPU cautions', () => {
  it('flags catalogue modules only, each at the tier of the frame share its reading names', () => {
    expect(cautioned.length).toBeGreaterThan(0)
    for (const [id, caution] of Object.entries(MODULE_CAUTIONS)) {
      expect(MODULES.some(module => module.id === id), id).toBe(true)
      // The reading leads with the share that set the tier; a stacked-limit caution may carry no share of its own.
      const share = Number(caution.detail.match(/^(?:The release budgets )?(\d+(?:\.\d+)?)/)?.[1] ?? NaN)
      if (!Number.isNaN(share)) expect(caution.tier, id).toBe(share >= 20.6 ? 'heavy' : 'high')
    }
  })

  it('calls a flagged module and USB Audio Studio, unless the owner picked it and no confirmed bug is open', () => {
    for (const id of [...cautioned, USB_AUDIO_MODULE]) {
      expect(moduleStage(id)?.badge, id).toBe('Studio')
      expect(stage(id, { confirmedIssues: 3 })?.badge, id).toBe('Studio')
      expect(stage(id)?.badge, id).toBe(LIVE_PICKS.includes(id) ? 'Stable' : 'Studio')
    }
  })

  it('calls a module Live only with a price read on this version and a hardware test of this version', () => {
    for (const module of MODULES) {
      if (MODULE_CAUTIONS[module.id] || module.id === USB_AUDIO_MODULE) continue
      const document = MODULE_DOCUMENTS_BY_ID[module.id], status = document.tests.hardwareStatus
      const ready = !!currentCpuPrice(document) && (status === 'reported' || status === 'verified')
      expect(stage(module.id)?.badge, module.id).toBe(ready || LIVE_PICKS.includes(module.id) ? 'Stable' : undefined)
      expect(liveCheck(module.id, figures(module.id), NOW).missing, module.id).toEqual([
        ...(currentCpuPrice(document) ? [] : ['a CPU reading of this version on a unit']),
        ...(status === 'reported' || status === 'verified' ? [] : ['a hardware test of this version']),
      ])
    }
    expect(live).toBeDefined()
  })

  it('lets the owner\'s picks override the rule, each one a catalogue module, until a confirmed bug or missing figures', () => {
    for (const id of LIVE_PICKS) expect(MODULES.some(module => module.id === id), id).toBe(true)
    expect(liveCheck(picked, figures(picked), NOW).missing.length).toBeGreaterThan(0)
    expect(stage(picked)?.badge).toBe('Stable')
    expect(stage(picked, { firstDownloadAt: daysAgo(3), downloads: 5 })?.badge).toBe('Stable')
    expect(stage(picked, { confirmedIssues: 1 })).toBeUndefined()
    expect(moduleStage(picked)).toBeUndefined()
  })

  it('keeps the CPU reading of a picked module the figures flag, in place of the Studio caution', () => {
    if (!pickedStudio) return
    expect(stage(pickedStudio)?.detail).toContain(MODULE_CAUTIONS[pickedStudio].detail)
    const page = renderToStaticMarkup(createElement(ModuleDetail, { module: MODULES.find(module => module.id === pickedStudio)!, statistics: figures(pickedStudio), selected: false, onToggle() {} }))
    expect(page).toContain('module-live-note')
    expect(page).not.toContain('module-caution')
  })

  it('never counts a price carried over from another version', () => {
    const priced = MODULES.map(module => MODULE_DOCUMENTS_BY_ID[module.id]).filter(document => currentCpuPrice(document))
    expect(priced.length).toBeGreaterThan(0)
    for (const document of priced) expect(currentCpuPrice({ ...document, version: '99.0.0-experimental' }), document.id).toBeUndefined()
  })

  it('waits for time in use: a new module, few downloads or a recent confirmed bug keep it off Live and say what is missing', () => {
    expect(stage(live)?.badge).toBe('Stable')
    const missing = (more: Partial<ModuleStatistics>) => liveCheck(live, figures(live, more), NOW).missing
    expect(stage(live, { firstDownloadAt: daysAgo(3) })).toBeUndefined()
    expect(missing({ firstDownloadAt: daysAgo(3) })).toEqual(['14 days since its first download (3 so far)'])
    expect(missing({ firstDownloadAt: null, downloads: 0 })).toEqual(['100 downloads (0 so far)', '14 days since its first download (0 so far)'])
    expect(missing({ downloads: 40 })).toEqual(['100 downloads (40 so far)'])
    expect(missing({ lastConfirmedIssueAt: daysAgo(5) })).toEqual(['14 days without a newly confirmed bug (5 so far)'])
    expect(missing({ downloads: 100, firstDownloadAt: daysAgo(14), lastConfirmedIssueAt: daysAgo(14) })).toEqual([])
  })

  it('withholds Live while a confirmed bug is open, on the card and in the Live filter', () => {
    expect(isLiveModule(live, figures(live), NOW)).toBe(true)
    expect(stage(live, { confirmedIssues: 1 })).toBeUndefined()
    expect(isLiveModule(live, figures(live, { confirmedIssues: 1 }), NOW)).toBe(false)
    expect(renderToStaticMarkup(createElement(StageBadge, { id: live, statistics: figures(live, { confirmedIssues: 2 }) }))).toContain('>Early<')
    expect(isLiveModule(studio, figures(studio), NOW)).toBe(false)
  })

  it('fails closed: without usage figures or their triage nothing is Live', () => {
    for (const module of MODULES) expect(moduleStage(module.id)?.badge, module.id).not.toBe('Stable')
    expect(stage(live, { confirmedIssues: undefined })).toBeUndefined()
    expect(liveCheck(live, undefined, NOW).missing).toEqual(['usage figures, which are unavailable right now'])
    expect(renderToStaticMarkup(createElement(StageBadge, { id: live }))).toContain('>Early<')
  })

  it('says on the module page that it is Live, or what Live still needs', () => {
    const page = (statistics: ModuleStatistics) => renderToStaticMarkup(createElement(ModuleDetail, { module: MODULES.find(module => module.id === statistics.module_id)!, statistics, selected: false, onToggle() {} }))
    expect(page(figures(live, { firstDownloadAt: new Date(Date.now() - 3 * DAY).toISOString() }))).toMatch(/module-live-note.*Early\..*Stable also needs 14 days since its first download \(3 so far\)\./)
    expect(page(figures(live))).toMatch(/module-live-note"><strong>Stable\.<\/strong> Ready to play live/)
    expect(page(figures(studio))).not.toContain('module-live-note')
  })

  it('offers the Live filter as a pressed-state toggle only where the library passes one', () => {
    const tools = (extra: object) => renderToStaticMarkup(createElement(LibraryTools, { family: 'all', families: [], onFamilyChange() {}, sort: 'updated', onSortChange() {}, comparisonCount: 0, onCompare() {}, ...extra }))
    expect(tools({})).not.toContain('live-filter')
    expect(tools({ liveOnly: true, onLiveOnlyChange() {} })).toMatch(/class="live-filter" aria-pressed="true"/)
    expect(tools({ liveOnly: false, onLiveOnlyChange() {} })).toMatch(/class="live-filter" aria-pressed="false"/)
  })

  it.each(staged)('shows the badge and its accessible reason for %s', id => {
    const stage = moduleStage(id, figures(id))!
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(createElement(StageBadge, { id, statistics: figures(id) })), 'text/html')
    const badge = doc.querySelector('.module-stage-badge')
    expect(badge?.getAttribute('data-stage')).toBe(stage.stage)
    expect(badge?.textContent).toContain(stage.badge)
    if (MODULE_CAUTIONS[id]) expect(stage.detail).toContain(MODULE_CAUTIONS[id].detail)
    expect(badge?.getAttribute('title')).toBe(stage.detail)
    expect(badge?.querySelector('.sr-only')?.textContent).toContain(stage.detail)
  })

  it('calls a module without a stage Early, with its reason', () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(createElement(StageBadge, { id: plain ?? 'no-such-module' })), 'text/html')
    const badge = doc.querySelector('.module-stage-badge')
    expect(badge?.getAttribute('data-stage')).toBe('early')
    expect(badge?.textContent).toContain('Early')
    expect(badge?.getAttribute('title')).toBe(EARLY_DETAIL)
  })

  it.each([
    [9.9, undefined], [10, 'high'], [20.5, 'high'], [20.6, 'heavy'],
  ])('derives the tier when a release price is %s percent of a frame', (value, tier) => {
    const document = MODULE_DOCUMENTS_BY_ID.miniverb
    const resources = { ...document.resources, cpuPrice: { ...document.resources.cpuPrice!, value } }
    expect(classifyCpuCaution({ ...document, resources })?.tier).toBe(tier)
  })

  it('counts what a machine costs once installed toward its first copy', () => {
    const { first, each, rest } = frameCosts.costs.synth
    if (!rest) return // a release that costs nothing at rest reads like every other machine
    expect(MODULE_CAUTIONS.synth.detail).toBe(`${Number((first + rest).toFixed(1))} percentage points of audio-frame load for the first copy, ${rest} of them once the module is installed, and ${each} for each further one in the hardware instance test.`)
  })

  it.each(['poly8', 'tapeecho', 'syntiz'])('drops stale workload evidence for a new %s release', id => {
    const document = MODULE_DOCUMENTS_BY_ID[id]
    expect(classifyCpuCaution({ ...document, version: '99.0.0-experimental' })).toBeUndefined()
  })

  it.each([...staged, ...(plain ? [plain] : [])])('shows the stage in the %s card\'s bottom row', id => {
    const label = moduleStage(id, figures(id))?.badge ?? 'Early'
    const module = MODULES.find(item => item.id === id)!
    const card = createElement(ModuleCard, { module, statistics: figures(id), selected: false, compared: false, canCompare: true, baseline: null, onToggle() {}, onCompare() {} })
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(card), 'text/html')
    const badge = doc.querySelector('.card-bottom > .module-stage-badge')
    expect(doc.querySelector('.module-cpu')).toBeNull()
    const title = doc.querySelector('.module-card-heading > a')!
    expect(badge?.textContent).toContain(label)
    expect(badge?.id).toBe(title.getAttribute('aria-describedby'))
  })
})
