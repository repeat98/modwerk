import { expect, it } from 'vitest'
import { testServer } from './test-server'

it('pauses firmware access for old clients while leaving accounts available', async () => {
  const { call, db, env } = await testServer()
  env.FIRMWARE_PAUSED = 'true'
  try {
    expect(await (await call('/bases')).json()).toEqual({ schema: 1, images: [] })
    const hash = 'a'.repeat(64)
    expect((await call('/bases/octatrack/' + hash)).status).toBe(403)
    expect((await call('/digitakt-ii/midiverb/' + hash)).status).toBe(403)
    expect((await call('/auth/build-access', 'POST', {})).status).toBe(403)
    expect((await call('/auth/session')).status).toBe(200)
  } finally { db.close() }
})
