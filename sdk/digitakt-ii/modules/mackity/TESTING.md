# Mackity hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package e2f998851e0e4822eec09230e63ef0b215e6ff7fad28d09d718119158bbec29e on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.10% mean DSP, 68.53% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 85.2%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/mackity` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `a403e88bc177ee805383bc271f9698ae27ece88deb8180703d91053c021a9e57` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `b98bcc5040a23bade4530999978b97cbf5a1dbec50b55e879ab9609af67cd752`
- `src/fx_mackity.c` · `f1701ef3f56b19abbfcfa9337712403e729d63551df02b09534edaf287cca69f`
- `src/fx_mackity.h` · `a2af3b00ee6c4868efcc6c89907a806e0911f4ff5ce66dcaccda3b1c7984d2d3`
