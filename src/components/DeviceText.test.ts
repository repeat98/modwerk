import { expect, it } from 'vitest'
import { deviceTextParts } from './DeviceText'

const labels = (text: string) => deviceTextParts(text).flatMap(part => typeof part === 'string' ? [] : [part.label])

it('marks the instrument labels in a module caption', () => {
  const text = 'Fuzzbox chosen in FX1 SETUP, after the stock effects, with MODE on knob A (here OCTV) and SPUT on knob C.'
  expect(labels(text)).toEqual(['FX1 SETUP', 'MODE', 'OCTV', 'SPUT'])
  expect(deviceTextParts(text).map(part => typeof part === 'string' ? part : part.label).join('')).toBe(text)
  expect(labels('Fuzzbox\'s main page on FX1: DIST, TONE, VOL and MIX.')).toEqual(['FX1', 'DIST', 'TONE', 'VOL', 'MIX'])
})

it('keeps a menu path and a key combo together', () => {
  expect(labels('Open PROJ › MODWERK › MODULES, then PROJ > MODWERK.')).toEqual(['PROJ › MODWERK › MODULES', 'PROJ > MODWERK'])
  expect(labels('Press FUNC + A on SEND FX, here BD ANALOG.')).toEqual(['FUNC', 'SEND FX', 'BD ANALOG'])
})

it('leaves abbreviations, URLs, lowercase text and single capitals alone', () => {
  expect(labels('See total CPU, DSP load over USB MIDI on the MKII.')).toEqual([])
  expect(labels('Highlight USB AUDIO, then AUDIO CC IN in MIDI CONTROL.')).toEqual(['USB AUDIO', 'AUDIO CC IN', 'MIDI CONTROL'])
  expect(labels('Read https://example.com/FX1/SETUP first')).toEqual([])
  expect(deviceTextParts('turn the knob a little')).toEqual(['turn the knob a little'])
  expect(labels('Set knob A to 1–4.')).toEqual([])
})
