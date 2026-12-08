# Retimer

Version 0.1.0-experimental · by @jonathanwardle1992-beep · a draft, not tested yet: the plan and the cycle scheduler's model exist, and the build is still an empty scaffold.

## Overview

Retimer is a track machine that pulls a Flex sample's pitch and length apart in cycles, the way the rack samplers of the late 1980s and 1990s did. Every few milliseconds the sample restarts a little further on, so PTCH changes the pitch while the length stays, and TIME changes the length while the pitch stays. Short cycles buzz and long ones stutter. ALGO chooses hard restarts (CYC), restarts on zero crossings (ZERO), or stock's own grain stretch (NORM, BEAT). The track's filter, AMP, LFOs and effects follow as for any sample.

The plan, with the algorithm, the budget and why it is a machine, is in [PLAN.md](PLAN.md).

## Controls

STRT, LEN and RATE on SRC, and LOOP and SLIC on SRC SETUP, are stock FLEX's.

| Page | Knob | Name | Range | Default | What it does |
| --- | --- | --- | --- | --- | --- |
| SRC | A | PTCH | stock's | 0 | The transpose: the pitch moves and the length stays (under CYC and ZERO with AMT 127). |
| SRC | E | TIME | -64..+63 | 0 | The length: 0 the sample's own, +32 twice as long, -32 half, -64 a quarter. |
| SRC | F | CYCL | 0..127 | 78 (about 29 ms) | The cycle, 1 ms to about 245 ms. |
| SETUP | C | ALGO | CYC, ZERO, NORM, BEAT | CYC | How the stretch is made. NORM and BEAT are stock's grains; TIME, CYCL and AMT do nothing there. |
| SETUP | D | FINE | -64..+63 cents | 0 | The fine pitch shift, apart from length. |
| SETUP | E | AMT | 0..127 | 127 | How far pitch and length come apart: 0 plays as FLEX, 127 takes the length from TIME alone. |
| SETUP | F | SYNC | OFF, ON | OFF | ON: the length also follows the project's tempo over the sample's ORIGINAL TEMPO. |

TIME and CYCL take parameter locks, LFOs and scenes. ALGO, FINE, AMT and SYNC are SETUP values, one a Part.

## Usage

Planned, not built yet:

1. Double-tap a track key (or open SRC SETUP), choose RTIME in the machine list and press YES.
2. Double-tap the track key again and pick a Flex sample.
3. On SRC, turn PTCH for the pitch, TIME (knob E) for the length and CYCL (knob F) for the grain of the stretch.

## Quick tutorial

1. Load a drum loop on a Retimer track and play it: at the defaults it plays as FLEX would.
2. Turn PTCH up an octave: the pitch rises and the loop keeps its length. Turn CYCL down for a buzz, up for a stutter.
3. Turn TIME to +32: the loop plays twice as long at the same pitch. Set PTCH and TIME back to 0 to get back to where you started.

## Compatibility and limitations

- USB only, on a base with the machine table and NATIVE_FLEX (as AMIGA).
- It takes the eighth and last place in the base's machine table today.
- Under NORM and BEAT, TIME does not reach stock's grains in this first version.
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
