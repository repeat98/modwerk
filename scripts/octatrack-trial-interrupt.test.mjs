import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'
import { onTrialInterrupt } from './octatrack-device-transfer.mjs'

it('absorbs the forwarded Ctrl-C while a timed test returns the original module set', async () => {
  const target = new EventEmitter()
  const stop = vi.fn()
  onTrialInterrupt(target, stop)
  expect(target.emit('SIGINT')).toBe(true)
  expect(stop).toHaveBeenCalledOnce()
  await Promise.resolve()
  // An unhandled second SIGINT would terminate Node before the USB reply.
  expect(target.emit('SIGINT')).toBe(true)
  expect(stop).toHaveBeenCalledOnce()
})
