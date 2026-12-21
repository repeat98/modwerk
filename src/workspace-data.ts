import octatrackUrl from './catalog/module-documents.json?url'
import machinesUrl from './catalog/machine-modules.json?url'
import changelogsUrl from './community/module-changelogs.json?url'

// A direct link can start these requests before React arrives. Always look up
// the exact build URL, including when an older app-startup.js is still cached.
declare global {
  interface Window { modwerkCatalogs?: Map<string, Promise<Response>> }
}

async function readCatalog(request: Promise<Response>) {
  const response = await request
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}

async function catalog(url: string) {
  const href = new URL(url, document.baseURI).href
  const prepared = window.modwerkCatalogs?.get(href)
  window.modwerkCatalogs?.delete(href)
  try {
    return await readCatalog(prepared ?? fetch(href, { cache: 'force-cache' }))
  } catch {
    // Retry an interrupted preload or a cached error once, bypassing the cache.
    try {
      return await readCatalog(fetch(href, { cache: 'reload' }))
    } catch (cause) {
      // The existing chunk error boundary can refresh a tab left open across a deploy.
      throw new Error('Loading chunk ' + href + ' failed', { cause })
    }
  }
}

// Only the lazy workspace imports these bindings, after all three requests succeed.
export let octatrack: typeof import('./catalog/module-documents.json')
export let machines: typeof import('./catalog/machine-modules.json')
export let changelogs: typeof import('./community/module-changelogs.json')

export async function loadWorkspaceData() {
  // Navigation from the note can skip pointer and focus events (e.g. a hash change).
  const hints = document.head.querySelector<HTMLTemplateElement>('template#workspace-preload')
  if (hints) {
    document.head.append(hints.content)
  }
  [octatrack, machines, changelogs] = await Promise.all([octatrackUrl, machinesUrl, changelogsUrl].map(catalog))
}
