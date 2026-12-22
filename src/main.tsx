import { Site } from './components/Hiatus'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './desktop-shell.css'
import { markDesktopShell } from './desktop-shell'
import { startRouting } from './routing'
import catalog from '../sdk/catalog.json'
import { PageError } from './components/PageError'
import { RenderBoundary } from './components/RenderBoundary'
import { loadWorkspaceData } from './workspace-data'
import { assetUrl } from './hosting'

// Only the catalog IDs are needed for old module links. The workspace loads the full documents.
startRouting(catalog.modules.map(module => module.id))
markDesktopShell(document.documentElement)
const ReportingPreview = import.meta.env.DEV ? lazy(() => import('./components/ReportingPreview')) : () => null
const AudioPreviewPrototype = import.meta.env.DEV ? lazy(() => import('./components/AudioPreviewPrototype')) : () => null
const Dt2SyncTryPreview = import.meta.env.DEV ? lazy(() => import('./dev/Dt2SyncTryPreview')) : () => null
const preview = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('preview') : null

const Workspace = lazy(async () => {
  // The startup hints fetch the workspace code while its catalogs are loading.
  if (import.meta.env.PROD) {
    // Reuse the site's existing worker and scope without asking for notifications.
    // Registration is optional and never holds up this visit.
    try {
      void navigator.serviceWorker?.register(assetUrl('push-sw.js')).catch(() => {})
    } catch { /* Browser storage can be disabled. */ }
    await loadWorkspaceData()
  }
  return import('./Workspace')
})
const workspace = <Suspense fallback={<p role="status">Opening Modwerk…</p>}><Workspace /></Suspense>

if (window.self === window.top) createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RenderBoundary fallback={error => <PageError error={error} scope="app" />}>
      {preview === 'dt2-sync-try' ? <Suspense fallback={<p>Opening Digitakt II preview…</p>}><Dt2SyncTryPreview /></Suspense> : preview === 'audio' ? <Suspense fallback={<p>Opening audio previews…</p>}><AudioPreviewPrototype/></Suspense> : preview === 'reporting' || preview === 'reporting-module' ? <Suspense fallback={<p>Opening reporting previews…</p>}><ReportingPreview modulePage={preview === 'reporting-module'}/></Suspense> : <Site>{workspace}</Site>}
    </RenderBoundary>
  </StrictMode>,
)
