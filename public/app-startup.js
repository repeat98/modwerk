// Defense in depth on static hosts while the edge policy is being provisioned.
if (window.self !== window.top) document.documentElement.style.setProperty('display', 'none', 'important')
// Run before the body is parsed so the static fallback never flashes during startup.
document.documentElement.classList.add('app-js')
window.addEventListener('error', event => {
  // Keep the page readable if the app bundle fails to load or execute.
  if (event.target === window || event.target?.tagName === 'SCRIPT') {
    document.documentElement.classList.remove('app-js')
  }
}, true)

// Hash links use the same HTML as the note. Start fetching the interface before React
// loads, but leave the note and its companion pages light until the visitor heads in.
if (window.self === window.top) {
  // Only immutable catalog URLs emitted by Vite. Leave HTML, API requests,
  // firmware and the release inventory on their own cache policies.
  const catalogs = root => {
    const files = root?.querySelector('link[data-catalogs]')?.dataset.catalogs
    if (!files) return
    window.modwerkCatalogs = new Map()
    for (const file of files.split(' ')) {
      const href = new URL(file, document.baseURI).href
      const request = fetch(href, { cache: 'force-cache' })
      request.catch(() => {}) // A hover may never turn into a visit.
      window.modwerkCatalogs.set(href, request)
    }
  }
  const hints = document.head?.querySelector('template#workspace-preload')
  if (!hints) catalogs(document.head)
  else {
    const preload = () => {
      catalogs(hints.content)
      document.head.append(hints.content)
    }
    const tab = window.location.hash.slice(1).split('/')[0]
    if (tab && !['hiatus', 'restore', 'modding-guidelines', 'octabam'].includes(tab)) {
      preload()
    } else {
      const prepare = event => {
        if (!event.target.closest?.('a[href="#overview"]')) return
        document.removeEventListener('pointerover', prepare)
        document.removeEventListener('focusin', prepare)
        preload()
      }
      document.addEventListener('pointerover', prepare)
      document.addEventListener('focusin', prepare)
    }
  }
}
