import type { CatalogMod } from '../src/engine/elektron/builder-catalog.ts'
import { readPinnedKitDataBytes } from './elekloader-vendor.ts'

export function checkModuleKitData(folder: string, pin: CatalogMod, declared: number | null | undefined) {
  const name = 'kit data', label = pin.title + ' ' + pin.version + ' (OS ' + pin.os + ')'
  let bytes: number | null
  try { bytes = readPinnedKitDataBytes(folder, pin) }
  catch (error) {
    return { state: 'fail', name, detail: label + ': ' + (error as Error).message }
  }
  if (bytes === null) return { state: 'info', name, detail: label + ': package Kit size unknown' }
  if (declared == null) return { state: 'info', name, detail: label + ': package uses ' + bytes + ' bytes, manifest size unknown' }
  if (bytes !== declared) return { state: 'fail', name, detail: label + ': manifest declares ' + declared + ' bytes, package uses ' + bytes + ' bytes' }
  return { state: 'ok', name, detail: label + ': manifest and package agree on ' + bytes + ' bytes' }
}
