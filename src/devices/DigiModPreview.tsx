import { ModuleSleeve } from '../components/ModulePreview'
import type { DigiMod } from './digi-mods'

// Cover art is the module's sleeve, under its library id.
export function DigiModPreview({ mod, compact = false, card = false }: { mod: DigiMod; compact?: boolean; card?: boolean }) {
  return <ModuleSleeve id={mod.fxPackage ? mod.id : mod.device + '-' + mod.id} compact={compact} card={card} />
}
