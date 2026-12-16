# Transient for Digitakt II

## Overview

Punch up drum hits or soften their attack without setting a threshold. Adjust ATCK to shape the onset. Turn SUST to lengthen or tighten the tail.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Attack (ATCK) | FX knob B · send knob A | 0 |
| Sustain (SUST) | FX knob C · send knob B | 0 |
| Time (TIME) | FX knob D · send knob C | 40 |
| Output (OUT) | FX knob F · send knob E | 0 |
| Mix (MIX) | FX knob G · fixed fully wet on sends | 127 |

## Usage

Double-tap FX, select TRANSIENT with UP or DOWN and press YES. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose TRANSIENT and press YES to return to the send page.

### First listen

1. On a track with a snare, double-tap FX. Choose TRANSIENT and press YES, then NO to return to the FX page.
2. Press PLAY. Raise B (ATCK) from 0 to 8. Listen for a sharper hit at the start of each snare.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.25% mean DSP, 68.68% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 79.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

TRANSIENT by Ignorato in octabam (Sam Banks' SDK), from the Octatrack module sdk/octatrack/modules/transient; C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/transient/)

## Screens and audio

![Transient on track 16](media/controls.png)
