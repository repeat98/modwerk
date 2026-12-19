import { describe, expect, it } from 'vitest'
import { findPython, pythonCandidates, pythonRefusal } from './python.mjs'

// A fake PATH: each command's version, or missing.
const installed = versions => command => command in versions ? { command, version: versions[command], error: null } : { command, version: null, error: `spawn ${command} ENOENT` }

describe('the Python the checks run in', () => {
  it('tries MODWERK_PYTHON, then python3 and the versioned names, and python only on Windows', () => {
    expect(pythonCandidates({}, 'darwin')).toEqual(['python3', 'python3.14', 'python3.13', 'python3.12'])
    expect(pythonCandidates({ MODWERK_PYTHON: '/opt/py/bin/python' }, 'linux')[0]).toBe('/opt/py/bin/python')
    expect(pythonCandidates({}, 'win32').at(-1)).toBe('python')
  })

  it('takes the first that is 3.12 or newer, past an older python3', () => {
    const probe = installed({ python3: '3.9.6', 'python3.13': '3.13.1', 'python3.12': '3.12.4' })
    expect(findPython({ env: {}, platform: 'darwin', probe }).command).toBe('python3.13')
    expect(findPython({ env: {}, platform: 'darwin', probe: installed({ python3: '3.12.0' }) }).command).toBe('python3')
    expect(findPython({ env: {}, platform: 'win32', probe: installed({ python: '3.12.0' }) }).command).toBe('python')
  })

  it('skips a MODWERK_PYTHON that is too old or missing', () => {
    const probe = installed({ '/old/python': '3.11.9', python3: '3.12.2' })
    expect(findPython({ env: { MODWERK_PYTHON: '/old/python' }, platform: 'linux', probe }).command).toBe('python3')
    expect(findPython({ env: { MODWERK_PYTHON: '/gone/python' }, platform: 'linux', probe }).command).toBe('python3')
  })

  it('refuses when none will do, naming each one tried and what it was', () => {
    const { command, tried } = findPython({ env: {}, platform: 'darwin', probe: installed({ python3: '3.9.6', 'python3.12': '' }) })
    expect(command).toBeNull()
    const refusal = pythonRefusal(tried)
    expect(refusal).toContain('need Python 3.12 or newer')
    expect(refusal).toContain('python3 is 3.9.6')
    expect(refusal).toContain('python3.13 did not run (spawn python3.13 ENOENT)')
    expect(refusal).toContain('python3.12 is an unknown version')
    expect(refusal).toContain('MODWERK_PYTHON')
  })
})
