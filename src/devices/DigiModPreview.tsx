import { assetUrl } from '../hosting'
import { categorySlug, digiModuleDocument, type DigiMod } from './digi-mods'

// Cover art is the module's own saved thumbnail (every module must carry one), so the card and its media entry cannot drift apart.
export function DigiModPreview({ mod, compact = false, card = false }: { mod: DigiMod; compact?: boolean; card?: boolean }) {
  const document = digiModuleDocument(mod), thumbnail = document.media.find(item => item.kind === 'thumbnail')!
  // Small covers use the label-free copy the generator writes beside an SVG thumbnail.
  const path = compact || card ? thumbnail.path.replace(/\.svg$/, '.card.svg') : thumbnail.path
  return (
    <div className={'module-preview ' + (compact ? 'compact-preview' : card ? 'card-preview' : '')} data-module={'digi-' + categorySlug(mod.category)} aria-hidden="true">
      {!card && <div className="preview-label"><span className="preview-led" /></div>}
      <svg viewBox="0 0 320 192" className="signal-art" fill="none">
        <image className="saved-thumbnail" href={assetUrl('module-media/' + mod.device + '-' + mod.id + '/' + document.version + '/' + path)} width="320" height="192" />
      </svg>
    </div>
  )
}
