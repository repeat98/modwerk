# Transient

Version 0.1.0-experimental · by Jannik Aßfalg · a draft, not tested on a unit yet.

## Overview

Transient is a transient shaper for FX1 or FX2 of any audio track. It tells the start of each sound (the onset) from its decay (the tail) and turns each up or down on its own, by up to 12 dB either way: more punch or softer attacks with ATCK, more ring and room or drier, tighter loops with SUST. It has no threshold. It measures the shape of the level, not its size, so the same setting does the same thing to a quiet hit and a loud one, and a steady sound passes through untouched.

How it works: one detector for both channels (the louder one, so the stereo image stays put) holds the peak of the track and takes its level in log2 units. A fast follower of that level is compared with two slow references: one rises only as fast as TIME allows, so the fast follower runs ahead of it on an onset; the other falls slowly, so the fast follower drops below it in a tail. Past a dead zone of 3 dB, each difference sets how much of ATCK or SUST applies, fully at 15 dB. The gain is applied in dB, glided per sample. Every time constant counts frames, not calls, so a trig split does not change the timing.

## Controls

Page 1 (press FX1 or FX2):

| Knob | Name | Range | Default | What it does |
|---|---|---|---|---|
| A | ATCK | -64..+63 | 0 | Onset gain: up to +12 dB on each onset at +63, -12 dB at -64; 0 leaves onsets as they are |
| B | SUST | -64..+63 | 0 | Tail gain: up to +12 dB on each decaying tail at +63, -12 dB at -64; 0 leaves tails as they are. The faster a sound decays, the more SUST acts on it |
| C | TIME | 0-127 | 40 | How long an onset counts: about 5 ms at 0 (just the click) to 50 ms at 127 (the body of a drum), logarithmic; 40 is about 10 ms |
| D | OUT | -64..+63 | 0 | Output trim after shaping, -12 dB to +12 dB |
| E | MIX | 0-127 | 127 | Dry/shaped blend: 0 is exactly the dry track, 127 fully shaped |

At the defaults (ATCK, SUST and OUT at 0) Transient passes the track through bit for bit. Every knob can be locked per step and modulated by an LFO.

## Usage

1. Select an audio track with its TRACK key.
2. Hold FUNC and press FX1 or FX2 to open the effect's SETUP, turn LEVEL to TRANSIENT and press YES.
3. Press FX1 or FX2 for ATCK, SUST, TIME, OUT and MIX.

## Quick tutorial

1. Put Transient on FX1 of a track playing a drum loop and leave every knob at its default: the loop sounds exactly as before.
2. Turn ATCK up to about +40: every hit gets more snap. Turn TIME up to hear the boost take in more of each drum's body.
3. Turn ATCK back to 0 and SUST down to about -40: the tails get shorter and the loop drier. Turn SUST up instead for more ring and room.
4. Bring MIX down to about 64 to blend the untouched loop back in, or set ATCK and SUST to 0 to get back to where you started.

## Compatibility and limitations

- Runs on FX1 or FX2 of any track, on both DSP cores, several at once. It keeps no delay buffer and no Y memory.
- Declared incompatible with Analog BD, which currently admits only stock DSP effects, like the other custom DSP effects. It takes no key gesture and no stock screen (`uiClaims` is empty).
- No lookahead: the detector reads each call's samples before shaping them, so an onset's first samples get the boost as the gain glides in (about 8 samples, 0.2 ms).
- A boost (ATCK, SUST or OUT) on a track already near full scale clips at the output; there is no limiter. Turn OUT down to make room.
- A new hit that lands in a still-ringing tail is first heard at the tail's SUST gain, for about 3 ms, before the onset takes over.
- A project that picks Transient on a base without it falls back as every missing effect does (SEND or NONE).

## Tests and measurements

See [TESTING.md](TESTING.md). In short: bit-exact against its model in dsp_host, 119.6 executed instructions a sample at most (0.38x stock SPRING REV's worst), not yet run on a unit.

## Authorship and licences

Original code by Jannik Aßfalg under the MIT licence in [LICENSE](LICENSE).

Idea: Ignorato's TRANSIENT module in octabam (MIT), a transient shaper with no threshold. This module is Modwerk's own implementation of that idea on the Modwerk base and shared SDK; it uses none of octabam's code, tables or formats. The techniques are standard: a peak hold, a log2 level, one-pole followers and a polynomial exp2.

## Screens and audio

None yet: captures follow the first run on a unit.

## Develop

- `python3 -B test_reference.py`: the model against the double-precision law (no tools, seconds).
- `python3 -B verify.py`: `engine.asm` in dsp_host against the model, bit for bit (needs the DSP tools: `npm run upstream:tools`).
- `python3 -B perf.py`: the meters for `evidence/performance.json`; then `npm run perf:audit -- check evidence/performance.json --stamp`.
- `npm run module:dev -- transient` builds it and tries it on a unit over USB; `npm run module:doctor -- --draft transient` checks it.
