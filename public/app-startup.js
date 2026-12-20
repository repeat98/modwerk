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
  const hints = document.head?.querySelector('template#workspace-preload')
  if (hints) {
    const tab = window.location.hash.slice(1).split('/')[0]
    if (tab && !['hiatus', 'restore', 'modding-guidelines', 'octabam'].includes(tab)) {
      document.head.append(hints.content)
    } else {
      const prepare = event => {
        if (!event.target.closest?.('a[href="#overview"]')) return
        document.removeEventListener('pointerover', prepare)
        document.removeEventListener('focusin', prepare)
        document.head.append(hints.content)
      }
      document.addEventListener('pointerover', prepare)
      document.addEventListener('focusin', prepare)
    }
  }
}
