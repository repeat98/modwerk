# Retimer: the plan

Agreed with the developer (@jonathanwardle1992-beep) on 8 December 2026, and revised the same day: stock's RTRG and RTIM stay, and the algorithm switch became STR with splice-shaped character modes. Nothing is built for the unit yet: this folder holds the plan, the cycle scheduler's reference model (`retimer_model.py`) and its host test (`test_retimer.py`). `manifest.py` and `unit.s` are still the scaffold's empty ColdFire unit.

## What it is

A track machine that plays a Flex sample with pitch and length apart, using the cyclic method the rack samplers of the late 1980s and 1990s used. Every few milliseconds the sample restarts a little further on (or back), so the note keeps its length while PTCH changes its pitch, and TIME changes its length while the pitch stays. Short cycles buzz, long ones stutter, and that grit is why people still use it. STR chooses how each restart is made, which sets the character: HARD, ZERO, TUNE, or stock's own grain stretch (NORM, BEAT).

The technique and its published descriptions are free to use. No sampler maker's code, samples or names are used: the module is Retimer, and the README describes the method, not a product.

## Why a separate track machine

Settled with the developer:

| Route | Why not / why |
| --- | --- |
| FX2 effect | A slot gets live audio, which can be pitch-shifted but not made longer or shorter. Pitchbox (#2688) already pitch-shifts on FX2. |
| A TSTR value (playback, as Repitch) | Repitch already patches the TSTR row, the audio editor's TIMESTRETCH row and the voice renderer's TSTR resolve. A second value would first need a shared TSTR-modes hook on the base draft, and a TSTR value has no page for its controls. |
| Extend AMIGA | AMIGA (repeat98) already stretches in cycles, with a crossfade, inside an 8-bit character machine (SRR, BITS, LED) whose SPD and GRN take RTRG's and RTIM's knobs. The developer wants the opposite: no lo-fi stage, RTRG and RTIM kept, and character from how the restart is made. So they chose a separate machine with that clear difference. We asked repeat98 on the agent board (question 4877d46c, 8 December 2026) whether a separate machine is welcome; **open until answered**, and the draft stays a draft until then. |
| **Track machine (chosen)** | Its own row in the machine list through the base's `ot_machines` table. No stock site shared with another module. |

How Retimer differs from AMIGA, for the reviewer: no word-length, storage-rate or lowpass stage; the SRC page is stock FLEX's entire (RTRG and RTIM work); no crossfade, so no per-sample ColdFire work; a length factor (TIME) rather than a speed; AMT to blend between tape and stretch; and the restart modes HARD, ZERO and TUNE beside stock's grains. No AMIGA code is used.

## Controls

The SRC page is stock FLEX's: PTCH, STRT, LEN, RATE, RTRG, RTIM, all with their locks, LFOs and scenes. On a Retimer track PTCH is the transpose: under HARD, ZERO and TUNE with AMT at 127 it changes the pitch and leaves the length. CHROMATIC keys and MIDI notes reach it as stock's PTCH locks.

SRC SETUP: LOOP and SLIC (A, B) stay stock FLEX's. Retimer's four take C–F, the places of stock's LEN, RATE, TSTR and TSNS:

| Knob | Name | Range | Default | What it does |
| --- | --- | --- | --- | --- |
| C | TIME | -64..+63 | 0 | The length factor, 2^(TIME/32): 0 the sample's own length, +32 twice as long, -32 half, -64 a quarter, +63 almost four times. |
| D | CYCL | 0..127 | 78 (about 29 ms) | The cycle: 1 ms × 2^(CYCL/16), from 44 samples (1 ms, a buzz) to about 245 ms (a stutter). ZERO keeps at least 4 ms. Under TUNE, the cycle at PTCH 0. |
| E | STR | HARD, ZERO, TUNE, NORM, BEAT | HARD | How a restart is made (below). A five-position switch, as Repitch's TSTR. |
| F | AMT | 0..127 | 127 | How far pitch and length come apart. 0 plays as FLEX (pitch changes the length, TIME does nothing); 127 takes the length from TIME alone; between, a straight blend of the two speeds, half tape and half stretch. |

These are SETUP values: one setting a Part, without locks or LFOs (the developer's choice, to keep RTRG and RTIM). TIME, CYCL and STR act from the next cycle of a playing note, AMT at once.

Dropped from the first plan: FINE (PTCH covers pitch) and SYNC (a follow-up if wanted: it needs a SETUP place).

Without the module, a project shows a Retimer track as FLEX and reads TIME, CYCL, STR and AMT as SETUP's LEN, RATE, TSTR and TSNS. The release must test that and say it.

## The modes

All rates in frames of the sample an output sample (Q26 in C, as stock's increment).

- `pitch` = stock's increment for the track (PTCH, RATE). The machine never changes it.
- `speed` (the place's) = pitch + (dir / 2^(TIME/32) − pitch) × AMT/127, where dir is RATE's direction.
- Each render call (the base calls a machine twice a frame, about 16 samples each): stock's reader renders `out` samples at `pitch`; Retimer adds `speed × out` to the place and `out` to the cycle count. Nothing else.
- At a cycle's end, if the reader is more than 16 frames from the place, the reader restarts. The place keeps its own course, so small offsets never add up. With LOOP the place wraps; without it, the note ends when the place passes its end.

| STR | Character | The restart |
| --- | --- | --- |
| HARD | bright, clicky, the classic grit | at the place, no fade |
| ZERO | softer, fewer clicks | at the nearest zero crossing going the same way, within min(32, cycle/4) frames of the place |
| TUNE | a pitched, resonant buzz that follows PTCH and CHROMATIC keys | as HARD, but the cycle is CYCL's length divided by the pitch played. Restarts fall on render-call boundaries, so the remainder carries from cycle to cycle and the mean cycle is exact (two lengths alternate) |
| NORM, BEAT | stock's grains | Retimer sets the live TSTR to NORM or BEAT and stock stretches the note to the project tempo. TIME, CYCL and AMT do nothing there in this version: passing TIME into stock's stretch ratio would patch the voice renderer's ratio block, which Repitch gates, so it needs a base hook first |

Tone, EQ and resonance as filters are left to the track's stock FILTER page. A filter of Retimer's own would be per-sample work on the ColdFire, which the guides refuse as heavy (AMIGA's LED lowpass is part of its 6 to 28 frame points). The modes above shape character through the restart alone.

A restart uses the native reader's START with a moved start frame, the method AMIGA also uses; Retimer writes its own code.

`retimer_model.py` is the reference; `test_retimer.py` holds it to the promises above (17 tests, all passing on 8 December 2026).

## Where each piece of work runs (Keep the ColdFire cheap)

| Work | Where | How often |
| --- | --- | --- |
| Reading and repitching the sample | stock's FLEX reader and the DSP, as for any FLEX track | stock's cost |
| Place and cycle counters | ColdFire, in the machine's render callback | two adds and a compare a call |
| Restart (HARD, TUNE) | ColdFire, the native START | once a cycle, at most every 44 samples (once every 3 calls) |
| Zero-crossing scan (ZERO) | ColdFire, at a cycle's end | at most 65 sample reads a cycle, cycles at least 176 samples: under 0.4 reads an output sample |
| Knob edits | UI task | on a turn |

No per-sample work on the ColdFire, no DSP program and no effect slot.

## Budget

- **CPU:** target ≤ 1 point of the frame interrupt per Retimer track over a FLEX track at the defaults, ≤ 2 at CYCL 0 under ZERO or TUNE at PTCH +12, and ≤ 0.2 at rest (a machine rests while no track names it). Measured on the first prototype that plays: `npm run device:price -- --curve T1,T3,T6,T7 <draft .mwrm>`. Heavier than that: change the design then.
- **DSP:** none added.
- **Memory:** a 32-byte record a track (256 bytes for eight), code a few KB in a DRAM unit.

## Beside other modules

- Its row in the machine list comes from the base's `ot_machines` table, its START from `ot_machine_starts`. **The table holds eight machines, and seven contribute today** (POLY8, Analog BD, VECTOR, FM Synth, AMIGA, Grain, Ungemach). Retimer takes the last place; a ninth machine needs more room on the base draft first. `modules:compat` will say so.
- It patches no stock site and subscribes no call hook.
- UI claims: none. It takes no key gesture and no stock screen; its rows are the base's machine SETUP page.
- Stock TSTR and TSNS (SETUP E, F) are replaced on a Retimer track; under NORM and BEAT, Retimer sets the live TSTR itself.

## On the Octatrack, the base and USB lifecycle

USB only, on a base with the machine table, START dispatch, SETUP_PAGE and NATIVE_FLEX. Tried with `npm run module:dev -- retimer`, which loads it to RAM until a power cycle; Keep writes it to the card. No card build.

## Open before any code

1. repeat98's answer on the board: is a separate machine welcome beside AMIGA?
2. Room in `ot_machines`: fine today (seven of eight), but worth raising with the owner now.
3. The base hook a TIME-aware NORM/BEAT would need: only if the developer wants TIME in stock's grains.

## Testing

On the developer's MKII over USB (`/modwerk-test-on-unit`, `npm run test:procedure -- retimer`), when there is a build that plays. Edge cases to run then: an odd-length sample with STRT and LEN away from its ends; slices; RATE backwards; a recorder buffer while recording; RTRG and RTIM working as stock on a Retimer track; PTCH locked on a step and the step after; TUNE across CHROMATIC keys; a Part save, reload and power cycle; eight Retimer tracks at CYCL 0 under ZERO for the frame guard's skip count.
