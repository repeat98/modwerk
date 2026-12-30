// What the module records pin, for the builder's tests (not shipped).
import type { Catalog } from '../elektron/builder-catalog'

const RECORDS = Object.values(import.meta.glob<Catalog>('../../../sdk/imports/elekloader-*.json', { eager: true, import: 'default' }))

/** The one package a module's own record (sdk/imports/elekloader-<id>-<date>.json) pins for a machine and OS. A release replaces
 * that record, so its new version needs no test edit. */
export function pinned(id: string, device: string, os: string) {
  const pins = RECORDS.flatMap(record => record.mods).filter(mod => mod.id === id && mod.device === device && mod.os === os)
  if (pins.length !== 1) throw new Error(`${pins.length} records in sdk/imports pin ${id} for ${device} ${os}, not one`)
  return { id, device, os, file: pins[0].file, version: pins[0].version }
}
