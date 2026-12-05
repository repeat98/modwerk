// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MODULES } from '../catalog/modules'
import { MODULE_DOCUMENTS_BY_ID } from '../catalog/documents'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { classifyCpuCaution, isLiveModule, LIVE_MODULE_IDS, MODULE_CAUTIONS, moduleStage } from '../catalog/module-cautions'
import type { ModuleStatistics } from '../community/module-statistics'
import { ModuleDetail } from './ModuleDetail'
import { LibraryTools } from './LibraryTools'
import { StageBadge, ModuleCard } from './ModuleCard'

// Usage figures with triage and no confirmed bug, so the owner's pick and a module's own evidence decide; `more` changes one figure.
const NOW = Date.parse('2026-12-05T12:00:00Z'), DAY = 86400000
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString()
const figures = (id: string, more: Partial<ModuleStatistics> = {}): ModuleStatistics => ({ module_id: id, average: null, count: 0, likes: 0, downloads: 500, downloadsStarted: null, firstDownloadAt: daysAgo(60), confirmedIssues: 0, lastConfirmedIssueAt: null, ...more })

// A badge follows from a module's own CPU evidence (classifyCpuCaution), so these tests hold the rule and read which modules
// carry one from the catalogue. They once listed the badged modules and their readings by hand: every release that measured a
// module then had to edit this file, and two such pull requests open at once failed each other's checks after the first merged.
const cautioned = Object.keys(MODULE_CAUTIONS)
const stage = (id: string, more?: Partial<ModuleStatistics>) => moduleStage(id, figures(id, more))
const staged = MODULES.filter(module => stage(module.id)).map(module => module.id)
const plain = MODULES.find(module => !stage(module.id))?.id
const live = LIVE_MODULE_IDS.find(id => !MODULE_CAUTIONS[id])!, pickedStudio = LIVE_MODULE_IDS.find(id => MODULE_CAUTIONS[id])

describe('Octatrack CPU cautions', () => {
  it('flags catalogue modules only, each at the tier of the frame share its reading names', () => {
    expect(cautioned.length).toBeGreaterThan(0)
    for (const [id, caution] of Object.entries(MODULE_CAUTIONS)) {
      expect(MODULES.some(module => module.id === id), id).toBe(true)
      // The reading leads with the share that set the tier; a stacked-limit caution may carry no share of its own.
      const share = Number(caution.detail.match(/^(?:The release budgets )?(\d+(?:\.\d+)?)/)?.[1] ?? NaN)
      if (!Number.isNaN(share)) expect(caution.tier, id).toBe(share >= 30 ? 'heavy' : 'high')
    }
  })

  it('calls a flagged module and USB Audio Studio unless the owner picked it for Live', () => {
    for (const id of [...cautioned, USB_AUDIO_MODULE]) {
      expect(moduleStage(id)?.badge, id).toBe('Studio')
      expect(stage(id, { confirmedIssues: 3 })?.badge, id).toBe('Studio')
      if (!LIVE_MODULE_IDS.includes(id)) expect(stage(id)?.badge, id).toBe('Studio')
    }
  })

  it('calls exactly the owner\'s picks Live, each one a catalogue module', () => {
    for (const id of LIVE_MODULE_IDS) expect(MODULES.some(module => module.id === id), id).toBe(true)
    for (const module of MODULES) expect(stage(module.id)?.badge === 'Live', module.id).toBe(LIVE_MODULE_IDS.includes(module.id))
  })

  it('keeps the CPU reading of a picked module the figures flag, in place of the Studio caution', () => {
    if (!pickedStudio) return
    expect(stage(pickedStudio)?.detail).toContain(MODULE_CAUTIONS[pickedStudio].detail)
    const page = renderToStaticMarkup(createElement(ModuleDetail, { module: MODULES.find(module => module.id === pickedStudio)!, statistics: figures(pickedStudio), selected: false, onToggle() {} }))
    expect(page).toContain('module-live-note')
    expect(page).not.toContain('module-caution')
  })

  it('withholds Live while a confirmed bug is open, on the card and in the Live filter', () => {
    expect(isLiveModule(live, figures(live))).toBe(true)
    expect(stage(live, { confirmedIssues: 1 })).toBeUndefined()
    expect(isLiveModule(live, figures(live, { confirmedIssues: 1 }))).toBe(false)
    expect(renderToStaticMarkup(createElement(StageBadge, { id: live, statistics: figures(live, { confirmedIssues: 2 }) }))).toBe('')
    const studio = cautioned.find(id => !LIVE_MODULE_IDS.includes(id))!
    expect(isLiveModule(studio, figures(studio))).toBe(false)
  })

  it('fails closed: without usage figures or their triage nothing is Live', () => {
    for (const module of MODULES) expect(moduleStage(module.id)?.badge, module.id).not.toBe('Live')
    expect(stage(live, { confirmedIssues: undefined })).toBeUndefined()
    expect(renderToStaticMarkup(createElement(StageBadge, { id: live }))).toBe('')
  })

  it('says on the module page that it is Live, and nothing about Live otherwise', () => {
    const page = (statistics: ModuleStatistics) => renderToStaticMarkup(createElement(ModuleDetail, { module: MODULES.find(module => module.id === statistics.module_id)!, statistics, selected: false, onToggle() {} }))
    expect(page(figures(live))).toMatch(/module-live-note"><strong>Live\.<\/strong> Ready to play live/)
    expect(page(figures(live, { confirmedIssues: 1 }))).not.toContain('module-live-note')
    expect(page(figures(MODULES.find(module => !LIVE_MODULE_IDS.includes(module.id))!.id))).not.toContain('module-live-note')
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

  it('shows nothing for a module without a reading', () => {
    expect(renderToStaticMarkup(createElement(StageBadge, { id: plain ?? 'no-such-module' }))).toBe('')
  })

  it.each([
    [9.9, undefined], [10, 'high'], [29.9, 'high'], [30, 'heavy'],
  ])('derives the tier when a release price is %s percent of a frame', (value, tier) => {
    const document = MODULE_DOCUMENTS_BY_ID.miniverb
    const resources = { ...document.resources, cpuPrice: { ...document.resources.cpuPrice!, value } }
    expect(classifyCpuCaution({ ...document, resources })?.tier).toBe(tier)
  })

  it.each(['poly8', 'tapeecho', 'syntiz'])('drops stale workload evidence for a new %s release', id => {
    const document = MODULE_DOCUMENTS_BY_ID[id]
    expect(classifyCpuCaution({ ...document, version: '99.0.0-experimental' })).toBeUndefined()
  })

  it.each([...staged, ...(plain ? [plain] : [])])('shows the stage in the %s card\'s bottom row', id => {
    const label = moduleStage(id, figures(id))?.badge ?? null
    const module = MODULES.find(item => item.id === id)!
    const card = createElement(ModuleCard, { module, statistics: figures(id), selected: false, compared: false, canCompare: true, baseline: null, onToggle() {}, onCompare() {} })
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(card), 'text/html')
    const badge = doc.querySelector('.card-bottom > .module-stage-badge')
    const title = doc.querySelector('.module-card-heading > a')!
    if (label) {
      expect(badge?.textContent).toContain(label)
      expect(badge?.id).toBe(title.getAttribute('aria-describedby'))
    } else {
      expect(badge).toBeNull()
      expect(title.hasAttribute('aria-describedby')).toBe(false)
    }
  })
})
