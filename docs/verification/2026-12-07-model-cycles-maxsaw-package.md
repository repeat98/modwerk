# Model:Cycles MAXSAW package in the Elekloader catalog (7 December 2026)

`sdk/imports/elekloader-maxsaw-2026-12-07.json` pins `maxsaw-0.1.0-experimental-os1.13.elemod` (sha256 `f112f8f2…`),
compiled from `sdk/model-cycles/modules/maxsaw` by `scripts/build-elemod-packages.mjs`, exported by
`scripts/package-elemod-recipe.mjs` and kept at `sdk/imports/packages/maxsaw/`.
`npm run elekloader:update -- --overlay sdk/imports/elekloader-maxsaw-2026-12-07.json`: 36 cores and 81 mods, the
package in `vendor/elekloader/catalog/` with its pinned SHA-256, nothing downloaded.
`npm run module:doctor -- maxsaw` then reads "pinned in the elekloader catalog for OS 1.13".

This package linked into an image with the Modwerk base 6ecdd4b9, Attack and Control All Config by the kit-pinned
Elekloader patcher (MX05) ran on the author's Model:Cycles (`sdk/model-cycles/modules/maxsaw/TESTING.md`).
