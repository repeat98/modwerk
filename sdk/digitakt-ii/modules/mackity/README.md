# Mackity for Digitakt II

## Overview

Drive the input stage of an Airwindows mixing desk emulation. Push TRIM until the peaks round off, then lower PAD to compare at the same volume.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| In Trim (TRIM) | FX knob B · send knob A | 13 |
| Out Pad (PAD) | FX knob C · send knob B | 127 |

## Usage

Double-tap FX, select MACKITY with UP or DOWN and press YES. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose MACKITY and press YES to return to the send page.

### First listen

1. On a track with a snare, double-tap FX. Choose MACKITY and press YES, then NO to return to the FX page.
2. Press PLAY. Lower C (PAD) to 32 first. Raise B (TRIM) from 13 to 26 and listen for the peaks rounding off.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.10% mean DSP, 68.53% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 85.2%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

Mackity by Chris Johnson (Airwindows); C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/mackity/)

## Screens and audio

![Mackity on track 16](media/controls.png)
