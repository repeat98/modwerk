# Shimmerbox

Version 0.1.0-experimental · by @jrs1717 · a draft: checked bit for bit in `dsp_host`, not yet run on a unit.

## Overview

Shimmerbox is a shimmer reverb for an audio track's FX2 slot: a reverb with a pitch shifter in its feedback. Every time the tail goes round the tank, part of it is shifted by an interval, so a note blooms into a halo that climbs an octave, then another, and fades out at the top. At SHIM 0 it is a plain, lush reverb.

- **The room:** SIZE (small room to big hall), DCY (about a second to a near-endless tail), TONE (dark to bright), PDLY (a gap of up to 150 ms before it starts) and MOD (slow movement in the tail).
- **The shimmer:** SHIM sets how much of each pass is shifted, INTV the interval (an octave or a fifth up or down, two octaves up or down, an octave and a fifth up, or an octave up and down at once), GLIT the shifter's grain (smooth to grainy) and LOW a low cut, so falling intervals don't turn to mud.
- **The output:** WIDE spreads the wet, MIX blends it with the dry track, and FRZE holds the tail as an endless pad.

## Controls

| Page | Knob | Name | Range | Default | What it does |
|---|---|---|---|---|---|
| Main | A | SIZE | 0-127 | 90 | Room size: the tank's lines from 0.3 of their length (a small room) to whole (a big hall). It glides when turned. |
| Main | B | DCY | 0-127 | 90 | Decay: from about a second at 0 to a near-endless tail at 127. The loop always loses a little, so it fades unless FRZE holds it. |
| Main | C | SHIM | 0-127 | 50 | Shimmer: how much of each pass through the tank is pitch-shifted by INTV, so the tail climbs (or falls) another interval each pass. 0 is a plain reverb. |
| Main | D | TONE | 0-127 | 70 | Damping of the tail: dark (about 1.2 kHz) at 0, nearly open at 127. A darker tail also lets a rising shimmer fade sooner. |
| Main | E | PDLY | 0-127 | 20 | Pre-delay before the reverb starts: 0 to 150 ms (20 is about 24 ms). |
| Main | F | MIX | 0-127 | 64 | Dry/wet blend: the dry track stays whole up to 64 while the wet comes in; from 64 the wet is whole and the dry fades out; 127 is the wet alone. |
| Setup | A | INTV | OCT, 5TH, OC+5, 2OCT, -OCT, -5TH, -2OCT, +-OCT | OCT | The shimmer's interval: OCT (octave up), 5TH (fifth up), OC+5 (both), 2OCT (two octaves up), -OCT (octave down), -5TH (fifth down), -2OCT (two octaves down) or +-OCT (octave up and down at once). |
| Setup | B | MOD | 0-127 | 40 | Slow modulation of the tank (about 0.7 Hz) for a lusher, less metallic tail. 0 is still. |
| Setup | C | LOW | 0-127 | 40 | Low cut on the shimmer: from 40 Hz at 0 to about 2.5 kHz at 127, so falling intervals stay clear and rising ones airy. |
| Setup | D | GLIT | 0-127 | 30 | The shifter's grain: smooth and long (70 ms) at 0, grainy and short (12 ms) at 127. A change fades the shimmer out and back in over about 12 ms. |
| Setup | E | WIDE | 0-127 | 100 | Stereo width of the wet: mono at 0, wide at 127. |
| Setup | F | FRZE | 0-127 | 0 | Freeze: 64 and above holds the tail as it is, the input and the shimmer muted and the damping open; below 64 the tail decays again. |

## Usage

Select an audio track with its TRACK key. Hold FUNC and press FX2 to open the effect's SETUP page, turn LEVEL to SHIMMERBOX in the effect list and press YES. Press FX2 for the main page (SIZE, DCY, SHIM, TONE, PDLY, MIX); hold FUNC and press FX2 again for the setup page (INTV, MOD, LOW, GLIT, WIDE, FRZE). It works on FX2 only: on FX1 it passes the track dry.

## Quick tutorial

1. Put Shimmerbox on FX2 of a track playing a pad, a held chord or a slow melody. At the defaults it is a big hall whose tail rises an octave each pass, mixed half and half with the dry track.
2. Turn SHIM up to 100 and listen to the tail climb; turn it to 0 for a plain reverb, and back.
3. Hold FUNC and press FX2, and set INTV to -OCT: the tail now falls an octave each pass. Raise LOW if the bottom gets muddy, and try 5TH or OC+5 for a brighter, chord-like halo.
4. Play a note, then turn FRZE past 64: the tail holds as a pad you can play over. Turn FRZE back to 0 to let it fade.
5. To get back to the dry track, turn MIX to 0, or choose another effect on FX2.

## Compatibility and limitations

- FX2 only, any audio track: it uses 15,870 words of the FX2 slot's 16K buffer (every delay line, the pre-delay and the shifter's line in one ring), stopping short of Sidechain Compressor's key window. On an FX1-sized slot it passes the track dry.
- The first 62 calls after it is picked (about 22 ms) clear its buffer and pass the track dry, so the reverb starts a moment after the pick.
- Once the input and the tail have both been silent for about half a second, it rests: the output is exact silence and it clears its buffer, and the next sound wakes it within the same call. FRZE never rests.
- The reverb runs at half rate (22.05 kHz) to fit the DSP budget, so the wet has little above about 9 kHz, and a bright tone near 9 kHz (TONE 127) leaves an image near 13 kHz about 7 dB down; lower tones' images are 25 to 47 dB down.
- The shifter is a simple two-head delay line: a steady pure tone through the shimmer can warble at the grain's rate, more or less depending on its pitch and GLIT. Moving GLIT fades the shimmer out and back in while it swaps the grain.
- The loop's gain never reaches 1 (DCY's 127 is 0.99 a half-pass, and the shimmer replaces part of the tail rather than adding to it), so the tail always fades; FRZE holds it at a hair under 1.
- It prefers effect id 10, as Fuzzbox, Glitchbox, Loopbox, Grainbox, Cassettebox and Midiverb do. Over USB the base gives each its own id; in a card set only one of them fits.
- Its worst case in `dsp_host` is below stock SPRING REV's (the cost target for new effects); see TESTING.md. Not measured on the chip.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Original code by @jrs1717 under the MIT licence in LICENSE. Inspired by the general sound of shimmer reverbs; the tank's figure-of-eight shape is a published, widely used reverb structure, and its lengths, coefficients, shifter and everything else are this module's own. No product's code, tables, presets or names.

## Screens and audio

None yet: not yet run on a unit.

## Develop

- Hear it: `npm run module:dev -- shimmerbox --cycles 285 --cycles-kind executed --state 89 --buffer 15870 --slots fx2`.
- Check it: `npm run module:doctor -- --draft shimmerbox`; `python3 -B gen_engine.py` writes `engine.asm` from `reference.py`'s constants (edit those, not the assembly); `python3 -B verify.py` holds the engine to `reference.py` in `dsp_host`; `python3 -B test_reference.py` tests the model; `python3 -B perf.py` measures the cost and writes `evidence/performance.json`.
