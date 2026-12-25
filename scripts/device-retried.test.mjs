import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'

// device.mjs runs on import, so the function is read out of it and given its few names.
const source = readFileSync(join(import.meta.dirname, 'device.mjs'), 'utf8')
const retried = refusal => new Function('bench', 'transport', 'wait', 'describeRefusal',
  source.slice(source.indexOf('async function retried(step) {'), source.indexOf('\nfunction readModule(file)')) + '\nreturn retried')(
  { socket: { writable: true } }, { selftest: async () => ({ refusal }) }, ms => new Promise(done => setTimeout(done, ms)), String)
const busy = async (uploadMs, tries, passesAt = Infinity) => {
  await new Promise(done => setTimeout(done, uploadMs))
  if (++tries.count < passesAt) throw new Error('rejected')
  return 'ready'
}
afterEach(() => vi.useRealTimers())

it('tries a busy set again although its upload took longer than the whole wait', async () => {
  vi.useFakeTimers()
  const tries = { count: 0 }, done = retried(5)(() => busy(8000, tries, 2))
  await vi.runAllTimersAsync()
  expect(await done).toBe('ready')
})
it('gives up 5 s after the first busy answer, and at once on any other refusal', async () => {
  vi.useFakeTimers()
  const tries = { count: 0 }, busyFor = expect(retried(5)(() => busy(1000, tries))).rejects.toThrow('loader refusal 5')
  await vi.runAllTimersAsync()
  await busyFor
  expect(tries.count).toBe(5)
  const other = { count: 0 }, refused = expect(retried(2)(() => busy(0, other))).rejects.toThrow('loader refusal 2')
  await vi.runAllTimersAsync()
  await refused
  expect(other.count).toBe(1)
})
