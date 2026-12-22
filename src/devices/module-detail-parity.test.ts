import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import dspCosts from '../../sdk/machines/octatrack/dsp-costs.json'
import { ModuleDetail } from '../components/ModuleDetail'
import { AVAILABLE_MODULES, listedModules } from '../catalog/availability'
import { MODULES } from '../catalog/modules'
import { digiMatchesQuery } from '../catalog/module-search'
import { communityModule } from '../community/modules'
import { MODULE_DOCUMENTS_BY_ID, PORT_AUTHORS } from '../catalog/documents'
import { CommunityContext, emptySession } from '../community/context'
import type { Session } from '../community/api'
import { DigiModDetail } from './DigiModDetail'
import { DIGI_MODS, digiModuleDocument } from './digi-mods'
import { DEVICES_BY_ID } from './registry'

const noop = () => {}
const member: Session = { available: true, admin: false, user: { id: 'member', displayName: 'Member', username: 'member', verified: true } }
function render(page: ReactNode, session = emptySession) {
  return renderToStaticMarkup(createElement(CommunityContext.Provider, { value: { session, developer: null, catalog: [], refresh: async () => {}, refreshDeveloper: async () => {} } }, page))
}
function digiPage(mod: typeof DIGI_MODS[number], selected = false) {
  return createElement(DigiModDetail, { device: { ...DEVICES_BY_ID[mod.device], id: mod.device }, mod, selected, onToggle: noop })
}

describe('module detail parity across machines', () => {
  it('uses the OT page structure for every Digi module, with community actions and the complete guide', () => {
    const ot = render(createElement(ModuleDetail, { module: AVAILABLE_MODULES[0], selected: false, onToggle: noop }))
    for (const mod of DIGI_MODS) {
      const html = render(digiPage(mod))
      for (const markup of [
        'class="module-page-actions"', 'class="button button-quiet module-issue-action"', 'Works for me', 'class="detail-works-summary"', 'Across versions',
        'class="detail-hero detail-hero-with-resources"', 'class="module-resource-summary"',
        'Reviews &amp; discussion', 'role="tablist" aria-label="Module information"',
        'id="tab-Overview" aria-selected="true"', 'id="tab-Previews" aria-selected="false"',
        'id="tab-Discussion" aria-selected="false"', 'id="tab-Changelog" aria-selected="false"', 'id="tab-Issues" aria-selected="false"', 'role="tabpanel" aria-labelledby="tab-Overview"',
        'class="module-showcase"', 'Screenshots', 'class="community-signals"',
        'Join the discussion', 'class="module-guide"', 'About &amp; credits',
        'Controls &amp; defaults', 'How to use it', 'Technical details &amp; safety', 'class="issue-report',
      ]) {
        expect(ot).toContain(markup)
        expect(html, mod.device + '/' + mod.id).toContain(markup)
      }
      expect(html).toContain('aria-label="Bookmark ' + mod.device + '-' + mod.id + '"')
      expect(html).toContain('href="#' + mod.device + '"')
      expect(html).toContain('aria-selected="true"')
      expect(html).not.toContain('comments-section')
      expect(html).toContain('Sign in')
    }
  })

  it('shows each module’s complete documentation and declared defaults without borrowing OT content', () => {
    for (const mod of DIGI_MODS) {
      const document = digiModuleDocument(mod), html = render(digiPage(mod, true))
      expect(html).toContain(renderToStaticMarkup(createElement('p', null, document.presentation.overview)))
      expect(html).toContain('Find it on your ' + DEVICES_BY_ID[mod.device].name)
      expect(html).toContain(document.version)
      expect(html).toContain('/sdk/' + mod.device + '/modules/' + mod.id + '/' + document.tests.report)
      // Each control's text as React escapes it inside the page's <dd>: quotes and angle brackets too, not only &.
      for (const control of document.controls) expect(html).toContain(renderToStaticMarkup(createElement('dd', null, control.doc)).slice(4, -5))
      expect(html).toContain('Added to configuration')
      expect(html).not.toContain('Find it on your Octatrack')
      expect(html).not.toContain('adjust on your Octatrack')
    }
  })

  it.each([
    'airwindows-chorus', 'fet76', 'flanger', 'fuzzbox', 'lofi2', 'mackity', 'midiverb',
    'phaser', 'transient', 'tuned-comb', 'vca160', 'vibrato',
  ])('shows the original %s byline on Digitakt II while reports still go to the maintainer', id => {
    const original = MODULES.find(module => module.id === id)!
    const mod = DIGI_MODS.find(module => module.device === 'digitakt-ii' && module.id === id)!
    const html = render(digiPage(mod))
    expect(mod.author).toBe(original.authorName)
    expect(mod.repository).toBe(original.authorUrl)
    expect(mod.contributors ?? []).toEqual(original.contributors ?? [])
    expect(html).toContain('by ' + original.authorName + ' ↗')
    expect(html).not.toContain('by Jannik')
    expect(html).not.toContain('Support the creator on Ko-fi')
    expect(digiModuleDocument(mod).author.credits.join(' ')).not.toMatch(/repeat98|Jannik|\bport\b/i)
    expect(digiMatchesQuery(mod, original.authorUrl.split('/').pop()!)).toBe(true)
    expect(digiMatchesQuery(mod, 'Jannik')).toBe(false)
    expect(communityModule('digitakt-ii-' + id)).toMatchObject({
      author: 'repeat98', authorName: original.authorName, maintainers: ['repeat98'],
    })
    expect(html).toContain('For @repeat98')
  })

  it('uses Sam Banks’ byline for the Digitakt II Verberation draft', () => {
    expect(PORT_AUTHORS['digitakt-ii-verberation']).toEqual({ github: 'sambanks', name: 'Sam Banks' })
  })

  it.each(['resonator', 'scat-johnson'])('keeps the original %s author without a separate port credit', id => {
    const mod = DIGI_MODS.find(module => module.device === 'digitakt-ii' && module.id === id)!
    const html = render(digiPage(mod))
    expect(html).toContain('by Jannik Aßfalg ↗')
    expect(html).toContain('Support the creator on Ko-fi')
    expect(digiModuleDocument(mod).author.credits.join(' ')).not.toMatch(/\bport\b/i)
  })

  it('credits STRING’s developer separately from the author of the work it follows', () => {
    const mod = DIGI_MODS.find(mod => mod.device === 'digitakt' && mod.id === 'digistring')!
    const html = render(digiPage(mod))
    expect(html).toContain('by Alez22')
    expect(html).toContain('href="https://github.com/Alez22/digistring"')
    expect(html).toContain('soejrd — Sophie for Digitakt, whose RAM addresses and pitch lookup STRING follows.')
    expect(html).toContain('For @Alez22')
    expect(html).not.toContain('>by soejrd')
    expect(html).not.toContain('For @soejrd')
  })

  it('keeps missing processor measurements distinct from zero load', () => {
    const html = render(digiPage(DIGI_MODS[0]))
    for (const label of ['CPU', 'DSP core']) {
      expect(html).toContain('role="img" aria-label="' + label + ' relative load: Not measured"')
    }
    expect(html).toContain('CPU and DSP load have no separate measurements yet.')
    expect(html).toContain('role="meter" aria-label="Memory relative load"')
    expect(html).not.toContain('aria-valuenow="0"')
  })

  it('shows what the base charges for an Octatrack effect, with its average and both evidence records', () => {
    const module = AVAILABLE_MODULES.find(module => module.id === 'euclid')!
    const price = MODULE_DOCUMENTS_BY_ID[module.id].resources.cpuPrice!
    const html = render(createElement(ModuleDetail, { module, selected: false, onToggle: noop }))
    expect(html).toMatch(/role="meter" aria-label="CPU cost" aria-valuemin="0" aria-valuemax="100" aria-valuenow="3.7" aria-valuetext="3.7% of an audio frame[^"]*what the base charges/)
    expect(html).toContain('Measured · first slot')
    expect(html).toContain('/blob/main/sdk/octatrack/modules/euclid/evidence/frame-cost.json"')
    expect(html).toContain(price.value + '% of an audio frame on average (Measured · ' + price.date + ')')
    expect(html).toContain('/blob/main/sdk/octatrack/modules/euclid/' + price.source + '"')
  })

  it.each([
    ['poly8', 'heavy', 'Studio', 'one POLY8 track with repeated trigs'],
    ['output-matrix', 'high', 'Studio', '13.1 percentage points of audio-frame load added with ALL routes in MATRIX mode'],
  ])('shows the %s Studio notice and workload on its module page', (id, tier, badge, workload) => {
    const module = listedModules().find(module => module.id === id)! // POLY8 is paused but keeps its page
    const html = render(createElement(ModuleDetail, { module, selected: false, onToggle: noop }))
    const notice = html.match(/<p class="module-caution"[^>]*>[\s\S]+?<\/p>/)?.[0]
    expect(notice).toContain('data-tier="' + tier + '"')
    expect(notice).toContain('<strong>' + badge + '.</strong>')
    expect(notice?.toLowerCase()).toContain(workload.toLowerCase())
  })

  it('renders all three Octatrack dials and uses an unscaled outline for kilobyte values', () => {
    const module = AVAILABLE_MODULES.find(module => module.id === 'lofi2')!
    const dsp = dspCosts.packages.find(entry => entry.id === module.id)!.cycles
    const memory = MODULE_DOCUMENTS_BY_ID[module.id].tests.qualification!.memory
    const html = render(createElement(ModuleDetail, { module, selected: false, onToggle: noop }))
    expect(html).toContain('+10.3 percentage points of DSP core load')
    expect(html).toContain('Measured · T1–4')
    expect(html).toContain(dsp + ' cycles') // what the base charges comes first, the load reading beside it
    expect(html).toContain('cycles/sample · Hardware-based')
    expect(html).toContain('11.926 kilobytes at the supported instance limit')
    expect(html).toContain('11.926 kB')
    expect(html).toContain('Accounted total')
    expect(html).toContain('/blob/main/src/engine/assets/octatrack-module-packages.json"')
    expect(html).toContain('/blob/main/sdk/octatrack/modules/lofi2/' + memory.report + '"')
    expect(html).toContain('role="meter" aria-label="DSP charge" aria-valuemin="0" aria-valuemax="100" aria-valuenow="20"')
    const gauges = html.match(/<dl class="module-resource-gauges">([\s\S]+?)<\/dl>/)![1]
    expect(gauges.match(/class="resource-gauge-track"/g)).toHaveLength(3)
    expect(gauges.match(/role="meter"/g)).toHaveLength(2)
    const memoryGauge = gauges.split('resource-gauge resource-gauge-memory')[1]
    expect(memoryGauge).toContain('data-unscaled="true"')
    expect(memoryGauge).not.toContain('class="resource-gauge-fill"')
  })

  it('offers the report form on both Digi machines with public delivery, private configuration, and machine-specific fields', () => {
    for (const machine of ['digitakt', 'digitone'] as const) {
      const mod = DIGI_MODS.find(mod => mod.device === machine && mod.id === { digitakt: 'digiperform', digitone: 'kitbank' }[machine])!
      const html = render(digiPage(mod), member)
      for (const name of ['title', 'model', 'flash', 'os', 'moduleVersion', 'steps', 'expected', 'actual']) {
        expect(html).toContain('name="' + name + '"')
      }
      expect(html).toContain('What happened?')
      expect(html).toContain('Steps to reproduce <span>Optional')
      expect(html).toContain('Post report')
      expect(html).toContain('href="#forum?category=issues"')
      expect(html).toContain('configuration, build fingerprint and any attached log stay private')
      const version = digiModuleDocument(mod).version
      expect(html).toContain('name="moduleVersion" value="' + version + '"')
      const osOptions = html.match(/<select name="os"[^>]*>([\s\S]*?)<\/select>/)![1]
      for (const release of DEVICES_BY_ID[machine].firmware!.releases) expect(osOptions).toContain('>' + release + '</option>')
      expect(osOptions).not.toContain(machine === 'digitakt' ? '>1.44</option>' : '>1.53</option>')
      expect(html).not.toContain('type="file"')
      expect(html).not.toContain('3. Attach the device log')
    }
  })
})
