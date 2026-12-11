# Analog Rytm MKII: Improved SMPL 0.7.0-experimental — 29 November 2026

Nathaniel Pavel's (@npp1993) Improved SMPL 0.7.0. In the sample list (a turn of D on the SAMPLE page), FUNC + UP and FUNC + DOWN jump six slots, the rows the list shows, as FUNC + UP and DOWN page through stock's menus; UP and DOWN alone still move one. Its source-only OS 1.74 package is pinned in `sdk/imports/elekloader-sample-rate-2026-11-16.json` (commit `9ef0eb9e3`), replacing 0.6.3's pin, and vendored with `npm run elekloader:update -- --overlay`.

- **Build:** `scripts/build-elemod-isolated.sh` in `modwerk-source-tools` (image `c1872977…`) from a clean checkout of `15c642404`, and again of `549fbdc4c` after a wording change (same package, `--check`; `sourceTreeSha256` `03fd3d18…b517`, the import record's). Exported with `package-elemod-recipe.mjs`; `verify-elemod-release-exports.mjs` reproduced all 70 current exports from that build.
- **Package:** `sample-rate-0.7.0-experimental-os1.74.elemod` `5ffbb721…3eeb`.
- **Same image as the local build:** linked with the vendored core-ar2 0.7, the package gives `78734a22…6488`, byte for byte the image the author's toolchain linked from the module folder (FJ01). FJ01 ran in rytm-emu against stock (one slot a press) and with a held trig's lock. The unit image FJU1 (the author's combo set RC46 with this source) ran the rig's list-jump case on the author's unit from RAM and passed all 11 checks (TESTING.md).
- **Linking:** `planBuild` plans it beside Silent Pad+Trig, Quick Mod Assign and Control In Actions (`src/engine/elekloader/digi-build.test.ts`).
