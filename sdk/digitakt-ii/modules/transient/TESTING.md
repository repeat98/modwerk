# Transient hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package b06f5fd378f171bda6a95dbf2cd0a2d976f1f276fd5a891bfd462fc5014e391f on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.25% mean DSP, 68.68% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 79.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/transient` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `4c5205b473c7f5855de88481cb16e4ba7193f5be0de69eca1451fe5b8ba165bb` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `b7c55664a492f0b21cdedd9986a2fc1ce1b4faea60005cece0965ad5c2ecb9fc`
- `src/fx_transient.c` · `13ec8d62756fe0327e701464ded36eea192c6b7f42013f5bb96c233e415f4466`
- `src/fx_transient.h` · `55ab4318b11c81c1c8875cbc080357749fbe87853dc91219143db97d10410ed6`
