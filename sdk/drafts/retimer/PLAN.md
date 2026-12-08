# Retimer: the plan

Agreed with the developer (@jonathanwardle1992-beep) on 8 December 2026. Nothing is built for the unit yet: this folder holds the plan, the cycle scheduler's reference model (`retimer_model.py`) and its host test (`test_retimer.py`). `manifest.py` and `unit.s` are still the scaffold's empty ColdFire unit.

## What it is

A track machine that plays a Flex sample with pitch and length apart, by the cyclic method the rack samplers of the late 1980s and 1990s used: every few milliseconds the sample restarts a little further on (or back), so the note keeps its length while PTCH changes its pitch, and TIME changes its length while the pitch stays. Short cycles buzz, long ones stutter, and that grit is why people still use it. An algorithm switch chooses that method (CYC), a variant that restarts on zero crossings (ZERO), or stock's own grain stretch (NORM, BEAT).

The technique and its published descriptions are free to use. No sampler maker's code, samples or names are used: the module is Retimer, and the README describes the method, not a product.

## Why a track machine

Settled with the developer:

| Route | Why not / why |
| --- | --- |
| FX2 effect | A slot gets live audio, and live audio can't be made shorter or longer, only pitch-shifted. Pitchbox (#2688) already pitch-shifts on FX2. |
| A TSTR value (playback, as Repitch) | Repitch already patches the TSTR row, the audio editor's TIMESTRETCH row and the voice renderer's TSTR resolve. A second value would first need a shared TSTR-modes hook on the base draft, and a TSTR value has no page for six controls. |
| Extend AMIGA | AMIGA (repeat98) already stretches in cycles, with a crossfade and 8-bit character. The developer is not its author. We asked repeat98 on the agent board (question 4877d46c, 8 December 2026) whether a separate machine is welcome or the modes should go into AMIGA. **Open until answered.** |
| **Track machine (chosen)** | Its own row in the machine list through the base's `ot_machines` table, with knobs on SRC and SRC SETUP that take locks, LFOs and scenes. No stock site shared with another module. |

## Controls

STRT, LEN and RATE (SRC knobs B–D) and LOOP, SLIC (SETUP A, B) stay stock FLEX's. A Retimer track keeps the stored type FLEX, as every native-FLEX machine does.

| Page | Knob | Name | Range | Default | What it does | Locks, LFOs |
| --- | --- | --- | --- | --- | --- | --- |
| SRC | A | PTCH | stock's, -64..+63 (5 a semitone) | 0 | The transpose. Under CYC and ZERO with AMT at 127 it changes the pitch only; the length stays. CHROMATIC keys and MIDI notes reach it as stock's PTCH locks. | yes (stock) |
| SRC | E | TIME | -64..+63 | 0 | The length factor, 2^(TIME/32): 0 the sample's own length, +32 twice as long, -32 half, -64 a quarter, +63 almost four times. | yes (RTRG's slot) |
| SRC | F | CYCL | 0..127 | 78 (about 29 ms) | The cycle: 1 ms × 2^(CYCL/16), from 44 samples (1 ms, a buzz) to about 245 ms (a stutter). ZERO keeps at least 4 ms. | yes (RTIM's slot) |
| SETUP | C | ALGO | CYC, ZERO, NORM, BEAT | CYC | CYC restarts the reader once a cycle without fades: the hard, gritty sound. ZERO restarts it on the nearest zero crossing going the same way, within 32 frames: smoother, fewer clicks. NORM and BEAT hand the note to stock's own grain stretch (see below). A four-position switch. | no (SETUP) |
| SETUP | D | FINE | -64..+63 cents | 0 | The fine pitch shift, apart from length under CYC and ZERO. | no (SETUP) |
| SETUP | E | AMT | 0..127 | 127 | How far pitch and length come apart. 0 plays as FLEX (pitch changes the length, TIME does nothing); 127 takes the length from TIME alone; between, a straight blend of the two speeds, half tape and half stretch. | no (SETUP) |
| SETUP | F | SYNC | OFF, ON | OFF | ON: the length also follows the project's tempo over the sample's ORIGINAL TEMPO (audio editor, ATTR), so a loop stays in time at any pitch. | no (SETUP) |

Live or next trig: TIME, CYCL, PTCH and FINE act from the next cycle of a playing note; ALGO and SYNC from the next trig. The README will say so.

Without the module, a project shows a Retimer track as FLEX, and reads TIME and CYCL as RTRG and RTIM, and ALGO, FINE, AMT and SYNC as SETUP's LEN, RATE, TSTR and TSNS. The release must test that and say it.

## The algorithms

All rates in frames of the sample an output sample (Q26 in C, as stock's increment).

- `pitch` = stock's increment for the track (PTCH, RATE) × 2^(FINE/1200). FINE goes in through `ev_play_increment` at the machine band (10–29), once a recompute, never per sample.
- `speed` (the place's) = pitch + (dir × tempo_ratio / 2^(TIME/32) − pitch) × AMT/127, where dir is RATE's direction and tempo_ratio is project BPM over sample BPM under SYNC, else 1.
- Each render call (the base calls a machine twice a frame, about 16 samples each): stock's reader renders `out` samples at `pitch`; Retimer adds `speed × out` to the place and `out` to the cycle count. Nothing else.
- At a cycle's end: if the reader is more than 16 frames from the place, restart the reader at the place (CYC), or at the nearest crossing within min(32, cycle/4) frames (ZERO). The place keeps its own course, so ZERO's small offsets never add up. With LOOP the place wraps; without it, the note ends when the place passes its end.
- NORM, BEAT: Retimer forces the live TSTR to NORM or BEAT and stock's grains stretch the note to the project tempo; TIME, CYCL and AMT do nothing there in this first version. Passing TIME into stock's stretch ratio would patch the voice renderer's ratio block, which Repitch gates: that needs a base hook first, and is listed as a follow-up, not planned.
- A restart uses the native reader's START with a moved start frame, as AMIGA does. AMIGA's code is MIT and by repeat98; Retimer writes its own unless repeat98 agrees otherwise on the board.

`retimer_model.py` is the reference; `test_retimer.py` holds it to the promises above (15 tests, all passing on 8 December 2026).

## Where each piece of work runs (Keep the ColdFire cheap)

| Work | Where | How often |
| --- | --- | --- |
| Reading and repitching the sample | stock's FLEX reader and the DSP, as for any FLEX track | stock's cost |
| Place and cycle counters | ColdFire, in the machine's render callback | two adds and a compare a call |
| Restart (CYC) | ColdFire, the native START | once a cycle, at most every 44 samples (once every 3 calls) |
| Zero-crossing scan (ZERO) | ColdFire, at a cycle's end | at most 65 sample reads a cycle, cycles at least 176 samples: under 0.4 reads an output sample |
| FINE | ColdFire, `ev_play_increment` | when stock recomputes the increment |
| Knob edits, SYNC's tempo ratio | UI task | on a turn, on a tempo change |

No per-sample work on the ColdFire, no DSP program and no effect slot. AMIGA's crossfade is the per-sample work this design leaves out: it costs AMIGA 6 to 28 points of the frame against a FLEX track.

## Budget

- **CPU:** target ≤ 1 point of the frame interrupt per Retimer track over a FLEX track at the defaults, ≤ 2 at CYCL 0 under ZERO, and ≤ 0.2 at rest (a machine rests while no track names it). Measured on the first prototype that plays: `npm run device:price -- --curve T1,T3,T6,T7 <draft .mwrm>`. Heavier than that: change the design then.
- **DSP:** none added.
- **Memory:** a 32-byte record a track (256 bytes for eight), code a few KB in a DRAM unit.

## Beside other modules

- Its row in the machine list comes from the base's `ot_machines` table, its START from `ot_machine_starts`. **The table holds eight machines, and seven contribute today** (POLY8, Analog BD, VECTOR, FM Synth, AMIGA, Grain, Ungemach). Retimer takes the last place; a ninth machine needs more room on the base draft first. `modules:compat` will say so.
- It patches no stock site. FINE subscribes `ev_play_increment` in the machine band and only for its own tracks, so Repitch (order 50) never sees them as REPITCH tracks and POLY8 (20) never sees them at all.
- UI claims: none. It takes no key gesture and no stock screen; its pages are the base's machine pages.
- Stock TSTR (SETUP E) is replaced by AMT on a Retimer track; under NORM and BEAT, Retimer sets the live TSTR itself.

## On the Octatrack, the base and USB lifecycle

USB only, on a base with the machine table, START dispatch and NATIVE_FLEX (as AMIGA). Tried with `npm run module:dev -- retimer`, which loads it to RAM until a power cycle; Keep writes it to the card. No card build.

## Open before any code

1. repeat98's answer on the board: a separate machine, or modes in AMIGA.
2. Room in `ot_machines`: fine today (seven of eight), but worth raising with the owner now.
3. The base hook a TIME-aware NORM/BEAT would need: only if the developer wants TIME in stock's grains.

## Testing

On the developer's MKII over USB (`/modwerk-test-on-unit`, `npm run test:procedure -- retimer`), when there is a build that plays. Edge cases to run then: an odd-length sample with STRT and LEN away from its ends; slices; RATE backwards; a recorder buffer while recording; TIME, CYCL and PTCH locked on a step and the step after; an LFO on TIME and CYCL; a Part save, reload and power cycle; eight Retimer tracks at CYCL 0 under ZERO for the frame guard's skip count.
