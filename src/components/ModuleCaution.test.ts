// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MODULES } from '../catalog/modules'
import { MODULE_DOCUMENTS_BY_ID } from '../catalog/documents'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { classifyCpuCaution, isLiveModule, MODULE_CAUTIONS, moduleStage } from '../catalog/module-cautions'
import { LibraryTools } from './LibraryTools'
import { StageBadge, ModuleCard } from './ModuleCard'

// A badge follows from a module's own CPU evidence (classifyCpuCaution), so these tests hold the rule and read which modules
// carry one from the catalogue. They once listed the badged modules and their readings by hand: every release that measured a
// module then had to edit this file, and two such pull requests open at once failed each other's checks after the first merged.
const cautioned = Object.keys(MODULE_CAUTIONS)
const staged = MODULES.filter(module => moduleStage(module.id)).map(module => module.id)
const plain = MODULES.find(module => !moduleStage(module.id))?.id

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

  it('calls a flagged module and USB Audio Studio, a module with a light reading Live, and one without a reading neither', () => {
    for (const id of [...cautioned, USB_AUDIO_MODULE]) expect(moduleStage(id)?.badge, id).toBe('Studio')
    for (const module of MODULES) {
      if (MODULE_CAUTIONS[module.id] || module.id === USB_AUDIO_MODULE) continue
      expect(moduleStage(module.id)?.badge, module.id).toBe(MODULE_DOCUMENTS_BY_ID[module.id]?.resources.cpuPrice ? 'Live' : undefined)
    }
    expect(staged.some(id => moduleStage(id)!.stage === 'live')).toBe(true)
  })

  it('withholds Live while a confirmed bug is open, on the card and in the Live filter; Studio stays', () => {
    const live = staged.find(id => moduleStage(id)!.stage === 'live')!
    expect(isLiveModule(live)).toBe(true)
    expect(moduleStage(live, 1)).toBeUndefined()
    expect(isLiveModule(live, 1)).toBe(false)
    expect(renderToStaticMarkup(createElement(StageBadge, { id: live, confirmedIssues: 2 }))).toBe('')
    expect(moduleStage(cautioned[0], 3)?.badge).toBe('Studio')
    expect(isLiveModule(cautioned[0])).toBe(false)
  })

  it('offers the Live filter as a pressed-state toggle only where the library passes one', () => {
    const tools = (extra: object) => renderToStaticMarkup(createElement(LibraryTools, { family: 'all', families: [], onFamilyChange() {}, sort: 'updated', onSortChange() {}, comparisonCount: 0, onCompare() {}, ...extra }))
    expect(tools({})).not.toContain('live-filter')
    expect(tools({ liveOnly: true, onLiveOnlyChange() {} })).toMatch(/class="live-filter" aria-pressed="true"/)
    expect(tools({ liveOnly: false, onLiveOnlyChange() {} })).toMatch(/class="live-filter" aria-pressed="false"/)
  })

  it.each(staged)('shows the badge and its accessible reason for %s', id => {
    const stage = moduleStage(id)!
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(createElement(StageBadge, { id })), 'text/html')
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

  it.each([...staged, ...(plain ? [plain] : [])])('uses the appropriate artwork indicator on the %s card', id => {
    const label = moduleStage(id)?.badge ?? null
    const module = MODULES.find(item => item.id === id)!
    const card = createElement(ModuleCard, { module, selected: false, compared: false, canCompare: true, baseline: null, onToggle() {}, onCompare() {} })
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(card), 'text/html')
    const badge = doc.querySelector('.preview-label .module-stage-badge')
    const title = doc.querySelector('.module-card-heading > a')!
    if (label) {
      expect(badge?.textContent).toContain(label)
      expect(badge?.id).toBe(title.getAttribute('aria-describedby'))
      expect(doc.querySelector('.preview-led')).toBeNull()
    } else {
      expect(badge).toBeNull()
      expect(title.hasAttribute('aria-describedby')).toBe(false)
      expect(doc.querySelector('.preview-label .preview-led')).toBeTruthy()
    }
  })
})
