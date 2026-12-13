# VCA160 for Digitakt II

## Overview

Compress a part with a VCA model that responds to the level of the music. Set the threshold and ratio, then match the level with OUT. Attack and release follow the signal.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Threshold (THRS) | FX knob B · send knob A | 96 |
| Ratio (RATI) | FX knob C · send knob B | 50 |
| Output Gain (OUT) | FX knob D · send knob C | 0 |
| Mix (MIX) | FX knob G · fixed fully wet on sends | 127 |
| Knee (KNEE) | Setup knob B | HARD |

## Usage

Double-tap FX, select VCA160 with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose VCA160 and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a drum loop with loud and quiet hits, double-tap FX. Choose VCA160 and press YES, then NO to return to the FX page.
2. Press PLAY. Lower B (THRS) from 96 to 48. Listen for the louder hits getting quieter.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.05% mean DSP, 68.40% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

VCA160 by MaMarko (Marko Brajković), contributed to octabam (Sam Banks' SDK), from the Octatrack module sdk/octatrack/modules/vca160; C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/vca160/)

## Screens and audio

![VCA160 on track 16](media/controls.png)
