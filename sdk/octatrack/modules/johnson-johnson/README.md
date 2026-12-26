# Johnson Johnson

0.1.2-experimental · Octatrack FX1 / FX2 · @repeat98

## Overview

Turn a drum break into a conversation. One hit talks, the next loses bits, the next shifts down in pitch. Or keep the rhythm and change all the hits together. DICE remembers which effect goes where. SEED brings back a phrase you liked.

Everything starts with the sound on the track. The vowels come from moving filters. The FM carrier follows the input. No vocal samples are involved.

## Usage

Select an audio track. Hold FUNC and press FX1 or FX2. Turn LEVEL to **JOHNSON X2** and press YES. On the setup page turn C to choose TYPE. Press the FX key to see the moving pattern. Tall bars mark hits. Turn C on that page to choose one of seven programs. Hold FUNC and press the FX key again to get back to setup.

## Make a drum break talk

1. Play a bright drum break. Start in VOWL with RAND, SEED 11 and DENS 44. Turn C to GIBR. The first three syllables land on steps 3, 4 and 5.
2. On setup turn D left to ENV −32. Each hit now opens quickly and dies away over the step. Shorten GATE to 63 to fit that same shape into half a step. Turn ENV right to +32 for a swell instead.
3. Return ENV to 0 and GATE to 127. Switch TYPE to DECI, press the FX key and turn C to 8BIT. The sample rate drops away at the end of each hit. Turn HOLD up for rougher edges.
4. Switch TYPE to DICE and try P7. Its vowel hits use GIBR. Raise DENS to 96 for a busy fill. Turn MIX past 96 to lower the gaps. At 127 you hear only the processed hits.
5. Put VOWL in FX1 with STPS 15 and SHFT in FX2 with STPS 16. The two patterns drift past each other. Or leave FX2 free for a delay to catch the ends of words.

## Controls

| Encoder | FX1 or FX2 | FUNC + the same FX key |
| --- | --- | --- |
| A | SEED 11 recalls the rhythm, syllables and DICE choices | MODE RAND scatters hits, EVEN spaces them, FILL favours the end |
| B | DENS 44 sets how many steps play the effect | VARY 0 keeps the same gesture, turn up for more differences between hits |
| C | Program 1–7, see below | TYPE VOWL, DECI, SHFT, FM or DICE |
| D | MOVE, HOLD, AMT or DPTH | ENV 0 keeps the level flat. Left shortens the decay, right swells into the end |
| E | MTH or BEND | GATE 127 uses a whole step. Shorten it to fit the envelope into less time |
| F | MIX 86 blends the effect into the selected hits | STPS 16 sets an independent cycle of 1–64 track steps |

Each column follows one position of encoder C. Switch TYPE to keep that program number. DICE uses that column for every effect it picks.

| TYPE | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| VOWL | WAH | YAY | WOW | MEOW | GULP | BABY | GIBR |
| DECI bits | 6 | 5 | 4 | 3 | 2 | 8 | 12 |
| SHFT Hz | −120 | −36 | −7 | +7 | +36 | +120 | +440 |
| FM Hz | 49 | 73 | 98 | 147 | 196 | 294 | 392 |
| DICE | P1 | P2 | P3 | P4 | P5 | P6 | P7 |

- **VOWL** moves three filter peaks. WAH opens from OO to AH. YAY and WOW close again. MEOW slides down from EE, GULP goes deep and BABY chatters twice. GIBR draws from twenty phrases. MOVE sets the speed. MTH changes both mouth opening and voice size. VARY borrows other vowels or varies mouth size in GIBR.
- **DECI** reduces bit depth and holds each sample for longer. Each program has its own sample-rate curve. In order they fall, rise, dip, drop in steps, dip twice, fall late and stay level. HOLD sets how long to hang on to a sample.
- **SHFT** adds or subtracts a fixed number of hertz across the spectrum. Try ±7 for a slow beat against the dry track, or +120 for metallic percussion. AMT at centre gives the displayed shift, left reduces it and right nearly doubles it.
- **FM** lets your track modulate the frequency of a sine wave. DPTH sets how far the pitch swings. At minimum you hear the carrier following the volume of the track. The display rounds its frequency to whole hertz.
- **DICE** chooses one effect per hit. D and E act as the controls of the chosen effect. Its DECI hits keep each program's sweep, use at least six bits and smooth longer holds up to 20 samples. This keeps quiet slices audible and softens sharp jumps. Choose DECI directly for the full range down to two bits.

For DECI, SHFT and FM, BEND sweeps D over each step and VARY changes its starting point. D, E and ENV run from −64 to +63 with 0 at centre. Other continuous controls run from 0 to 127.

MIX 0 returns to dry. Up to 96, gaps stay at full level. At 112 they play at half level. At 127 both the gaps and the closed part of each gate go silent after a short fade. DENS 0 at full MIX therefore silences the track during playback. STOP then PLAY restarts the phrase. The map shows Part values before locks and modulation. Hold a scene or a trig in grid recording to use the normal dials.

## Compatibility and limitations

FX1 and FX2 on a stream-enabled Modwerk base for OS 1.40C. The base shares eight stream lanes across both slots and other streaming modules. Each active copy needs one, so at most eight play at once over all tracks and both slots. If STREAM FULL appears when you pick the effect, the previous effect stays in place. Free a lane and pick again. A slot recalled without a lane passes the input through.

The wet signal is mono. The dry path keeps the stereo image. Switching between effects fades through the gap level for a few milliseconds. Very short gates can leave little time for a swell. Vowels need harmonics to work with. A pure sine or a bass drum may give them very little to say.

## Tests and measurements

0.1.2 needs about 40% less of the DSP than 0.1.1 in our chip model. On one Octatrack MKII eight copies ran on four tracks, on T1 to T4 and on T5 to T8. Its recordings match 0.1.1's. Nobody has listened to it there yet. SHFT and FM read their sine from the Octatrack's own OS while they play. No part of it is in the module.

DECI deliberately folds high frequencies down into the audible range. The 6-bit test reached +12.4 dBc relative to the remaining test tone. In DICE at maximum MOVE, P5 reached +30.7 dBc on a 9.1 kHz tone with very little of the original pitch left. SHFT and FM move energy away from that tone and also exceed the default relative threshold. See [TESTING.md](TESTING.md) for all five settings and the hardware checks.

## Authorship and licences

Jannik Aßfalg (@repeat98), MIT, see [LICENSE](LICENSE). The grid, display and placement adapt the author's Dub Johnson and Scat Johnson. Euclid and Deja Vu document the timing conventions. The effect runs on its own.

## Screens and audio

[Choose JOHNSON X2 in FX1](media/ot-setup.png) and follow [the moving pattern](media/ot-controls.png). [Select the same effect in FX2](media/ot-setup2.png) for [an independent cycle](media/ot-cycle.png).

**Audio preview.** [Loose Change, 125 BPM](media/audio-preview.mp3). The full beat plays for four bars. At 7.68 seconds the kick drops out for one bar of dry percussion and chords. GIBR starts at 9.60 seconds. Listen for DECI at 16.32 seconds, SHFT at 19.20 and FM at 21.12. The beat returns under DICE at 23.04. The last bar leaves GIBR on its own at MIX 127. The offline render uses the module’s DSP. [Settings](media/audio-preview.json) · [Media rights](media/LICENSE.md).
