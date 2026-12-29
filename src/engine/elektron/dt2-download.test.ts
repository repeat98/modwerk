// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { DT2_PACKAGES, dt2Inventory, dt2Review, prepareDt2Set } from './dt2-module-set'

const row = DT2_PACKAGES.find(item => item.id === 'chord-arp')!
const bytes = readFileSync(new URL('../../../public/' + row.path, import.meta.url))
const stale = Uint8Array.from(bytes)
stale[stale.length - 1] ^= 1
const run = () => prepareDt2Set({ name: 'Installed', moduleIds: [row.id] },
  dt2Inventory([{ id: row.module, live: true, on: true, sha: '00'.repeat(16) }]))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('updates from the same project folder as Setup when the site is hosted below /', async () => {
  vi.stubEnv('BASE_URL', '/workshop/')
  const fetch = vi.fn().mockResolvedValue(new Response(bytes))
  vi.stubGlobal('fetch', fetch)
  const { changes } = await run()
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/workshop/' + row.path])
  expect(changes).toHaveLength(1)
  expect(changes[0].data).toEqual(Uint8Array.from(bytes))
})

it('retries a stale cached module once and uses only the pinned package', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(stale)).mockResolvedValueOnce(new Response(bytes))
  vi.stubGlobal('fetch', fetch)
  const { changes } = await run()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch).toHaveBeenLastCalledWith(fetch.mock.calls[0][0], { cache: 'reload' })
  expect(changes[0].data).toEqual(Uint8Array.from(bytes))
})

it('refuses another mismatch after refreshing the cache', async () => {
  const fetch = vi.fn(async () => new Response(stale))
  vi.stubGlobal('fetch', fetch)
  await expect(run()).rejects.toThrow('arrived damaged')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('stops on an HTTP refusal without a second request', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', fetch)
  await expect(run()).rejects.toThrow('download')
  expect(fetch).toHaveBeenCalledOnce()
})

it('does not tell someone to bundle an unavailable USB module into the base', () => {
  const review = dt2Review({ name: 'Older set', moduleIds: ['unlisted'] }, dt2Inventory([]))
  expect(review.problem?.message).toContain('no USB package')
  expect(review.problem?.message).not.toContain('Build the base')
})
