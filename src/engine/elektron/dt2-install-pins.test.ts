import { afterEach, describe, expect, it, vi } from 'vitest'
import { DT2_INSTALL, DT2_PIN, dt2InstallImage } from './dt2-base-catalog'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('Digitakt II installer inputs', () => {
  it('uses the single OS image even if the build records arrive first', () => {
    const file = (name: string) => ({ name, data: new ArrayBuffer(16) })
    const image = file('base.syx')
    const records = [file('base.syx.map.json'), file('base.syx.json')]
    expect(dt2InstallImage([...records, image])).toBe(image.data)
    expect(dt2InstallImage([image, ...records])).toBe(image.data)
    expect(dt2InstallImage(records)).toBeUndefined()
    expect(dt2InstallImage(undefined)).toBeUndefined()
    expect(dt2InstallImage([image, file('extra.SYX')])).toBeUndefined()
  })

  it('accepts the loopback pin only for the exact base-only plan', async () => {
    vi.stubEnv('MODE', 'dt2-preview')
    vi.stubEnv('DEV', true)
    vi.stubGlobal('location', { hostname: '127.0.0.1', search: '' })
    const sha256 = 'b'.repeat(64)
    const catalog = { ...DT2_INSTALL, cores: [{ ...DT2_PIN, sha256 }] }
    vi.stubGlobal('__DT2_LOCAL_INSTALL__', { catalog })
    vi.resetModules()
    const { planBuild, selectionCatalog } = await import('../elekloader/machine-build')
    expect(planBuild('digitakt-ii', '1.17', [], catalog).core?.sha256).toBe(sha256)
    expect(planBuild('digitakt-ii', '1.17', [], { ...catalog }).core).toBeUndefined()
    expect(selectionCatalog('digitakt-ii', ['track-names'], catalog).cores).toEqual([])
    expect(planBuild('digitakt-ii', '1.17', [], DT2_INSTALL).core?.sha256).toBe(DT2_PIN.sha256)
  })
})
