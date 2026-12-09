import { publishedUsbAudioPackage } from '../config/published-usb-audio.fixture'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MODULE_DOCUMENTS_BY_ID } from '../catalog/documents'
import MACHINE_MODULES from '../catalog/machine-modules.json'
import { FirmwareFeedbackDialog } from '../components/FirmwareFeedbackDialog'
import { ModuleUsageInstructions } from '../components/ModuleUsageInstructions'
import { builtModules, downloadedMachine, downloadedReportContext } from './build-follow-up'
import { catalogModules } from './configuration-report'
import { downloadedModuleGuide } from './downloaded-module-guide'
import { moduleMediaDocument } from './module-media'

describe('downloaded module guides', () => {
  it('resolves real usage and every media item for current OT and machine-qualified Digi versions', () => {
    const ids = [...Object.keys(MODULE_DOCUMENTS_BY_ID), ...MACHINE_MODULES.modules.map(module => module.machine + '-' + module.id)]
    for (const module of builtModules(ids)) {
      const guide = downloadedModuleGuide(module)!
      expect(guide, module.id).toBeDefined()
      expect(guide.summary, module.id).toBeTruthy()
      expect(guide.steps.length, module.id).toBeGreaterThan(0)
      expect(guide.screenshots.every(item => item.captureType !== 'audio')).toBe(true)
      expect(guide.audio.every(item => item.captureType === 'audio')).toBe(true)
      expect([...guide.screenshots, ...guide.audio].map(item => item.path).sort()).toEqual(moduleMediaDocument(module.id)!.media.map(item => item.path).sort())
    }
    const [digitakt, digitone] = builtModules(['digitakt-digiperform', 'digitone-kitbank'])
    expect(downloadedModuleGuide(digitakt)?.thumbnail).toContain('/digitakt-digiperform/' + digitakt.version + '/')
    expect(downloadedModuleGuide(digitone)?.thumbnail).toContain('/digitone-kitbank/' + digitone.version + '/')
  })
  it('does not substitute current instructions or screenshots for an older or unknown build', () => {
    expect(downloadedModuleGuide({ id: 'miniverb', name: 'Mini Verb', version: '0.1.1-experimental' })).toBeUndefined()
    expect(downloadedModuleGuide({ id: 'unknown', name: 'Unknown', version: '1.0.0' })).toBeUndefined()
    const [verb] = builtModules(['miniverb'])
    const guide = downloadedModuleGuide(verb)!
    expect(guide.screenshots[guide.initialScreenshot]).toMatchObject({ otUi: { shows: 'controls' } })
    expect(guide.steps.at(-1)?.text).toContain('TONE 64 is neutral')
    expect(guide.screenshots[guide.initialScreenshot].caption).toContain('raise MIX to hear the reverb')
  })
  it('uses a module’s own longer usage instructions where no short test exists', () => {
    const [module] = builtModules(['usb-audio-out-tracks-main-cue'])
    const document = MODULE_DOCUMENTS_BY_ID[module.id]
    const guide = downloadedModuleGuide(module)!
    expect(guide.steps.map(step => step.text)).toEqual(document.presentation.usage)
    if (publishedUsbAudioPackage) {
      expect(guide.screenshots.map(item => item.path.split('/').pop()).sort()).toEqual(['ot-inputs.png', 'ot-outbox-pairs.png', 'ot-settings.png', 'ot-track-tap.png', 'ot-usb-audio.png'])
    } else {
      expect(guide.screenshots).toEqual([])
      expect(guide.noUiReason).toBeTruthy()
      expect(guide.noUiReason).not.toMatch(/reviewer/i)
    }
  })
  it('gives longer guides titled first tests without losing their full instructions', () => {
    for (const module of builtModules(['vector', 'synth'])) {
      const guide = downloadedModuleGuide(module)!
      expect(guide.hasQuickTest, module.id).toBe(true)
      expect(guide.steps.every(step => step.title && step.text), module.id).toBe(true)
      expect(guide.steps.length, module.id).toBeLessThanOrEqual(5)
      const html = renderToStaticMarkup(createElement(ModuleUsageInstructions, { module, steps: guide.usage }))
      expect(html, module.id).toContain('Quick test')
      expect(html, module.id).toContain('Full instructions &amp; more controls')
      for (const step of guide.usage) expect(html, module.id).toContain(renderToStaticMarkup(createElement('li', null, step)))
    }
    const [vector, synth] = builtModules(['vector', 'synth'])
    expect(downloadedModuleGuide(vector)?.steps.map(step => step.text).join(' ')).toContain('double-tap SRC, choose VECTOR')
    expect(downloadedModuleGuide(synth)?.steps.map(step => step.text).join(' ')).toContain('No sample is needed')
  })
})

function render(modules = builtModules(['miniverb', 'tapeecho', 'euclid', 'repitch']), pendingIds?: string[], extra: Partial<Parameters<typeof FirmwareFeedbackDialog>[0]> = {}) {
  return renderToStaticMarkup(createElement(FirmwareFeedbackDialog, {
    build: { machine: 'Octatrack', os: '1.40C', install: 'usb', modules }, inline: true, pendingIds,
    onConfirm: async () => {}, onReport: () => {}, onLater: () => {}, onStopReminders: () => {}, ...extra,
  }))
}

describe('downloaded firmware overview', () => {
  it('keeps completed companions available and teaches the selected module in the same overlay', () => {
    const html = render(undefined, ['tapeecho'])
    for (const module of builtModules(['miniverb', 'tapeecho', 'euclid', 'repitch'])) {
      expect(html).toContain('data-module="' + module.id + '"')
    }
    expect(html).toContain(builtModules(['miniverb'])[0].version)
    expect(html).toContain('Feedback saved')
    expect(html).toContain('Mini Verb main FX2 page')
    expect(html).toContain('Try it')
    expect(html).toContain('Enlarge Mini Verb screenshot')
    expect(html).toContain('More steps and controls')
    expect(html).toContain('Next: Tape Echo')
    expect(html).toContain('Change or undo')
    expect(html).not.toMatch(/<a\s/)
    expect(html).not.toContain('Select all')
  })
  it('keeps feedback possible with the exact old version while explaining missing historical guidance', () => {
    const html = render([{ id: 'miniverb', name: 'Mini Verb', version: '0.1.1-experimental' }])
    expect(html).toContain('The guide for version 0.1.1-experimental')
    expect(html).toContain('Mini Verb: works for me')
    expect(html).toContain('Report an issue with Mini Verb')
    expect(html).not.toContain('module-media/')
    expect(html).not.toContain('TONE 64')
  })
  it('shows two real captures and keeps the artwork only in the module chooser', () => {
    const html = render(builtModules(['miniverb']))
    expect(html.match(/aria-roledescription="slide"/g)).toHaveLength(2)
    expect(html.match(/class="firmware-feedback-thumbnail"/g)).toHaveLength(1)
    expect(html).toContain('media/ot-location.png')
    expect(html).toContain('media/ot-controls.png')
    expect(html).toContain('Screenshots 1–2 of 2')
    expect(html).not.toContain('aria-label="Next screenshot"')
  })
  it('names the carousel, individual captures and keyboard navigation for larger galleries', () => {
    const html = render(builtModules(['digitakt-ram-machines']))
    expect(html).toContain('aria-roledescription="carousel" aria-label="RAM Record and Playback screenshots"')
    expect(html.match(/aria-roledescription="slide"/g)).toHaveLength(2)
    expect(html).toContain('Screenshots 1–2 of 8')
    expect(html).toContain('aria-label="Previous screenshot"')
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('aria-label="Next screenshot"')
    expect(html).toContain('Use ← / → to browse.')
    expect(html).toContain('Home / End jumps to the first / last screen.')
    expect(html).toContain('role="status" aria-atomic="true"')
  })
})

describe('reporting the whole downloaded set', () => {
  const props = { inline: true, onConfirm: async () => {}, onReport: () => {}, onLater: () => {}, onStopReminders: () => {} }
  const html = (modules: ReturnType<typeof builtModules>, onReportSet?: () => void) => renderToStaticMarkup(createElement(FirmwareFeedbackDialog, { ...props, build: { machine: 'Analog Rytm', os: '1.74', modules }, onReportSet }))
  it('offers it beside the per-module report when the set has more than one module', () => {
    const rytm = builtModules(['analog-rytm-mkii-analog-bd', 'analog-rytm-mkii-loop-sync'])
    expect(rytm).toHaveLength(2)
    expect(html(rytm, () => {})).toContain('aria-label="Not sure which module? Report the whole set"')
    expect(html(rytm)).not.toContain('Report the whole set')
    expect(html(rytm.slice(0, 1), () => {})).not.toContain('Report the whole set')
  })
  it('names the build’s machine from its modules and hands the report every module at its downloaded version', () => {
    const build = { machine: 'Analog Rytm', os: '1.74', modules: builtModules(['analog-rytm-mkii-analog-bd', 'analog-rytm-mkii-loop-sync']) }
    expect(downloadedMachine(build)).toBe('analog-rytm-mkii')
    expect(downloadedMachine({ machine: 'Octatrack', os: '1.40C', modules: builtModules(['miniverb']) })).toBe('octatrack')
    const context = downloadedReportContext(build)
    expect(catalogModules('analog-rytm-mkii', context.configurations[0].modules).map(module => [module.id, module.version])).toEqual(build.modules.map(module => [module.id, module.version]))
  })
})

describe('what the overview says for each install path', () => {
  const modules = builtModules(['miniverb', 'poly8'])
  it('tells a kept USB sync it is already on the unit and never sends it to OS UPGRADE', () => {
    const html = render(modules)
    expect(html).toContain('On your Octatrack now')
    expect(html).not.toContain('OS UPGRADE')
    expect(html).not.toContain('.bin')
    expect(html).not.toContain('OS 1.40C')
  })
  it('opens a fresh card file or firmware on its install steps, with the way back to stock', () => {
    const card = render(modules, undefined, { build: { machine: 'Octatrack', os: '1.40C', install: 'card', modules }, startWithInstall: true })
    expect(card).toContain('Put the set on your card')
    expect(card).toContain('MODWERK0.SET')
    expect(card).toContain('Back to stock, any time.')
    expect(card).toContain('It’s on my Octatrack: show my modules')
    const syx = render(builtModules(['digitakt-digistring']), undefined, { build: { machine: 'Digitakt', os: '1.54', modules: builtModules(['digitakt-digistring']) }, startWithInstall: true })
    expect(syx).toContain('Flash your Digitakt')
    expect(syx).toContain('OS 1.54')
  })
  it('marks Stable and Studio modules with the reason, as the module page does', () => {
    const statistics = modules.map(module => ({ module_id: module.id, average: null, count: 0, likes: 0, downloads: 0, downloadsStarted: null, confirmedIssues: 0 }))
    const html = render(modules, undefined, { statistics })
    expect(html).toContain('1 Stable')
    expect(html).toContain('1 Studio')
    expect(html).toContain('picked for the stage')
    // Without issue figures Stable is withheld (moduleStage), Studio is not.
    expect(render(modules)).not.toContain('1 Stable')
  })
  it('lets the member stop reminders only while modules still wait, and ends on Done', () => {
    expect(render(modules)).toContain('>Don’t ask again</button>')
    expect(render(modules, [])).not.toContain('Don’t ask again')
    expect(render(builtModules(['miniverb']))).toContain('>Done</button>')
    expect(render(modules)).toContain('aria-label="Close, remind me tomorrow"')
  })
})
