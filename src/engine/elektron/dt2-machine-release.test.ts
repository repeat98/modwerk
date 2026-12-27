// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { DT2_BASE_VERSION, DT2_RUN, dt2Build, dt2CanSyncFx, dt2CanSyncMachines } from './dt2-base'

it('reserves the audio machine receiver for the release that contains it', () => {
  const reading = {
    release: true, baseVersion: DT2_BASE_VERSION, set: DT2_RUN,
    fx: { pending: 0, failed: 0 },
  }
  expect(dt2CanSyncMachines(dt2Build(reading))).toBe(true)
  for (const old of [
    { baseVersion: '0.3.0', set: { crc: 0xe7c906c9, bytes: 145548 } },
    { baseVersion: '0.3.1', set: { crc: 0x94259076, bytes: 147276 } },
  ]) {
    const build = dt2Build({ ...reading, ...old })
    expect(build).toBe('compatible')
    expect(dt2CanSyncFx(build)).toBe(true)
    expect(dt2CanSyncMachines(build)).toBe(false)
    expect(dt2CanSyncMachines(dt2Build({ ...reading, set: old.set }))).toBe(false)
  }
  for (const other of [
    { release: false }, { set: null }, { set: { ...DT2_RUN, bytes: DT2_RUN.bytes + 1 } },
    { set: { ...DT2_RUN, crc: 0x5477588b } }, { baseVersion: '0.3.1' },
  ]) expect(dt2CanSyncMachines(dt2Build({ ...reading, ...other }))).toBe(false)
})
