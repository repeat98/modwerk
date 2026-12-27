# Model:Cycles Attack package in the Elekloader catalog (1 December 2026)

`sdk/imports/elekloader-attack-2026-12-01.json` pins `attack-0.1.0-experimental-os1.13.elemod` (sha256 `1b099c7d…`),
compiled from `sdk/model-cycles/modules/attack` by `scripts/build-elemod-packages.mjs` and kept at
`sdk/imports/packages/attack/`. `npm run elekloader:update -- --overlay sdk/imports/elekloader-attack-2026-12-01.json`:
34 cores and 75 mods, the package already in `vendor/elekloader/catalog/` with its pinned SHA-256, nothing downloaded.
`npm run module:doctor -- attack` then reads "pinned in the elekloader catalog for OS 1.13".

The same source linked into an image with the Modwerk base 50a44d75 by the kit-pinned Elekloader patcher ran on the
author's Model:Cycles through a saved project and a power cycle (`sdk/model-cycles/modules/attack/TESTING.md`).
