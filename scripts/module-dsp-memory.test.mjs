// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dspMemory } from './module-dsp-memory.mjs'

const published = (id, version) => readFileSync(new URL('../public/octatrack-modules/' + id + '/' + version + '.mwrm', import.meta.url))

it('counts an effect from one instance on one core to its code on both and an instance in every slot', () => {
  // Mini Verb: FX2 only, the slot's 15,870-word reverb buffer per instance.
  expect(dspMemory(published('miniverb', '0.2.3-experimental'))).toEqual({ codeWords: 538, claimWords: 0, stateWords: 64, bufferWords: 15870, slots: 2, cores: 2, instances: 8, low: 538 + 64 + 15870, high: 2 * 538 + 8 * (64 + 15870) })
  // Ring SC claims 2,052 X/Y words once, whatever the instances.
  expect(dspMemory(published('ring-sc', '0.2.1-experimental'))).toMatchObject({ claimWords: 2052, instances: 16, low: 351 + 2052 + 22, high: 2 * 351 + 2052 + 16 * 22 })
})

it('counts an engine at the base\'s hook sites once on the cores its entries name, its claims included', () => {
  expect(dspMemory(published('analog-bassdrum', '0.1.7-experimental'))).toMatchObject({ codeWords: 1004, claimWords: 7552, slots: 0, cores: 2, low: 2 * 1004 + 7552, high: 2 * 1004 + 7552 })
})

it('gives null for a package without DSP code and refuses what is not a package', () => {
  expect(dspMemory(published('usb-audio-out-tracks-main-cue', '0.4.3-experimental'))).toBeNull()
  expect(() => dspMemory(Buffer.alloc(80))).toThrow(/MWRM/)
})
