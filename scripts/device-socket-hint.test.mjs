import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const device = join(import.meta.dirname, 'device.mjs')
const run = (env, ...args) => new Promise(resolve => {
  const child = spawn(process.execPath, [device, ...args], { env: { ...process.env, ...env } })
  let stderr = ''
  child.stderr.on('data', d => { stderr += d })
  child.on('close', status => resolve({ status, stderr }))
})

// A unit served on a TCP bridge leaves the default /tmp/modwerk-ot.sock empty: a command without --socket printed a stack trace.
it.skipIf(existsSync('/tmp/modwerk-ot.sock'))('names the shared session socket when the default bridge is absent', async () => {
  const shared = join(mkdtempSync(join(tmpdir(), 'mw-share-')), 'share.sock')
  const server = createServer(c => c.end())
  await new Promise(resolve => server.listen(shared, resolve))
  try {
    const result = await run({ MODWERK_SHARE_SOCKET: shared }, 'state')
    expect(result.status).toBe(2)
    expect(result.stderr).toContain(`pass \`--socket ${shared}\``)
    expect(result.stderr).not.toContain('triggerUncaughtException')
  } finally { server.close() }
})

it.skipIf(existsSync('/tmp/modwerk-ot.sock'))('says to start a session when neither the bridge nor a shared session answers', () => {
  const result = spawnSync(process.execPath, [device, 'state'], { encoding: 'utf8', env: { ...process.env, MODWERK_SHARE_SOCKET: join(tmpdir(), 'mw-absent-share.sock') } })
  expect(result.status).toBe(2)
  expect(result.stderr).toContain('no device session sharing the unit')
})
