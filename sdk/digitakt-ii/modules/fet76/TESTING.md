# FET76 hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package 9294c91cf205513f865097c5fa90a4221459663a75cf79f4beaf4fee8763a340 on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.38% mean DSP, 68.70% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.6%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/fet76` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `f7c155328dc8cc8234b719916cefc558c8c92842d03caae482b3374a2b4b5e57` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `6a4eb89f97019ca83732c6f9c95c3667a2691d4e0c09450ed0e888816f61746f`
- `src/fx_fet76.c` · `66aa17eae15cd5a30525773af8a857d375695efdbb18ba61c6d372778415d88c`
- `src/fx_fet76.h` · `8845ad79dda8d8e470d91e6aa7237b5e73bdb254515c8f123a108a127b261ea5`
- `src/fx_fet76_consts.h` · `7a990bfd93be3eacf35b57f826c1cd5b5c7597054c10e922a0a07ebce7bc6672`

## Release procedure

USB download SHA-256 `9294c91cf205513f865097c5fa90a4221459663a75cf79f4beaf4fee8763a340`.

### Test procedure: fet76 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:fet76 --no-unit --no-emulator --package public/digitakt-ii-modules/fet76/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
