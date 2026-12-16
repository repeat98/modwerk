# Air Chorus for Digitakt II

## Overview

Widen a send with Chris Johnson’s Airwindows Chorus. Set the speed and range, then use DEP to bring in more movement. Only one send can use Air Chorus at a time.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Speed (SPD) | send knob A | 64 |
| Range (RNG) | send knob B | 64 |
| Depth (DEP) | send knob G (D on Chorus) | 127 |

## Usage

Press FUNC + FX, select a send with UP or DOWN and press YES. Choose AIR CHORUS and press YES to return to the send page.

### First listen

1. Start with a sustained chord routed to Chorus. Press FUNC + FX, select Chorus and press YES. Choose AIR CHORUS and press YES.
2. Press PLAY and raise D (DEP) from 0 to 96. Listen for movement in the returning chord.
3. Press STOP. To restore the original chorus, press YES on the Chorus page, choose CHORUS and press YES.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 61.30% mean DSP, 65.23% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 78.2%. Ten seconds on the Delay send. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

Chorus by Chris Johnson (Airwindows); C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/airwindows-chorus/)

## Screens and audio

![Air Chorus on the Delay send](media/controls.png)
