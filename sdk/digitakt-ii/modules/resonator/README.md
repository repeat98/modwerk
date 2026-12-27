# Resonator for Digitakt II

## Overview

Turn a short hit into a ringing chord with eight tuned partials. Pick a type and voice count in Setup. Set the chord and pitch, then lengthen the decay.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Pitch or Degree (PTCH) | FX knob B · send knob A | 57 |
| Chord (CHRD) | FX knob C · send knob B | MAJ |
| Decay (DCAY) | FX knob D · send knob C | 64 |
| Tone (TONE) | FX knob F · send knob E | 0 |
| Gain (GAIN) | FX knob G · send knob F | 32 |
| Mix (MIX) | FX knob H · fixed fully wet on sends | 64 |
| Note or Colundi (COLN) | Setup knob B | NOTE |
| Body Type (TYPE) | Setup knob C | STRNG |
| Voices (VOIC) | Setup knob D | 3 |
| Scale (SCAL) | Setup knob F | OFF |

## Usage

Double-tap FX, select RESONATOR with UP or DOWN and press YES. Adjust the setup controls here. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose RESONATOR and press YES to return to the send page. Press YES again for the setup controls.

### First listen

1. On a track with a short click, double-tap FX. Choose RESONATOR and press YES, then NO to return to the FX page.
2. Press PLAY. Raise D (DCAY) from 24 to 88. Listen for the chord ringing between clicks.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.

## Tests and measurements

A03 with one instance, 62.28% mean DSP, 68.65% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 77.4%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

Resonator by Jannik Aßfalg (repeat98), from the Octatrack module sdk/octatrack/modules/resonator; the Colundi frequencies are Aleksi Perälä's (colundi.net), used with permission.

[Licence](LICENSE) · [Engine and controls](../../../effects/resonator/)

## Screens and audio

![Resonator on track 16](media/controls.png)
