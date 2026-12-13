# Midiverb I/II for Digitakt II

## Overview

Play 225 Midiverb, Midiverb II and Midifex programs. Select MV1, MV2 or FEX with BANK. Turn PROG to choose a program. For a grainy fade, try raising LEVL and lowering the return to match. Start at 64 or back off towards 32 if loud notes crunch.

## Controls

| Control | Location | Default |
| --- | --- | --- |
| Program (PROG) | FX knob B · send knob A | 1 |
| Input level (LEVL) | FX knob C · send knob B | 64 |
| Bank (BANK) | FX knob F · send knob E | MV1 |
| Mix (MIX) | FX knob H · fixed fully wet on sends | 40 |

## Usage

Double-tap FX, select MIDIVERB with UP or DOWN and press YES. Press NO to return to the FX page for the main controls.
Press FUNC + FX, select a send with UP or DOWN and press YES. Choose MIDIVERB and press YES to return to the send page.

### First listen

1. On a track with a short hit, double-tap FX. Choose MIDIVERB and press YES, then NO to return to the FX page.
2. Press PLAY. Set F (BANK) to MV1 and B (PROG) to 28. Raise H (MIX) from 0 to 80 to hear the tail.
3. Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.

## Compatibility and limitations

OS 1.17 with Modwerk 0.3.0. Stop playback before saving the set.

A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.
Two instances can run across tracks and sends. Play the first for about five seconds so the unit can measure the load. With MVR1 on Delay and MVR2 on Reverb, H sends the first to the second.

## Tests and measurements

A03 with one instance, 67.81% mean DSP, 74.45% peak. Whole pattern on OS 1.17, controller c6667539. Peak controller load 78.5%. Ten seconds on track 16. Other patterns can use more.

These measurements used development controllers. The active pattern test on the 0.3.0 release controller remains open. See [the hardware record](TESTING.md).

## Authorship and licences

MIT for the engine only. The Alesis programs are excluded (see LICENSE). Jannik Aßfalg (repeat98), from his Octatrack Midiverb module. Original programs by Keith Barr and Alesis. With thanks to Eric Brombaugh and thement for their reverse engineering.

[Licence](LICENSE) · [Engine and controls](../../../digitakt-ii/midiverb/)

## Screens and audio

![Midiverb I/II on track 16](media/controls.png)
