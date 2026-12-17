# Fuzzbox hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package d9128d716a35008d0f980c3e7ff0bb1a6c6517acd96cbf580c9d13d1d16706b0 on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.60% mean DSP, 69.22% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 82.8%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/fuzzbox` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `95bc347f35697e2aa64ed940bf67661dd1261c7ce1d8ddcab5e9dc313273e607` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `93157320c4c5e04b94b37788b9a61839c01391c2f6c3725c45e7f481e2e96738`
- `src/fx_fuzzbox.c` · `ccf1e30e19c426874014017eedcb4f36f0e4a3df8a15bb8ae9c3f56a0f20d124`
- `src/fx_fuzzbox.h` · `b25f3a79056cb27832fef6f2d779a8ff322e7ae6cd34b186a2239794e2207605`
- `src/fx_fuzzbox_consts.h` · `c1e78ceb6f0f10fc5d76d510bc02debf44e11b5ef168e17856e7b12bbf3a7d8c`

## Release procedure

USB download SHA-256 `d9128d716a35008d0f980c3e7ff0bb1a6c6517acd96cbf580c9d13d1d16706b0`.

### Test procedure: fuzzbox 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:fuzzbox --no-unit --no-emulator --package public/digitakt-ii-modules/fuzzbox/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
