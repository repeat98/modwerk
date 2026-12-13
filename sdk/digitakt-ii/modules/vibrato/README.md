# Vibrato for Digitakt II

## Overview

Add a gentle pitch wobble, a two-note trill or a stepped random sweep. Choose a shape in Setup. Set the depth in cents and smooth the transitions with SLEW.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Speed (SPD) | FX knob B · send knob A | 80 |
| Depth (DEP) | FX knob C · send knob B | 48 |
| Slew (SLEW) | FX knob D · send knob C | 0 |
| Width (WID) | FX knob F · send knob E | 0 |
| Mix (MIX) | FX knob H · fixed fully wet on sends | 127 |
| Shape (SHP) | Setup knob B | SINE |

## Usage

Double-tap FX, select VIBRATO with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose VIBRATO and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a sustained note, double-tap FX. Choose VIBRATO and press YES, then NO to return to the FX page.
2. Press PLAY. Raise C (DEP) from 0 to 64. Listen for the pitch bending above and below the note.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.49% mean DSP, 69.02% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 79.6%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

VIBRATO by Bryan T, contributed to octabam (Sam Banks' SDK), from the Octatrack module sdk/octatrack/modules/vibrato; C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/vibrato/)

## Screens and audio

![Vibrato on track 16](media/controls.png)
