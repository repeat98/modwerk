import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BUILDER_CATALOG, MACHINE_DEVICE, planBuild, prepareBuild, type Builder } from './machine-build'
import { storageBudget, storageProblem } from './mod-storage-budget'
import { ModError } from '../elektron/module-package'
import { allocate, type Decl } from '../elektron/store'
import type { Pin } from '../elektron/builder-catalog'

const RYTM = 'analog-rytm-mkii', DEVICE = MACHINE_DEVICE[RYTM], OS = '1.74', NAME = 'Analog Rytm MKII'
const budget = (ids: string[]) => storageBudget(DEVICE, planBuild(RYTM, OS, ids))
const sound = (ids: string[]) => budget(ids)?.scopes.find(scope => scope.scope === 'sound')

// The decls the builder hands allocate(), read from the pinned package itself rather than the catalog's sums.
const decls = (pin: Pin): Decl[] => (JSON.parse(readFileSync('vendor/elekloader/catalog/' + pin.file, 'utf8')).storage ?? [])
  .map((field: { sym: string; scope: string; bits: number }) => [pin.id, field.sym, field.scope, field.bits] as Decl)
function builderRefuses(ids: string[]) {
  const plan = planBuild(RYTM, OS, ids)
  try {
    allocate(null, [plan.core!, ...plan.mods].flatMap(decls), DEVICE, plan.core!.version)
    return false
  } catch (error) {
    if (error instanceof ModError && /bits of (sound|kit|global) storage/.test(error.message)) return true
    throw error
  }
}

describe('mod storage before a build', () => {
  it('counts the base variant’s own sound fields: 3 with a voice machine, 10 with a send effect', () => {
    expect(sound(['analog-bd', 'sample-layer', 'lfo-rnd'])).toEqual({ scope: 'sound', used: 59, room: 56, users: [
      { title: 'the base', bits: 3 }, { title: 'Sample Layer', bits: 40 }, { title: 'LFO RND', bits: 16 }] })
    expect(sound(['chorus', 'sample-layer', 'midi-engine'])?.used).toBe(59)
    expect(sound(['sample-layer', 'midi-engine'])).toMatchObject({ used: 49, room: 56 })
  })

  it('refuses a set that does not fit, naming who takes what', () => {
    expect(storageProblem(budget(['analog-bd', 'sample-layer', 'lfo-rnd']), NAME)).toBe('Sound storage is full: this set needs 59 bits per sound '
      + '(the base 3, Sample Layer 40, LFO RND 16) and the Analog Rytm MKII keeps 56. Remove a module to build.')
    expect(storageProblem(budget(['sample-layer', 'lfo-rnd']), NAME)).toBeUndefined()
    expect(storageProblem(undefined, NAME)).toBeUndefined()
  })

  it('knows the bits of every Rytm core and package the catalog pins', () => {
    const rytm = [...BUILDER_CATALOG.cores, ...BUILDER_CATALOG.mods].filter(pin => pin.device === DEVICE)
    expect(rytm.length).toBeGreaterThan(10)
    expect(rytm.filter(pin => !pin.storageBits).map(pin => pin.file)).toEqual([])
    expect(budget(['sample-layer'])?.unknown).toEqual([])
  })

  it('refuses exactly what the builder refuses, for every pair of Rytm packages with storage on each base variant', () => {
    const users = [...new Set(BUILDER_CATALOG.mods.filter(pin => pin.device === DEVICE && pin.storageBits && Object.keys(pin.storageBits).length).map(pin => pin.id))]
    expect(users).toEqual(expect.arrayContaining(['sample-layer', 'lfo-rnd', 'midi-engine', 'voice-dac', 'audio-in-fx']))
    const refused: string[] = []
    for (const variant of [[], ['analog-bd'], ['chorus']]) for (const [i, a] of users.entries()) for (const b of users.slice(i + 1)) {
      const ids = [...variant, a, b]
      const page = !!storageProblem(budget(ids), NAME)
      expect([ids, page]).toEqual([ids, builderRefuses(ids)])
      if (page) refused.push([...variant, ...[a, b].sort()].join('+'))
    }
    expect(refused).toEqual(expect.arrayContaining(['sample-layer+voice-dac', 'analog-bd+lfo-rnd+sample-layer', 'chorus+midi-engine+sample-layer', 'chorus+audio-in-fx+lfo-rnd']))
  })

  it('refuses the build before the builder runs', async () => {
    const builder = { prepare: () => { throw new Error('the builder ran') } } as unknown as Builder
    const result = await prepareBuild(builder, { machine: RYTM, release: OS, stock: new File([], 'stock.syx'), moduleIds: ['analog-bd', 'sample-layer', 'lfo-rnd'] })
    expect(result).toEqual({ ok: false, error: expect.stringContaining('Sound storage is full: this set needs 59 bits per sound') })
  })
})
