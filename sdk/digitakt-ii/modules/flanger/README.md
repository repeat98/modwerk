# TZ Flanger for Digitakt II

## Overview

Sweep a delayed copy through the dry signal with a through-zero flanger. Set the centre with MAN and the width with DEP. Use SYNC to follow the track speed.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Speed (SPD) | FX knob B · send knob A | 40 |
| Depth (DEP) | FX knob C · send knob B | 64 |
| Feedback (FB) | FX knob D · send knob C | 0 |
| Manual (MAN) | FX knob F · send knob E | 0 |
| Mix (MIX) | FX knob G · fixed fully wet on sends | 127 |
| Sync (SYNC) | Setup knob B | FREE |
| Polarity (POL) | Setup knob C | POS |

## Usage

Double-tap FX, select FLANGER with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose FLANGER and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a sustained chord, double-tap FX. Choose FLANGER and press YES, then NO to return to the FX page.
2. Press PLAY. Move C (DEP) from 0 to 96. Listen for the delayed copy sweeping across the original.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.78% mean DSP, 69.35% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 84.7%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. The USB connection dropped after the takes. Power cycling restored communication. See [the hardware record](TESTING.md).

## Authorship and licences

TZ Flanger by repeat98, from the Octatrack module sdk/octatrack/modules/flanger; the idea from the FLNG and PHSR modes of Sam Banks' MODULATION in octabam.

[Licence](LICENSE) · [Engine and controls](../../../effects/flanger/)

## Screens and audio

![TZ Flanger on track 16](media/controls.png)
