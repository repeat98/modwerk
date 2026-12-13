# Phaser hardware record

The Modwerk development session used the owner’s Digitakt II on 12 December 2026. USB package a131c2553f376fb34ce22a37d0a92239e5ba22a893a9eed24c6c5f78f98f94eb on the owner’s Digitakt II. The display showed the effect on track 16 with controller 92ea33af. A03 with one instance, 62.24% mean DSP, 68.76% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 84.8%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open.

[Load records](../../../../docs/verification/2026-12-12-digitakt-ii-endurance.md) · [USB trials](../../../../docs/verification/2026-12-12-digitakt-ii-usb-effects.md)

## Build inputs

Version `0.1.0-experimental`, from `sdk/effects/phaser` at `9b3a5385d64fc62c70d97b06a33032b639054d3d`.

OS image for the screen capture, SHA-256 `e2bfb85ac2520d0afc1549833714a63869594da30ea56317263bfaed092fd7e5`.

Engine input digest `c9c95e576c737ca3822c71bd09273ed0c217bdd548968d69ed72690f0d5943ff` covers the ordered path and SHA-256 pairs below. The package digest above covers all linked inputs.

- `effect.json` · `8d35f70485300e11bf542940809d14d7ef610753d8ae47766a649abdc04fd790`
- `src/fx_phaser.c` · `a5db4f3cdeb312d842cb657995af15e89c1a0adf4d6c499599f6d9c425d6b475`
- `src/fx_phaser.h` · `9005faa3ad511d9cb397b3ea31a4b61967f01b604a5bbdfe6c342d89f7b4a87f`
- `src/fx_phaser_table.h` · `c182d014178ad1fa290a21050d1a29dcda74acf1aa8762be05d82692fc18ee4a`
