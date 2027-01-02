import { Site } from './components/Hiatus'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './desktop-shell.css'
import { markDesktopShell } from './desktop-shell'
import { startRouting } from './routing'
import { MODULES } from './catalog/modules'
import { PageError } from './components/PageError'
import { RenderBoundary } from './components/RenderBoundary'

startRouting(MODULES.map(module => module.id))
markDesktopShell(document.documentElement)
const ReportingPreview = import.meta.env.DEV ? lazy(() => import('./components/ReportingPreview')) : () => null
const AudioPreviewPrototype = import.meta.env.DEV ? lazy(() => import('./components/AudioPreviewPrototype')) : () => null
const Dt2SyncTryPreview = import.meta.env.DEV ? lazy(() => import('./dev/Dt2SyncTryPreview')) : () => null
const preview = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('preview') : null

const Workspace = lazy(() => import('./Workspace'))
const workspace = <Suspense fallback={<p role="status">Opening Modwerk…</p>}><Workspace /></Suspense>

if (window.self === window.top) createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RenderBoundary fallback={error => <PageError error={error} scope="app" />}>
      {preview === 'dt2-sync-try' ? <Suspense fallback={<p>Opening Digitakt II preview…</p>}><Dt2SyncTryPreview /></Suspense> : preview === 'audio' ? <Suspense fallback={<p>Opening audio previews…</p>}><AudioPreviewPrototype/></Suspense> : preview === 'reporting' || preview === 'reporting-module' ? <Suspense fallback={<p>Opening reporting previews…</p>}><ReportingPreview modulePage={preview === 'reporting-module'}/></Suspense> : <Site>{workspace}</Site>}
    </RenderBoundary>
  </StrictMode>,
)
