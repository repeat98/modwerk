# Vibrato hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package c32e1f4dc005f49cf233ffcbfd711509108b29459f7ddac5c543ed82754e77fc on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.49% mean DSP, 69.02% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 79.6%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/vibrato` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `f040b9f8a1f831faf86ce6c21ec5b6bc0b21e1abce1eededf0a0d8585d510562` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `4fe369e877089cc45d5a6883879200c85a5a7c5b196e21decafb559b723434c7`
- `src/fx_vibrato.c` · `97192588a61e0acb9582f88d4bf57d11b5d4cd57b5ede43cb48ea9d1d831df81`
- `src/fx_vibrato.h` · `85aeb02ea63ae26245c64b911e66d08a9f97a2412b993cadbf668960704e9d85`
- `src/fx_vibrato_tables.h` · `33461c9b7e57c9a7a858be5309fe733ffd39e0dd3b04c3f99013ee5e7bce153b`

## Release procedure

USB download SHA-256 `c32e1f4dc005f49cf233ffcbfd711509108b29459f7ddac5c543ed82754e77fc`.

### Test procedure: vibrato 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:vibrato --no-unit --no-emulator --package public/digitakt-ii-modules/vibrato/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
