# FM Drone

Version 0.1.0-experimental · by @AForceTrulyEvil

## Overview

A living drone from up to four detuned FM pairs. They beat, drift and grind against each other, from a warm hum to a wall of metal, all from one track and no samples. MOVE keeps every operator drifting on its own. Press SRC + YES: the randomizer is your friend here and turns up lots of new textures.

## Controls

SRC page:

| Knob | Default | What it does |
| --- | --- | --- |
| PTCH | 24 | Pitch of the drone. |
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

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by A Force Truly Evil, with Claude (Anthropic) as programming assistant. MIT, see LICENSE.

## Screens and audio

![SRC page](media/fm-drone-src.png) ![SRC SETUP page](media/fm-drone-setup.png)

## Develop

`python3 generate.py` rebuilds the machine unit; the engine sources are in engine/.
