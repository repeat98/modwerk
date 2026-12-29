import { describe, expect, it } from 'vitest'
import { win32 } from 'node:path'
import { hostCompilerEnv, MSYS2_BINS, pathKey } from './host-compiler.mjs'

const has = (...dirs) => file => dirs.some(dir => file === win32.join(dir, 'cc.exe'))

describe('host compiler', () => {
  it('adds nothing off Windows', () => {
    expect(hostCompilerEnv({ platform: 'linux', env: { PATH: '/usr/bin' }, exists: () => { throw new Error('must not look') } })).toEqual({ env: {} })
  })

  it('adds nothing when PATH already has a cc', () => {
    expect(hostCompilerEnv({ platform: 'win32', env: { Path: 'C:\\tools;C:\\gcc\\bin' }, exists: has('C:\\gcc\\bin', MSYS2_BINS[0]) })).toEqual({ env: {} })
  })

  it("puts MSYS2's first folder with a cc first on PATH, under the name the environment uses, and says so", () => {
    const result = hostCompilerEnv({ platform: 'win32', env: { Path: 'C:\\tools' }, exists: has(MSYS2_BINS[1]) })
    expect(result.env).toEqual({ Path: MSYS2_BINS[1] + ';C:\\tools' })
    expect(result.note).toContain(MSYS2_BINS[1])
  })

  it('says every host C test will skip when there is no compiler anywhere', () => {
    const result = hostCompilerEnv({ platform: 'win32', env: { PATH: 'C:\\tools' }, exists: () => false })
    expect(result.env).toEqual({})
    expect(result.note).toMatch(/every host C test skips.*pacman -S mingw-w64-x86_64-gcc/)
  })

  it('finds PATH whatever its case', () => {
    expect(pathKey({ Path: 'x' })).toBe('Path')
    expect(pathKey({ PATH: 'x' })).toBe('PATH')
    expect(pathKey({})).toBe('PATH')
  })
})
