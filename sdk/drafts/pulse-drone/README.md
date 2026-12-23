# Pulse Drone

Version 0.2.0-experimental · by @AForceTrulyEvil

## Overview

Two detuned square waves driven by a stepped modulator. Point it at pitch (FM), level (AM), pulse width, or pitch and level together, and run it from slow rhythmic patterns up to very high rates, where it stops being rhythm and creates new harmonics. With sample and hold on top, it pulses, stutters and arpeggiates on its own.

## Controls

SRC page:

| Knob | Default | What it does |
| --- | --- | --- |
| PTCH | A1 | Pitch, in semitones as FLEX's PTCH: CHROMATIC keys and MIDI notes play in tune. FUNC + turn moves the octave: the knob's middle plays C1 to C5. |
| RATE | 40 | Speed of the stepped modulator. |
| AMT | 30 | How hard the modulator hits. |
| DIVD | 1 | Steps of the modulator, 1 to 8. |
| S&H | 0 | Random step, new on every cycle. |
| TONE | 100 | Low-pass filter. |

SRC SETUP page:

| Knob | Default | What it does |
| --- | --- | --- |
| MODE | FM | What the modulator moves: FM, AM, PWM, FMAM. |
| RNG | LO | Modulator range: LO (rhythmic) or HI (audio rate). |
| SPRD | WIDE | Stereo width. |
| NOIS | 6 | Noise, 0 to 16. |
| DETN | 20 | Detune between the two squares. |

## Usage

Double-tap a track key, choose PULSE DRONE in the machine list and press YES. No sample is needed.

## Quick tutorial

1. Add a trig on the track and press PLAY. AMP HOLD keeps the drone open.
2. Turn RATE and AMT for rhythm; set RNG to HI and the modulation becomes new harmonics.
3. Press SRC + YES: the SRC page is randomized and PTCH stays where it was.

## Compatibility and limitations

- Experimental. Tried on one MKI; not on an MKII.
- Keeps sounding, and costing CPU, while the track's AMP envelope is open.
- A track switched back to FLEX gets FLEX's default settings, not the ones it had before the drone.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by A Force Truly Evil, with Claude (Anthropic) as programming assistant. MIT, see LICENSE. The first draft's render glue (the packer record, the once-a-frame control read and the clearing of the stale trig offset) followed UNGEMACH's machine.c by GnocchiBalboa (MIT); since 0.2.0 it is written from the Modwerk documentation. A Force Truly Evil's brief for this machine never mentioned UNGEMACH: following it was Claude's own choice, made without telling the author.

## Screens and audio

![SRC page](media/pulse-drone-src.png) ![SRC SETUP page](media/pulse-drone-setup.png)

## Develop

`python3 generate.py` rebuilds the three units manifest.py links from their sources: the tables (engine/gen_tables.py), the engine (engine/) and the machine. `python3 generate.py --check` tells whether they match. Both need the Modwerk toolchain's m68k-elf-gcc.
