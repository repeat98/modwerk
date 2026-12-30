# Loopbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.2-experimental: the same loops for less DSP (26 December 2026)

Everything up to the unit table ran on a Mac, in the DSP emulator (`dsp_host`) or the cycle model (`sdk/cycle-scan`). Unit results below belong to 0.1.1 and 0.1.0.

This version starts from @jrs1717's own cheaper engine ([pull request 2747](https://github.com/repeat98/modwerk/pull/2747)): its state map, shared subroutines and shorter setup. According to that pull request its package b3abea7a passed steps 1-10 of the test procedure on the author's MKII. The engine here goes further, so that run does not cover it.

What changed on top of it:

- The block is worked through in chunks of at most 8 samples, one stage at a time: the input, each head, their sum, DIRT's hold, the levels, left and right.
- DUB records only once heads 1 and 2 are silent. They read the same window. If TYPE is turned to DUB in the middle of a loop, recording starts within about 43 ms.

| | 0.1.1 | PR 2747 | 0.1.2 |
| --- | ---: | ---: | ---: |
| Cycles a sample in the model, dearest block with a trig split | 648.9 | 550.1 | 387.8 |
| The same without a split | 590.6 | 493.7 | 308.4 |
| Executed instructions a sample, dearest block | 362.7 | 320.8 | 256.9 |
| Program words | 1,854 | 1,376 | 1,533 |
| State words | 123 | 123 | 132 |

The model's blocks were picked from random moving settings, 12 to 36 runs of 2,200 blocks each. A hill climb over some 5,000 random patterns found 256.9 executed instructions (`verify.climbed` replays it) and no block above 387.8 cycles. A dearer block may exist. The package should declare 257 executed instructions, which the base books as 450 cycles. The state now ends at $83, the last word an effect may use.

| Check | Result |
| --- | --- |
| `verify.py`: the older gates, bit for bit against `reference.py` | pass |
| 42 instances, four a core, against `reference.py`: every TYPE and VAR, still and turning knobs, a trig split at each of 1-15 and none, noise, a full-scale square, bursts, near silence, silence | bit for bit |
| 21 instances against 0.1.1's engine, TYPE held | bit for bit |
| State filled from two seeds | 48 of 48 alike |
| Words written in the slot's buffer, both cores | 15,870, +0..+15869 |
| X words above the state | unchanged |
| TYPE turned every 30 to 150 blocks on a sine, 60 runs with trig splits: samples whose second difference passes 2 % of full scale | 17,192 in 0.1.1, 17,108 now |
| `perf.py --stress`, eight instances | 0 clobbers, 0 stray writes |

The wait for DUB was also timed: TYPE turned from LAYER or SLIDE to DUB in a loop at TIME 1/16 began to record 23 to 25 ms later than in 0.1.1. A DUB that starts with a new loop, or at a slice boundary with the old heads silent, does not wait. The ring itself records the track all along, and every later pass of the loop records too. A TYPE lock of a single short step loses that part of its take.

One difference to 0.1.1 is left. If TIME or RPT is turned while a loop plays, the window can grow under a head until it meets the writer. 0.1.1 jumps there too, and this version may jump up to 8 samples earlier or later. It showed in 1 of 45 random runs against 0.1.1 with TYPE held, for 16 samples (-10.8 dBFS on a full-scale sine). With TIME and RPT held too, 80 of 80 runs were the same. Against 0.1.1's engine with only the DUB change added, 1 of 40 runs with TYPE turned and 1 of 40 with every knob turned differed, for 4 samples each.

Before the first capture fills the ring, the loops can replay what the slot's buffer held before. 0.1.1 does the same.

**Instruction forms.** 44 combinations of an operation and a parallel move are in neither the stock OS nor another released module. Taken apart, all but five of the halves are: `tge` and `tlt` between address registers (stock uses `tne`), `sub x,a` (stock uses `sub y,a`), `x0,x:-(rN)` and `rN,x:(rN)+nN`. The first of those two moves is also in the author's package b3abea7a.

Still to do on a unit: a project saved with 0.1.1 and listening.

### Test procedure: loopbox 0.1.2-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `5a278f499a399b73f8407ba04256c3d17e364dcdb4a42619af1cb8c691626d89`. `npm run test:procedure -- loopbox --package public/octatrack-modules/loopbox/0.1.2-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.2, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Four on a core on FX2 with a FILTER on every FX1, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 8 played; with all tracks at once, DSP peak 55 % on T1-T4 and 63 % on T5-T8, no skipped frame |
| Cost of one more copy, cycles a sample (T1-T4 and T5-T8) | 229 and 224 as picked, 238 and 231 at the dearest settings of the model |
| 60 Part changes while playing between full sets (lofi2 and loopbox) | no stop, no skipped frame, both Parts unchanged |
| On every FX2 with Sidechain Compressor keying T1 from T5 and T5 from T1 | 8 of 8 played, no skipped frame |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.1, two takes of each | closest pair of bars 120.5 dB below the signal; two takes of the old version: 7.3 dB (its loops are drawn at random); no gap, no skipped frame |
| A Part set up with 0.1.1 and still in memory when 0.1.2 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.1; a power cycle with it installed; an MKI | not tested |

## On the unit

1. 2 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), RAM trials of 120 s with `npm run module:dev -- loopbox --cycles 331 --state 120 --buffer 15870 --slots fx2`, Loopbox picked on T1 FX2 and checked running, each rolled back with no crash, stall, freeze or skipped track logged. Reported: "Sounds really good!" Asked for improvements; with the author's OK: loops change over head by head (overlap), the chunk envelope replaced by a level with a 5 ms rise and TAIL's fall (TAIL 0 a 50 ms release), SLIDE's glides even in semitones, WIDE spreads LAYER's and SLIDE's extra heads, SHUFL's slices on the grid, and cheaper heads.
2. That build (4ae8946d), two more trials (`--cycles 340 --state 123`), the same verdicts. Reported: "Sounds awesome".

3. 3 December 2026, the code review's fixes (0.1.1-experimental): a head still past the end after a wrap lands at the window's start (no negative, inverted fade when the window shrinks); each head's gain glides a call toward its target and fades out before a forced changeover; a chunk's last event takes what is left of it (no drift off the grid); a SHUFL slice lasts at least a block; SLIDE's glide step is scaled by the frames in a call; a fade is at most half its window (short loops reach full level). perf.py: worst 362.7, the package declares 363. The price and curve were measured on package 4dc3d0cc with `device:price --write` before the procedure (step 1 of an update checks them). The procedure below ran on that package.

#### The author's stage (package 4dc3d0cc)

3 December 2026, the author's MKII on its flashed base ddb56b72 (OS 1.40C) after a power cycle: package 4dc3d0cc kept with `npm run device -- try --accept` in place of 4537ab44 beside the 26 other kept modules (27 before and after, nothing removed; no crash, stall, freeze or skipped track logged). Asked to play it (suggested: RAND with LAYER, TIME 1/64 with RPT 8 and SHUFL B, SLIDE with trigs), save and reload the Part, power-cycle and check it. Reported: "sounds good, everything survived".

### Test procedure: loopbox (package 5d3bf7c3, DUB in place of SHUFL, the shipped build) 0.1.1-experimental, 2026-12-05

Build: revision `a383d6d00ac6`, package `loopbox.mwrm` SHA-256 `5d3bf7c3efc0fe1b537887f912a46536a80ad89df7caa37d5524b17098b8c372`. `npm run test:procedure -- loopbox --package <run>/../loopbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 616 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure loopbox` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- loopbox` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../loopbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../loopbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../loopbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 5d3bf7c3, Loopbox on T1 and T5 FX2 (both cores) while the pattern played: TYPE stepped LAYER, DUB, SLIDE (screens); DUB with ACT, MIX and TAIL at 127; DUB VAR D; TYPE to LAYER mid-loop and back to DUB. Health after each: 0 stalls, 0 errors, no crash, CPU 706-710. After STOP: stall none recorded, latest entry 73.0 us late (0 in the guard's 80-190 us window). The sound not judged here; the author heard DUB on 5d3bf7c3 in two RAM trials ("sounds great"). STOP, Part reloaded (working = saved), the trial rolled back | `device try`, `pick:T1:FX2:LOOPBOX`, `pick:T5:FX2:LOOPBOX`, `png:`, `health`, `stall`, `late`, `reload` | type-2.png, h-dub.png, h-dub-d.png, h-dub-back.png |
| 12 | Submitter's own stage | unit | passed (reported by the author): kept on the flashed base, played, Part saved and reloaded, power cycle; see below |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| DUB records into the loop | new: head 0 writes the window back as it plays; the writer stops | test_dub_records_the_track_into_the_loop; verify.py: DUB A-D looping at every slice, bit for bit; step 11 on the unit | passed |
| DUB keeps its window through the slice | the next chunk must not take a new window | test_dub_keeps_its_window_through_the_slice (TIME 1/2: one window for DUB, several for LAYER) | passed |
| VAR sets how long layers last | IN 0.5, 0.3, 0.15, 0.06 | test_var_sets_how_long_the_old_layers_last (kept A < B < C < D) | passed |
| LAYER and SLIDE unchanged | the write back is s0 itself with IN 0 | test_other_loops_leave_the_ring_as_it_was; verify.py LAYER and SLIDE bit for bit | passed |
| TYPE changed mid-loop (DUB to LAYER and back) | the writer frozen by DUB must record again; the window rule changes | verify.py's knob sweep (TYPE stepped while looping), bit for bit; step 11 on the unit | passed |
| Both DSP cores, six at once | three heads and a ring write every sample | step 7 (T1-T8); step 11 (T1 and T5) | passed: six placed, CPU 729, core 1 peak 773, core 0 peak 856 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| The frame-cost curve, playing | the per-call work on the frame | step 9: `device:price --curve T1,T3,T6,T7` | passed: empty admitted (longest frame 37.2 %), medium admitted (92.4 %), 0 dropped |
| A chunk's events add up to the chunk | the loop keeps the grid | test_a_chunk_lasts_its_grid_while_looping (DUB and LAYER) | passed |
| TIME 1/2 at 30 BPM | the ring's reach | verify.py: 32 chunks, LAYER and DUB, bit for bit | passed in dsp_host; not run on the unit at 30 BPM |
| Silence and the tail | DUB feeds the loop back into itself | verify.py: silence in, silence out at every TYPE's dearest; a burst's tail (DUB) ends in silence; every TYPE falls silent within 6 s after the input stops | passed in dsp_host |
| Persistence | knob bytes saved in the Part | step 12, the author on the flashed base | passed (reported by the author): "everything survived" |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 5d3bf7c3efc0, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 1 to 11; the developer's stage on 5d3bf7c3: kept, played, Part reload and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

#### The author's stage on 5d3bf7c3 (as reported)

5 December 2026 (UTC), the author's MKII on their flashed base ddb56b72 (OS 1.40C): package 5d3bf7c3 kept in place of 4dc3d0cc beside the card's 20 other modules (`npm run device -- try loopbox.mwrm --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set otherwise unchanged). The author played Loopbox (DUB among the types) on a track's FX2, saved the Part, reloaded it and power-cycled: "everything survived". Before the procedure they heard DUB on the same package in two RAM trials: "sounds great".

### Test procedure: loopbox 0.1.1-experimental (package 4dc3d0cc, the code review's fixes), 2026-12-03

Build: revision `00bc3507a670`, package `loopbox.mwrm` SHA-256 `4dc3d0ccfef94b8c2ed2c4604065a7ed4ca1d9387b606e4725637a164766f2ad`. `npm run test:procedure -- loopbox --package <run>/../loopbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>/../run`, 585 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure loopbox` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- loopbox` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../loopbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A04, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../loopbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../loopbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 4dc3d0cc, the pattern played 8 s at TIME 1/2, RPT 1, TAIL 127, WIDE 127 (the heads' changeover between chunks with the gain glides, the stereo side and the tail; freeze-set.png), frame interrupt peak 92.1 %, latest entry 7.2 us late while playing (0 in the guard's 80-190 us window), no skipped frame, stall or crash; STOP, Part reloaded, the trial rolled back. MAIN and CUE not recorded over USB: the recorder is not built on this computer | `device try`, `pick:T1:FX2:LOOPBOX`, `png:`, `guard`, `late`, `health`, `stall`, `reload` | freeze-set.png |
| 12 | Submitter's own stage | unit | done on 4dc3d0cc: see the author's stage below |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both DSP cores | the ring is read and written every sample, by three heads | step 7 (alone on T1, then T5); step 9 on T1 FX2 | passed: T1 peak 532 per mille of a frame, admitted in 117 ms; T5 peak 608 per mille, admitted in 119 ms; step 9 in use: DSP T1-T4 +13.4, frame +0 |
| Eight instances at once | each instance its own ring and 123 state words | step 7: picked on T1-T8 FX2, playing | passed: CPU 735, T1-4 peak 778, T5-8 peak 851 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| The instance curve | the price of each instance on a busy pattern | step 9: `device:price --curve T1,T3,T6,T7` | noisy on this scene: adds -6.9, -0.3, -6.2, -6.5 points (every reading with it lower than without), recorded as rest 0, first 0, each 0; empty and medium admitted (longest frame 36.4 % and 90.9 %), 0 dropped, 0 stalls; empty and medium admitted, 0 dropped, 0 stalls |
| Heads changing over between chunks (TIME 1/2) | a head takes the newest window at its wrap; the writer must never reach a window still sounding | step 11 by hand; verify.py bit for bit at TIME 1/4 and 1/2 and at 30 BPM; test_reference.py: heads change over one by one | passed on the unit (no fault) and in dsp_host |
| A loop due while a tail froze the ring | it must not replay audio from before the freeze | verify.py and test_reference.py | passed in dsp_host |
| WIDE's stereo spread | the side signal bypasses the mono path | step 11 at WIDE 127; test_reference.py: L and R differ only with WIDE | passed |
| TIME 1/2 at 30 BPM | the ring's reach | verify.py, 32 chunks, LAYER and SHUFL | passed in dsp_host; not run on the unit at 30 BPM |
| STOP while looping (the silence watch) | loops follow the tempo, not the transport | verify.py: every TYPE and VAR silent 4.2 s after the input stops | passed in dsp_host |
| A Part change while installed | per-instance state and the ring across Parts | step 7 (Part switches) and step 8 (soak) | passed |
| A trial ending while in use | the loader rolls back a slot that runs it | step 8 | passed |
| Beside Sidechain Compressor | its key window starts right after the ring (+$3DFE) | not run | not run: the ring stops at +$3DFD (`Claims(buffer_words=15870)`) |


| A window shrinking under a head (RAND's repeats, RPT or TIME turned) | a head past the new end faded negative: an inverted burst (review) | test_reference.py: it lands at the start, fade never negative; verify.py bit for bit with every knob swept | passed in the model and dsp_host |
| A slow head the writer catches up with | the forced changeover cut it mid-fade (review) | test_reference.py: its gain falls every call inside the zone, then it changes over at its start | passed in the model and dsp_host |
| Loops keeping the TIME grid | each looping chunk ran up to RPT - 1 samples short (review) | test_reference.py: a chunk's events add up to the chunk | passed |
| SHUFL at its shortest | slices under a block fired late (review) | test_reference.py: a slice lasts at least 16 samples | passed |
| SLIDE with trig splits | the glide stepped twice for a split block (review) | test_reference.py: the same glide with and without splits, within 3 % | passed |
| Short windows | a 64-sample minimum fade kept them quiet (review) | test_reference.py: a 21-sample window reaches full level | passed |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 4dc3d0ccfef9, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 1 to 11; the developer's stage on 4dc3d0cc: kept, listened, Part and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

The records below are 0.1.0-experimental's, on package 4537ab44.

### Test procedure: loopbox 0.1.0-experimental, 2026-12-03

Build: revision `6d255caee5b6`, package `loopbox-exp.mwrm` SHA-256 `4537ab44f4d176c345681bdd7d2cf898e611eb9be5413e20a0d2110df4872157`. `npm run test:procedure -- loopbox --package <run>/../loopbox-exp.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>/../run2`, 588 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft loopbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../loopbox-exp.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A03, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../loopbox-exp.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../loopbox-exp.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 4537ab44, the pattern played 8 s at TIME 1/2, RPT 1, TAIL 127, WIDE 127 (the heads' changeover between chunks, the stereo side and the tail; freeze-set.png), frame interrupt peak 86.8 %, latest entry 10.0 us late while playing (0 in the guard's 80-190 us window), no skipped frame, stall or crash; STOP, Part reloaded, the trial rolled back. MAIN and CUE not recorded over USB: the recorder is not built on this computer | `device try`, `pick:T1:FX2:LOOPBOX`, `png:`, `guard`, `late`, `health`, `stall`, `reload` | freeze-set.png |
| 12 | Submitter's own stage | unit | done on 4537ab44 (the same package): see the author's stage below |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both DSP cores | the ring is read and written every sample, by three heads | step 7 (alone on T1, then T5); step 9 on T1 FX2 | passed: T1 peak 507 per mille of a frame, admitted in 174 ms; T5 peak 593 per mille, admitted in 115 ms; step 9 in use: DSP T1-T4 +11.7, frame +0 |
| Eight instances at once | each instance its own ring and 123 state words | step 7: picked on T1-T8 FX2, playing | passed: CPU 725, T1-4 peak 745, T5-8 peak 818 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| The instance curve | the price of each instance on a busy pattern | step 9: `device:price --curve T1,T3,T6,T7` | noisy on this scene: adds -0.6, -7.4, -3.8, -8.0 points (every reading with it lower than without), recorded as rest 6.8, first 0, each 0; empty and medium admitted, 0 dropped, 0 stalls |
| Heads changing over between chunks (TIME 1/2) | a head takes the newest window at its wrap; the writer must never reach a window still sounding | step 11 by hand; verify.py bit for bit at TIME 1/4 and 1/2 and at 30 BPM; test_reference.py: heads change over one by one | passed on the unit (no fault) and in dsp_host |
| A loop due while a tail froze the ring | it must not replay audio from before the freeze | verify.py and test_reference.py | passed in dsp_host |
| WIDE's stereo spread | the side signal bypasses the mono path | step 11 at WIDE 127; test_reference.py: L and R differ only with WIDE | passed |
| TIME 1/2 at 30 BPM | the ring's reach | verify.py, 32 chunks, LAYER and SHUFL | passed in dsp_host; not run on the unit at 30 BPM |
| STOP while looping (the silence watch) | loops follow the tempo, not the transport | verify.py: every TYPE and VAR silent 4.2 s after the input stops | passed in dsp_host |
| A Part change while installed | per-instance state and the ring across Parts | step 7 (Part switches) and step 8 (soak) | passed |
| A trial ending while in use | the loader rolls back a slot that runs it | step 8 | passed |
| Beside Sidechain Compressor | its key window starts right after the ring (+$3DFE) | not run | not run: the ring stops at +$3DFD (`Claims(buffer_words=15870)`) |


#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 4537ab44f4d1, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 1 to 11; the developer's stage on the same package: kept, listened, Part and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

After the run, step 9's price was measured again with the same package file named for its id (`npm run device:price -- … --curve T1,T3,T6,T7 loopbox.mwrm`, SHA-256 4537ab44): the run had named it loopbox-exp, which module:qualify could not match. At rest frame +0, CPU -0.4; in use frame +0, CPU -0.2, DSP +11.5; curve adds -0.2, -6.0, +0.3, -5.7 (first 0.3, each 0.3); empty and medium admitted, 0 dropped, 0 stalls. The run's own reading is kept beside it as price-as-loopbox-exp.json.

The record below is the first run, under the version string 0.1.0 (the same package bytes, 4537ab44): module:qualify binds a record to its version, so the run above repeated it at 0.1.0-experimental.

### Test procedure: loopbox 0.1.0, 2026-12-03

Build: revision `4b6d19e274fe`, package `loopbox.mwrm` SHA-256 `4537ab44f4d176c345681bdd7d2cf898e611eb9be5413e20a0d2110df4872157`. `npm run test:procedure -- loopbox --package <run>/../loopbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>/../run`, 588 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft loopbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../loopbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A04, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../loopbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../loopbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 4537ab44, the pattern played 8 s at TIME 1/2, RPT 1, TAIL 127, WIDE 127 (the heads' changeover between chunks, the stereo side and the tail; freeze-set.png), frame interrupt peak 87.4 %, latest entry 7.4 us late while playing, no skipped frame, stall or crash; STOP, Part reloaded, the trial rolled back. Before PLAY the guard noted one entry 306 us late (0 in its 80-190 us window), most likely at the pick. MAIN and CUE not recorded over USB: the recorder is not built on this computer | `device try`, `pick:T1:FX2:LOOPBOX`, `png:`, `guard`, `late`, `health`, `stall`, `reload` | freeze-set.png |
| 12 | Submitter's own stage | unit | done on 4537ab44: see the author's stage below |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both DSP cores | the ring is read and written every sample, by three heads | step 7 (alone on T1, then T5); step 9 on T1 FX2 | passed: T1 peak 514 per mille of a frame, admitted in 117 ms; T5 peak 584 per mille, admitted in 116 ms; step 9 in use: DSP T1-T4 +10.9, frame +0 |
| Eight instances at once | each instance its own ring and 123 state words | step 7: picked on T1-T8 FX2, playing | passed: CPU 723, T1-4 peak 780 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| The instance curve | the price of each instance on a busy pattern | step 9: `device:price --curve T1,T3,T6,T7` | noisy on this scene: adds -5.2, -4.5, -4.4, -6.1 points (every reading with it lower than without), recorded as rest 3.8, first 0, each 0; empty and medium admitted, 0 dropped, 0 stalls |
| Heads changing over between chunks (TIME 1/2) | a head takes the newest window at its wrap; the writer must never reach a window still sounding | step 11 by hand; verify.py bit for bit at TIME 1/4 and 1/2 and at 30 BPM; test_reference.py: heads change over one by one | passed on the unit (no fault) and in dsp_host |
| A loop due while a tail froze the ring | it must not replay audio from before the freeze | verify.py and test_reference.py | passed in dsp_host |
| WIDE's stereo spread | the side signal bypasses the mono path | step 11 at WIDE 127; test_reference.py: L and R differ only with WIDE | passed |
| TIME 1/2 at 30 BPM | the ring's reach | verify.py, 32 chunks, LAYER and SHUFL | passed in dsp_host; not run on the unit at 30 BPM |
| STOP while looping (the silence watch) | loops follow the tempo, not the transport | verify.py: every TYPE and VAR silent 4.2 s after the input stops | passed in dsp_host |
| A Part change while installed | per-instance state and the ring across Parts | step 7 (Part switches) and step 8 (soak) | passed |
| A trial ending while in use | the loader rolls back a slot that runs it | step 8 | passed |
| Beside Sidechain Compressor | its key window starts right after the ring (+$3DFE) | not run | not run: the ring stops at +$3DFD (`Claims(buffer_words=15870)`) |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 4537ab44f4d1, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 1 to 11; the developer's stage on 4537ab44: kept, listened, Part and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").


#### The author's stage (package 4537ab44)

2 December 2026, the author's MKII on its flashed base ddb56b72 (OS 1.40C) after a power cycle: package 4537ab44 kept with `npm run device -- try --accept` beside the 26 kept modules (the card set read 27 modules after, nothing removed; no crash, stall, freeze or skipped track logged). Asked to put Loopbox on a track's FX2 and play it, save and reload the Part (and optionally the project), power-cycle and check it is still there with the same settings and sound. Reported: "everything sounds good and survived".

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

`python3 -B perf.py` in dsp_host (verify.py's synthetic image), then `npm run perf:audit -- check evidence/performance.json --stamp`, 5 December 2026, with DUB in place of SHUFL:

- Static floor: 332 words in the per-sample loop (straight-line, no branch); DUB's write back adds 10.
- Measured, executed instructions a sample, 80 cases (defaults, the dearest setting for each TYPE, a moving pattern, each unsplit and with a trig split at every position 1-15): unsplit 325.0 (defaults) to 334.4 (dearest SLIDE); worst 360.1, the dearest SLIDE setting with a split of 2 frames. The package declares 363.
- Stress: eight instances, four a core, every parameter word changed every block, trig splits, -guard 0x4000 -guard-shared and -dirty: exit 0, no hang, 0 stray writes, 0 clobbers, per-core peaks 1439.5 and 1355.1.

| Check | Result |
|---|---|
| record | dsp record for loopbox@0.1.0 |
| cycles | 4 x 332 = 1328 of 3120 per sample per core (43%), measured 360.1 per instance |
| stock benchmark | 360.1 vs SPRING REV 314.19 (1.15x); the dearest stock effect is 330.94; justified in the record |
| stress | 4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang |
