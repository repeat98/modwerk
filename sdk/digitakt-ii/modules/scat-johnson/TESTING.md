# Scat Johnson hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package e9a05f0b120a277ddfe5b8cf2b14f0409f15d48d72eaa4d9925d23fba87dfa8e on the owner’s Digitakt II. The display showed the effect on track 15 with controller c6667539. A03 with one instance, 62.75% mean DSP, 69.63% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/digitakt-ii/scat-johnson` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `ec7018521f87ca3402d0b3bfc44b200aa8ef020436761e511998cddd70ce2483`.

Engine input digest `6b320c8534cc28e81b9ab27391cc673a90024d21fef7b89b174012f27906446f` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `5b56f818170eeaca97aab5459565bc7bb350cba8bcc6d7f0279be38c3baaaf49`
- `src/fx_scat_buffers.h` · `bf51b0e3a1c326787da9ea6bed171cce058c7aa0fbb17dd174aa7741d5a90f83`
- `src/fx_scat_johnson.c` · `787082b897f9131d6ae1dd84e45ab45d3de87d3133d7d9c04221d63493126627`
- `src/fx_scat_johnson.h` · `7e8d47464d52f4213504f504702b8b61b1c008f70b1982946de91115136be192`
- `src/fx_scat_tables.h` · `5a249d6aba23eb4a7d4f5c307ec1c91dc7f735cca6f22936f8ea14a4cd90c349`

## Release procedure

USB download SHA-256 `e9a05f0b120a277ddfe5b8cf2b14f0409f15d48d72eaa4d9925d23fba87dfa8e`.

### Test procedure: scat-johnson 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:scat-johnson --no-unit --no-emulator --package public/digitakt-ii-modules/scat-johnson/0.1.0-experimental.mwrm` at revision `630086efaacd` on the package named above.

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
