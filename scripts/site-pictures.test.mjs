import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const script = readFileSync(new URL('../public/push-sw.js', import.meta.url), 'utf8')
const scope = 'https://modwerk.app/project/'
function worker() {
  const listeners = new Map()
  const self = { registration: { scope }, addEventListener: (type, handler) => listeners.set(type, handler) }
  const fetch = vi.fn(async () => new Response('asset'))
  runInNewContext(script, { self, fetch })
  const request = (path, destination = 'image', options = {}) => {
    let response
    const request = { url: new URL(path, scope).href, method: 'GET', cache: 'default', destination, ...options }
    listeners.get('fetch')({ request, respondWith(promise) { response = promise } })
    return response
  }
  return { request, fetch }
}

it('reuses the HTTP cache for versioned artwork and hashed JS and CSS under the site base', async () => {
  const { request, fetch } = worker()
  for (const [file, type] of [
    ['machines/octatrack.webp?v=0123456789ab', 'image'],
    ['module-sleeves/synth.svg?v=123456789abc', 'image'],
    ['category-sleeves/effects.svg?v=123456789abc', 'image'],
    ['module-media/synth/1.2.3-experimental/screen.png?v=123456789abc', 'image'],
    ['project-thumbnails/project-123456789abc.jpg', 'image'],
    ['assets/Workspace-D_whEZeT.js', 'script'], ['assets/index-C4GVQWM_.css', 'style'],
  ]) {
    expect(await (await request(file, type)).text()).toBe('asset')
    expect(fetch).toHaveBeenLastCalledWith(expect.objectContaining({ url: scope + file }), { cache: 'force-cache' })
  }
})

it('leaves other origins, unversioned resources, explicit reloads and private requests alone', () => {
  const { request, fetch } = worker()
  const photo = 'machines/octatrack.webp?v=0123456789ab'
  for (const path of ['machines/octatrack.webp', 'machines/file.bin?v=0123456789ab', 'api/avatar?v=0123456789ab',
    'https://other.invalid/project/' + photo, '/' + photo, 'module-releases.json', 'base/file.syx']) {
    expect(request(path)).toBeUndefined()
  }
  for (const cache of ['reload', 'no-store', 'no-cache']) expect(request(photo, 'image', { cache })).toBeUndefined()
  expect(request(photo, 'image', { method: 'POST' })).toBeUndefined()
  expect(request(photo, 'document')).toBeUndefined()
  expect(request('app-startup.js', 'script')).toBeUndefined()
  expect(request('assets/index-D_whEZeT.js', 'worker')).toBeUndefined()
  expect(fetch).not.toHaveBeenCalled()
})

it('bypasses an unsuccessful cached response once', async () => {
  const { request, fetch } = worker()
  fetch.mockResolvedValueOnce(new Response('', { status: 404 }))
  expect((await request('machines/octatrack.webp?v=0123456789ab')).ok).toBe(true)
  expect(fetch.mock.calls.map(([, options]) => options.cache)).toEqual(['force-cache', 'reload'])
})
