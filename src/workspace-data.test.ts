// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { isChunkLoadError } from './components/chunk-load-error'
import { changelogs, loadWorkspaceData, machines, octatrack } from './workspace-data'

vi.mock('./catalog/module-documents.json?url', () => ({ default: 'assets/octatrack-A.json' }))
vi.mock('./catalog/machine-modules.json?url', () => ({ default: 'assets/machines-B.json' }))
vi.mock('./community/module-changelogs.json?url', () => ({ default: 'assets/changes-C.json' }))

afterEach(() => {
  delete window.modwerkCatalogs
  document.head.replaceChildren()
  vi.unstubAllGlobals()
})

it('uses each prepared response once and only requests missing or changed catalogs', async () => {
  document.head.innerHTML = '<base href="/project/">'
  const url = (file: string) => new URL('assets/' + file, document.baseURI).href
  window.modwerkCatalogs = new Map([
    [url('octatrack-A.json'), Promise.resolve(Response.json({ source: 'ot' }))],
    [url('machines-older.json'), Promise.resolve(Response.json({ source: 'old' }))],
    [url('changes-C.json'), Promise.resolve(Response.json({ source: 'notes' }))],
  ])
  const fetch = vi.fn(async () => Response.json({ source: 'new' }))
  vi.stubGlobal('fetch', fetch)
  await loadWorkspaceData()
  expect(fetch.mock.calls).toEqual([[url('machines-B.json'), { cache: 'force-cache' }]])
  expect([octatrack, machines, changelogs]).toEqual([{ source: 'ot' }, { source: 'new' }, { source: 'notes' }])
})

it('preloads the code on hash navigation even without pointer or keyboard intent', async () => {
  document.head.innerHTML = '<template id="workspace-preload"><link rel="modulepreload" href="assets/Workspace-A.js"></template>'
  const fetch = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)
  await loadWorkspaceData()
  expect(document.head.querySelector('link[rel="modulepreload"]')).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(3)
})

it('retries only the broken catalog and replaces a bad cached response', async () => {
  const url = new URL('assets/changes-C.json', document.baseURI).href
  window.modwerkCatalogs = new Map([[url, Promise.resolve(new Response('truncated'))]])
  const fetch = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)
  await loadWorkspaceData()
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(fetch).toHaveBeenCalledWith(url, { cache: 'reload' })
})

it('routes unavailable catalog files through the existing release recovery', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
  await expect(loadWorkspaceData()).rejects.toSatisfy(isChunkLoadError)
})
