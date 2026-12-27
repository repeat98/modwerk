# Air Chorus hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package d768b3f75801582a0e3cdabc37df0764d557f8de2008e8540ec05dc848fbc816 on the owner’s Digitakt II. The display showed the effect on the Delay send with controller 92ea33af. A03 with one instance, 61.30% mean DSP, 65.23% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 78.2%. Ten seconds on the Delay send. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/airwindows-chorus` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `3e560f21638fad30094da39c26d725fdac3f969ed9a1fc92b8c72db99c5c6d53` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `1c9d766022cd24f455678934ecd6e84078f41c2d80f4a7c266593cbe9a0f9973`
- `src/fx_airwindows_chorus.c` · `30d3dd99715d6a929367426cf027634b9f285c76a9874abb0717505fc889a39c`
- `src/fx_airwindows_chorus.h` · `45bb3327942ee33d21ee78c8d99ddd8326bf75396602f369ef038a9381b758a9`

## Release procedure

USB download SHA-256 `d768b3f75801582a0e3cdabc37df0764d557f8de2008e8540ec05dc848fbc816`.

### Test procedure: airwindows-chorus 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:airwindows-chorus --no-unit --no-emulator --package public/digitakt-ii-modules/airwindows-chorus/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
