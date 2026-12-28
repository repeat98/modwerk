import { beforeEach, expect, it, vi } from 'vitest'
import { DT2_HOSTED } from '../engine/elektron/dt2-base-catalog'

const api = vi.hoisted(() => vi.fn())
vi.mock('../community/api', () => ({ api, apiFetch: vi.fn() }))

beforeEach(() => {
  vi.resetModules()
  api.mockReset()
  api.mockResolvedValue({ images: [DT2_HOSTED] })
})

it.each(['offline', 'malformed', 'null entry', 'empty', 'valid'])('shares the hosted base index and recovers after %s', async mode => {
  const { hostedBases } = await import('./hosted-bases')
  if (mode === 'offline') api.mockRejectedValueOnce(new Error('Offline'))
  if (mode === 'malformed') api.mockResolvedValueOnce({ images: 'unavailable' })
  if (mode === 'null entry') api.mockResolvedValueOnce({ images: [null] })
  if (mode === 'empty') api.mockResolvedValueOnce({ images: [] })
  const before = mode === 'valid' ? [DT2_HOSTED] : []
  const after = mode === 'empty' ? [] : [DT2_HOSTED]
  expect(await Promise.all([hostedBases(), hostedBases()])).toEqual([before, before])
  expect(api).toHaveBeenCalledOnce()
  expect(await Promise.all([hostedBases(), hostedBases()])).toEqual([after, after])
  expect(api).toHaveBeenCalledTimes(mode === 'valid' || mode === 'empty' ? 1 : 2)
})

it('distinguishes a failed read from an unpublished Digitakt II base', async () => {
  const { hostedDigitaktIIBase } = await import('./hosted-bases')
  api.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ images: [] })
  await expect(hostedDigitaktIIBase()).rejects.toThrow('list of prebuilt bases')
  expect(await hostedDigitaktIIBase()).toBeUndefined()
  expect(api).toHaveBeenCalledTimes(2)
})
