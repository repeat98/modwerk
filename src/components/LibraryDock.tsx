import { useHiatus } from './hiatus-context'
import { useMobileWorkspace } from '../hooks/useMobileWorkspace'
import { Icon } from './Icon'
import { useSetWords } from '../community/beta-ui'

export type LibraryDockProps = {
  compared: readonly string[]
  onClearComparison: () => void
  onCompare: () => void
  // `join`: a beta-only machine's set for someone without beta access (community/beta-join.ts betaJoinButton): its button
  // invites into the beta, with the places taken, instead of opening the set.
  build: { count: number; detail: string; href: string | null; join?: { text: string; label: string } } | null
}

// Phones: the library's actions wait at the bottom of the screen and appear only when there is something to act on.
// Ticking modules to compare takes precedence; otherwise a configuration with modules offers its build, and a beta-only
// machine offers Join beta even before a module is added.
export function LibraryDock({ compared, onClearComparison, onCompare, build }: LibraryDockProps) {
  const w = useSetWords(), mobile = useMobileWorkspace(), paused = useHiatus()
  if (compared.length) return <div className="library-dock" role="region" aria-label="Comparison">
    <span className="library-dock-copy"><strong>{compared.length} of 3 to compare</strong><small>{compared.join(', ')}</small></span>
    <button type="button" className="button button-quiet" onClick={onClearComparison}>Clear</button>
    <button type="button" className="button button-primary" disabled={compared.length < 2} onClick={onCompare}>Compare</button>
  </div>
  if (!build) return null
  return <div className="library-dock" role="region" aria-label={'Your ' + w.set}>
    <span className="library-dock-icon" aria-hidden="true"><Icon name="sliders" size={18} /></span>
    <span className="library-dock-copy"><strong>{build.count} {build.count === 1 ? 'module' : 'modules'} added</strong><small>{build.detail}</small></span>
    {build.join
      ? <a className="button button-primary" href={build.href ?? undefined} aria-disabled={!build.href || undefined} aria-label={build.join.label} title={build.href ? undefined : build.join.label}>{build.join.text}</a>
      : <a className="button button-primary" href={build.href ?? undefined}>{paused ? 'Open module set' : mobile ? 'Open configuration' : 'Build firmware'}</a>}
  </div>
}
