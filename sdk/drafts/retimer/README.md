# Retimer

Version 0.1.0-experimental · by @jonathanwardle1992-beep · a draft, not tested yet: the plan and the cycle scheduler's model exist, and the build is still an empty scaffold.

## Overview

Retimer is a track machine that pulls a Flex sample's pitch and length apart in cycles, the way the rack samplers of the late 1980s and 1990s did. Every few milliseconds the sample restarts a little further on, so PTCH changes the pitch while the length stays, and TIME changes the length while the pitch stays. Short cycles buzz and long ones stutter. STR sets the character by how each restart is made: HARD, ZERO (on zero crossings), TUNE (a buzz that follows the pitch), or stock's own grains (NORM, BEAT). The SRC page stays stock FLEX's, RTRG and RTIM included, and the track's filter, AMP, LFOs and effects follow as for any sample.

The plan, with the modes, the budget and why it is a machine, is in [PLAN.md](PLAN.md).

## Controls

The SRC page is stock FLEX's: PTCH, STRT, LEN, RATE, RTRG and RTIM. PTCH is the transpose: under HARD, ZERO and TUNE with AMT 127 the pitch moves and the length stays. LOOP and SLIC on SRC SETUP are stock's too.

| SRC SETUP knob | Name | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| C | TIME | -64..+63 | 0 | The length: 0 the sample's own, +32 twice as long, -32 half, -64 a quarter. |
| D | CYCL | 0..127 | 78 (about 29 ms) | The cycle, 1 ms to about 245 ms. Under TUNE, the cycle at PTCH 0. |
| E | STR | HARD, ZERO, TUNE, NORM, BEAT | HARD | HARD: restarts with no fade, bright and gritty. ZERO: restarts on a zero crossing, softer. TUNE: the cycle follows the pitch played, a resonant buzz. NORM and BEAT: stock's grains; TIME, CYCL and AMT do nothing there. |
| F | AMT | 0..127 | 127 | How far pitch and length come apart: 0 plays as FLEX, 127 takes the length from TIME alone. |

These are SETUP values, one setting a Part, without locks or LFOs. For tone and resonance, use the track's FILTER page.

## Usage

Planned, not built yet:

1. Double-tap a track key (or open SRC SETUP), choose RTIME in the machine list and press YES.
2. Double-tap the track key again and pick a Flex sample.
3. On SRC SETUP, set TIME (C) for the length, CYCL (D) for the cycle and STR (E) for the character. On SRC, PTCH transposes.

## Quick tutorial

1. Load a drum loop on a Retimer track and play it: at the defaults it plays as FLEX would.
2. Turn PTCH up an octave: the pitch rises and the loop keeps its length. Turn CYCL down for a buzz, up for a stutter; try STR on TUNE and play CHROMATIC keys.
3. Turn TIME to +32: the loop plays twice as long at the same pitch. Set PTCH and TIME back to 0 to get back to where you started.

## Compatibility and limitations

- USB only, on a base with the machine table and NATIVE_FLEX (as AMIGA).
- It takes the eighth and last place in the base's machine table today.
- Under NORM and BEAT, TIME does not reach stock's grains in this first version.
- TIME, CYCL, STR and AMT are SETUP values: no locks or LFOs, so RTRG and RTIM can stay.
- No hardware results yet.

## Tests and measurements

See [TESTING.md](TESTING.md). `python3 -B test_retimer.py` runs the cycle scheduler's host test.

## Authorship and licences

@jonathanwardle1992-beep's own code and documentation under the licence in LICENSE. The cyclic time-stretch method is an old, published technique; no sampler maker's code, samples or names are used.

## Screens and audio

None yet.

## Develop

- Hear it: `npm run module:dev -- retimer` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft retimer`.
- Before ColdFire code: the traps in sdk/octabam/AGENTS.md and docs/OCTATRACK_HARDWARE_TRAPS.md, and docs/module-guides/machines.md for NATIVE_FLEX, START and the frame guard.
