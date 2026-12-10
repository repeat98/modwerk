# Shift Loop

A looping shift register for the Digitakt mk1. As the playhead leaves a step, the register shifts and writes that step's note, and if you like its trig and velocity, for the next pass. Lock the loop you like, let it drift a little, or let it change completely. The idea comes from Music Thing Modular's Turing Machine; the code is original.

By ivanfrency (@ivanfrency) · GPL-3.0-or-later · Digitakt OS 1.54 · version `0.1.0-experimental` · **emulator-tested only, not yet run on a unit**

**Status: experimental.** It has not run on a unit yet, so it is not in the library; the hardware test in [TESTING.md](TESTING.md) comes first.

## Overview

- **A register per track.** Each of the 16 tracks can run its own register of 2 to 16 bits. With MUT at 0 it repeats after LEN shifts, so the melody loops.
- **Mutation.** MUT is the chance that a bit flips as it comes round: 0 locks the loop, 50 is all chance, 100 inverts the register every pass, which doubles the loop.
- **Notes.** The register, read as a number, picks a note in the chosen SCALE, up to RANGE scale notes above the track's own NOTE. Change the track's NOTE to transpose the whole loop.
- **Rhythm.** GATE OFF leaves your trigs and changes only their notes. GATE 1–127 lets the register add and remove trigs: the higher, the more steps play.
- **Timing is the Digitakt's own.** Shift Loop keeps no clock. It reads each track's playhead from the sequencer and writes ordinary step data one step behind it, so the loop follows the tempo, the track's length and speed, and swing.

## Controls

The page shows the track (T1–T8 audio, M1–M8 MIDI) and its length, the register as a row of boxes (the newest bit on the right) and the eight controls.

| Knob | Control | Range | What it does |
| --- | --- | --- | --- |
| A | LEN | 2–16 | Register length in bits |
| B | MUT | 0–100 | The chance a bit flips as it comes round |
| C | SCALE | CHROM, MAJOR, MINOR, DORIAN, MIXO, MAJPEN, MINPEN | The notes allowed |
| D | RANGE | 0–24 | Scale notes above the track's NOTE |
| E | GATE | OFF, 1–127 | OFF keeps your trigs; otherwise how many steps the register lets play |
| F | VEL | 0–127 | How far velocities spread around the track's VEL; 0 leaves them |
| G | DIV | 1, 2, 4 | Shift every 1, 2 or 4 steps |
| H | ON | OFF, ON | Follow the register on this track |

| Key | On the page |
| --- | --- |
| LFO, twice | Opens the page on the active track (from any page); a second double press closes it. FUNC + LFO stays the stock compressor shortcut |
| SETTINGS > SHIFT LOOP | Opens the page too |
| YES | A new random register |
| LEFT / RIGHT | Shift back once / shift on once |
| NO | Closes the page; tracks that are ON keep following |
| PLAY, STOP | As usual |

## Usage

Shift Loop edits the active audio track. It writes into the pattern while it plays, one step behind the playhead, so what you hear is always ordinary trigs and notes.

### Where to find it

- Press LFO twice quickly. The first press shows the stock LFO page; the second opens Shift Loop.
- Or open SETTINGS, select SHIFT LOOP and press YES.

### Quick tutorial: a melody that repeats and drifts

1. Put trigs on an audio track, then press LFO twice quickly to open Shift Loop.
2. Turn H to ON and press PLAY: from the next step on, each step's note follows the register.
3. Turn B (MUT) up a little to let the melody drift, back to 0 to lock the loop you like.
4. Turn E (GATE) up to let the register choose the trigs too; NO closes the page.

## Compatibility and limitations

Requires core 4.4 on OS 1.54. It takes a double press on LFO and the SETTINGS row SHIFT LOOP.

- **It writes into the pattern.** Notes, and with GATE trigs and velocities, are ordinary step data. Saving the project saves them as they are; turn H off to keep a loop. GATE removes trigs, with their locks, where the register says rest.
- Its settings are not saved: after a power cycle every track starts OFF.
- Only the pattern that plays is written. While another one is queued or being edited, Shift Loop waits.
- With Euclidean on the same track, keep GATE OFF: Euclidean moves trigs itself.
- Per-step Note Accumulator adds its steps on top of Shift Loop's notes.

### Changes to stock flows

- **LFO, twice:** opens Shift Loop. The first press shows the LFO page as stock does; FUNC + LFO still opens the compressor. digidice uses a double press on TRIG the same way.

## Tests and measurements

Emulator only so far: see [TESTING.md](TESTING.md) for what was run, what was not, and the hardware test plan. Load on a unit is not measured yet.

## Authorship and licences

Design and code by ivanfrency, with Claude Code. GPL-3.0-or-later: see [LICENSE](LICENSE). The looping shift register with a flip chance is the idea behind Music Thing Modular's Turing Machine (Tom Whitwell); no code, artwork or name from it is used. Built on [elekloader](https://github.com/irpina/elekloader)'s core and SDK and tested in [digiemu](https://github.com/irpina/digiemu), both by irpina. The pattern writers come from [pattern-write.md](../../research/pattern-write.md); the playhead is mapped in [playhead.md](../../research/playhead.md). Screens show Elektron's interface solely to document the modification. No Elektron firmware is included.

## Screens and audio

These captures show the **OS 1.54 build with core 4.4 and Shift Loop alone**, booted in the pinned digiemu with firmware-native drawing. See [capture provenance](media/capture.json) for hashes and panel inputs. There is no audio recording yet.

![The Shift Loop page after a double press on LFO: the register as sixteen boxes and the eight controls.](media/page-open.png)

![Track 1 ON, MUT 0, GATE 30.](media/page-on.png)
