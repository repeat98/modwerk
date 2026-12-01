# Fuzzbox

Version 0.1.0-experimental · by @jrs1717 · experimental: tested on the author's unit (see TESTING.md).

## Overview

A fuzz pedal for FX1 or FX2 of any track. MODE picks one of three voicings of the same job:

- **SUST** drives two soft-clipping stages one into the other for long, thick sustain. Its TONE blends a low-pass into a high-pass, so the middle of the knob scoops the mids.
- **VINT** is one stage with a bias, so the two halves of the waveform clip differently and add warm even harmonics. It cleans up as you play softer.
- **CLIP** limits the bandwidth before a high-gain stage, narrowing it as DIST rises, into a hard-kneed clipper: tight and aggressive.

MIX blends the dry signal back in for parallel fuzz on drums and bass.

## Controls

Main page (press FX1 or FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | DIST | 0-127 | 64 | Fuzz amount: how hard the signal hits the clipper, rising evenly with the knob. SUST from x6 to x120 into a fixed x20 second stage; VINT x4 to x64; CLIP x6 to x120, its bandwidth falling from 14 kHz to 2.5 kHz as DIST rises. |
| B | TONE | 0-127 | 64 | Dark to bright. VINT: high-cut from 1.2 kHz to 10 kHz. CLIP: high-cut from 600 Hz to 14 kHz. SUST: a 700 Hz low-pass at 0, a 1.6 kHz high-pass at 127, scooped mids in between. |
| C | VOL | 0-127 | 64 | The fuzz's level. 64 sounds about as loud as the dry track; 127 is about 12 dB louder, just under full scale; 0 silences the fuzz. |
| D | MIX | 0-127 | 127 | Dry/fuzz blend: 0 is the dry signal, 127 full fuzz. |

Setup page (hold FUNC and press FX1 or FX2):

| Knob | Name | Values | Default | What it does |
|---|---|---|---|---|
| A | MODE | SUST, VINT, CLIP | SUST | The voicing. A change fades the fuzz out, switches and fades it back in, about 40 ms in all; the dry part of MIX stays. |

Every knob can be parameter-locked and modulated by an LFO, and moves are smoothed so they don't click.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX1 or FX2 to open that slot's SETUP, turn LEVEL to FUZZBOX and press YES.
3. Press FX1 or FX2 for DIST, TONE, VOL and MIX. Hold FUNC and press it again to reach MODE on knob A.

On MKI, FUNC is labelled FUNCTION.

## Quick tutorial

1. Put Fuzzbox on FX1 of a track playing a bass line or a drum loop. At the defaults it is SUST, about as loud as the dry track.
2. Turn DIST up for more sustain and compression, and TONE left for a woolly sound, centre for scooped mids, right for a cutting one.
3. Hold FUNC and press FX1, turn knob A to VINT or CLIP and play the same part: VINT is warmer and cleans up when you play softer, CLIP tighter and harder.
4. Bring MIX down to about 64 to blend the clean track back in under the fuzz.
5. To get back to the dry track, set MIX to 0, or choose another effect in the SETUP page.

## Compatibility and limitations

- Runs on FX1 or FX2 of any track and on both DSP cores; it needs no buffer.
- Declared incompatible with Analog BD, which currently requires the stock DSP effects, as every custom DSP effect is.
- A project that selects Fuzzbox on a set without it falls back as described in the base's missing-module rules.
- Cost: at most 310 executed DSP instructions a sample in SUST and 243 in VINT and CLIP in dsp_host (stock LO-FI 290, DJ EQ 331); on the author's MKII 0.1 % of a frame an instance, seven instances admitted at once.
- Aliasing: a hard fuzz folds high harmonics back at 44.1 kHz (fx:audit -7 to -25 dBc on 1-9 kHz tones at full DIST; TESTING.md). It was judged acceptable by ear; there is no oversampling.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in [LICENSE](LICENSE). The voicings use standard techniques (one-pole filters, a clamped cubic soft clip, bias for asymmetry) rather than any product's code, tables or names.

## Screens and audio

![Fuzzbox chosen in FX1 SETUP, MODE on knob A](media/ot-location.png)

![Fuzzbox main page: DIST, TONE, VOL, MIX](media/ot-controls.png)

Both captured on the author's Octatrack over USB (media/capture.json).

## Develop

- Host test, no tools: `python3 -B test_reference.py`.
- Render gate (needs Octabam's DSP tools): `python3 -B verify.py`. It holds `engine.asm` to `reference.py` bit for bit.
- Hear it: `npm run module:dev -- fuzzbox` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft fuzzbox`.
