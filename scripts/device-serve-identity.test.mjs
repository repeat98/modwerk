import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// A session started before a RAM boot kept the old base and refused every install while its reads still worked (12 December 2026).
it('serve reads the unit identity again before each install, removal and recover', () => {
  const source = readFileSync(join(import.meta.dirname, 'device.mjs'), 'utf8')
  const serve = source.slice(source.indexOf("if (command === 'serve') {"))
  expect(serve).toMatch(/const reidentify = async \(\) => \{\s*const now = await transport\.identify\(\)/)
  expect(serve).toContain('Object.assign(identity, now)')
  for (const branch of ["} else if (verb === 'recover')", "} else if (verb === 'install' || verb === 'uninstall') {"]) {
    expect(serve).toContain(branch)
    const body = serve.slice(serve.indexOf(branch))
    expect(body.indexOf('await reidentify()')).toBeGreaterThan(-1)
    expect(body.indexOf('await reidentify()')).toBeLessThan(body.indexOf('UploadSession.connect('))
  }
})

// A share server started on 9 December for an MKI opened an MKII's Part menu the MKI's way on 13 December 2026.
it('reads the MKI or MKII flag from the unit each time, never from a cache', () => {
  const source = readFileSync(join(import.meta.dirname, 'device.mjs'), 'utf8')
  const body = source.slice(source.indexOf('async function mkii() {'), source.indexOf('async function part('))
  expect(body).toContain('return (await mem(0x46c8d18c, 4)).some(b => b)')
  expect(source).not.toMatch(/let isMkii/)
})

it.each([['try', 'module.mwrm'], ['set', 'module.mwrm'], ['install', 'module.mwrm', '--seconds', '5'],
  ['install', 'one.mwrm', 'two.mwrm'], ['install-set', '-one.mwrm', 'two.mwrm'],
  ['test', 'module.mwrm', '--accept'], ['install-set', 'two.mwrm', '--split'], ['remove'], ['remove', 'module.mwrm'],
  ['remove', 'module.mwrm', '--accept'], ['uninstall'], ['uninstall', 'module.mwrm', '--seconds', '5']])(
  'rejects obsolete or ambiguous device arguments before opening the bridge (%s)', (...args) => {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, 'device.mjs'), ...args], { encoding: 'utf8' })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/Usage: npm run device|Unknown option/)
    expect(result.stderr).not.toMatch(/No bridge|no device session|ECONNREFUSED/i)
  })
