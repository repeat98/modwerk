# Analog Rytm MKII: Improved SMPL 0.7.1-experimental — 8 December 2026

Nathaniel Pavel's (@npp1993) Improved SMPL 0.7.1. SMPL WAVEFORM keeps stock's top row in place (TUN, RATE and BR as values, SMP as stock draws it) and draws LOP's and LEV's values over the taller waveform in their stock lower spots, each on a cleared box as narrow as its widest text, inverted when locked; the S label steps above a box it would sit under. Its source-only OS 1.74 package is pinned in `sdk/imports/elekloader-sample-rate-2026-11-16.json` (commit `2105873a9`), replacing 0.7.0's pin, and vendored with `npm run elekloader:update -- --overlay`.

- **Build:** `scripts/build-elemod-isolated.sh` in `modwerk-source-tools` (image `c1872977…`) from a clean checkout of `9318f6ab1` (`sourceTreeSha256` `305b1e18…4ebc`, the import record's). Exported with `package-elemod-recipe.mjs`; `verify-elemod-release-exports.mjs` reproduced all 76 current exports from that build.
- **Package:** `sample-rate-0.7.1-experimental-os1.74.elemod` `50908be9…bf84`.
- **Same image as the local build:** linked with the vendored core-ar2 0.7, the package gives `88235aa5…ca1b`, byte for byte the image the author's toolchain linked from the module folder (SSA5), on which the 13 screenshots were captured. The unit image SSU3 (the author's combo set with this version's screen code) ran six rig cases on the author's unit from RAM and passed them twice (TESTING.md).
- **Linking:** `planBuild` plans it beside Silent Pad+Trig, Quick Mod Assign and Control In Actions (`src/engine/elekloader/digi-build.test.ts`).
