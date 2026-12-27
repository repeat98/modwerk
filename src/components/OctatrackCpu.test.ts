import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { tracksBesideFirst } from '../catalog/octatrack-resource-measurements'
import { USB_AUDIO_MODULE } from '../config/usb-audio'
import { SetCpuNotice } from './OctatrackCpu'

// Figures held here, so a module that measures a new curve does not change what these tests expect: the base's stock share and the dearest
// synths of 25 December 2026, one of the older curves, and POLY8.
vi.mock('../../sdk/machines/octatrack/frame-costs.json', () => ({ default: {
  stock: { trackStock: 4.8, line: 110, reserveBySteps: [32.2, 53.5, 63.4, 68.3, 73, 75.3, 79.3, 82.7, 87.1], reserveMargin: 8, reserveFloor: 60, trackPlay: 2.6 },
  costs: Object.fromEntries(Object.entries({ synth: [17.4, 0, 6.4], 'cx-osc': [18.9, 9, 0], ungemach: [27.1, 27.1, 0], amiga: [27.7, 4, 0], poly8: [51, 51, 0] })
    .map(([id, [first, each, rest]]) => [id, { first, each, rest }])),
} }))

const notice = (ids: string[], more: { off?: string[]; synced?: boolean } = {}) =>
  renderToStaticMarkup(createElement(SetCpuNotice, { ids, off: [], ...more })).replace(/^.*?<\/ul>/s, '').replace(/<[^>]+>/g, '')

describe('what a set’s synths leave room for', () => {
  // Worked out from status.c's modwerk_status_pick_busy on a pattern that never played: the ladder + first - a sample's 4.8 + rest, under 110.
  it.each([['synth', 8], ['cx-osc', 8], ['ungemach', 8], ['amiga', 7], ['poly8', 2], ['unmeasured', -1]])('%s goes in beside up to %i tracks', (id, tracks) => {
    expect(tracksBesideFirst(id)).toBe(tracks)
  })

  it('says it before the sync', () => {
    expect(notice(['synth', 'cx-osc'])).toBe('FM Synth or Cx Osc fits on a Part even with samples on the other seven tracks. Effects take room too, and the Octatrack may block a second synth.')
    expect(notice(['ungemach'])).toMatch(/^Ungemach fits on a Part even with samples on the other seven tracks\. Effects take room too\.$/i)
    expect(notice(['synth', 'poly8'])).toMatch(/^FM Synth fits .* seven tracks\. POLY8 fits only with 2 tracks in use or fewer\. Effects take room too, /)
    expect(notice(['ungemach', 'synth'], { off: ['synth'] })).not.toContain('FM Synth') // off costs nothing and can't be picked
    expect(notice(['synth', USB_AUDIO_MODULE], { off: [USB_AUDIO_MODULE] })).toMatch(/^FM Synth fits /) // no stream to warn about
    expect(notice(['output-matrix'])).toBe('On a busy pattern, the Octatrack may block a machine or effect, or silence one that’s playing.')
  })

  it('names no synth that fits beside USB Audio, whose stream stretches the load', () => {
    expect(notice(['synth', 'amiga', USB_AUDIO_MODULE])).toMatch(/^Plan on one of these synths per Part\. While USB Audio is streaming, /)
    expect(notice(['synth', 'amiga', USB_AUDIO_MODULE])).not.toContain('fits')
  })

  it('recommends no USB Audio layout while the table prices every stream the same', () => {
    expect(notice([USB_AUDIO_MODULE])).toBe('While USB Audio is streaming, the Octatrack may block a machine or effect, or silence one that’s playing.')
  })
})
