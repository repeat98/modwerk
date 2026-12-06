# Wavebox

Version 0.1.0-experimental · by @jrs1717 · a draft: its voice exists as a reference model only. It waits on a shared
DSP source-stage hook in the base (agent board question ff445e2c), so nothing runs on a unit yet.

## Overview

Wavebox is a wavetable synthesizer you choose for an audio track, as you would choose FLEX. It plays tables of 64
single-cycle waves, 8-bit, stepped through without smoothing for a gritty early-digital sound, or smoothed. The scan
can move by itself while a note plays, a step every cycle, so long notes evolve. Its own GRAB turns the track's sample
into a table: the sample is cut into 64 slices, each slice becomes one wave, and scanning plays the sample's changes as
a wavetable. The sound goes through the track's own filter, AMP envelope, LFOs and effects.

The tables are Wavebox's own, generated from formulas (harmonic stacks, pulse widths, sync and fold sweeps, formants,
organ registrations, random spectra, vowels); no wave comes from another instrument.

## Plan

| Piece | Where it runs |
| --- | --- |
| The voice: phase, table read, scan, SUB | a DSP source voice, priced on the DSP ledger; waits on the base's source-stage hook |
| The pages, TABL and MODE changes, putting a table into the voice's memory | the UI task, on an edit |
| GRAB: 64 waves from the sample | the UI task, on the key press, one wave a UI tick |
| Pitch to increment | once a block, from the PTCH halfword (locks, LFOs and scenes applied) |

The ColdFire renders nothing: the rules refuse new synthesis there.

## Controls

| | A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- | --- |
| SRC | PTCH | TABL | WAVE | EVOL | SPAN | SUB |
| SRC SETUP | FINE | OCT | MODE | GRAB | EDIR | RTRG |

- **PTCH**: the note, on FLEX's scale; chromatic keys and locks as on FLEX. **FINE** ±64 cents, **OCT** -3 to +3
  octaves (C3 at PTCH 0, OCT 0).
- **TABL**: HARM (harmonics added one by one), PULS (pulse width), SYNC (a sync sweep), FORM (a moving formant), FOLD (a
  wavefolder), ORGN (organ registrations), DIGI (random spectra morphing), VOX (vowels A to U), USER (the grabbed
  table).
- **WAVE**: the wave in the table, or where the scan's window starts. **SPAN**: the window's width. **EVOL**: how fast
  the scan moves by itself, a step at the end of each cycle, so higher notes evolve faster; 0 holds WAVE.
- **EDIR**: FWD (wraps), PING (back and forth), RAND (a random wave in the window at each step).
- **MODE**: GRIT (stepped, 8-bit, the wave changes at a cycle's start), SMTH (interpolated, waves crossfaded), LOFI (GRIT
  at half rate and 6 bits).
- **SUB**: a square an octave down. **RTRG**: ON restarts the phase and the scan on each trig; OFF lets them run.
- **GRAB**: turn it to make the USER table from the track's sample now. The table is remade from the same sample when
  the project loads, so nothing extra is saved.

## Usage

Not on a unit yet. Planned: on an audio track, open SRC SETUP (FUNC+SRC), choose WAVEBOX in the machine list.

## Quick tutorial

Planned, once it runs:

1. Choose WAVEBOX on a track, put a trig on step 1 and hold a long note.
2. Turn SPAN up and EVOL to about 60: the wave moves through the table while the note plays.
3. Set TABL to USER on a track with a sample loaded and turn GRAB: the sample becomes the table. Turn EVOL back to 0 to
   stop the scan.

## Compatibility and limitations

- Waits on the base's DSP source-stage hook; until then it cannot run.
- A table takes 4096 words of the voice's DSP memory (or about 1400 packed 8-bit); how many tracks can each hold one
  depends on that hook's memory.

## Tests and measurements

See [TESTING.md](TESTING.md). `python3 demo.py OUTDIR [SAMPLE.wav]` renders listening files from the model.
