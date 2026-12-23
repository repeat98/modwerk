# FM Drone

Version 0.2.0-experimental · by @AForceTrulyEvil

## Overview

A living drone from up to four detuned FM pairs. They beat, drift and grind against each other, from a warm hum to a wall of metal, all from one track and no samples. MOVE keeps every operator drifting on its own. Press SRC + YES: the randomizer is your friend here and turns up lots of new textures.

## Controls

SRC page:

| Knob | Default | What it does |
| --- | --- | --- |
| PTCH | A1 | Pitch, in semitones as FLEX's PTCH: CHROMATIC keys and MIDI notes play in tune. FUNC + turn moves the octave: the knob's middle plays C1 to C5. |
| RTIO | 24 | Modulator to carrier ratio, from consonant to metallic. |
| DEPT | 40 | FM depth. |
| DETN | 30 | Detune between the pairs, in hertz. |
| FDBK | 0 | Operator feedback, from clean to noise. |
| DIST | 0 | Amount of distortion. |

SRC SETUP page:

| Knob | Default | What it does |
| --- | --- | --- |
| VOIC | 4 | Number of FM pairs, 1 to 4. |
| BRNG | FINE | DETN range: FINE or WIDE. |
| SPRD | WIDE | Stereo width: MONO, NARW, WIDE, FULL. |
| DTYP | FOLD | Distortion type: FOLD, ASYM, CRSH, HARD. |
| MOVE | 24 | Slow random drift. |

## Usage

Double-tap a track key, choose FM DRONE in the machine list and press YES. No sample is needed.

## Quick tutorial

1. Add a trig on the track and press PLAY. AMP HOLD keeps the drone open.
2. Turn RTIO and DEPT to move from a warm hum to metallic textures; FDBK and DIST add grit.
3. Press SRC + YES: the SRC page is randomized and PTCH stays where it was.

## Compatibility and limitations

- Experimental. Tried on one MKI; not on an MKII.
- Keeps sounding, and costing CPU, while the track's AMP envelope is open.
- A track switched back to FLEX gets FLEX's default settings, not the ones it had before the drone.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by A Force Truly Evil, with Claude (Anthropic) as programming assistant. MIT, see LICENSE. The first draft's render glue (the packer record, the once-a-frame control read and the clearing of the stale trig offset) followed UNGEMACH's machine.c by GnocchiBalboa (MIT); since 0.2.0 it is written from the Modwerk documentation. The idea of one knob that travels a path of ratios (RTIO) and the slow drift of each voice also come from UNGEMACH. A Force Truly Evil's brief for this machine never mentioned UNGEMACH: following it was Claude's own choice, made without telling the author.

## Screens and audio

![SRC page](media/fm-drone-src.png) ![SRC SETUP page](media/fm-drone-setup.png)

## Develop

`python3 generate.py` rebuilds the three units manifest.py links from their sources: the tables (engine/gen_tables.py), the engine (engine/) and the machine. `python3 generate.py --check` tells whether they match. Both need the Modwerk toolchain's m68k-elf-gcc.
