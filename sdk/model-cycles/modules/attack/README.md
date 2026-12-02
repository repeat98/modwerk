# Attack

A Model:Cycles mod by @durchgemacht. Version 0.1.0-experimental, for OS 1.13 on Modwerk's Model:Cycles base.

## Overview

The Model:Cycles' amp envelope has a decay but no attack: each machine starts its notes at its own fixed speed. Attack
adds a rise time of up to 3 seconds to every track's sound, whatever its machine. Hold MACHINES and turn DECAY to set
it from 0 to 127; 0 leaves the machine's own start, as stock plays it. The popup reads Amp Attack on two lines, as
stock's Amp Decay, and draws an envelope for the value: the rise slants further the higher you turn it.

Attack is a parameter of the sound like any other: parameter locks, the LFO, velocity, Control All and MIDI CC 73
reach it, and the sound saves it. It uses the base's sound word (k 31 of every sound, saved in record slot 31) and its
voice hooks; it patches no stock code.

When a slow attack retriggers a track that still sounds, stock would pull the old note to silence within one block
(0.67 ms) and start the new note from there: a click that a slow rise lays bare. Attack holds such a trig back for
2 ms while the old note fades out on an S curve, then lets it play as stock does, from silence.

With GATE on, stock's envelope holds at the top while the note lasts, but it reads the note's end only once the
attack is at the top: a short note would play the whole rise and then the decay. With Attack above 0 and GATE on, a
note that ends during the rise turns to the decay at once, from the level it reached, as an ADSR envelope does. With
GATE off the rise and the decay play out, as stock's decay does.

## Controls

| Control | What it does |
| --- | --- |
| MACHINES held + DECAY (Amp Attack, ATK) | Rise time, 0 to 127, up to 3 seconds; 0 plays the machine's own start |
| MIDI CC 73 | Sets ATK on the track's channel |

The knob's curve has the shape of DECAY's: low values are a few milliseconds, 64 is about 0.55 s, 127 is 3 s. Each
value has its own time. ATK is a parameter lock, LFO and velocity destination; FUNC and Control All work on it as on
DECAY.

## Usage

Slow swells on pads and drones, softer hits on a busy pattern, or a single note that fades in. Lock a high ATK on one
step so that one hit fades in; put the LFO on ATK for swells that change from note to note.

### Quick tutorial

1. Install Attack. On a track with a sustained sound (TONE, long DECAY), hold MACHINES: DECAY now turns ATK and the popup reads Amp Attack.
2. Still holding MACHINES, turn DECAY to about 90. The envelope's rise slants; each trig swells in over about 1.3 seconds.
3. Hold MACHINES and turn DECAY back to 0: the rise is upright again and the track starts its notes as stock.

## Compatibility and limitations

- Built for OS 1.13 only, on Modwerk's Model:Cycles base with voice hooks and the sound word, ABI 2, each table read from the
  build (base 50a44d75 or later). Built into the image it stays through a power cycle; loaded over USB it lives until
  the next one.
- It owns the base's sound word (`mw_sound_word`, room 1): only one module that owns it can be installed.
- Covers all six tracks and every machine, stock and added.
- Overrides the machine's own attack step (the amp envelope's step a block) while ATK is above 0; DECAY, AMP and
  everything else still apply.
- With ATK above 0, a trig on a track that still sounds (above −60 dB) starts its note 2 ms later, while the old note
  fades out. A silent track starts at once.
- Without the module the saved value stays in the sound and plays nothing; MACHINES + DECAY turns DECAY and CC 73 does
  nothing.
- Stock 1.13 plays such a project without the rise, and the state it leaves open has no ATK. Back on the base, load the
  project from the list before you save: the saved values are still in it.

## Tests and measurements

Tested on a Model:Cycles; see [TESTING.md](TESTING.md). Code 376 bytes, tables and pictures 3,961 bytes, state 96
bytes, in the base's shared DDR area. Per track and block it does a few compares and one table read; not measured on the unit.

## Authorship and licences

By durchgemacht and Claude, under the GPL-3.0-or-later ([LICENSE](LICENSE)). The base and its hooks are Modwerk's.
`src/gen_table.py` writes `src/attack_table.h`, the step for each value; `src/gen_pictures.py` writes
`src/attack_pictures.h`, the popup's 14 envelope pictures (50 x 22, drawn there, no stock pixels).

## Screens and audio

While MACHINES is held and DECAY turns, the base's popup reads Amp Attack and draws the module's envelope picture for
the value beside the number, as it draws Amp Decay's.

![Amp Attack at 0: the rise is upright](media/amp-attack-0.png)
![Amp Attack at 64: the rise slants](media/amp-attack-64.png)
![Amp Attack at 127: a long shallow rise](media/amp-attack-127.png)
