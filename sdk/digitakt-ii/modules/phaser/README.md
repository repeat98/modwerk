# Phaser for Digitakt II

## Overview

Sweep a phaser with 4, 6, 8 or 12 stages and feedback of either sign. Choose the stage count in Setup. Set the sweep free or lock it to the pattern with SYNC.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Speed (SPD) | FX knob B · send knob A | 40 |
| Depth (DEP) | FX knob C · send knob B | 80 |
| Feedback (FB) | FX knob D · send knob C | 0 |
| Centre (CENT) | FX knob F · send knob E | 64 |
| Mix (MIX) | FX knob G · fixed fully wet on sends | 127 |
| Stages (STGS) | Setup knob B | 4 |
| Sync (SYNC) | Setup knob D | FREE |

## Usage

Double-tap FX, select PHASER with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose PHASER and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a sustained chord, double-tap FX. Choose PHASER and press YES, then NO to return to the FX page.
2. Press PLAY. Raise C (DEP) from 0 to 96. Listen for a hollow sweep through the chord.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.24% mean DSP, 68.76% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 84.8%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

Phaser 4-12 follows the PHSR mode of Sam Banks’ MODULATION in octabam, via the Octatrack module sdk/octatrack/modules/phaser.

[Licence](LICENSE) · [Engine and controls](../../../effects/phaser/)

## Screens and audio

![Phaser on track 16](media/controls.png)
