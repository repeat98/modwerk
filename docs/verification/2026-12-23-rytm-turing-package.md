# TURING's package in the elekloader catalog, 23 December 2026

The Analog Rytm MKII module TURING 0.1.0-experimental ([#3196](https://github.com/repeat98/modwerk/pull/3196)) joins the vendored elekloader catalog as a module record. Nothing upstream changed.

## What changed

- Package `sdk/imports/packages/turing/turing-0.1.0-experimental-os1.74.elemod`, SHA-256 `d691a9c51b79b9264596624db598c92ab3ffe72872f8420195fe1abf3cfc8c62`. It was compiled with `scripts/build-elemod-isolated.sh` from commit `96f9207c8`, on toolchain image `sha256:a3cec3b00e71c9dd21cef17b8b304d0596c2918df23cd952ddeb2e1a010fab0a` (Dockerfile hash `21e5ad4e…`), and exported with `scripts/package-elemod-recipe.mjs`.
- Pin record `sdk/imports/elekloader-turing-2026-12-23.json`, which names commit `b970356de5c35d651a91aa1b09a34abcbdc849e6`. raw.githubusercontent.com served the package at that commit (HTTP 200) once the pull request was open.
- `npm run elekloader:update -- --overlay sdk/imports/elekloader-turing-2026-12-23.json` added `vendor/elekloader/catalog/turing-0.1.0-experimental-os1.74.elemod`. It verified the notices, SPDX declarations and copies, and pins 129 site assets. The upstream revision (`cfccffd`, 43 cores, 85 mods) is unchanged.

## Checks

- Linked with `scripts/link-image.mjs --elemod` on the Rytm development base (`modwerk-base-analog-rytm-mkii-dev-8d4f3002.elemod`) and stock OS 1.74, the package gives image SHA-256 `2a29bb27ca4bec82350b797d6cfbe17ca6e4dd08a57df565f5333b4ee9852970`. That is byte for byte the image the module's folder links (TU09), on which the author's unit results were taken.
- `npm run module:doctor -- turing` reports the browser builder as pinned for OS 1.74.
- `npm run test:procedure -- turing --link` ran on that image on the author's MKII ([TESTING.md](../../sdk/analog-rytm-mkii/modules/turing/TESTING.md)).

No firmware, stock code or linked image is committed. The linked images stay on the author's computer.
