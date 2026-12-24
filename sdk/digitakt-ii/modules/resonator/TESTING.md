# Resonator hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package 52509536f0194dc306a6544bcaa524f4c8953d56ec4832db67ac9a8eee7c9f8f on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.28% mean DSP, 68.65% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.4%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/resonator` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `e1ea746368af42e3079045e917e1950db36f21e5ee66a4e96a720bd40b761e5a` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `161bc03c6a69610e7bf4b59721159c92622b91c1c97a6f56608828e3427b369a`
- `src/fx_resonator.c` · `e3a9977a04134f71d95e234268dee1ee4ff0ba68e6771f4f2df30633abce52a8`
- `src/fx_resonator.h` · `2044298116c8a4fc3b094e45c53cb5d4b540b65baf3b608c17a30b6c62c44573`
- `src/fx_resonator_tables.h` · `1eaae6be7b4935469f9fe5a4dd15cc7acc1f9f5fa1deeaaac2b690247c22c3ae`

## Release procedure

USB download SHA-256 `52509536f0194dc306a6544bcaa524f4c8953d56ec4832db67ac9a8eee7c9f8f`.

### Test procedure: resonator 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:resonator --no-unit --no-emulator --package public/digitakt-ii-modules/resonator/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

| Step | Result |
| --- | --- |
| 1. Software checks | Passed the module doctor, including the USB download identity. |
| 2. Compatibility | The procedure has no Digitakt II pair runner. See the separate simulated combination checks. |
| 3. Package | Verified the complete package digest above. |
| 4–5. DSP model and emulator | Not run by this procedure. |
| 6–12. Device and listening steps | Not repeated for this release. The earlier hardware results and limitations are above. |

### Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Independent update | Changing one effect could send the wrong code | Compared the release build with the earlier USB package by SHA-256 | Pass |
| Busy kit recall | Assignments compete for memory and DSP time | Restore the saved set during a pattern chain on 0.3.0 | Not run for this release |

Not tested on a unit: the release procedure ran without USB. See the named development builds above.
