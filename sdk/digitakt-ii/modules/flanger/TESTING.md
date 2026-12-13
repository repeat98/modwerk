# TZ Flanger hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package 8bac6d73851da4ec7a0326d6592137e2879dbf9b4f524d576b192fc18a2ee1fb on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.78% mean DSP, 69.35% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 84.7%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. The USB connection dropped after the takes. Power cycling restored communication.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/flanger` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `be4024b40238be4bd29801c853ceceae0f52451a99b61b5db77c86bca24f5115` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `ae9c6e7c7ff4d3902dcbf63db6d5c0e3589a6bc1791f069210b083c5f210c0a7`
- `src/fx_flanger.c` · `e6b7aa19333b5fb7e9d23b23ffabb336855812768387eb64f2bbcd7050877d57`
- `src/fx_flanger.h` · `e1ac61424421fc9469da80108119ddf321c71da510599feb24563feccc1466cf`
