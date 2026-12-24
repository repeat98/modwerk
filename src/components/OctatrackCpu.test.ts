import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { firstMachinesThatFit } from '../catalog/octatrack-resource-measurements'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { SetCpuNotice } from './OctatrackCpu'

// The table of 24 December 2026, held here so a module that measures a new curve does not change what these tests expect.
vi.mock('../../sdk/machines/octatrack/frame-costs.json', () => ({ default: {
  stock: { trackStock: 7, line: 110, reserveBySteps: [37.1, 64.2, 70, 75.3, 79.8, 84.6, 90.5, 95.8, 101], reserveMargin: 8, reserveFloor: 60, trackPlay: 2.6 },
  costs: Object.fromEntries(Object.entries({ synth: [17.4, 0, 6.4], syntiz: [18.6, 5.5, 0], 'cx-osc': [20.2, 9, 0], grain: [16.1, 8.6, 0.4],
    'analog-bassdrum': [24.4, 8.2, 0], amiga: [26.6, 4, 0], ungemach: [27.1, 27.1, 0] }).map(([id, [first, each, rest]]) => [id, { first, each, rest }])),
} }))

const LIGHTER = ['synth', 'syntiz', 'cx-osc', 'grain'], ALL = [...LIGHTER, 'analog-bassdrum', 'amiga', 'ungemach']
const notice = (ids: string[], more: { off?: string[]; synced?: boolean } = {}) =>
  renderToStaticMarkup(createElement(SetCpuNotice, { ids, off: [], ...more })).replace(/^.*?<\/ul>/s, '').replace(/<[^>]+>/g, '')

describe('what a set’s synths leave room for', () => {
  // Each row is what status.c's own pick check answered on a computer for these figures.
  it.each([
    [4, 4, ['synth'], LIGHTER], [8, 8, ['synth'], []], [8, 8, [], []],
    [4, 4, [], ALL], [4, 6, [], LIGHTER], [4, 8, [], ['synth', 'syntiz', 'grain']], [2, 8, ['synth'], ['grain']], [1, 1, [], ALL],
  ])('with %i tracks on one step and %i in all, up to base 0.8.10', (busiest, tracks, running, fit) => {
    expect(firstMachinesThatFit(ALL, running, busiest, tracks, '0.8.10')).toEqual(fit)
  })

  // Worked out from status.c's modwerk_status_pick_busy: `rest` counts for the pick that wakes the module, not for one that is only installed.
  it.each([
    [4, 4, ALL], [8, 8, []], [4, 6, LIGHTER], [4, 8, ['syntiz', 'grain']], [2, 8, ['syntiz', 'cx-osc', 'grain']],
  ])('with %i tracks on one step and %i in all, from base 0.8.11 on', (busiest, tracks, fit) => {
    for (const base of ['0.8.11', '0.9']) expect(firstMachinesThatFit(ALL, ['synth'], busiest, tracks, base)).toEqual(fit)
  })

  it('says it before the sync', () => {
    expect(notice(['synth', 'syntiz', 'cx-osc', 'poly8'])).toBe('Plan on one of these synths per Part. With four tracks in use, FM Synth, SYNTIZ, or Cx Osc fits; with eight, often none. Let the pattern play for five seconds before you pick one, so the Octatrack can measure it.')
    expect(notice(['amiga'])).toMatch(/^With four tracks in use, Amiga fits; with eight, often none\./)
    expect(notice(['amiga', 'synth'], { off: ['synth'] })).toMatch(/^With four tracks in use, Amiga fits;/) // off costs nothing and can't be picked
    expect(notice(['poly8'])).toMatch(/^With four tracks in use, often none fits\./)
    expect(notice(['output-matrix'])).toBe('On a busy pattern, the Octatrack may block a machine or effect, or silence one that’s playing.')
  })

  it('says after the sync what to do about CPU FULL', () => {
    expect(notice(['amiga'], { synced: true })).toMatch(/CPU FULL on a pattern you haven’t played yet\? Let it play for five seconds and pick again\. Otherwise resample the sound and play the sample\.$/)
  })

  it('names no synth that fits beside USB Audio, whose stream stretches the load', () => {
    expect(notice(['synth', 'amiga', USB_AUDIO_MODULE])).toMatch(/^Plan on one of these synths per Part\. While USB Audio is streaming, /)
    expect(notice(['synth', 'amiga', USB_AUDIO_MODULE])).not.toContain('fits')
  })

  it('recommends no USB Audio layout while the table prices every stream the same', () => {
    expect(notice([USB_AUDIO_MODULE])).toBe('While USB Audio is streaming, the Octatrack may block a machine or effect, or silence one that’s playing.')
  })
})
