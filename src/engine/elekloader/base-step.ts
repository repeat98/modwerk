// SPDX-License-Identifier: GPL-3.0-or-later
// The step base: the base's own sources of 6 December 2026 (base 0.8.7's tree) built without the services a base update
// never uses (scripts/octatrack-base.mjs STEP), so its MAIN fits the 1.25 MiB stage of every base before 13 November
// 2026 while it carries the 1.5 MiB stage from then on (boot.h BOOT_IMAGE_BYTES; a unit reports it as its upload
// capacity). A base too big for the unit's stage is installed in two updates: this one first, which every base takes,
// then the current one. The three assets (octatrack-base-step.elemod, -fills.json, -variants.json) are written once by
// `npm run octatrack:base -- --stock OS.bin --step --write` and never regenerated; base-step.test.ts pins them. A later
// base with a larger stage gets its own step base the same way.
import type { BaseLayout } from './base-variants.ts'

/** The layout the step package itself is: USB MIDI alone, as every base install gets while USB Audio is a module. */
export const STEP_DEFAULT_LAYOUT: BaseLayout = 'off'
/** The step base's identity per layout (what the unit reports once it runs it); it is published in one. */
export const STEP_IDENTITIES: Partial<Record<BaseLayout, string>> = {
  off: 'd46ead1b467454a0af2e902a3117a620a7f036a42be6e1cccf0295ee53d68a4f',
}
/** SHA-256 of the three assets, so a copy that drifted is refused before anything is built from it. */
export const STEP_ASSETS = {
  package: '0c772631243553e22cfabc83c40cda24545940cc20d40e0ef47e73ef2dff3858',
  fills: '6075fb49508e1f0ba0b755777e90ce7de375e37ed9e5b905821af76532d2e2d4',
  variants: '640e19ea5f5b74e662bc080b1d72f5389f4a5d2ee71aae729c186155f11100f3',
} as const
