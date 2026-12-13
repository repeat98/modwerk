import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// A session started before a RAM boot kept the old base and refused every install while its reads still worked (12 December 2026).
it('serve reads the unit identity again before each install, removal and recover', () => {
  const source = readFileSync(join(import.meta.dirname, 'device.mjs'), 'utf8')
  const serve = source.slice(source.indexOf("if (command === 'serve') {"))
  expect(serve).toMatch(/const reidentify = async \(\) => \{\s*const now = await transport\.identify\(\)/)
  expect(serve).toContain('Object.assign(identity, now)')
  for (const branch of ["} else if (verb === 'recover')", "} else if (verb === 'try' || verb === 'remove') {"]) {
    const body = serve.slice(serve.indexOf(branch))
    expect(body.indexOf('await reidentify()')).toBeGreaterThan(-1)
    expect(body.indexOf('await reidentify()')).toBeLessThan(body.indexOf('UploadSession.connect('))
  }
})
