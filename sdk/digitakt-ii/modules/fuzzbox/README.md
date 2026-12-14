# Fuzzbox for Digitakt II

## Overview

Shape a fuzz pedal with four voicings and a sputtering decay. Choose SUST for long sustain or OCTV for an octave up. Turn SPUT to break up the tail.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Distortion (DIST) | FX knob B · send knob A | 64 |
| Tone (TONE) | FX knob C · send knob B | 64 |
| Volume (VOL) | FX knob D · send knob C | 64 |
| Mix (MIX) | FX knob F · fixed fully wet on sends | 127 |
| Mode (MODE) | Setup knob B | SUST |
| Sputter (SPUT) | Setup knob D | 0 |

## Usage

Double-tap FX, select FUZZBOX with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose FUZZBOX and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a bass note, double-tap FX. Choose FUZZBOX and press YES, then NO to return to the FX page.
2. Press PLAY. Turn B (DIST) from 16 to 96. Listen for a rougher edge as the note sustains.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.60% mean DSP, 69.22% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 82.8%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

Design and Octatrack engine by jrs1717 (sdk/octatrack/modules/fuzzbox); C port for SHARC devices by Modwerk under the same licence.

[Licence](LICENSE) · [Engine and controls](../../../effects/fuzzbox/)

## Screens and audio

![Fuzzbox on track 16](media/controls.png)
