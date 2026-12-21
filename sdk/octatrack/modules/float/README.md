# DRSYNTH

A four-voice polysynth for an Octatrack audio track, by Aleksander ([aleksanderfourfloor](https://github.com/aleksanderfourfloor)) and the Vibseek team.

## Overview

DRSYNTH brings a soft, slightly unstable analog-style synth to the Octatrack. The idea is a synth that is quick to shape and never sounds frozen. Each of its four notes has two oscillators, noise, a resonant low-pass filter and its own envelopes, and every voice drifts a little in pitch and cutoff on its own, the way old analog voices do. It aims for warm pads, chords and basslines played straight from the trig keys, without sampling anything first.

- Four notes, one note, or all four voices stacked on one note.
- A filter envelope per note that can also bend the pitch.
- Each voice drifts by itself in pitch and cutoff.
- Chords played live are recorded on one step.

The code is written from scratch for the Octatrack.

## Usage

### Quick tutorial

1. Hold FUNC and press SRC on an audio track, go down to DRSYNTH and press YES.
2. Press SRC for pitch, octaves, filter and envelope amount. Hold FUNC there for levels, noise and the filter envelope.
3. Press FUNC + SRC for three more pages and turn them with LEFT and RIGHT.
4. Play up to four trig keys in chromatic mode. The track's AMP page shapes the notes' volume.

### Good to know

- **One DRSYNTH per Part.** A second pick is refused, and the screen says which track already holds it (for example DRSYNTH IS ON T1).
- **It is heavy on the processor**, so it is best for the studio, with few other heavy machines beside it. If the Octatrack says CPU full when you pick it, stop playback for a few seconds and pick it again.
- **It needs Modwerk base 0.8.702 or newer.** An older base refuses it.
- Before removing DRSYNTH from the Octatrack, switch its tracks to another machine.

## Controls

| Control | Where | What it does |
| --- | --- | --- |
| PTCH | SRC A | Transposes everything, sounding notes included. Five steps are a semitone. |
| OCT1 | SRC B | Oscillator 1's octave, three down to three up. |
| OCT2 | SRC C | Oscillator 2's octave, three down to three up. |
| FREQ | SRC D | Low-pass cutoff. |
| RES | SRC E | Low-pass resonance. |
| ENV | SRC F | How far the filter envelope moves the cutoff, either way; 64 is none. |
| WAV1 | Page 1 A | Oscillator 1's wave. |
| SHAP | Page 1 B | Bends oscillator 1's wave, as a pulse's width does. |
| LEV1 | Page 1 C, or FUNC on SRC | Oscillator 1's level. |
| WAV2 | Page 1 D | Oscillator 2's wave. |
| DET | Page 1 E | Oscillator 2's fine detune in cents; 64 is none. |
| LEV2 | Page 1 F, or FUNC on SRC | Oscillator 2's level. |
| FATK | Page 2 A, or FUNC on SRC | Filter envelope attack. |
| FDEC | Page 2 B, or FUNC on SRC | Filter envelope decay. |
| FSUS | Page 2 C, or FUNC on SRC | Filter envelope sustain. |
| FREL | Page 2 D | Filter envelope release. |
| NOIS | Page 2 E, or FUNC on SRC | Noise level. |
| DRFT | Page 2 F | How far each voice wanders in pitch and cutoff. |
| HPF | Page 3 A | High-pass for the whole sound, 20 Hz to 5 kHz; 0 is off. |
| PMOD | Page 3 B | The filter envelope moves the pitch, up to four octaves either way; 64 is none. |
| VOIC | Page 3 C | Four notes, one note, or four voices stacked on one note. |
| KEY | Page 3 D | How much further higher notes open the filter envelope; nothing at or below note 36. |
| GLID | Page 3 E | Glide between notes. |
| TUNE | Page 3 F | Oscillator 2's interval in semitones, 24 down to 24 up. |

## For developers

The source, controls and builder live in [sdk/drafts/float](../../../drafts/float/README.md). It needs the base change proposed in repeat98/modwerk#3129. Test results are in [TESTING.md](TESTING.md).
