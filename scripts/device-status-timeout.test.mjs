// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { sessionEnv, sessionSockets } from './octatrack-emulator/session.mjs'
import { uploadTimeoutMs } from './usb-bench.mjs'

const sockets = sessionSockets('private-emulator')
const env = sessionEnv(sockets)

it('allows time for the first DSP frame on the emulator status connection', () => {
  expect(uploadTimeoutMs('status', sockets.share, env)).toBe(120000)
})

it('keeps the normal deadline for hardware, an unrelated socket and an incomplete session', () => {
  expect(uploadTimeoutMs('status', sockets.share, {})).toBe(10000)
  expect(uploadTimeoutMs('status', sockets.share, { ...env, MODWERK_UNIT: 'served' })).toBe(10000)
  expect(uploadTimeoutMs('status', 'another.sock', env)).toBe(10000)
  expect(uploadTimeoutMs('status', undefined, { MODWERK_UNIT: 'emulator' })).toBe(10000)
})

it('preserves upload and OS deadlines even on the emulator', () => {
  for (const command of ['test', 'test-set', 'install-set', 'undo'])
    expect(uploadTimeoutMs(command, sockets.share, env)).toBe(10000)
  expect(uploadTimeoutMs('boot', sockets.share, env)).toBe(60000)
  expect(uploadTimeoutMs('flash', sockets.share, env)).toBe(180000)
})
