# Vocoder

Version 0.1.0-experimental · by Ignorato, with Yves Rosius · ported from octabam · a draft, not tested on a unit under the Modwerk base yet.

## Overview

A ten-band channel vocoder after the Roland VP-330: the track's audio (a voice) shapes a carrier. With MODE INT the carrier is built in, two sawtooths an octave apart at NOTE, so turning NOTE or parameter-locking it on the steps plays the vocoded voice as a melody. With MODE EXT the carrier is the track's right channel: a THRU track with the voice on input A and a synth on input B.

It runs on FX2 of tracks 2, 4, 6 and 8 only and passes audio through untouched on tracks 1, 3, 5 and 7 and on any FX1. The even tracks, so a NEIGHBOR machine on an even track hands it the odd track's audio before it (T1 drums, T2 NEIGHBOR + VOCODER). [DESIGN.md](DESIGN.md) has the author's law and reasons.

## Controls

| page | knob | range | default | what it does |
|---|---|---|---|---|
| 1 | NOTE | C1..C6 | C3 | the built-in carrier's pitch; p-lock it to play a melody |
| 1 | BEND | -64..+63 | 0 | pitch bend on NOTE, over the reach RANG sets, smoothed; a scene on each side of the crossfader makes the fader a pitch wheel |
| 1 | GEND | -64..+63 | 0 | formants: x0.84 (a bigger, male voice) at -64 to x1.41 (a female one) at +63 |
| 1 | WHSP | 0-127 | 0 | whisper: the built-in carrier from the sawtooths (0) to white noise (127) |
| 1 | DRY | 0-127 | 0 | the dry voice mixed in |
| 1 | CONS | 0-127 | 48 | consonants: the voice above 4 kHz passed through, as the VP-330 does |
| 2 | MODE | INT, EXT | INT | the carrier: the built-in sawtooths at NOTE, or the right channel |
| 2 | SCAL | CHRO, MAJ, MIN, DOR, PHRY, MIXO, HMIN, PMAJ, PMIN, BLUE | CHRO | NOTE snaps to the scale note at or below it |
| 2 | GLDE | OFF, 30, 80, 200, 500 | OFF | glide on NOTE and BEND, in ms (OFF is 8 ms) |
| 2 | RANG | 12ST, 6ST, 24ST | 12ST | BEND's reach in semitones |
| 2 | KEY | C..B | C | the scale's root; no effect with SCAL CHRO |

GEND, WHSP, DRY and CONS follow their knobs over 8 ms, so scenes and the crossfader do not click. There is no level knob: the track's AMP sets the level. NOTE, BEND, GLDE and WHSP shape the built-in carrier, so with MODE EXT they do nothing. The output is mono, on both channels.

## Usage

1. Select track 2, 4, 6 or 8.
2. Hold FUNC and press FX2, turn LEVEL to VOCODER, press YES.
3. Play a voice, a sample or a live input through a THRU machine on that track.

## Quick tutorial

1. Put a spoken or sung sample on track 2 and pick VOCODER on its FX2. You hear the words on a C3 sawtooth chord.
2. Turn NOTE, then p-lock NOTE on a few steps: the voice sings a melody. Set SCAL to MIN and the notes stay in the scale.
3. Raise WHSP to whisper, move GEND to change the voice's size. Pick NONE on FX2 to get the dry track back.

## Compatibility and limitations

- **Even tracks only, two per DSP core.** Tracks 1-4 share one DSP core and 5-8 the other. On the author's MKII a third VOCODER on a core overran it (a glitch, then no audio until a reboot), so it runs at two positions a core, T2 and T4, T6 and T8. It also avoids each core's first track: on T1 it put left-only click bursts into the main out on the author's unit.
- **Cost.** In the emulator one VOCODER executes about 764 instructions a sample (775 with a trig split), about three times stock SPRING REV at its worst (257.5 in the same kind of count). The author measured about 850-940 chip cycles a sample on a unit. That is far above the cost Modwerk aims for new effects, so it may not fit beside other dear effects on the same core; it has not been priced on a unit under the Modwerk base.
- **Its FX2 buffer.** GEND's 20 analysis coefficients live in the slot's own FX2 buffer, 256 words in, as stock DELAY's mechanism; the base resolves the buffer.

## Tests and measurements

See [TESTING.md](TESTING.md). `python3 verify.py` holds the DSP to the author's float reference in dsp_host.

Not tested on a Modwerk unit yet. Reported upstream (octabam images on the author's MKII, not Modwerk evidence): T4 and T8 vocoded cleanly with no clicks at trigs, a NEIGHBOR on T2 vocoded T1's drums, and T2 and T4 together ran stable for several minutes (11 Oct 2026).

## Authorship and licences

VOCODER was designed and written by Ignorato (GitHub Ignorato) in Sam Banks's octabam project, with contributions by Yves Rosius. The DSP code (`vocoder.asm`), the tables (`vocoder_law.py`), the float reference (`vocoder_ref.py`) and `DESIGN.md` are theirs, unchanged, from octabam at `ad1523f2cb1f45d5d1ef6b21be62a562e9dfb8e2`; `upstream/` keeps the original files, and `import-record.json` their hashes. Octabam is MIT, Copyright (c) 2026 Sam Banks; its full licence is in LICENSE.

What Modwerk changed: the manifest uses Modwerk's schema (no octabam registry id: the base gives the effect its id at install; no octabam evidence fields), and `verify.py` is upstream's `verify_vocoder.py` with its remix build replaced by assembling `vocoder.asm` on its own in a synthetic image. Its nine recorded upstream render hashes still match bit for bit.

## Screens and audio

None yet.

## Develop

- Check it: `npm run module:doctor -- --draft vocoder` and `python3 sdk/drafts/vocoder/verify.py` (about a minute).
- Hear it: `npm run module:dev -- vocoder` builds it and tries it on your unit over USB.
- Before you change the DSP code: the traps in sdk/octabam/AGENTS.md, and the author's notes in DESIGN.md.
