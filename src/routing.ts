import { assetUrl } from './hosting'
import { deviceModuleIdFromSlug, deviceModulePath, deviceModuleSlug, moduleIdFromSlug, modulePath, moduleSlug } from './catalog/module-links'
import { profilePath, threadIdFromSegment, threadPath } from './community/forum-links'
import { AUDIO_PREVIEW_GUIDE_ROUTE } from './components/audio-preview-guide'
import { ALL_MACHINES, DEVICES_BY_ID, PATH_PAGES, hasDeviceModulePages } from './devices/registry'
import { STABILITY_SHARE_TOKEN } from './community/stability-contract'

const moduleRoute = /^module\/([a-z0-9-]+)$/
const deviceModuleRoute = /^([a-z0-9-]+)\/module\/([a-z0-9-]+)$/
const deviceModulePathPattern = /^(([a-z0-9-]+)\/module\/[a-z0-9-]+)\/(?:index\.html)?$/
const threadPathRoute = /^forum\/thread\/([a-zA-Z0-9-]+)\/(?:index\.html)?$/
const profilePathRoute = /^forum\/profile\/([a-z0-9_]{3,24})\/(?:index\.html)?$/
const forumRoute = /^forum\/(?:thread\/([a-zA-Z0-9-]+)|profile\/([a-z0-9_]{3,24}))$/
const pathPage = /^([a-z0-9-]+)\/(?:index\.html)?$/

export function moduleHref(id: string) { return assetUrl(modulePath(id)) }
/** Thread and profile links are paths, so they can be shared, crawled and prerendered; `query` is the `?page=…&post=…` part. */
export function threadHref(id: string, title?: string | null, query = '') { return assetUrl(threadPath(id, title)) + query }
export function profileHref(username: string) { return assetUrl(profilePath(username)) }

/** A private Stability link: #stability-view/<secret> opens the read-only view (StabilityView.tsx). The secret stays in
 * the hash fragment, which browsers never send to a server or in a Referer; nothing that leaves the page names the
 * route with it (usage-pages.ts maps it to a fixed label, the page title is "Stability"). */
export const STABILITY_VIEW_ROUTE = 'stability-view'
export function isStabilityViewRoute(route: string) { const path = route.split('?')[0]; return path === STABILITY_VIEW_ROUTE || path.startsWith(STABILITY_VIEW_ROUTE + '/') }
/** The link's secret, or null for a route that cannot hold one (it then shows the expired page without asking). */
export function stabilityViewToken(route: string) {
  const token = route.startsWith(STABILITY_VIEW_ROUTE + '/') ? route.slice(STABILITY_VIEW_ROUTE.length + 1) : ''
  return STABILITY_SHARE_TOKEN.test(token) ? token : null
}
/** The full link an administrator sends: this page's address with the route in the fragment. */
export function stabilityViewHref(token: string, location: Pick<Location, 'origin' | 'pathname'> = window.location) { return location.origin + location.pathname + '#' + STABILITY_VIEW_ROUTE + '/' + token }

/** The app route named by a public path. A thread or profile path carries its query in the URL search. */
function pathRoute(url: URL, appUrl: URL) {
  const path = url.pathname.slice(appUrl.pathname.length)
  const module = /^module\/([a-z0-9-]+)\/(?:index\.html)?$/.exec(path), thread = threadPathRoute.exec(path), profile = profilePathRoute.exec(path)
  const deviceModule = deviceModulePathPattern.exec(path)
  if (deviceModule && hasDeviceModulePages(deviceModule[2])) return deviceModule[1]
  const page = pathPage.exec(path)?.[1]
  return /^projects\/(?:index\.html)?$/.test(path) ? 'projects' + url.search : page && PATH_PAGES.includes(page) ? page : module ? 'module/' + module[1] : thread ? 'forum/thread/' + threadIdFromSegment(thread[1]) + url.search : profile ? 'forum/profile/' + profile[1] + url.search : ''
}

/** Keep bookmarks and saved browse sessions from the old Scenes category usable. */
export function currentLibraryRoute(route: string): string {
  if (route === 'scenes') return 'performance'
  const [machine, category, ...rest] = route.split('/')
  if (!rest.length && category === 'scenes' && (machine === ALL_MACHINES || Object.hasOwn(DEVICES_BY_ID, machine))) return machine + '/performance'
  return route
}

/** Only app destinations participate; assets, downloads and external links keep normal browser behavior. */
export function routeFromUrl(url: URL, appUrl: URL, fallback = 'library'): string | undefined {
  if (url.origin !== appUrl.origin || !url.pathname.startsWith(appUrl.pathname)) return undefined
  const path = url.pathname.slice(appUrl.pathname.length), known = pathRoute(url, appUrl)
  if (path && path !== 'index.html' && !known) return undefined
  const route = currentLibraryRoute(url.hash.slice(1) || known || fallback)
  const deviceModule = deviceModuleRoute.exec(route.split('?', 1)[0])
  if (deviceModule && hasDeviceModulePages(deviceModule[1])) {
    const [, device, slug] = deviceModule
    return `${device}/module/${deviceModuleIdFromSlug(device, slug)}` + route.slice(deviceModule[0].length)
  }
  const nativeRoute = route.replace(/^module\/([a-z0-9-]+)(?=\?|$)/, (_match, slug: string) => 'module/' + moduleIdFromSlug(slug))
  // Old links keep working: #activity opens the account page, #configuration the Octatrack's open set.
  return route === 'faq/audio-previews' ? AUDIO_PREVIEW_GUIDE_ROUTE : route === 'remixes' ? 'module-sets' : route === 'activity' ? 'account' : route === 'configuration' ? 'octatrack/set' : route === 'your-octatrack' ? 'octatrack' : route.startsWith('remix/') ? 'module-set/' + route.slice(6) : nativeRoute
}

export function canonicalRouteUrl(url: URL, appUrl: URL, moduleIds: readonly string[]): URL {
  const route = routeFromUrl(url, appUrl)
  if (!route) return url
  const forumPath = /^forum\//.test(pathRoute(url, appUrl))
  // Thread, profile and project-directory paths own their search; it must not follow a hash link to another page.
  const search = forumPath || pathRoute(url, appUrl).startsWith('projects') ? '' : url.search
  const [routePath, routeQuery = ''] = route.split(/\?(.*)/s)
  const forum = forumRoute.exec(routePath)
  if (routePath === 'projects') {
    const target = new URL('projects/', appUrl), params = new URLSearchParams(search)
    for (const [key, value] of new URLSearchParams(routeQuery)) params.set(key, value)
    target.search = params.toString()
    return target
  }
  if (forum) {
    // A path, with or without the title's words, is already public; a hash link becomes the ID path.
    if (!url.hash) return url
    const target = new URL(forum[1] ? threadPath(forum[1]) : profilePath(forum[2]), appUrl), params = new URLSearchParams(search)
    for (const [key, value] of new URLSearchParams(routeQuery)) params.set(key, value)
    target.search = params.toString()
    return target
  }
  const module = moduleRoute.exec(route)
  const deviceModule = deviceModuleRoute.exec(routePath)
  const publicRoute = deviceModule && hasDeviceModulePages(deviceModule[1])
    ? `${deviceModule[1]}/module/${deviceModuleSlug(deviceModule[1], deviceModule[2])}` + route.slice(routePath.length)
    : route.replace(/^module\/([a-z0-9-]+)(?=\?|$)/, (_match, id: string) => 'module/' + moduleSlug(id))
  const target = module && moduleIds.includes(module[1])
    ? new URL(modulePath(module[1]), appUrl)
    : deviceModule && !routeQuery && hasDeviceModulePages(deviceModule[1]) ? new URL(deviceModulePath(deviceModule[1], deviceModule[2]), appUrl)
    : PATH_PAGES.includes(routePath) && !routeQuery && url.hash ? new URL(routePath + '/', appUrl)
    : url.hash ? new URL('#' + publicRoute, appUrl) : url
  target.search = search
  return target
}

export function getRoute(fallback = 'library') {
  const route = routeFromUrl(new URL(window.location.href), new URL(document.baseURI), fallback)
  // GitHub Pages answers unknown paths with the built 404.html, which boots the app and is marked noindex; a path that names no page is missing.
  return route ?? (document.querySelector('meta[name="robots"][content="noindex"]') ? 'page-not-found' : fallback)
}

export function startRouting(moduleIds: readonly string[]) {
  const appUrl = new URL(document.baseURI)
  // Resolve the relative build base once, so client-side navigation cannot move asset URLs.
  document.querySelector('base')?.setAttribute('href', appUrl.href)
  function canonicalize() {
    const current = new URL(window.location.href)
    const target = canonicalRouteUrl(current, appUrl, moduleIds)
    if (target.href !== current.href) window.history.replaceState(window.history.state, '', target)
  }
  function notifyRoute() { window.dispatchEvent(new Event('hashchange')) }
  canonicalize()
  window.addEventListener('hashchange', canonicalize)
  window.addEventListener('popstate', notifyRoute)
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const anchor = event.target instanceof Element ? event.target.closest('a') : null
    if (!anchor || !anchor.hasAttribute('href') || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return
    const target = new URL(anchor.href)
    if (routeFromUrl(target, appUrl) === undefined) return
    event.preventDefault()
    if (target.href === window.location.href) return
    window.history.pushState(null, '', target)
    notifyRoute()
  })
}
