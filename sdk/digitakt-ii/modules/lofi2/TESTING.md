# LOFI2 hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package 349d5b4d6e5a041739d4789a1c4c0b41b8d73d1048e2aef42a4af004e21fde27 on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.48% mean DSP, 68.74% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 79.9%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/lofi2` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `ee506014612616e7474af3c1604f874f37e5ca44f09e7fc0883480270c1a2d3f` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `c07363a52999ac5dabc3c8437c5384f449bd39ec8b6b2376e912e53ed7f402f1`
- `src/fx_lofi2.c` · `a9edd6eb830538b97192d471b089f5c2ea0abfe7a6b2d1e318a1588da0a8ae00`
- `src/fx_lofi2.h` · `41c7fb330b4838ab9af79e25ef6aaf61d737c67607224f037e3d09b9b0a5090d`
- `src/fx_lofi2_tables.h` · `5edeec87d006ee6ea59f6873dff45a3a318efe120de56b53dcd20d72c8a22e32`

## Release procedure

USB download SHA-256 `349d5b4d6e5a041739d4789a1c4c0b41b8d73d1048e2aef42a4af004e21fde27`.

### Test procedure: lofi2 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:lofi2 --no-unit --no-emulator --package public/digitakt-ii-modules/lofi2/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
