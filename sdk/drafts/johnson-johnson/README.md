# Johnson Johnson

0.1.0-experimental · Octatrack FX1 / FX2 · @repeat98

## Overview

Make a breakbeat talk. Three moving filter peaks pull vowel sounds out of your track on the steps marked by tall bars. WAH opens from OO to AH. YAY and WOW close again. MEOW slides down from EE, GULP goes deep and BABY chatters twice. GIBR picks from twenty little phrases and remembers which one goes where. It shapes the audio already playing on the track. There are no vocal samples.

## Usage

Select an audio track. Hold FUNC and press FX1 or FX2, turn LEVEL to JOHNSON X2 and press YES. Press that FX key to follow its pattern. Turn C to change the voice. Hold FUNC and press the same key again for the setup page.

Put JOHNSON X2 in FX1 and leave a delay or reverb in FX2 to hear the vowels trail off. You can also use both slots on one track. Try WAH with STPS 15 in FX1 and GIBR with STPS 16 in FX2. Each slot keeps its own controls and cursor.

## Quick tutorial

1. Play a bright drum break or a buzzy synth. Start with SEED 11 and DENS 44. In RAND the first three vowels land on steps 3, 4 and 5.
2. Turn C to GIBR and raise DENS to 88. Turn SIZE up on the setup page to make the voice deeper.
3. Set STPS to 15 against a 16-step loop. The phrase moves one step earlier on each pass. Press STOP then PLAY to start again. Lower MIX to zero for the dry track.

## Controls

| Encoder | FX1 or FX2 | FUNC + the same FX key |
| --- | --- | --- |
| A | SEED 11 recalls the rhythm and syllables | MODE RAND scatters hits, EVEN spaces them, FILL favours the end |
| B | DENS 44 sets how many steps speak | VARY 0 invites other voices as you turn it up, or changes each mouth size in GIBR |
| C | VOIC WAH, YAY, WOW, MEOW, GULP, BABY or GIBR | SIZE 0 at centre, tiny to deep |
| D | MOVE 0 at centre, from frozen to fast | RES 64 sharpens the vowel peaks |
| E | MTH 0 at centre, close or open the mouth | GATE 127 speaks for the whole step, turn down to shorten |
| F | MIX 86 blends the voice into the selected steps | STPS 16 sets an independent cycle of 1–64 track steps |

Centred controls run from −64 to +63. Other continuous controls run from 0 to 127. The map shows Part settings before locks and modulation. Hold a scene or a trig in grid recording to use the normal dials.

## Compatibility and limitations

FX1 and FX2 on a stream-enabled Modwerk base for OS 1.40C. The base shares eight stream lanes across both slots and other streaming modules. Each active copy needs one. If STREAM FULL appears when you pick the effect, the previous effect stays in place. Free a lane and pick again. A slot recalled without a lane passes the input through. The wet signal is mono. The stereo input passes between gestures after a short fade. The voice needs sound to work with. A pure sine or a bass drum may give it very little to say.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Jannik Aßfalg (@repeat98), MIT, see [LICENSE](LICENSE). The grid, display and placement adapt the author's Dub Johnson and Scat Johnson. Euclid and Deja Vu document the timing conventions. The effect runs on its own.

## Screens and audio

[Choose JOHNSON X2 in FX1](media/ot-setup.png) and set STPS to 15 for [a moving WAH pattern](media/ot-controls.png). [Select the same effect in FX2](media/ot-setup2.png), choose GIBR, then try FILL with STPS 64 for [a four-row phrase](media/ot-cycle.png). These are LCD captures from the timed MKII trial.

**[Audio preview](media/audio-preview.mp3)** · A drum and bass loop plays dry for two seconds. Each voice gets one bar in encoder order at MIX 105. GIBR starts at 14 seconds. At 16 seconds the pattern gets busier with DENS 96, VARY 104 and MIX 116, then SEED changes from 11 to 63. This offline render runs the module DSP at a simulated 120 BPM with the same gain throughout.
