import { availableModules } from '../catalog/availability'
import { countsTowardLimit } from '../catalog/set-limit'
import { newConfiguration } from '../config/workspace'
import { DIGI_MODS } from '../devices/digi-mods'

/** ?preview=widgets#all — editable examples in a separate local database, with the simulated USB link. */
export function sampleSets() {
  const ot = availableModules().map(module => module.id).filter(id => countsTowardLimit(id)).slice(0, 20)
  const beats = DIGI_MODS.filter(mod => mod.device === 'digitakt-ii' && !['chord-arp', 'flanger'].includes(mod.id)).map(mod => mod.id)
  return [
    newConfiguration('Sketches', ot),
    newConfiguration('Beats', beats, false, undefined, 'digitakt-ii'),
    newConfiguration('Sequences', ['euclid-notes'], false, undefined, 'analog-four-mkii'),
  ]
}
