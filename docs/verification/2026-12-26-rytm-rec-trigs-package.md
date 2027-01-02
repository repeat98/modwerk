# Rec Trigs' package in the elekloader catalog, 26 December 2026

The Analog Rytm MKII module Rec Trigs 0.9.1-experimental joins the vendored elekloader catalog as a module record. Nothing upstream changed.

## What changed

- Package `sdk/imports/packages/rec-trigs/rec-trigs-0.9.1-experimental-os1.74.elemod`, SHA-256 `bbf00cfc6ba94300205d18a6d41ed5f9803e9e20b79fa2e1ebac950bdebeed0f`. It was compiled with `scripts/build-elemod-packages.mjs` and exported with `scripts/package-elemod-recipe.mjs`, on m68k-elf-gcc 16.2.0 and binutils 2.42 outside the pinned container (binutils 2.47). The same tools rebuild the committed packages of TURING 0.1.0, MIDI Engine 0.1.0 and Improved SMPL 0.7.1 byte for byte.
- Pin record `sdk/imports/elekloader-rec-trigs-2026-12-26.json`, which names commit `e2b50e0b7c11270c12dd960b45927d84e3d9a0a5`. raw.githubusercontent.com served the package at that commit (HTTP 200), with the hash above.
- `npm run elekloader:update -- --overlay sdk/imports/elekloader-rec-trigs-2026-12-26.json` added `vendor/elekloader/catalog/rec-trigs-0.9.1-experimental-os1.74.elemod`. It verified the notices, SPDX declarations and copies. The upstream revision is unchanged.

## Checks

- Linked with `scripts/link-image.mjs --elemod` on the plain Rytm base `8c2aecf9` and stock OS 1.74, the package gives image SHA-256 `f163c3c7110d06abd3a2843d2838da971f96961d7c6d387ca494246033257970` (RE14), which the author played on their MKII ([TESTING.md](../../sdk/analog-rytm-mkii/modules/rec-trigs/TESTING.md)).
- `npm run module:doctor -- rec-trigs` reports the browser builder as pinned for OS 1.74.

No firmware, stock code or linked image is committed.
