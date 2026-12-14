# Tuned Comb for Digitakt II

## Overview

Tune a comb filter by note and fine pitch. On an insert, raise MIX to hear the comb. Set PTCH and FINE to the key of the pattern. Raise FB for longer ringing and lower LP to darken it.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Pitch (PTCH) | FX knob B · send knob A | C3 |
| Fine Tune (FINE) | FX knob C · send knob B | 0 |
| Lowpass (LP) | FX knob D · send knob C | 127 |
| Feedback (FB) | FX knob F · send knob E | 32 |
| Mix (MIX) | FX knob H · fixed fully wet on sends | 0 |

## Usage

Double-tap FX, select TUNED COMB with UP or DOWN and press YES. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose TUNED COMB and press YES to return to the send page.

### First listen

1. On a track with a short click, double-tap FX. Choose TUNED COMB and press YES, then NO to return to the FX page.
2. Press PLAY. Raise H (MIX) from 0 to 80 to hear a pitched ring. At 0 you hear only the original click.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.66% mean DSP, 69.03% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 78.1%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

TUNED COMB by Bryan T, contributed to octabam (Sam Banks' SDK), from the Octatrack module sdk/octatrack/modules/tuned-comb; C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/tuned-comb/)

## Screens and audio

![Tuned Comb on track 16](media/controls.png)
