# Plate Verb

Version 0.1.0-experimental · by [Jannik Aßfalg](https://github.com/repeat98) · an FX2 effect for the Octatrack MKI and MKII on the Modwerk base. Not tried on a unit yet.

Idea: the octabam project's VERBERATION reverbs (one module and three mode rows there), done here as one module. The reverb is the plate tank from Jon Dattorro's paper "Effect Design, Part 1: Reverberator and Other Filters" (Journal of the Audio Engineering Society, 1997), written for Modwerk in DSP56300 assembly. No code, tables or settings formats come from octabam or any other project.

## Overview

A reverb for FX2 that does one job at three sizes. The track's left and right are summed, cleared of DC and delayed by PRE, then smeared by four allpass filters into a tank of two halves that feed each other. Each half has a slowly swinging allpass (the movement that keeps a long tail from ringing metallic), a delay, a damping low-pass, the decay gain, a second allpass and a second delay. Seven taps on each side read the tank for a wide stereo image. MODE sets the range SIZE and DECAY move over: ROOM is small and short, PLATE medium, HALL large and long. GATE holds the wet signal while the track plays and closes it like a mixing desk's gate, which empties the tank, so every hit of a gated snare sounds the same.

## Controls

| Knob | Name | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| A | SIZE | 0-127 | 90 | How big the space is, inside the mode's range. A turn glides there (about 0.7 s across the whole range), so moving it bends the tail rather than clicking. |
| B | DECAY | 0-127 | 96 | How long the tail rings. At the defaults: ROOM about 0.35 s, PLATE 1.5 s, HALL 2.9 s to -60 dB; at 127 in HALL it rings for many seconds. |
| C | DAMP | 0-127 | 30 | How quickly the highs die away in the tail: 0 bright, 127 dark. |
| D | PRE | 0-127 | 8 | Pre-delay before the reverb starts, 0.36 ms a step: 0 to 46 ms. A turn glides there. |
| E | GATE | 0-127 | 0 | 0 is off. Above 0 the reverb stays open 5.8 ms a step (up to 0.74 s) after the input falls under -42 dBFS, then fades out over about 320 ms. |
| F | MIX | 0-127 | 40 | Dry and wet: 0 is exactly the dry signal, 127 the reverb alone. |
| Page 2 | MODE | ROOM, PLATE, HALL | PLATE | The range SIZE and DECAY cover. The knob shows the mode's name. Starting points (SIZE/DECAY/DAMP/PRE/GATE/MIX): ROOM 64/60/50/0/0/30, PLATE 90/96/30/8/0/40, HALL 110/96/60/24/0/45; the manifest carries them as the modes' defaults. |

All six page-1 knobs are ordinary FX knobs, so parameter locks, LFOs and scenes reach them. MODE is a select: locking it switches the range, and the reverb glides to the new size.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX2 to open FX2 SETUP.
3. Turn LEVEL to Plate Verb and press YES.
4. Press FX2: SIZE, DECAY and DAMP are on top, PRE, GATE and MIX below. Press FX2 again for page 2 and MODE.

## Quick tutorial

1. Put a snare or a vocal on track 1, pick Plate Verb on FX2 and press play. At the defaults it is a medium plate behind the dry signal.
2. Turn MIX to 127 to hear the reverb alone, then turn MODE on page 2 through ROOM, PLATE and HALL and DECAY up and down to hear the spaces.
3. For a gated snare: MODE PLATE, DECAY 110, GATE 40, MIX 64. Each hit opens a short dense burst that stops dead. Turn GATE back to 0 and MIX to 40 to return to the defaults.

## Compatibility and limitations

- FX2 only: the reverb needs the 16K memory the Octatrack gives each FX2 slot. It uses 15,870 words of it and never touches the last 514, where Sidechain Compressor keeps its key window on T3 and T7.
- The tank is smaller than the paper's at 44.1 kHz (0.6 of its sample counts), so HALL is a medium-large hall, not a cathedral.
- For its first 128 audio blocks (about 46 ms after it is picked) it passes the dry signal while it clears its memory.
- When SIZE, MODE or PRE moves, the reads glide one sample a block, which bends the pitch of the tail slightly while they move.
- A project saved with Plate Verb opens on a base without it as the base's fallback for a missing effect.
- Not tried on a unit yet: hardware tests are planned for 7 December 2026.

## Tests and measurements

See [TESTING.md](TESTING.md). `python3 -B verify.py` runs the render gates in `dsp_host`.

## Authorship and licences

Written by Jannik Aßfalg with Claude, under the MIT licence in LICENSE. Idea: the octabam project's VERBERATION reverb family. Topology and the tank's line lengths and output taps: Jon Dattorro, "Effect Design, Part 1: Reverberator and Other Filters", J. Audio Eng. Soc. 45(9), 1997, a published algorithm. `engine.asm` is written by `generate.py`; edit that.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- plate-verb --pick T1:FX2` builds it and tries it on your unit over USB.
- Check it: `npm run module:doctor -- --draft plate-verb` and `python3 -B verify.py`.
- Change the DSP in `generate.py`, then `python3 -B generate.py`; verify.py fails when `engine.asm` and the generator disagree.
