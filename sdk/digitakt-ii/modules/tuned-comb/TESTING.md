# Tuned Comb hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package df9d7ea4e8b2611af01d7e7f7aef87bb3359993feecbeadcfd678422ba183a63 on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.66% mean DSP, 69.03% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 78.1%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/tuned-comb` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `1ff89822ee4ab2bb9fcf95206856fa919456fbc776bc2cbfe35ef04b7fc856d3` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `87b91cdd419056d856d2d79001ab9ee867ee9de0f062c78a354522adfc2b87d5`
- `src/fx_tuned_comb.c` · `2510fa798571f80d22b8cb3443e03bf8d2f9ba52b5e2f5da03afd924d83ba728`
- `src/fx_tuned_comb.h` · `7cd3e54122f6ac4db4876c8480739aa65ebe7c918ede7b73e09d87cc7152e3cf`

## Release procedure

USB download SHA-256 `df9d7ea4e8b2611af01d7e7f7aef87bb3359993feecbeadcfd678422ba183a63`.

### Test procedure: tuned-comb 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:tuned-comb --no-unit --no-emulator --package public/digitakt-ii-modules/tuned-comb/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
