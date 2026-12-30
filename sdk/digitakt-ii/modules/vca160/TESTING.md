# VCA160 hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package 4e9fc4b98cfd1b8bb16c0cf64e11e49640b64d16e71f013e8a2bf30bc1caa858 on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.05% mean DSP, 68.40% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/vca160` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `c6b342f98129a242dd393c8d9b7f8644ad72029866d97a2562ee8dcbae35804a` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `806b401c410d09f2dbc8706265cddf5b8743b6d625d04b2e247285410e57f0a8`
- `src/fx_vca160.c` · `fcf0142070211d6b541e550c20a8e17a4fdfdde6c7b674662161ac6e1e4f6468`
- `src/fx_vca160.h` · `fc95ad61f1905f57b789542de5294a5c9ae780c98ef08a2408c8c881065b31e2`
- `src/fx_vca160_consts.h` · `53b4f252d2ef5c8a64ff1b7e105dce6c4798a3b8351572abde85c4f37250dcf9`

## Release procedure

USB download SHA-256 `4e9fc4b98cfd1b8bb16c0cf64e11e49640b64d16e71f013e8a2bf30bc1caa858`.

### Test procedure: vca160 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:vca160 --no-unit --no-emulator --package public/digitakt-ii-modules/vca160/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
