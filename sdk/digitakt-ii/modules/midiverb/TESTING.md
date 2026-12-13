# Midiverb I/II hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package 6f5b1be4c5c3af47d3e3ab120134380eba2dd992f9cce768986260240a27832e on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 67.81% mean DSP, 74.45% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 78.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/digitakt-ii/midiverb` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `6017107dfebfc8721126b35f81f52c017747920fc96aa939b4e1107926e665f2` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `3ee20d5e5dd6990301dfd412727f714e6f217ea1a6a42a488d0b19faac69882c`
- `src/fx_midiverb.c` · `d7599c39c09738aadf3ab051cdc391e9f51310136b6b41e766cb18ef5c0a8eb4`
- `src/fx_midiverb.h` · `c5d295e21543423ee498c059370ddda853f5eb2b849ef59e4da0755cef331668`

## Release procedure

USB download SHA-256 `6f5b1be4c5c3af47d3e3ab120134380eba2dd992f9cce768986260240a27832e`.
Public engine SHA-256 `97043264c304bc6c8d832b15271688c4759ce162e26c79a965fe890da2c8828b`. The complete package comes from member storage.

### Test procedure: midiverb 0.1.0-experimental, 2026-12-13

Ran `npm run test:procedure -- digitakt-ii:midiverb --no-unit --no-emulator --package midiverb.mwrm` at revision `630086efaacd` on the package named above.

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
| Engine and bank | A mismatched export could omit a program | Verified the hosted package and the corresponding public engine | Pass |

Not tested on a unit: the release procedure ran without USB. See the named development builds above.
