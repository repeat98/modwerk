# Rotate All Tracks' package in the elekloader catalog, 26 December 2026

The Analog Rytm MKII module Rotate All Tracks 0.1.0-experimental joins the vendored elekloader catalog as a module record. Nothing upstream changed.

## What changed

- Package `sdk/imports/packages/rotate-all-tracks/rotate-all-tracks-0.1.0-experimental-os1.74.elemod`, SHA-256 `8ade358acfc1ed1502a9f8945c923702e90ef9c2b828a602c9004aced138ede3`. It was compiled with `scripts/build-elemod-packages.mjs` and exported with `scripts/package-elemod-recipe.mjs`, on m68k-elf-gcc 16.2.0 and binutils 2.42 outside the pinned container (binutils 2.47). The same tools rebuild the committed packages of TURING 0.1.0, MIDI Engine 0.1.0 and Quick Trig Conditions 0.2.0 byte for byte.
- Pin record `sdk/imports/elekloader-rotate-all-tracks-2026-12-26.json`, which names commit `b9aa2fce6cf9542f87e393241d4b12f02fcec050`. raw.githubusercontent.com served the package at that commit (HTTP 200).
- `npm run elekloader:update -- --overlay sdk/imports/elekloader-rotate-all-tracks-2026-12-26.json` added `vendor/elekloader/catalog/rotate-all-tracks-0.1.0-experimental-os1.74.elemod`. It verified the notices, SPDX declarations and copies. The upstream revision is unchanged.

## Checks

- Linked with `scripts/link-image.mjs --elemod` on the plain Rytm base `8c2aecf9` and stock OS 1.74 with the author's own lockfile, the package gives image SHA-256 `842cbabb8c02a606e5db12f17de276aaaaa3325d22e2ae5f6f396d5272e31c22` (RAT01), which the author played on their MKII ([TESTING.md](../../sdk/analog-rytm-mkii/modules/rotate-all-tracks/TESTING.md)).
- `npm run module:doctor -- rotate-all-tracks` reports the browser builder as pinned for OS 1.74.

No firmware, stock code or linked image is committed.
