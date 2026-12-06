# FET Limiter

Version 0.1.0-experimental · by @repeat98 · a draft, not tested on a unit yet.

## Overview

A per-track peak limiter for FX1 or FX2, in the style of the 1960s FET studio limiters. There is no threshold knob: INPT drives the track into a fixed threshold, and the harder you drive, the more it limits. RAT picks the ratio (4:1, 8:1, 12:1, 20:1) or ALL, the over-compressed sound of pressing every ratio button at once. The attack goes down to 20 µs and the release follows the music: a short peak lets go quickly, held limiting lets go at REL's time. It suits the master track as the last stage of a chain, and drums in parallel with MIX.

Idea: MaMarko ([braikomarko-hub](https://github.com/braikomarko-hub)), FET76 for octabam. This module is Modwerk's own design and code; nothing of FET76's code, tables or data is in it.

## Controls

| Control | Default | Range | Behavior |
| --- | --- | --- | --- |
| INPT | 64 | -64…+63 | Input gain into the fixed threshold, 0.375 dB a step: −24 to +23.6 dB. More input is more limiting. |
| OUT | 64 | -64…+63 | Output level, 0.375 dB a step: −24 to +23.6 dB. |
| ATK | 96 | 0-127 | Attack: 0 is 800 µs, 127 is 20 µs. |
| REL | 64 | 0-127 | Release after held limiting: 0 is 1.1 s, 127 is 50 ms. A short peak lets go 8 times quicker. |
| RAT | 4:1 | 4:1, 8:1, 12:1, 20:1, ALL | The ratio and its threshold (at INPT 64): 4:1 at −18 dBFS, 8:1 at −16, 12:1 at −14, 20:1 at −12. ALL at −20 dBFS over-compresses with a slope of 1.2, so louder input comes out quieter, and its attack is three times slower. |
| MIX | 127 | 0-127 | Dry/limited blend: 0 is the dry track exactly, 127 fully limited. |

All six are on page 1, knobs A-F. Both channels share one gain (stereo-linked), set by the louder side. Below the threshold it is plain gain: INPT plus OUT.

## Usage

Select an audio track, hold FUNC and press FX1 or FX2 for SETUP, turn LEVEL to **FET LIMITER**, then press YES. Press the FX button for its page.

## Quick tutorial

1. Select the master track (or any audio track), hold FUNC and press FX2, turn LEVEL to FET LIMITER and press YES; press FX2 for its page.
2. Leave RAT on 4:1 and turn INPT (knob A) up from 64 while the pattern plays: the peaks get pulled down and the track gets denser. Turn OUT (knob B) down to match the level you started with.
3. Try RAT ALL with ATK 127 and MIX about 64 on drums for the pumping, aggressive sound. Turn MIX to 0 to hear the dry track exactly, or pick NONE in SETUP to remove the effect.

## Compatibility and limitations

- A buffer-free insert: it runs on FX1 or FX2 of any track, on both DSP cores, several at once. It patches no stock code and takes no key gesture or screen (`uiClaims` is empty).
- Not beside Analog BD, which currently admits only stock DSP effects (declared in `compatibility.conflicts`, like the other custom DSP effects).
- No harmonic colouring of its own: the character is in the fast attack, the two-stage release and ALL.
- A project that picks it on a build without the module falls back as every missing effect does (`MODULES.md`, "What an unimplemented id falls back to"). Not tested on a unit.

## Tests and measurements

See [TESTING.md](TESTING.md). In short: `verify.py` holds `engine.asm` to `reference.py` bit for bit in dsp_host; it costs at most 180.3 executed DSP instructions a sample (0.57x stock SPRING REV's worst); it has not run on a unit.

## How it works

A feed-forward limiter in the log domain, the textbook layout (Giannoulis, Massberg and Reiss, "Digital Dynamic Range Compressor Design — A Tutorial and Analysis", JAES 2012). Per sample: the larger of |L| and |R| is taken to log2 (three normalising steps and a quadratic), INPT is added and the RAT step's threshold taken off; what is over it, times the slope 1 − 1/ratio (ALL: 1.2), is the gain reduction two stages follow. The fast stage rises at ATK and falls at REL × 8; the slow stage charges toward it over 200 ms and falls at REL; the larger of the two is used. The gain, INPT + OUT − that reduction, goes back from log2 with a quadratic and a table of octaves, and multiplies the dry sample. No filter and no buffer in the audio path, so silence in is exact silence out.

## Authorship and licences

Design, DSP code and gates by Jannik Aßfalg (repeat98), written with Claude, MIT (LICENSE). Idea: MaMarko's FET76 for octabam.

## Screens and audio

None yet: captures come with the first unit test.

## Develop

- Hear it: `npm run module:dev -- fet-limiter` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft fet-limiter`; `python3 -B test_reference.py` (no tools) and `python3 -B verify.py` (the DSP tools).
