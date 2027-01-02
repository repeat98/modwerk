# Multi

Version 0.8.0-experimental · by @AForceTrulyEvil

## Overview

The Octatrack is built around samples, and Multi takes that all the way. Load huge libraries and play them as real instruments: acoustic ones such as the piano, or any multisampled synthesizer. Libraries with several velocity layers are supported: the VEL knob loads the layer.

Planned for later: recording melodies from an external keyboard, with velocity.

## Controls

| Knob | Default | What it does |
| --- | --- | --- |
| PTCH | 0 | Pitch, one octave down or up. |
| VEL | 127 | Velocity: loads the layer of the instrument that answers to it. |
| VOIC | 1 | Voices, 1 to 4. |
| VIB | 0 | Vibrato depth, up to 3 semitones. |
| SPD | 79 | Vibrato speed, 1 to 10 Hz. |

## Usage

Choose MULTI on a track and load an instrument into a Static slot. Each key plays the sample that belongs to that note. Multi reads SFZ
instruments and .elmulti multisample files. It also plays a sliced sample, one slice per key.

## Voices

One knob turns the next tracks into extra voices. Play on the master track: the notes are spread over the voices, and each one is
recorded on its own track's sequencer.

- One sound, one place: turn a knob on the master and every voice follows.
- Mute the master and they all go quiet together. Solo and cue too.
- Every note keeps its own amp envelope.
- Everything runs through the master track's effects (with the base change mentioned below).
- Clear the master's trigs and the voices are cleared with it, with undo.
- Go back to one voice and the borrowed tracks get their old contents back, also after a power cycle.

Four voices is the limit: the voices share the DSP core that runs the effects. Put the master on track 1 or 5 to use all four with shared effects.

## Quick tutorial

1. Copy an SFZ instrument and its WAV files to the card.
2. Choose MULTI, load the instrument into a Static slot and play in CHROMATIC mode.
3. Set VOIC to 3 and play chords.

## Compatibility and limitations

- Experimental. Tried on one MKI; not on an MKII.
- Shared effects for the extra voices need a base change that is not in this pull request.
- One velocity layer is loaded at a time, for the whole instrument. Up to 512 zones across loaded instruments.
- Each extra voice takes a track. What it held is kept in `multi.work` in the project folder (`multi.strd` after SAVE PROJECT).
  Multi writes it by itself, two seconds after you stop and let go of the keys. Turned off before that, the last borrowed tracks
  cannot come back.
- 64 borrowed tracks fit in a project. With none free the unit says NO ROOM FOR VOICES and borrows nothing. MULTI FILE ERROR
  means the file is damaged: Multi leaves it alone and borrows nothing.
- The keys do not follow Scale Quantizer or FOLD.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

A Force Truly Evil, with Claude (Anthropic) as programming assistant. MIT, with the notices in LICENSE.

## Screens and audio

To add.

## Develop

`multi_core.s` is generated from `multi_machine.c` and its headers: `python3 -B generate.py`, or `--check`. `unit.s` is written by hand.
`python3 -B test_multi_keep.py` tests the borrowed tracks and their file on the host.
