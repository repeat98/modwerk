# Fuzzbox

Version 0.2.2-experimental · by @jrs1717 · experimental. 0.2.2 renders the same samples as 0.2.1 for about 30 % fewer DSP instructions. On 28 December 2026 it ran on the Modwerk owner's MKII without a stop: every knob turned while playing, then eight on T1-T4 and eight on T5-T8 at once, at the settings it starts with. Nobody has listened to it on a unit yet, and no saved project was opened with it (see [TESTING.md](TESTING.md)). 0.2.1 was tested on the author's unit.

## Overview

A fuzz pedal for FX1 or FX2 of any track. MODE picks one of four voicings of the same job:

- **SUST** drives two soft-clipping stages one into the other for long, thick sustain. Its TONE blends a low-pass into a high-pass, so the middle of the knob scoops the mids.
- **VINT** is one stage with a bias, so the two halves of the waveform clip differently and add warm even harmonics. It cleans up as you play softer.
- **CLIP** limits the bandwidth before a high-gain stage, narrowing it as DIST rises, into a hard-kneed clipper: tight and aggressive.
- **OCTV** folds the wave over (a full-wave rectifier) before one stage, so the fuzz rings an octave above the note. It is strongest on single notes and leads, and turns chords into a ringing, ring-modulated sound.

VOL follows the track's level, so switching Fuzzbox on keeps a loud track about as loud as a quiet one. SPUT starves the fuzz so decays break up into spits and choke. MIX blends the dry signal back in for parallel fuzz on drums and bass.

## Controls

Main page (press FX1 or FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | DIST | 0-127 | 64 | Fuzz amount: how hard the signal hits the clipper, rising evenly with the knob. SUST from x6 to x120 into a fixed x20 second stage, its bandwidth falling from 9 kHz to 3.5 kHz as DIST rises; VINT and OCTV x4 to x64; CLIP x6 to x120, its bandwidth falling from 14 kHz to 2.5 kHz. |
| B | TONE | 0-127 | 64 | Dark to bright. VINT and OCTV: high-cut from 1.2 kHz to 10 kHz. CLIP: high-cut from 600 Hz to 14 kHz. SUST: a 700 Hz low-pass at 0, a 1.6 kHz high-pass at 127, scooped mids in between. |
| C | VOL | 0-127 | 64 | The fuzz's level. It follows the track: 64 sounds about as loud as the dry track whether the track is quiet or loud (it settles over about a second, so a note's own decay keeps its sustain). Higher is louder, up to about 24 dB, limited at full scale; 0 silences the fuzz. |
| D | MIX | 0-127 | 127 | Dry/fuzz blend: 0 is the dry signal, 127 full fuzz. |

Setup page (hold FUNC and press FX1 or FX2):

| Knob | Name | Values | Default | What it does |
|---|---|---|---|---|
| A | MODE | SUST, VINT, CLIP, OCTV | SUST | The voicing. A change fades the fuzz out, switches and fades it back in, about 40 ms in all; the dry part of MIX stays. |
| C | SPUT | 0-127 | 0 | Sputter: the quiet part of each wave is cut away before the fuzz, so decays break up into spits and choke. 0 is off; about 64 roughens the tail; 127 chokes a note soon after it starts to decay. It works the same at any track level. |

Every knob can be parameter-locked and modulated by an LFO, and moves are smoothed so they don't click.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX1 or FX2 to open that slot's SETUP, turn LEVEL to FUZZBOX and press YES.
3. Press FX1 or FX2 for DIST, TONE, VOL and MIX. Hold FUNC and press it again to reach MODE on knob A and SPUT on knob C.

On MKI, FUNC is labelled FUNCTION.

## Quick tutorial

1. Put Fuzzbox on FX1 of a track playing a bass line or a drum loop: select the track, hold FUNC and press FX1, turn LEVEL to FUZZBOX and press YES.
2. Press FX1 and turn DIST up for more sustain; turn TONE left for a woolly sound, centre for scooped mids, right for a cutting one.
3. Hold FUNC and press FX1, turn knob A to VINT, CLIP or OCTV and play the same part: VINT is warmer, CLIP tighter and harder, OCTV rings an octave up.
4. On the same page turn knob C (SPUT) up to about 90 and let a note ring out: its tail breaks up and chokes.
5. Bring MIX down to about 64 to blend the clean track back in, or set it to 0 to hear the dry track again.

## Compatibility and limitations

- Runs on FX1 or FX2 of any track and on both DSP cores; it needs no buffer.
- Declared incompatible with Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.
- A project that selects Fuzzbox on a set without it falls back as described in the base's missing-module rules.
- Cost: at most 195.5 executed DSP instructions a sample in dsp_host (SUST with a trig split and a MODE change; unsplit SUST 185, OCTV 177, VINT and CLIP 159; 0.2.1's worst was 283.7), 0.62x stock SPRING REV's worst (314) and 0.59x DJ EQ's (331). On the owner's MKII, eight on T1-T4 and eight on T5-T8 at the settings it starts with read a DSP peak of 54 % and 61 %. 0.2.1 on the author's MKII (package 756c26df): 0 % of a frame, tracks 1-4's DSP load up 9.4 points with it on T1 FX2, seven admitted at once while playing.
- Aliasing: a hard fuzz folds high harmonics back at 44.1 kHz (fx:audit -5 to -22 dBc on 1-9 kHz tones at full DIST; TESTING.md). It was judged acceptable by ear; there is no oversampling.
- VOL above 64 on a loud track reaches full scale and is limited there (a harder, flatter fuzz).

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in [LICENSE](LICENSE). The voicings use standard techniques (one-pole filters, a clamped cubic soft clip, bias for asymmetry) rather than any product's code, tables or names.

## Screens and audio

![Fuzzbox chosen in FX1 SETUP, MODE on knob A and SPUT on knob C](media/ot-location.png)

![Fuzzbox main page: DIST, TONE, VOL, MIX](media/ot-controls.png)

Real LCD pictures of 0.2.2, read over USB from the owner's Octatrack MKII on 28 December 2026 while it ran a development build of base 0.8.13 from RAM; provenance in `media/capture.json`.

## Develop

- Host test, no tools: `python3 -B test_reference.py`.
- Render gate (needs Octabam's DSP tools): `python3 -B verify.py`. It holds `engine.asm` to `reference.py` bit for bit.
- Hear it: `npm run module:dev -- fuzzbox` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft fuzzbox`.
