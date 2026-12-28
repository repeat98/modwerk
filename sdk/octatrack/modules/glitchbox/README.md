# Glitchbox

Version 0.1.1-experimental · by @jrs1717 · an earlier build of 0.1.1 (f3a0dc68, the same engine, declaring a higher DSP cost) passed test procedure steps 1-10 on the author's MKII and was kept there. The package here has not run on a unit yet. See [TESTING.md](TESTING.md).

## Overview

A glitch effect for FX2 of any track. Glitchbox keeps the last third of a second of what the track plays. At every slice, a note value at the project's tempo, ACT decides whether that slice glitches. A glitched slice is filled with RPT repeats taken from what was just played:

- **CHOP** replays recent pieces in a new order.
- **STUT** ratchets the start of the slice before: each repeat half as long as the last, speeding up into a buzz.
- **ARPG** steps it through pitches: arpeggios or leaps over two octaves.

Up to MIX 96 the track plays as it is between glitches, and while a glitch plays it ducks under each repeat as it swells and comes back in its fades: at 96 the repeat replaces the track at its peak. From 96 to 127 the track fades out everywhere, so 127 is the glitches alone. A tail echoes over the track.

## Controls

Main page (press FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | TIME | 1/64, 1/32, 1/16, 1/8, 1/4, 1/2 | 1/16 | Slice length at the project's tempo: glitches start only on this grid, and a glitch lasts the whole slice. A slice longer than 179 ms plays as 2, 4, 8, 16 or 32 equal chunks, each with its own RPT repeats. |
| B | ACT | 0-127 | 64 | The share of slices that glitch, rising evenly from none at 0 to about 70 % at 127. |
| C | SHAP | 0-127 | 32 | Each repeat's fade in and out: 1/64 of it at 0, rising evenly to a quarter at 64 and a full swell at 127. |
| D | RPT | 1-8 | 4 | Repeats within a glitched slice (within each chunk of a long one). CHOP and ARPG cut it into equal repeats; STUT halves each repeat, a ratchet that speeds up. |
| E | MIX | 0-127 | 64 | How much a glitch takes over. Up to 96 the track plays dry between glitches and ducks under each repeat as it swells, coming back in its fades: 0 the track alone, 96 the repeat replaces it at its peak. From 96 to 127 the track fades out everywhere: 127 is the glitches alone, silent between them. |
| F | TAIL | 0-127 | 64 | After a glitch its last repeat keeps echoing and fades out: 0 none, about a third of a second at 64, about 3 s at 127. The next glitch cuts it. |

Setup page (hold FUNC and press FX2):

| Knob | Name | Values | What it does |
|---|---|---|---|
| A | TYPE | CHOP, STUT, ARPG | The kind of glitch. |
| B | DIRT | 0-127 | 0 | Grit on the glitch only: sample-rate reduction (down to 1/16), a harder bit crush and a clipping drive. 0 clean. |
| C | VAR | A, B, C, D | CHOP: plain, pitched (0.25, 0.5, 2 or 3x), reversed an octave down with fades twice as long, pitched and crushed to 7 bits. STUT: plain, gated to each repeat's first eighth, reversed, five semitones lower each repeat and crushed. ARPG: major arpeggio up, minor arpeggio down, leaps over two octaves, random major steps and crushed. |
| D | WIDE | 0-127 | 0 | Ping-pong: each repeat alternates left and right, as far as WIDE; with RAND, repeats land anywhere in that width. 0 centred. |
| E | RAND | 0-127 | 0 | Chaos: the chance that a glitch takes a random number of repeats, and that each repeat takes a random pitch, a reversal (half as often) and a random place. 0 as set. |
| F | DGRD | 0-127 | 0 | Degrade: a tail grows dirtier as it fades, adding up to this much DIRT by its end. 0 a clean fade. |

Every knob can be parameter-locked and modulated by an LFO. A change takes effect at the next slice.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX2 to open the effect's SETUP, turn LEVEL to GLITCHBOX and press YES.
3. Press FX2 for TIME, ACT, SHAP, RPT, MIX and TAIL. Hold FUNC and press FX2 again for TYPE (A), DIRT (B), VAR (C), WIDE (D), RAND (E) and DGRD (F).

On MKI, FUNC is labelled FUNCTION.

## Quick tutorial

1. Put Glitchbox on FX2 of a track playing a drum loop: select the track, hold FUNC and press FX2, turn LEVEL to GLITCHBOX at the end of the list and press YES. At the defaults it is CHOP A at 1/16, glitching about a third of the slices.
2. Raise ACT for more glitched slices, RPT for faster rolls inside them, and change TIME for longer or shorter slices.
3. Hold FUNC and press FX2, set TYPE to STUT or ARPG and VAR to B, C or D, and play the same loop.
4. Turn MIX to about 96 so each glitch replaces the track, to 127 for the glitches alone, or to 0 to hear the track alone again.

## Compatibility and limitations

- Glitchbox or Loopbox? Glitchbox throws parts of the track back on the beat: chopped, stuttered or stepped through pitches, a glitch at a time. Loopbox (a separate module) keeps a short loop going under the track: layered at several speeds, overdubbed or gliding. Each takes a track's FX2.
- FX2 only: the capture ring needs an FX2 slot's buffer (15,870 words, stopping short of Sidechain Compressor's key window).
- During a long tail the ring stops recording if its write position would reach the window being echoed. It records again, from nothing, once the tail has faded, or when a glitch is due: that glitch ends the tail and waits for a fresh chunk, so it never replays audio from before the freeze.
- Mono capture: the replay is the track's mono sum on both sides, level with the dry track for a mono sample and about 3 dB under it for wide stereo; loud peaks are limited at full scale.
- A repeat is at most 179 ms, what the FX2 buffer holds: long slices are played as chunks, so a 1/2 glitch is several shorter glitches in a row, not one half-note loop.
- Glitches follow the tempo, not the transport: after STOP they would carry on, so Glitchbox watches its input. After a second of silence no new glitch starts; after four seconds any glitch or tail stops. The watch listens to the mono sum the ring records, so a source exactly out of phase between L and R counts as silence (a glitch of it would replay silence anyway).
- FX1 is not offered: an FX1 slot's buffer (3,072 words, 70 ms) is too short for these glitches.
- Slices follow the project's tempo but not yet the pattern's steps, track speed or swing. The owner agreed on [issue #2491](https://github.com/repeat98/modwerk/issues/2491) that free-running tempo slices are fine for now, until the base has a step clock for effects.
- Declared incompatible with Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.
- It prefers effect id 10, as Fuzzbox and Midiverb do. Installed over USB this makes no difference: the base gives each effect its own id. On a card image, stock's 32 effect slots allow only one module an id, so only one of the three can be in the same card set; the card tools refuse a set with more.
- Cost in dsp_host: at most 182.8 executed DSP instructions a sample (the dearest setting with a trig split; 169 unsplit), against stock SPRING REV's 314 (`evidence/performance.json`). On the author's MKII one instance raised a core's DSP load by about 8 points.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in [LICENSE](LICENSE). The design is inspired by glitch effects in general; no product's code, tables, samples or names. Ghost Cut's notes on the FX2 ring (its size and the key window) helped.

## Screens and audio

![FX2 SETUP page with an effect list ending in Glitchbox, selected; knobs labelled STUT, DIRT, VAR, WIDE, RAND and DGRD.](media/ot-location.png)

Hold FUNC and press FX2: Glitchbox is chosen at the end of the effect list, with TYPE (here STUT), DIRT and VAR on the top row and WIDE, RAND and DGRD below.

![FX2 main page titled Glitchbox with knobs TIME, ACT, SHAP, RPT, MIX and TAIL.](media/ot-controls.png)

Press FX2 for the main page: TIME, ACT and SHAP on top, RPT, MIX and TAIL below.

Captured over USB on the author's Octatrack (OS 1.40C, base ddb56b72); see `media/capture.json`. No audio preview yet.

## Develop

- Host test, no tools: `python3 -B test_reference.py`.
- Render gate (Octabam's DSP tools): `python3 -B verify.py`.
- Hear it: `npm run module:dev -- glitchbox`; check it: `npm run module:doctor -- glitchbox`.
