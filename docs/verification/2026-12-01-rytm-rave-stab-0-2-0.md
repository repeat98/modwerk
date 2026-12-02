# Analog Rytm MKII: SY RAVE (rave-stab) 0.2.0-experimental package — 1 and 2 December 2026

chevyone's SY RAVE (`rave-stab`) 0.2.0-experimental: it goes quiet once its track's AMP has closed, is offered on pads 1 to 8, rings on several tracks together and costs about 5 % of a block while one rings (six together about 15 %). Pinned in `sdk/imports/elekloader-rave-stab-2026-12-01.json` (commit `ce27a7f48`) and recorded in `sdk/imports/rave-stab-0.2.0-2026-12-01.json`.

- **Build:** `scripts/build-elemod-isolated.sh` in `modwerk-source-tools` (image `81b0c4b6…`) from a clean checkout of `e0cbd2272` (source tree `b7358b52…`). Exported with `package-elemod-recipe.mjs`.
- **Package:** `rave-stab-0.2.0-experimental-os1.74.elemod` `ac7cb38a…66a8`, the same bytes in `sdk/imports/packages/rave-stab/` and the vendored catalogue (`npm run elekloader:update -- --overlay`). It replaces an earlier 0.2.0 package (`bfd5e98b…`, never released) that let one SY RAVE play at a time.
- **Checks:** host tests 38 pass (`tools/run_host_test.sh`).
- **On a unit:** the author's MKII, RV16: this package linked as a prebuilt `--elemod` with main's development voices base `7814615b` (image `f8bc9343…`), RAM-booted, nothing flashed. The author's kit (SY RAVE on RS, CP and MT, stock machines elsewhere) built over MIDI and hit in bursts, then the author's own project played: no hang. One hang on RV16 earlier, right after loading that project, before SY RAVE had rendered a block, was not reproduced (module TESTING.md).
