# FET76 for Digitakt II

## Overview

Drive a fast FET peak limiter and choose how quickly it releases. Select a ratio and push INPT. Use OUTP to compare the compressed signal at the same level.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Input (INPT) | FX knob B · send knob A | 0 |
| Output (OUTP) | FX knob C · send knob B | 0 |
| Attack (ATK) | FX knob D · send knob C | 100 |
| Release (REL) | FX knob F · send knob E | 64 |
| Ratio (RATI) | FX knob G · send knob F | 20:1 |
| Mix (MIX) | FX knob H · fixed fully wet on sends | 127 |
| Revision (REV) | Setup knob B | LN |

## Usage

Double-tap FX, select FET76 with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose FET76 and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a drum loop, double-tap FX. Choose FET76 and press YES, then NO to return to the FX page.
2. Press PLAY. Set C (OUTP) to −12. Turn B (INPT) from −16 to 16. Listen for the loudest hits flattening out.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.38% mean DSP, 68.70% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.6%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

FET76 by MaMarko (Marko Brajković), contributed to octabam (Sam Banks' SDK), from the Octatrack module sdk/octatrack/modules/fet76; C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/fet76/)

## Screens and audio

![FET76 on track 16](media/controls.png)
