# LOFI2 for Digitakt II

## Overview

Combine a ring modulator or frequency shifter with sample-rate and bit reduction. Pick a mode and range in Setup. Raise MIX on an insert to hear FREQ change the tone. SRR and BRR work even at MIX 0.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Frequency (FREQ) | FX knob B · send knob A | 0 |
| Mix (MIX) | FX knob C · fixed fully wet on sends | 0 |
| Gain / Feedback (GAIN) | FX knob D · send knob C | 0 |
| Sample-Rate Redux (SRR) | FX knob F · send knob E | 0 |
| Bit Reduction (BRR) | FX knob G · send knob F | 0 |
| High-Shelf Cut (LPF) | FX knob H · send knob G (D on Chorus) | 127 |
| Range (RNGE) | Setup knob B | HIGH |
| Mode (MODE) | Setup knob D | RING |
| Ring Phase L/R (AMPH) | Setup knob G | 0 |

## Usage

Double-tap FX, select LOFI2 with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose LOFI2 and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a sustained note, double-tap FX. Choose LOFI2 and press YES, then NO to return to the FX page.
2. Press PLAY. Set B (FREQ) to 56 and raise C (MIX) from 0 to 80. Listen for a metallic tone joining the note.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.48% mean DSP, 68.74% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 79.9%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

LOFI2 by Bryan T, from the Octatrack module sdk/octatrack/modules/lofi2 (octabam, Sam Banks' SDK); C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/lofi2/)

## Screens and audio

![LOFI2 on track 16](media/controls.png)
