# Grainbox

Version 0.1.0-experimental · by @jrs1717 · a draft: bit for bit against its model in `dsp_host`, not yet run on a unit.

## Overview

Grainbox is a granular texture effect for an audio track's FX2 slot. It keeps the last third of a second of the track and, on a note grid at the project's tempo, plays it as grains of 10 to 80 ms with three read heads:
- **CLOUD** sprays grains from the recent audio into an immediate wash.
- **ORBIT** takes grains from a window that sweeps slowly back and forth, for hypnotic drones.
- **SPARK** fires grains together as rhythmic onsets, each a pluck that decays.

Each type has variations A to D. Every grain fades in and out, and each head takes a new grain as it comes round, so textures are click-free. MIX sets how far the grains replace the track, and TAIL how long a texture lingers.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | TIME | 1/64, 1/32, 1/16, 1/8, 1/4, 1/2 | 1/16 | The grid at the project's tempo. Textures start only on it and last a slice; SPARK's onsets divide it. |
| Main | B | ACT | 0-127 | 64 | How often a slice plays as grains: 0 never, 127 about 70 % of slices. |
| Main | C | SHAP | 0-127 | 32 | The grain's length: 10 ms at 0 to 80 ms at 127. |
| Main | D | RPT | 1-8 | 4 | CLOUD: how far back grains are sprayed, in grain lengths. ORBIT: how wide the sweep is. SPARK: onsets a slice. |
| Main | E | MIX | 0-127 | 64 | Up to 96 the track plays dry between textures and ducks under each one; from 96 to 127 the dry fades out, so 127 is the grains alone. |
| Main | F | TAIL | 0-127 | 64 | How long a texture lingers after it ends, and how long a SPARK pluck rings: about 50 ms at 0, 3 s at 127. |
| Setup | A | TYPE | CLOUD, ORBIT, SPARK | CLOUD | Which kind of texture (above). |
| Setup | B | DIRT | 0-127 | 0 | Grit on the grains: sample-rate reduction, harder crush and clipping drive. |
| Setup | C | VAR | A-D | A | CLOUD: A plain, B an octave shimmer, C one head reversed, D crushed. ORBIT: A a fifth and an octave up, B an octave down and up, C dark (an octave and a fourth down), D random speeds. SPARK: A a major arpeggio, B octaves, C stacked fifths, D random steps. |
| Setup | D | WIDE | 0-127 | 0 | Stereo: CLOUD's and ORBIT's grains spread left and right this far; SPARK's onsets ping-pong. |
| Setup | E | RAND | 0-127 | 0 | Chaos: random speeds, steps, onset counts and places. |
| Setup | F | DGRD | 0-127 | 0 | Degrade: a tail grows dirtier as it fades. |

## Usage

Select an audio track, hold FUNC and press FX2, turn LEVEL to GRAINBOX at the end of the list and press YES. Press FX2 for the main page (TIME, ACT, SHAP, RPT, MIX, TAIL); hold FUNC and press FX2 for the setup page (TYPE, DIRT, VAR, WIDE, RAND, DGRD).

## Quick tutorial

1. Put Grainbox on FX2 of a track playing a pad or a drum loop. At the defaults it is CLOUD A at 1/16 with 30 ms grains.
2. Turn ACT and MIX to 127 to hear only the grains, then hold FUNC and press FX2 and step TYPE through CLOUD, ORBIT and SPARK.
3. Raise SHAP for longer grains, RPT for a wider spray or sweep (or more SPARK onsets), and TAIL to let textures linger.
4. Turn MIX back to 64 to blend the grains with the track again.

## Compatibility and limitations

- FX2 only: the capture ring needs an FX2 slot's buffer (15,870 words, stopping short of Sidechain Compressor's key window). On FX1 it passes the track dry.
- Textures follow the project's tempo but not yet the pattern's steps, track speed or swing: free-running tempo slices until the base has a step clock for effects ([issue #2491](https://github.com/repeat98/modwerk/issues/2491)).
- After a second of silent input no texture starts; after four seconds any texture or tail stops. The watch listens to the mono sum the ring records.
- It prefers effect id 10, as Fuzzbox, Glitchbox, Loopbox and Midiverb do: over USB the base gives each its own id; in a card set only one of them fits.
- Declared incompatible with Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in LICENSE. It starts from the author's own Loopbox engine. Inspired by granular effects in general, with no product's code, tables or names.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- grainbox --cycles 363 --cycles-kind executed --state 123 --buffer 15870 --slots fx2`.
- Check it: `npm run module:doctor -- --draft grainbox`; `python3 -B verify.py` holds the engine to `reference.py` in `dsp_host`, and `python3 -B test_reference.py` tests the model.
