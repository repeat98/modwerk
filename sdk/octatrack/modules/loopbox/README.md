# Loopbox

Version 0.1.2-experimental · by @jrs1717 · 0.1.2 ran on the Modwerk owner's MKII on 28 December 2026 without a stop, up to one on every track's FX2. Nobody has listened to it on a unit yet. 0.1.1 passed the test procedure on the author's MKII (package 5d3bf7c3, steps 1-11, with DUB); the author kept it, played it and power-cycled: "everything survived".

## Overview

Loopbox is an automatic micro-looper for an audio track's FX2 slot. It keeps the last third of a second of the track and, on a note grid at the project's tempo, loops what was just played:
- **LAYER** stacks three loops of the same audio at different speeds.
- **DUB** records the live track into the loop as it plays, sound-on-sound: each pass keeps the old layers a little quieter and adds what you play, so the loop builds and smears like a short tape loop with the record head on. It builds within one TIME slice and starts on fresh audio at the next, so how far it builds depends on how many passes fit in a slice: at 120 BPM, TIME 1/16 with RPT 2 gives 2 passes of 62.5 ms (close to a plain repeat), 1/8 gives 4, and 1/2 with RPT 1 gives 8 passes of 125 ms. Longer slices and a low RPT build the most.
- **SLIDE** glides two overlapping loops in pitch.

Each type has variations A to D. Each read head fades in and out of the loop by its own position, so loops at any speed are click-free. When a new loop comes along, the heads change over to it one by one as they come round, so old and new loops overlap for a moment instead of leaving a gap. MIX sets how far the loops replace the track, and TAIL lets a loop ring on after it ends.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | TIME | 1/64, 1/32, 1/16, 1/8, 1/4, 1/2 | 1/16 | The note grid at the project's tempo. Loops start only on it and last a whole slice. A slice longer than 179 ms plays as 2, 4, 8, 16 or 32 equal chunks, each looping the latest audio. |
| Main | B | ACT | 0-127 | 64 | How often a slice loops: 0 never, 127 about 70 % of slices. |
| Main | C | SHAP | 0-127 | 32 | The loops' fades: short at 0 (1/64 of a loop), rising evenly to a full swell. |
| Main | D | RPT | 1-8 | 2 | How many times the loop cycles in a chunk: 1 plays the whole chunk once, 8 loops an eighth of it eight times. |
| Main | E | MIX | 0-127 | 64 | Up to 96 the track plays dry between loops and ducks under each one; from 96 to 127 the dry fades out, so 127 is the loops alone. |
| Main | F | TAIL | 0-127 | 64 | After a loop, its heads loop on and fade: 0 a short release (about 50 ms), 127 about 3 s. A loop that starts over a tail picks up from there. |
| Setup | A | TYPE | LAYER, DUB, SLIDE | LAYER | Which kind of loop (above). |
| Setup | B | DIRT | 0-127 | 0 | Grit on the loops: sample-rate reduction, harder crush and clipping drive. |
| Setup | C | VAR | A-D | A | LAYER: A octaves up and down, B a fifth up and a fourth down, C reversed and an octave down, D random speeds. DUB: how long the old layers last, each pass keeping A half of the last, B 70 %, C 85 %, D 94 % (the longest-lasting). SLIDE: A both up an octave, B both down, C one up and one down, D both to a random speed; each glide is even in semitones. |
| Setup | D | WIDE | 0-127 | 0 | Stereo: LAYER's and SLIDE's extra loops spread left and right this far; DUB's passes ping-pong. |
| Setup | E | RAND | 0-127 | 0 | Chaos: random loop counts, speeds, glide targets and places. |
| Setup | F | DGRD | 0-127 | 0 | Degrade: a tail grows dirtier as it fades. |

## Usage

Select an audio track, hold FUNC and press FX2, turn LEVEL to LOOPBOX at the end of the list and press YES. Press FX2 for the main page (TIME, ACT, SHAP, RPT, MIX, TAIL); hold FUNC and press FX2 for the setup page (TYPE, DIRT, VAR, WIDE, RAND, DGRD).

## Quick tutorial

1. Put Loopbox on FX2 of a track playing a drum loop: select the track, hold FUNC and press FX2, turn LEVEL to LOOPBOX at the end of the list and press YES. At the defaults it is LAYER A at 1/16, looping about half the slices.
2. Turn ACT and MIX to 127 to hear only the loops, then hold FUNC and press FX2 and step TYPE through LAYER, DUB and SLIDE, and VAR through A to D. For DUB, set TIME to 1/2 and RPT to 1 so each loop gets eight passes, then play or change the track while a loop runs to hear it layered in.
3. Set TIME to 1/4 and RPT to 1 for longer phrases, raise TAIL to let each loop ring on, and WIDE to spread LAYER's and SLIDE's loops left and right.
4. Turn MIX back to 64 to blend the loops with the track again, or to 0 to hear the track alone.

## Compatibility and limitations

- Loopbox or Glitchbox? Loopbox keeps a short loop going under the track: layered at several speeds, overdubbed or gliding. Glitchbox (a separate module) throws parts of the track back on the beat: chopped, stuttered or stepped through pitches, a glitch at a time. Each takes a track's FX2.
- DUB stops recording the track into the ring while a dub loop plays (the loop is recorded into in place); it records again once the loop ends.
- FX2 only: the capture ring needs an FX2 slot's buffer (15,870 words, stopping short of Sidechain Compressor's key window). With Sidechain Compressor installed, the full number of copies needs base 0.8.13.
- Loops follow the project's tempo but not yet the pattern's steps, track speed or swing, like Glitchbox: free-running tempo slices until the base has a step clock for effects ([issue #2491](https://github.com/repeat98/modwerk/issues/2491)).
- After a second of silent input no loop starts; after four seconds any loop or tail stops, so a stopped track falls silent. The watch listens to the mono sum the ring records.
- It prefers effect id 10, as Fuzzbox, Glitchbox and Midiverb do: over USB the base gives each its own id; in a card set only one of them fits.

## Tests and measurements

0.1.2 needs about 40 % less of the DSP than 0.1.1 in our chip model: 388 cycles a sample at worst, where 0.1.1 takes 649. With TYPE, TIME and RPT left alone it matched 0.1.1 sample for sample in 80 of 80 random runs. If TIME or RPT is turned while a loop plays, a jump that 0.1.1 also makes can come a few samples earlier or later. Turned to DUB in the middle of a loop, it starts to record once the old loop's other heads have faded, within about 43 ms. All of this comes from the DSP emulator.

On the Modwerk owner's MKII every knob was turned while playing. Four on T1-T4 and four on T5-T8 then played at once at the settings it starts with, with a FILTER on every FX1, and again beside Sidechain Compressor. Nobody has listened to it on a unit yet, and no saved project was opened with it.

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in LICENSE. It starts from the author's own Glitchbox engine. Inspired by micro-loop effects in general, with no product's code, tables or names.

## Screens and audio

![FX2 SETUP page with an effect list ending in Loopbox, selected; knobs labelled LAYER, DIRT, VAR, WIDE, RAND and DGRD.](media/ot-location.png)

Hold FUNC and press FX2: Loopbox is chosen at the end of the effect list, with TYPE (here SLIDE), DIRT and VAR on the top row and WIDE, RAND and DGRD below.

![FX2 main page titled Loopbox with knobs TIME, ACT, SHAP, RPT, MIX and TAIL.](media/ot-controls.png)

Press FX2 for the main page: TIME, ACT and SHAP on top, RPT, MIX and TAIL below.

Real LCD pictures of 0.1.2, read over USB from the owner's Octatrack MKII on 28 December 2026 while it ran a development build of base 0.8.13 from RAM; provenance in `media/capture.json`. No audio preview yet.

## Develop

- Hear it: `npm run module:dev -- loopbox --cycles 257 --cycles-kind executed --state 132 --buffer 15870 --slots fx2`.
- Check it: `npm run module:doctor -- loopbox`; `python3 -B verify.py` holds the engine to `reference.py` in `dsp_host`, and `python3 -B test_reference.py` tests the model.
