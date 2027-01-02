# Stack Drone

Version 0.2.0-experimental · by @AForceTrulyEvil

## Overview

Up to three layers of detuned saws playing a chord, in wide stereo. Add a sub, a dark bed of noise or a bitcrusher, and hold one note for as long as you like. Press SRC + YES: the randomizer is your friend here and turns up lots of new textures.

## Controls

SRC page:

| Knob | Default | What it does |
| --- | --- | --- |
| PTCH | A2 | Pitch, in semitones as FLEX's PTCH: CHROMATIC keys and MIDI notes play in tune. FUNC + turn moves the octave: the knob's middle plays C1 to C5. |
| CHRD | UNIS | Chord, 16 of them, from UNIS to CLST. |
| DETN | 40 | Detune between the two saws of each layer. |
| VOLT | 0 | Cross FM between the saws. |
| OCTV | UP | How the layers spread in octaves. |
| TONE | 64 | Low-pass filter. |

SRC SETUP page:

| Knob | Default | What it does |
| --- | --- | --- |
| LAYR | 2 | Number of layers, 1 to 3. Starts at 2. |
| SUB | ON | Square sub one octave down. |
| NOIS | 8 | Dark noise bed, 0 to 16. |
| SPRD | WIDE | Stereo width. |
| DRFT | OFF | Slow pitch drift: OFF, SLOW, FAST, WILD. |
| CRSH | 0 | Bit and sample-rate reduction. |

## Usage

Double-tap a track key, choose STACK DRONE in the machine list and press YES. No sample is needed.

## Quick tutorial

1. Add a trig on the track and press PLAY. AMP HOLD keeps the drone open.
2. Pick a chord with CHRD, spread it with OCTV and thicken it with LAYR and DETN.
3. Press SRC + YES: the SRC page is randomized and PTCH stays where it was.

## Compatibility and limitations

- Experimental. Tried on one MKI; not on an MKII.
- Keeps sounding, and costing CPU, while the track's AMP envelope is open.
- A track switched back to FLEX gets FLEX's default settings, not the ones it had before the drone.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by A Force Truly Evil, with Claude (Anthropic) as programming assistant. MIT, see LICENSE. The first draft's render glue (the packer record, the once-a-frame control read and the clearing of the stale trig offset) followed UNGEMACH's machine.c by GnocchiBalboa (MIT); since 0.2.0 it is written from the Modwerk documentation. The way NOIS makes its noise also follows UNGEMACH. A Force Truly Evil's brief for this machine never mentioned UNGEMACH: following it was Claude's own choice, made without telling the author.

## Screens and audio

![SRC page](media/stack-drone-src.png) ![SRC SETUP page](media/stack-drone-setup.png)

## Develop

`python3 generate.py` rebuilds the three units manifest.py links from their sources: the tables (engine/gen_tables.py), the engine (engine/) and the machine. `python3 generate.py --check` tells whether they match. Both need the Modwerk toolchain's m68k-elf-gcc.
