# Analog Rytm MKII: SY RAVE (rave-stab) 0.2.0-experimental package — 1 December 2026

chevyone's SY RAVE (`rave-stab`) 0.2.0-experimental: it goes quiet once its track's AMP has closed, plays one voice at a time, is offered on pads 1 to 8 and costs about 5 % of a block while it rings. Pinned in `sdk/imports/elekloader-rave-stab-2026-12-01.json` (commit `9f2555d4e`) and recorded in `sdk/imports/rave-stab-0.2.0-2026-12-01.json`.

- **Build:** `scripts/build-elemod-isolated.sh` in `modwerk-source-tools` (image `81b0c4b6…`) from a clean checkout of `404d2d46c` (source tree `b8517342…`). Exported with `package-elemod-recipe.mjs`.
- **Package:** `rave-stab-0.2.0-experimental-os1.74.elemod` `bfd5e98b…83ae`, the same bytes in `sdk/imports/packages/rave-stab/` and the vendored catalogue (`npm run elekloader:update -- --overlay`).
- **Checks:** host tests 44 pass (`tools/run_host_test.sh`); `module:doctor` green but for the agent board's claim (asked).
- **On a unit:** the author's MKII, RV13 (this source alone on the development voices base `d430033c`, RAM-booted, nothing flashed): the CPU meter per setting, quiet after the AMP, one voice on six tracks, and the author's listening beside a full groove (module TESTING.md). This package has not run on a unit itself.
