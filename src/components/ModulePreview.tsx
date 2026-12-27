import { assetUrl } from '../hosting.ts'

// A module's cover wherever it is shown: its sleeve (docs/MODULE_SLEEVES.md), one standalone file so its paper grain is drawn once.
// The key is the module's library id: the bare id on the Octatrack, '<machine>-<id>' elsewhere.
export function ModuleSleeve({ id, compact = false, card = false }: { id: string; compact?: boolean; card?: boolean }) {
  return <div className={'module-preview is-sleeve' + (compact ? ' compact-preview' : card ? ' card-preview' : '')} data-module={id} aria-hidden="true"><img className="module-sleeve" src={assetUrl('module-sleeves/' + id + '.svg')} alt="" loading="lazy" decoding="async" /></div>
}

export const ModulePreview = ModuleSleeve
