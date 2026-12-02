import { describe, expect, it } from 'vitest'
import machine from '../../../sdk/machines/digitakt-ii/machine.json'
import { dt2UiCapacityProblems } from './dt2-ui-capacity.ts'
import { check, Mod2 } from './package-linker.ts'
import { DIGITAKT_MK2, targetOf } from './devices.ts'

describe('Digitakt II 1.17 UI collections', () => {
  for (const table of ['ev_tick', 'ev_draw', 'ev_key', 'ev_enc'] as const) {
    it(`honors the ${table} recipe capacity, including packed entries`, () => {
      const capacity = machine.sdk.budgets.find(budget => budget.name === 'Per-event subscriptions')!.value
      const entry = (count: number) => ({ to: table, data: new Uint8Array(count * 4) })
      const width = (name: string) => name === table ? 4 : undefined
      expect(dt2UiCapacityProblems('digitakt-mk2', '1.17', width, [entry(1), entry(capacity - 1)])).toEqual([])
      expect(dt2UiCapacityProblems('digitakt-mk2', '1.17', width, [entry(1), entry(capacity)]))
        .toEqual([`${table}: ${capacity + 1} entries exceed ${capacity}`])
    })
  }
  it('lets the regular linker see the limit independently of export names', () => {
    const target = targetOf(DIGITAKT_MK2, DIGITAKT_MK2.releases[0])
    const core = new Mod2({ elemod: 2, id: 'core', version: '1.1', target,
      sections: { '.boot': { parts: [['hex', '4e75']] } }, collections: { ev_draw: { entry: 4 } } })
    const fixture = new Mod2({ elemod: 2, id: 'fixture', version: '1', target, sections: {},
      contribute: [{ to: 'ev_draw', data: '4e714e71'.repeat(5) }] })
    expect(check([core, fixture], new Uint8Array(64))).toContain('ev_draw: 5 entries exceed 4')
  })
  it('scopes the limit to this OS and these UI collections', () => {
    const contribution = { to: 'ev_draw', data: new Uint8Array(20) }
    expect(dt2UiCapacityProblems('digitone-mk2', '1.12', () => 4, [contribution])).toEqual([])
    expect(dt2UiCapacityProblems('digitakt-mk2', '1.18', () => 4, [contribution])).toEqual([])
    expect(dt2UiCapacityProblems('digitakt-mk2', '1.17', () => 4, [{ ...contribution, to: 'core_fast' }])).toEqual([])
    expect(dt2UiCapacityProblems('digitakt-mk2', '1.17', name => name === 'ev_draw' ? 8 : undefined, [contribution]))
      .toEqual(['ev_draw: expected 4-byte hook entries, got 8'])
  })
})
