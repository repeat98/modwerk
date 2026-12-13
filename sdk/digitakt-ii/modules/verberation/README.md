# Verberation for Digitakt II

## Overview

Give a snare a bright room, a smooth plate, a wide hall or a short gated burst. Start on PLATE with MIX at 35. ROOM adds early reflections. HALL swings both sides of the tank in opposite directions. In 80S, the gate listens for a new hit even when the previous sound is still playing.

## Controls

| FX | Send | Control | PLATE | What it does |
|---|---|---|---|---|
| B | A | TIME | 82 | Length of the decay |
| C | B | DIFF | 100 | Density of the reflections |
| D | C | GATE | 0 | Off at zero, otherwise hold for 52–784 ms before fading |
| F | E | HP | 20 | Remove low end from the tail |
| G | F | LP | 90 | Turn down for darker repeats |
| H | — | MIX | 35 | Dry at zero, full dry and wet at 64, wet alone at 127 |

| Setup | Control | PLATE | What it does |
|---|---|---|---|
| B | TYPE | PLATE | ROOM, PLATE, HALL or 80S |
| C | SIZE | 127 | Tank length from 20% to full size |
| D | PRE | 0 | Delay the wash by up to 69 ms |
| F | MOD | 64 | Depth of pitch movement in the tail |
| G | RATE | 64 | Speed of the two modulation waves |
| H | GAIN | 51 | How hard the input drives the tank |

## Usage

Double-tap FX, choose VERBRATION with UP or DOWN and press YES. Press NO for the track's FX page. Knobs A and E still set the two sends.

To share a return, press FUNC + FX, choose a send and press YES. Choose VERBRATION and press YES again. Set the amount with the send level. Press YES for Setup.

### First listen

1. On a snare track, double-tap FX, choose VERBRATION and press YES.
2. Press NO and turn H (MIX) up from zero. Raise B (TIME) to stretch the plate tail.
3. Double-tap FX and turn B (TYPE) to 80S. Press NO and turn D (GATE) to shorten the burst. Set it to zero for an open tail.
4. To return to stock, double-tap FX, choose Default and press YES, then NO. Do this before ending a USB trial.

## Screens and audio

![Track 16 with TIME, DIFF, GATE, HP, LP and MIX](media/controls.png)

Turn H to blend the plate into the dry hit.

![FX Setup showing TYPE set to 80S](media/eighties.png)

Turn B to 80S for a tail that closes between hits.

![VERBRATION on the Reverb send with VRBN in the second row](media/sendplate.png)

Use the send level to balance the fully wet return.

## Compatibility and limitations

Use one insert or one send on the VR02 development build of OS 1.17. The released 0.3.0 base lacks effect slot 15. The effect shares the FX and send lists and claims no shortcut. The six main knobs use the track's FX positions. Setup belongs to the kit.

Changing TYPE loads that sound's starting values, including MIX on inserts. On sends the return stays fully wet. The gate responds to audio. Delay lengths, hold and modulation run in audio time, independent of tempo. The Octatrack's triple-STOP hook is absent on Digitakt II.

On VR02, continuous panel edits can interrupt the USB trial. The unit refused a second instance with DSP FULL. If the trial ends while the effect is selected, choose Default to clear VRBN MISSING.

## Tests and measurements

The [USB run](TESTING.md) covered all four types, track 16 and each send. PLATE on track 16 took the whole pattern to 50.05% mean DSP load and 53.35% peak.

## Authorship and licences

Sam Banks (sambanks) designed [Verberation in octabam](https://github.com/sambanks/octabam/tree/ad1523f2cb1f45d5d1ef6b21be62a562e9dfb8e2/modules/verberation) after Émilie Gillet’s reverb for Mutable Instruments Clouds. Zac Kyoti sized the Octatrack ring and Yves Rosius worked on its taps. Jannik Aßfalg (repeat98) maintains the [Digitakt II port](../../verberation/). The engine follows Sam's float model in C at 48 kHz. See [licences](LICENSE).
