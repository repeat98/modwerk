# Scat Johnson for Digitakt II

## Overview

Repeat slices of a track in a seeded 16-step cycle. Raise DENS to hear more repeats. Change SEED for a different pattern. Set the slice size with SIZE, then try REV or SWAP in FX Setup.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Seed (SEED) | FX knob B | 0 |
| Density (DENS) | FX knob C | 32 |
| Size (SIZE) | FX knob D | 1/16 |
| Length (LEN) | FX knob F | 1 |
| Gate (GATE) | FX knob G | 127 |
| Mix (MIX) | FX knob H | 127 |
| Mode (MODE) | Setup knob B | EVEN |
| Vary (VARY) | Setup knob C | 32 |
| Pitch (PTCH) | Setup knob D | 0 |
| Reverse (REV) | Setup knob F | 0 |
| Filter (FILT) | Setup knob G | 0 |
| Swap (SWAP) | Setup knob H | 0 |

## Usage

Double-tap FX, select SCAT JOHNS with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.

### First listen

1. On a track with a drum loop, double-tap FX. Choose SCAT JOHNS and press YES, then NO to return to the FX page.
2. Press PLAY. Raise C (DENS) from 0 to 112. Listen for more slices repeating in the loop.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.
Track inserts only. Each track captures up to one second in mono. Playback follows track speed and note triggers. Swing and the pattern position still need verification.

## Tests and measurements

A03 with one instance, 62.75% mean DSP, 69.63% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

Scat Johnson by repeat98, from the Octatrack module sdk/octatrack/modules/scat-johnson

[Licence](LICENSE) · [Engine and controls](../../../digitakt-ii/scat-johnson/)

## Screens and audio

![Scat Johnson on track 15](media/controls.png)
