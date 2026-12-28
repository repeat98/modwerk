// SPDX-License-Identifier: GPL-3.0-or-later
// Modwerk's Digitakt mk1 and Digitone mk1 bases are in the catalogue for beta builds only (machine-build.ts, hasBetaUi).
// Every other build, the hosted downloads (scripts/firmware-download.mjs) and digi:link-all's default take the catalogue
// without them and their companions, so they pick the same cores and packages as before.
import DT1_BASE from '../../../sdk/machines/digitakt/base-binding.json' with { type: 'json' }
import DN1_BASE from '../../../sdk/machines/digitone/base-binding.json' with { type: 'json' }
import type { Catalog } from '../elektron/builder-catalog.ts'

export const BETA_BASES = { digitakt: DT1_BASE, digitone: DN1_BASE } as const
const BETA_PACKAGES = new Set(Object.values(BETA_BASES).flatMap(base => Object.values(base.packages)))

/** The catalogue as a build without the beta takes it: no beta base and none of its companions. */
export function withoutBetaBases(catalog: Catalog): Catalog {
  return { ...catalog, cores: catalog.cores.filter(pin => !BETA_PACKAGES.has(pin.sha256)), mods: catalog.mods.filter(pin => !BETA_PACKAGES.has(pin.sha256)) }
}
