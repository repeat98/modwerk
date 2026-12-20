# Ruiner

Original wavefold distortion insert for Octatrack MKI/MKII (FX1/FX2, DSP).

Status: **development draft** (`0.1.0-experimental`). Not tested on hardware or in the emulator. No audio behavior is verified yet.

## What it is

Ruiner is an original distortion effect (not a port or clone of any commercial product). Planned signal path: drive/saturation, wavefold, full-wave rectification mix, sub-octave layer, stereo phase width, selectable routing, notch mode, tone tilt, output level.

## Controls

| Control | Default | Description |
|---|---:|---|
| BLEND | 64 | Dry/wet mix. 0 dry, 64 half, 127 wet. |
| FOLD | 0 | Wavefold amount. 0 off, 127 strongest. |
| DRIVE | 0 | Saturation drive. 0 clean, 127 hardest. |
| BAND | 64 | Drive focus/bias (-64..+63, 64 neutral). |
| OCTV | 0 | Full-wave rectify mix. 0 off, 127 full. |
| SUB | 0 | Sub-octave layer level. 0 off, 127 loudest. |
| ROUTE | UND | Signal flow: UND / CRS / OVR. |
| PHASE | 0 | Stereo phase width. 0 stable, 127 widest. |
| SMASH | 0 | Extra drive stage. 0 off, 127 max. |
| NCH | OFF | Notch mode: OFF / NCH / TRK. |
| TONE | 64 | Output tilt (-64 dark, 64 flat, +63 bright). |
| OUT | 64 | Output level. 0 silent, 64 unity, 127 hot. |

## Access

1. On an audio track, open FX1 or FX2.
2. Select `RUINER`.
3. Adjust page 1/2 parameters.

## Notes

- Insert DSP effect (`BusRole.NONE`), intended to run on any track / both FX slots / both cores (not verified).
- No ColdFire audio work planned; DSP-only processing.
- DSP budget/cost not measured yet. Measure first prototype with `npm run device:price -- <draft .mwrm>`.

## License

MIT (see `LICENSE`). Original work by mayrakissa.
