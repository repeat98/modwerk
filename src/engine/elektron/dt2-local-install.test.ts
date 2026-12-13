import { afterEach, describe, expect, it, vi } from 'vitest'
import { DT2_INSTALL } from './dt2-base-catalog'
import { localInstallProblem, sameController, type LocalInstall } from './dt2-local-install'

const first = { crc: 11, bytes: 130 }
const target = { crc: 12, bytes: 130 }
const setup: LocalInstall = { target: first, version: 'AA01', image: 'a'.repeat(64), catalog: DT2_INSTALL }
const update = { ...setup, previous: first, target, version: 'AA02', image: 'b'.repeat(64) }
const read = { set: first, baseVersion: '0.2.1', release: false, fx: { pending: 0, failed: 0 } }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('two local installers with the same base version', () => {
  it('only starts a first install after connecting on stock', () => {
    expect(localInstallProblem(setup, false, true, null)).toBeUndefined()
    expect(localInstallProblem(setup, false, false, null)).toBeTruthy()
    expect(localInstallProblem(setup, false, true, read)).toBeTruthy()
    expect(localInstallProblem(setup, true, true, null)).toBeTruthy()
  })
  it('only updates the expected predecessor with the effects receiver', () => {
    expect(localInstallProblem(update, true, false, read)).toBeUndefined()
    expect(localInstallProblem(update, false, false, read)).toBeTruthy()
    expect(localInstallProblem(update, true, false, null)).toBeTruthy()
    for (const other of [{ set: target }, { set: null }, { set: { ...first, bytes: 131 } }, { release: true }, { fx: undefined }]) {
      expect(localInstallProblem(update, true, false, { ...read, ...other })).toBeTruthy()
    }
    expect(sameController(read, target)).toBe(false)
  })
  it('requires the destination controller after restart', async () => {
    vi.stubEnv('MODE', 'dt2-preview')
    vi.stubEnv('DEV', true)
    vi.stubGlobal('location', { hostname: '127.0.0.1' })
    vi.stubGlobal('__DT2_LOCAL_INSTALL__', update)
    vi.resetModules()
    const { dt2Build } = await import('./dt2-base')
    expect(dt2Build(read)).toBe('replace')
    expect(dt2Build({ ...read, set: target })).toBe('preview')
    expect(dt2Build({ ...read, set: target, release: true })).toBe('replace')
    expect(dt2Build({ ...read, set: target, baseVersion: '0.3.0' })).toBe('newer')
  })
  it('recognises Spiral in the effects preview without changing the public target', async () => {
    const spiral = { ...read, set: { crc: 0x14bb5c3c, bytes: 149760 } }
    vi.stubEnv('MODE', 'dt2-preview')
    vi.resetModules()
    const { dt2Build } = await import('./dt2-base')
    expect(dt2Build(spiral)).toBe('preview')
    expect(dt2Build({ ...spiral, release: true })).toBe('replace')
    expect(dt2Build({ ...spiral, set: { ...spiral.set, bytes: 149761 } })).toBe('replace')
    vi.stubEnv('MODE', 'production')
    expect(dt2Build(spiral)).toBe('replace')
  })
  it('switches to the update on the same origin so the browser keeps the set', async () => {
    vi.stubEnv('MODE', 'dt2-preview')
    vi.stubEnv('DEV', true)
    vi.stubGlobal('location', { hostname: '127.0.0.1', search: '?dt2-update' })
    vi.stubGlobal('__DT2_LOCAL_INSTALL__', setup)
    vi.stubGlobal('__DT2_LOCAL_UPDATE__', update)
    vi.resetModules()
    expect((await import('./dt2-local-install')).localInstall).toBe(update)
  })
  it.each([
    ['production', false, '127.0.0.1'],
    ['dt2-preview', false, '127.0.0.1'],
    ['dt2-preview', true, 'example.org'],
    ['development', true, '127.0.0.1'],
  ] as const)('leaves the published installer in place in %s, dev %s, host %s', async (mode, dev, hostname) => {
    vi.stubEnv('MODE', mode)
    vi.stubEnv('DEV', dev)
    vi.stubGlobal('location', { hostname })
    vi.stubGlobal('__DT2_LOCAL_INSTALL__', update)
    vi.resetModules()
    expect((await import('./dt2-local-install')).localInstall).toBeUndefined()
    const { dt2Build, DT2_RUN, DT2_BASE_VERSION } = await import('./dt2-base')
    const published = { ...read, release: true, set: DT2_RUN, baseVersion: DT2_BASE_VERSION }
    expect(dt2Build(published)).toBe('current')
    expect(dt2Build({ ...published, baseVersion: '0.1.0' })).toBe('replace')
  })
})
