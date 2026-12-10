# MAXSAW

A Model:Cycles mod by @durchgemacht. Version 0.1.0-experimental, for OS 1.13 on Modwerk's Model:Cycles base.

## Overview

Adds a machine of seven detuned sawtooths with a sub. Press MACHINES and turn to MAXSAW, after CHORD. It has its own
icon in the list.

One sawtooth plays the note, six lie around it. COLOR spreads the six, SHAPE mixes them in and SWEEP moves a
high-pass against the note. CONTOUR brings in a sub one octave below the note. The spacing, the detune curve and the mix
are based on Adam Szabo's analysis.

At every trig the seven sawtooths start at random phases, so no two notes start the same. Hold MACHINES and turn
CONTOUR to narrow that down: at 0 every note starts the same, with a hard attack.

DECAY, GATE and PUNCH work as on TONE.

## Controls

| Control | What it does |
| --- | --- |
| COLOR (MaxSaw Detune, DET) | How far the six side sawtooths lie from the note. Little up to the middle, then steeply. Default 64 |
| SHAPE (MaxSaw Mix, MIX) | From the centre sawtooth alone to all seven. Default 95 |
| SWEEP (MaxSaw Tone, TONE) | The high-pass against the note, 16 steps an octave. 32 is at the note; lower is fuller, higher is thinner. Default 32 |
| CONTOUR (MaxSaw Sub, SUB) | The sub's level. 0 is off. Default 0 |
| Hold MACHINES, turn CONTOUR (MaxSaw Phase, PHAS) | How far the phases scatter at a trig. 127 is a new random start each time, 0 starts all together. Default 127 |
| Hold MACHINES, press PUNCH | The sub one octave below the note (off) or two (on) |
| MIDI CC 23 | Sets PHAS on the track's channel |

Every knob, Phase included, is a parameter lock, LFO and velocity destination; FUNC and Control All work on them as
on any machine.

## Usage

Wide leads and pads, and thick basses with the sub. Lock the sub on single steps to give some notes more weight; put the
LFO on COLOR for a slowly moving width.

### Quick tutorial

1. Press MACHINES, turn to MAXSAW and play a few notes with a long DECAY.
2. Turn COLOR up for a wider sound. Turn SHAPE to bring in the six side sawtooths.
3. Turn CONTOUR up to add the sub.
4. Hold MACHINES and press PUNCH. The sub drops another octave.
5. Hold MACHINES and turn CONTOUR to 0. Every note now starts the same, with a hard attack.

## Compatibility and limitations

- Built for OS 1.13 only, on Modwerk's Model:Cycles base with the machine table and its switches read from the build
  (base 50a44d75 or later). Built into the image it stays through a power cycle; loaded over USB it lives until the
  next one.
- It takes the base's machine slot 6 (`machine:6`): only one module that claims it can be installed.
- It brings its own icon (MACHINES list) and track icon (preset dialogs); the card with CLASS and STYLE is CHORD's.
- The sub's octave is set for the whole track: a step cannot lock it. Its level can be locked.
- On the base without the module, a MAXSAW track reads "----" and stays silent, as the base does for every machine
  whose module is gone. Stock 1.13 plays a MAXSAW track as CHORD.
- The sawtooths are not band-limited, as in Szabo's model: high notes alias. The high-pass removes what folds below the
  note.

## Tests and measurements

Tested on a Model:Cycles; see [TESTING.md](TESTING.md). Code, tables, icons and the machine's record 9,996 bytes, state
868 bytes, in the base's shared DDR area.

On an instruction interpreter for the ColdFire, with this folder's sources built as the package builds them, one track
takes about 1,886 instructions a 32-frame block with the sub off and 2,589 with it on, without the OS's amp chain. While
the envelope is closed and no trig comes, it takes 192. Not measured on the unit.

## Authorship and licences

By durchgemacht and Claude, under the GPL-3.0-or-later ([LICENSE](LICENSE)). The sound core is the author's own Max Saw
from model27 (durchgemacht and Claude, MIT), the same bits with the sub off; the sub's level and octave and the glue to
the base are new. The model is based on Adam Szabo, "How to Emulate the Super Saw" (BSc thesis, KTH, 2010): his offsets,
detune curve and mix polynomials as numbers; nothing of his text and no firmware code or data is used.
`src/gen_tables.py` writes `src/maxsaw_tables.h` from those formulas; `src/gen_pictures.py` writes
`src/maxsaw_pictures.h`, the icon (34 x 34) and the track icon (25 x 22), drawn there, no stock pixels. The base and its
machine table are Modwerk's.

## Screens and audio

Press MACHINES and turn to MAXSAW: the list shows its icon, three sawtooths one behind the other. Turn CONTOUR for the
sub; hold MACHINES and turn CONTOUR for Phase.

![MAXSAW in the MACHINES list, with its icon](media/maxsaw-list.png)
![MaxSaw Sub on CONTOUR](media/maxsaw-sub.png)
![MaxSaw Phase on MACHINES + CONTOUR](media/maxsaw-phase.png)
