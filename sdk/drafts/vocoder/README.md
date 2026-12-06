# Vocoder

Version 0.1.0-experimental · by [Jannik Aßfalg](https://github.com/repeat98) · a draft, not tested on a unit yet.

## Overview

A ten-band channel vocoder. The track's own audio is the voice: speech or singing from a sample, or a mic through a THRU machine. A built-in carrier, two sawtooths an octave apart at NOTE, sings it. Lock NOTE on trigs and the voice plays a melody; NOIS adds noise for consonants, all the way to a whisper.

## Controls

| Page | A | B | C | D | E | F |
|---|---|---|---|---|---|---|
| Main | NOTE | BEND | SHFT | NOIS | REL | MIX |
| Setup | ATK | | | | | |

- **NOTE** 0–127, default 48: the carrier's pitch as a MIDI note, 48 = C3 (130.8 Hz), 69 = A (440 Hz). Lock it on trigs to play a melody.
- **BEND** −64…+63, default 0: pitch bend on NOTE, 12 semitones down at −64 and 11.8 up at +63 (3/16 of a semitone a step), smooth. The pitch is held within notes 12 to 120.
- **SHFT** −64…+63, default 0: formant shift. The carrier's bands move by half-band steps (about 3.3 semitones each), up to three either way, in seven zones: left a bigger voice, right a smaller one.
- **NOIS** 0–127, default 16: the carrier from the sawtooths (0) towards white noise (127). A little adds sibilance; all the way whispers.
- **REL** 0–127, default 48: how fast each band falls when the voice gets quieter, 5 ms at 0 to 1 s at 127 (about 37 ms at 48). High values hold words like a pad.
- **MIX** 0–127, default 127: dry to vocoded. 0 is exact passthrough, 127 only the vocoder.
- **ATK** 0–127, default 16 (SETUP page): how fast each band rises, 0.5 ms at 0 to 50 ms at 127 (about 0.9 ms at 16).

At the defaults the track comes out as a C3 vocoder voice with a touch of noise, fully wet. The vocoded sound is mono on both sides.

## Usage

1. Select an audio track that plays speech or singing (a Flex or Static sample, or a THRU machine on a mic input).
2. Hold **FUNC** and press **FX1** (or **FX2**). Turn **LEVEL** to VOCODER and press **YES**.
3. Press **FX1** for the main page; hold **FUNC** and press **FX1** again for ATK on the setup page.

## Quick tutorial

1. Put VOCODER on FX1 of a track playing a spoken sample: hold FUNC, press FX1, turn LEVEL to VOCODER and press YES. The voice now speaks on a C3 drone.
2. Press FX1 for the main page and lock NOTE on a few trigs (hold a trig, turn NOTE): the voice sings the melody. Turn BEND for a glide.
3. Turn NOIS up for a whisper, SHFT left for a deep voice or right for a small one, REL up to smear words into a pad.
4. Turn MIX to 0 to get the dry track back exactly.

## Compatibility and limitations

- A buffer-free insert: FX1 or FX2 on any track, several at once. It patches no stock code and claims no keys or screens.
- Not tested on a unit yet: hardware tests are planned for 7 December 2026 on the owner's unit.
- The carrier is built in. There is no external carrier (a synth on a second input): the base offers no second audio route into an effect, and this draft adds none.
- The sawtooths are not band-limited: at high NOTE values their folded harmonics are heard in the upper bands.
- After 93 ms of digital silence in, the analysis bands are cleared (their fixed-point limit cycles would otherwise keep a faint carrier going). An input that is never exactly silent, such as a noisy mic, keeps the vocoder speaking its noise.
- A NOTE, BEND or SHFT change is taken once per DSP block (16 samples); a trig split keeps the last block's values. A SHFT zone change switches the carrier's bands at once.
- The modulator is left and right summed. Pitches and bands assume 44.1 kHz.

## Tests and measurements

In the DSP emulator (`verify.py`, dsp_host) the bands, SHFT, pitch, followers, silence, exact passthrough at MIX 0, a full-scale input, trig splits, two instances and state from two seeds all pass. It costs 312 executed instructions a sample at its dearest setting with a split, in the ballpark of stock SPRING REV's worst (314 in the matched stock benchmark; not yet measured under the same benchmark). Not run on a unit. Details and what was not tested: [TESTING.md](TESTING.md).

## Screens and audio

None yet.

## Authorship and licences

Original code, tables and gate by Jannik Aßfalg under the MIT licence in LICENSE. Idea: Ignorato's VOCODER in octabam (`modules/vocoder`); only its README was read for the musical idea. None of its code, tables, settings or data formats are used, and the controls, band layout, carrier and followers here are a design of their own. The channel vocoder itself is a long-published technique; the band-pass is the textbook constant-Q two-pole resonator.

## How it works

The modulator, (L+R)/4, runs through ten two-pole band-passes of Q 4, centred from 200 Hz to 6.4 kHz about 0.56 octave apart, each 0 dB at its centre. Their shared numerator works on x[n] − x[n−2], computed once a sample, so a band costs three products. A follower per band tracks |y|: it rises with ATK's coefficient and falls with REL's (env += kr·d + (ka − kr)/2 · (d + |d|), d = |y| − env); stores truncate downwards, so a tail falls at least one step a sample and ends in exact zero. The carrier is 0.3 of a sawtooth at NOTE + BEND plus 0.2 of one an octave up (the same phase doubled), crossfaded towards 0.5 of a 24-bit LCG's noise by NOIS. It runs through ten more band-passes, at the analysis positions moved by SHFT's half-band steps; each is scaled by its follower, and the sum, times 32, is the wet signal. MIX mixes it in as x − m·x + m·wet, so MIX 0 is the dry signal bit for bit; MIX and NOIS ramp across one block. The pitch comes from a table of semitones with linear interpolation between them, glides a quarter of the way to its target each block, and the band coefficients come from the table too (`tables.py`).

## Develop

- Check it: `python3 -B sdk/drafts/vocoder/verify.py` (the render gate), `python3 -B sdk/drafts/vocoder/test_tables.py` and `npm run module:doctor -- --draft vocoder`.
- Hear it: `npm run module:dev -- vocoder` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- The tables come from `tables.py`; the DSP is `vocoder.asm`. Read the traps in sdk/octabam/AGENTS.md before changing it.
