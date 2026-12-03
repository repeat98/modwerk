# Model:Cycles Control All Config package in the Elekloader catalog (3 December 2026)

`sdk/imports/elekloader-control-all-config-2026-12-03.json` pins `control-all-config-0.1.0-experimental-os1.13.elemod`
(sha256 `684b4cd8…`), compiled from `sdk/model-cycles/modules/control-all-config` by `scripts/build-elemod-packages.mjs`
and kept at `sdk/imports/packages/control-all-config/`.
`npm run elekloader:update -- --overlay sdk/imports/elekloader-control-all-config-2026-12-03.json`: 35 cores and 75 mods,
the package already in `vendor/elekloader/catalog/` with its pinned SHA-256, nothing downloaded.
`npm run module:doctor -- control-all-config` then reads "pinned in the elekloader catalog for OS 1.13".

This package linked into an image with the Modwerk base 6ecdd4b9, Attack and the author's MAXSAW by the kit-pinned
Elekloader patcher ran on the author's Model:Cycles (`sdk/model-cycles/modules/control-all-config/TESTING.md`).
