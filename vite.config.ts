import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { FIRMWARE_PAUSED, SITE_HIATUS, PAUSE_MESSAGE } from './src/config/hiatus.ts'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { modulePages } from './scripts/module-pages.ts'
import { forumPages } from './scripts/forum-pages.ts'
import { sitePages } from './scripts/site-pages.ts'
import { dt2BaseSite } from './scripts/digitakt-ii-base-site.ts'
import { elekloaderSite } from './scripts/elekloader-vendor.ts'
import { moduleReleases } from './scripts/module-releases'
import { octatrackPublishedDownloads } from './scripts/octatrack-published-downloads.ts'
import { seo } from './scripts/seo.ts'
import { workspaceCatalogs } from './scripts/site-pages.catalogs.ts'

// Public artwork keeps its readable paths. Only a change to the picture itself
// should invalidate a cached cover, photo or module screenshot.
function pictureVersions() {
 const versions: Record<string, string> = {}
 for (const folder of ['machines', 'module-sleeves', 'category-sleeves', 'module-media']) {
  const dir = new URL('./public/' + folder + '/', import.meta.url)
  for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort()) {
   if (!/\.(?:svg|webp|png|jpe?g|gif)$/i.test(file)) continue
   const path = file.replaceAll('\\', '/')
   versions[folder + '/' + path] = createHash('sha256').update(readFileSync(new URL(path, dir))).digest('hex').slice(0, 12)
  }
 }
 return versions
}

// Keep documentation, previews and licensing available, but don't publish packages
// to previously opened installers or direct file links during a firmware pause.
function pausedDownloads(): Plugin {
 const packageFile = /\.(elemod|mwrm|mwre|zdl|bin|syx)$/i
 let publicDir: string
 return {
  name: 'modwerk-paused-downloads',
  configResolved(config) { publicDir = config.publicDir },
  configureServer(server) {
   server.middlewares.use((request, response, next) => {
    let path: string
    try { path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname) }
    catch { response.writeHead(400).end(); return }
    if (path === '/api/bases') {
     response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ schema: 1, images: [] }))
     return
    }
    if (!packageFile.test(path) && !/^\/api\/(bases(?:\/|$)|auth\/build-access$|digitakt-ii\/midiverb\/)/.test(path)) return next()
    response.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: PAUSE_MESSAGE }))
   })
  },
  generateBundle: { order: 'post', handler(_, bundle) {
   for (const name of Object.keys(bundle)) if (packageFile.test(name)) delete bundle[name]
  } },
  async writeBundle({ dir }) {
   if (dir) await cp(publicDir, dir, { recursive: true, force: false, filter: path => !packageFile.test(path) })
  },
 }
}

export default defineConfig(({ command, mode }) => {
 const preview = mode === 'dt2-preview' ? readFileSync('node_modules/.cache/dt2-fx-preview.json', 'utf8') : undefined
 const api = loadEnv(mode, process.cwd(), 'VITE_').VITE_COMMUNITY_API_URL
 const origin = api ? new URL(api).origin : ''
 if (api && !['https:', 'http:'].includes(new URL(api).protocol)) throw new Error('Invalid community API protocol.')
 const csp = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${origin}; media-src 'self' blob: ${origin}; font-src 'self'; worker-src 'self'; manifest-src 'self'; connect-src 'self' ${origin}; frame-src https://www.youtube-nocookie.com https://ko-fi.com https://w.soundcloud.com; base-uri 'self'; form-action 'none'; object-src 'none'`
 return {
  // Local dt2-preview mode only. Neither images nor unqualified modules enter a public build.
  define: { __DT2_PREVIEW__: preview ?? 'null', __PICTURE_VERSIONS__: command === 'build' ? pictureVersions() : {} },
  plugins: [FIRMWARE_PAUSED && pausedDownloads(), react(), workspaceCatalogs(), modulePages(), forumPages(api), sitePages(), seo(SITE_HIATUS), !FIRMWARE_PAUSED && octatrackPublishedDownloads(), moduleReleases(), dt2BaseSite(process.cwd(), preview), elekloaderSite(process.cwd()), { name:'static-security-policy', transformIndexHtml() {
   // GitHub Pages does not apply Cloudflare's _headers file. Vite HMR needs a separate dev policy.
   return command === 'build' ? [
    { tag:'meta', attrs:{ 'http-equiv':'Content-Security-Policy', content:csp }, injectTo:'head-prepend' },
    { tag:'meta', attrs:{ name:'referrer', content:'no-referrer' }, injectTo:'head-prepend' },
    ...(origin ? [{ tag:'link', attrs:{ rel:'preconnect', href:origin, crossorigin:'anonymous' }, injectTo:'head' as const }, { tag:'link', attrs:{ rel:'alternate', type:'application/atom+xml', title:'Modwerk community', href:new URL('forum/feed.xml', api.replace(/\/?$/, '/')).href }, injectTo:'head' as const }] : []),
   ] : []
  } }],
  base: './',
  server: { fs: { deny: ['.env', '.env.*', '.dev.vars', '.dev.vars.*', '**/*.crt', '**/*.pem', '**/*.key', '**/*.bin', '**/*.syx', '**/.git/**', '**/downloads/**', '**/out/**'] }, port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:8788' } },
  build: { sourcemap: false, copyPublicDir: !FIRMWARE_PAUSED },
 }
})
