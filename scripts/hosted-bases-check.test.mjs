// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { missingHosted, requiredHosted, stockEntry } from './hosted-bases-check.mjs'
import { hostedPins } from '../src/engine/elekloader/hosted-pins.ts'
import { STEP_IDENTITIES } from '../src/engine/elekloader/base-step.ts'
import { buildLayout, layoutIdentity } from '../src/engine/elekloader/base-variants.ts'

const entry = item => ({ machine: item.machine, identity: item.identity, sha256: item.identity, size: 1, file: 'f', ...hostedPins.find(pin => pin.identity === item.identity), ...(item.stock ? { stock: true } : {}), ...(item.step ? { step: true } : {}) })

describe('every base release provides its hosted files', () => {
  const required = requiredHosted()
  it('asks for this checkout’s base, its step base and the Octatrack OS', () => {
    expect(required.map(item => item.identity)).toEqual(expect.arrayContaining([layoutIdentity(buildLayout()), STEP_IDENTITIES[buildLayout(undefined, true)]]))
    expect(required.filter(item => item.stock).map(item => item.machine)).toEqual(expect.arrayContaining(['octatrack', 'digitakt', 'digitone', 'analog-rytm-mkii', 'model-cycles']))
  })
  it('leaves out machines whose downloads are off', () => {
    expect(required.some(item => item.machine === 'digitakt-ii' || item.machine === 'analog-four-mkii')).toBe(false)
  })
  it('passes a complete manifest and names what an older one lacks', () => {
    expect(missingHosted({ schema: 1, images: required.map(entry) }, required)).toEqual([])
    const older = required.filter(item => item.stock || item.step).map(entry)
    expect(missingHosted({ schema: 1, images: older }, required).map(item => item.what)).toEqual([required[0].what])
  })
  it('requires independently built bytes for the normal and intermediate releases', () => {
    for (const item of required.filter(i => !i.stock)) {
      expect(missingHosted({ images: [{ ...entry(item), sha256: 'a'.repeat(64) }] }, [item])).toEqual([item])
      expect(missingHosted({ images: [{ ...entry(item), size: 2 }] }, [item])).toEqual([item])
    }
  })
  it('does not count a stock file as a base image of the same hash', () => {
    const [base] = required
    expect(missingHosted({ images: [{ ...entry(base), stock: true }] }, [base])).toEqual([base])
  })
})

describe('a stock OS file to publish', () => {
  it('is refused unless it is a release some machine builds from', () => {
    expect(() => stockEntry(new Uint8Array([1, 2, 3]))).toThrow(/Not an unmodified OS file/)
  })
})
