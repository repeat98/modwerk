import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DT2_HOSTED } from '../engine/elektron/dt2-base-catalog'
import { sha } from '../engine/elektron/bytes'

const api = vi.hoisted(() => ({ api: vi.fn(), apiFetch: vi.fn(), requireBuildAccount: vi.fn() }))
vi.mock('../community/api', () => api)
vi.mock('../community/member-access', () => api)

const bytes = Uint8Array.of(0xf0, 0x7d, 0x01, 0xf7)
const pin = { ...DT2_HOSTED, size: bytes.length, sha256: sha(bytes) }
const get = async () => (await import('./hosted-bases')).hostedDigitaktIIBase()

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  vi.doMock('../engine/elektron/dt2-base-catalog', () => ({ DT2_HOSTED: pin }))
  api.api.mockResolvedValue({ images: [pin] })
})

describe('Digitakt II prebuilt installer', () => {
  it('requires build access and gets the exact base by identity', async () => {
    api.apiFetch.mockResolvedValue(new Response(bytes))
    expect(await get()).toEqual(bytes.buffer)
    expect(api.requireBuildAccount).toHaveBeenCalledOnce()
    expect(api.apiFetch).toHaveBeenCalledWith('/bases/digitakt-ii/' + pin.identity)
  })
  it('can build from the OS when this base is absent', async () => {
    api.api.mockResolvedValue({ images: [{ ...pin, stock: true }, { ...pin, step: true }, { ...pin, machine: 'octatrack' }, { ...pin, identity: '0'.repeat(64) }] })
    expect(await get()).toBeUndefined()
    expect(api.apiFetch).not.toHaveBeenCalled()
  })
  it('never downloads after a refusal', async () => {
    api.requireBuildAccount.mockRejectedValue(new Error('Sign in'))
    await expect(get()).rejects.toThrow('Sign in')
    expect(api.apiFetch).not.toHaveBeenCalled()
  })
  it.each([{ os: '1.16' }, { sha256: '0'.repeat(64) }, { size: 12 }])('refuses a mismatch in %o', async wrong => {
    api.api.mockResolvedValue({ images: [{ ...pin, ...wrong }] })
    await expect(get()).rejects.toThrow('does not match')
    expect(api.apiFetch).not.toHaveBeenCalled()
  })
  it('refuses a damaged download of the right size', async () => {
    api.apiFetch.mockResolvedValue(new Response(bytes.slice().reverse()))
    await expect(get()).rejects.toThrow('damaged')
  })
})
