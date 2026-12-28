# Grainbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.1-experimental: the same grains for less DSP (26 December 2026)

Everything up to the unit table ran on a Mac, in the DSP emulator (`dsp_host`) or the cycle model (`sdk/cycle-scan`). Unit results below belong to 0.1.0.

What changed:

- The block is worked through one stage at a time: the input, each head, the levels, then the sound. The words between the stages sit in the slot's buffer after BLUR's lines.
- The grain's length glides by the samples of a call, 16 a block. 0.1.0 moved it 16 a call, so a block that a trig splits let the grain grow 32 while the ring took in 16, and a head could run over the writer. The length glides when SHAP is turned. It also glides with no knob turned: a slow head caps it at once, and it grows back when the head is gone. That needs a SHAP above about 46 and a head slower than normal speed, so the default setting is not affected.
- A frozen ring (FDBK 127, or a long tail) is not written at all. 0.1.0 kept writing the word it rested on, which left one wrong sample in the held sound. While the ring is frozen the writer's address register rests outside the ring, so it steps linear there: the chip defines a modulo update only inside the ring. The emulator cannot show the difference.

| | 0.1.0 | 0.1.1 |
| --- | ---: | ---: |
| Cycles a sample in the model, dearest block with a trig split | 686.9 | 424.5 |
| The same without a split | 593.3 | 313.0 |
| Executed instructions a sample, dearest block | 382.9 | 297.1 |
| Program words | 1,815 | 1,659 |
| State words | 130 | 130 |

The dearest blocks come from a hill climb over some 5,000 random patterns (`verify.climbed` replays the dearest: ORBIT and SPARK with SHAP 0, a trig split at 12), so a dearer block may exist. The package declares 425 cycles a sample as a unit figure: the model's dearest split block, above what the unit read. On the owner's MKII (28 December 2026, base 0.8.13 started from RAM, D01 playing, one to three copies a core on FX2) each further copy took 258 to 262 cycles on T1-T4 and 241 to 257 on T5-T8 as picked, 249 and 241 at one busy SPARK setting, and 261 and 253 with ORBIT and the hill climb's own dearest knobs. At 425, four copies a core fit beside a FILTER on every FX1.

| Check | Result |
| --- | --- |
| `verify.py`: the older gates, bit for bit against `reference.py` | pass |
| 42 instances, four a core, against `reference.py`: every TYPE and VAR, still and turning knobs, a trig split at each of 1-15 and none, noise, a full-scale square, bursts, near silence, silence | bit for bit |
| 21 instances against 0.1.0's engine, SHAP held at 40 or less, FDBK under 127 | bit for bit |
| State filled from two seeds | 48 of 48 alike |
| Words written in the slot's buffer, both cores | 15,831, +0..+15830 |
| X words above the state | unchanged |
| SHAP jumped on a sine with trig splits, 40 runs a TYPE: samples whose second difference passes 2 % of full scale | CLOUD 3,793 to 1,037, ORBIT 2,156 to 979, SPARK 13,390 to 12,229 |
| The largest of them, of full scale | CLOUD 0.248 to 0.088, ORBIT 0.147 to 0.051, SPARK 0.395 to 0.387 |
| `perf.py --stress`, eight instances | 0 clobbers, 0 stray writes |

How often random settings differ from 0.1.0, on loud test signals, with every block split (far more than a pattern does):

| Runs against 0.1.0's engine | Different |
| --- | ---: |
| No split, knobs turning, FDBK up to 126 | 1 of 60 (-96.7 dBFS) |
| No split, all knobs still, FDBK up to 126 | 0 of 35 |
| No split, knobs turning, FDBK 127 allowed | 8 of 30 |
| Every block split, all knobs still, FDBK up to 126 | 14 of 35 |
| Every block split, knobs turning, SHAP and FDBK still | 47 of 70 |

One trig a 16th at 120 BPM, knobs still, 2 to 3 seconds a run, drums at five trig phases and TIMEs, a sweep and noise at one, against 0.1.0's engine:

| SHAP | What differs |
| ---: | --- |
| 32 (default), 46 | nothing, in all 12 TYPE and VAR pairs |
| 64 | mostly ORBIT D, SPARK B and SPARK D, other pairs seldom. At most 24 % of the 20 ms windows of a run, -13 dBFS peak on drums |
| 100, 127 | most pairs in some of the runs, ORBIT D and the SPARKs most often. Up to every window of a run, -4 dBFS peak on drums |

These are other grains, not new clicks: on a 110 Hz sine, in the 41 of 108 runs at SHAP 64, 100 and 127 that differed, the level moved by at most 0.6 dB, and 5,380 samples had a second difference above 2 % of full scale against 5,378 in 0.1.0. With 0.1.0's glide of 16 a call put back, which costs nothing, the same runs were all alike at SHAP 32, 64, 100 and 127; the clicks when SHAP is turned would come back with it.

The split runs with still knobs all match once 0.1.0's engine is given the new glide and nothing else (0 of 35 different). The single unsplit run differs because the heads now read a call's samples before the ring takes them.

Before the first third of a second fills the ring, the grains can play what the slot's buffer held before. 0.1.0 does the same.

**The build that stopped the DSP.** Its cause (below) is still unknown, so this engine leaves out what that build brought in: no `brkle`, no (Rn+Nn) address beside an operation, no use of r6, n6 or m6 beyond reading the knobs. `verify.py` holds it to that. It does use r2 and n2, as that build did. Phaser, TZ Flanger and Resonator use them too.

**Instruction forms.** 53 combinations of an operation and a parallel move are in neither the stock OS nor another released module. Taken apart, all but a few of the halves are: `tgt` and `tge` between address registers (stock uses `tne`), `sub x,a` and `sub x,b` (stock uses `sub y`), `x1,nN`, `y0,x:(rN)-`, and two moves that read X and use Y at once with b. The emulator cannot prove these on the chip.

Every knob swept on T1 while it plays, which is where the earlier build stopped, ran first on the unit and held. Still to do on a unit: a project saved with 0.1.0 and listening.

### Test procedure: grainbox 0.1.1-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `05b2ea8976c2e33a508402cfc21479721edd95a65d005ee91069357562ccd222`. `npm run test:procedure -- grainbox --package public/octatrack-modules/grainbox/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day is in the table below; its knob test ran with the package before this one.

### On a unit, 0.1.1, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5, with the package before this one (`396c99fd…`) | no stop, no skipped frame, no refusal. Only the two bytes that declare the cost changed since; the DSP code is byte for byte the same |
| Four on a core on FX2 with a FILTER on every FX1, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 8 played; with all tracks at once, DSP peak 57 % on T1-T4 and 65 % on T5-T8, no skipped frame |
| Cost of one more copy, cycles a sample (T1-T4 and T5-T8) | 259 and 249 as picked, 261 and 253 at the dearest settings of the model |
| 60 Part changes while playing between full sets (grainbox and tapehead) | no stop, no skipped frame, both Parts unchanged |
| On every FX2 with Sidechain Compressor keying T1 from T5 and T5 from T1 | 8 of 8 played, no skipped frame |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.0, two takes of each | closest pair of bars 17 dB below the signal; two takes of the old version: 12.9 dB (its grains are drawn at random); no gap, no skipped frame |
| A Part set up with 0.1.0 and still in memory when 0.1.1 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.0; a power cycle with it installed; an MKI | not tested |

## On the unit

### Test procedure: grainbox 0.1.0-experimental, 2026-12-04

Build: revision `66016cdcf30b`, package `grainbox.mwrm` SHA-256 `192662abdcc6a8a2c69e2f0c15270d9924174d7ff027b419eaaae80bd96af959`. `npm run test:procedure -- grainbox --package <run>/../grainbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 603 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft grainbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../grainbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A04, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../grainbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../grainbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 192662ab, Grainbox on T1 and T2 FX2 (both core 1) while the pattern played: ACT 64, MIX 127, FDBK 80, WIDE 127; FDBK 127 (freeze) then the transport stopped for 8 s; FDBK back to 60 and playing; TONE 0 with WIDE 127; BLUR 127 with FDBK 126; SHAP swept end to end five times in 1.2 s; ORBIT D with SHAP 127 and RPT 8. Health after each: 0 stalls, 0 errors, no crash, CPU 390-694. After STOP: stall none recorded; the late-entry guard counted 132 entries in its 80-190 us window, each waited (longest wait 109.9 us), latest entry 142.7 us late; no skipped frame. The sound not judged (the author's stage). STOP, Part reloaded, the trial rolled back | `device try`, `pick:T1:FX2:GRAINBOX`, `pick:T2:FX2:GRAINBOX`, `png:`, `health`, `stats`, `stall`, `late`, `reload` | freeze-stopped.png |
| 12 | Submitter's own stage | unit | passed (reported by the author): kept on the flashed base, played, Part saved and reloaded, power cycle; see below |  |  |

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
| FDBK 127 with the transport stopped, past 4 s | fix 1: the silence watch no longer ends or gates a frozen texture | trial, freeze then STOP for 8 s | passed: no stall, error or crash; whether it keeps sounding is the author's to hear (not recorded over USB) |
| FDBK 127 then 60 | the writer stops and starts again | trial, playing | passed: no stall, error or crash |
| SHAP swept end to end, fast | fix 2: the grain glides 16 samples a call | trial, five sweeps in 1.2 s | passed: no stall, error or crash; clicks are the author's to hear |
| ORBIT D, SHAP 127, RPT 8 | fix 3: quarter-speed heads, the 2368 cap | trial, 8 s playing; test_quarter_speed_heads_get_five_grains_of_ring in the model | passed: no stall, error or crash |
| TONE 0 with WIDE 127 | fix 4: the side through TONE's low-pass | trial, 5 s playing; test_tone_darkens_the_side_too in the model | passed: no stall, error or crash |
| BLUR 127 with FDBK 126 and WIDE 127 | the loudest feedback path; BLUR narrows the side | trial, 6 s playing | passed: no stall, error or crash |
| Two instances on one core (T1, T2), all of the above | the dearest per-sample path twice on core 1 | trial | passed: core 1 696/706 per mille after STOP; the late-entry guard waited 132 entries (longest 109.9 us), nothing skipped |
| Five instances at once (step 7) | the cost of the fixes | test:procedure step 7 | passed: core 1 peak 862, core 0 peak 769 per mille (limit 900) |
| Saved in a Part; Part reload and power cycle | persistence of the pick and its knobs | the author's stage on 192662ab | passed, as reported: kept, played, Part saved and reloaded, power-cycled ("Everything power cycled fine, sounds great") |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 192662abdcc6, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 6 to 11; the developer's stage on 192662ab: kept, played, Part reload and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

The author's trial of 192662ab before this run (4 December): "sounds good".

#### The author's stage on 192662ab (as reported)

4 December 2026, the author's MKII on their flashed base ddb56b72 (OS 1.40C): package 192662ab kept in place of 7ee24439 beside the card's 27 other modules (`npm run device -- try grainbox.mwrm --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set otherwise unchanged). The first attempt was refused, loader refusal 7 RUNTIME_IN_USE, while the bank on screen named the older Grainbox; on another bank it went in. The author played it, saved and reloaded the Part and power-cycled: "Everything power cycled fine, sounds great".

### Test procedure: grainbox 0.1.0-experimental, 2026-12-04

Build: revision `b6bdce07f397`, package `grainbox.mwrm` SHA-256 `7ee24439c27ae9d29e8f094f6c5d2ff0e202f76af74611de4be08823c1b1a3f0`. `npm run test:procedure -- grainbox --package <run>/../grainbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 599 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft grainbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../grainbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A03, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../grainbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../grainbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 7ee24439, Grainbox on T1 and T2 FX2 (both core 1) while the pattern played: ACT 127, MIX 127, FDBK 90; FDBK 127 (freeze) and back to 60; BLUR 127 with FDBK 126; TONE 0; SHAP 127 on CLOUD A and CLOUD D; health after each: 0 stalls, 0 errors, no crash, CPU 629-704; after STOP stall none recorded, latest entry 76.0 us late (0 in the guard's 80-190 us window). Main and setup pages match the README (main.png, setup.png); STOP, Part reloaded, the trial rolled back. MAIN and CUE not recorded over USB: the recorder is not built on this computer | `device try`, `pick:T1:FX2:GRAINBOX`, `pick:T2:FX2:GRAINBOX`, `png:`, `health`, `stats`, `stall`, `late`, `reload` | main.png, setup.png, freeze.png, blur-fdbk.png |
| 12 | Submitter's own stage | unit | passed (reported by the author): kept on the flashed base, played, Part saved and reloaded, power cycle; see below |  |  |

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
| FDBK 127 freezes, then 60 records again | new: the writer stops while the heads keep reading | trial, T1 playing, setup F to 127 for 6 s, then 60 for 4 s | passed: no stall, error or crash; the sound not judged (the author's stage) |
| BLUR 127 with FDBK 126 | the loudest feedback path, through the all-passes | trial, 6 s playing | passed: no stall, error or crash; CPU 704 |
| TONE 0 | the low-pass at its darkest coefficient | trial, 5 s playing | passed: no stall, error or crash |
| SHAP 127 on CLOUD A, then CLOUD D | the longest grain (130 ms) and the slow-head cap (89 ms) | trial, 5 s each, playing | passed: no stall, error or crash |
| Two instances on one core (T1, T2) | two rings and two sets of BLUR lines; the cost of both | trial, both picked and played | passed: core 1 602/612 per mille after STOP, no stall |
| Two on core 0 (T5, T6), meters while playing | the first run's all-at-once peak (955 per mille, step 7, run A below) | diagnostic trial, 8 readings defaults then 6 at ACT 0 | passed: core 0 peaks 620-761, averages 608-755; the rerun's all-at-once peak 771 |
| FX1 | the ring needs an FX2-sized buffer | `--slots fx2`: not offered on FX1; verify.py's FX1-sized slot passes dry | not run on the unit: FX2 only by declaration |
| Saved in a Part; Part, project reload and power cycle | persistence of the pick and its knobs | not run: needs a Keep (the author's stage) | not run |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 7ee24439c27a, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 6 to 11; the developer's stage on 7ee24439: kept, played, Part reload and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

Run A, the same build an hour earlier, stopped at step 7: the all-at-once stage (Grainbox on T1, T2, T3, T5 and T6 while the pattern played) read core 0 peaking at 955 per mille, over the stage's 900 (average 719). Two earlier attempts stopped before it: Part 1 differed from its saved copy (reloaded), then T1's saved FX2 named a kept module the twin shows as MISSING (set to DELAY and saved, with the author's OK). The diagnostic trial above (two instances on core 0, playing) never peaked over 761, and the rerun's all-at-once peak was 771: recorded as a one-off transient in that stage, not reproduced.

#### The author's stage (as reported)

4 December 2026, the author's MKII on their flashed base ddb56b72 (OS 1.40C): package 7ee24439 kept beside the card's 27 other modules (`npm run device -- try grainbox.mwrm --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set otherwise unchanged). The author picked it, played it, saved the Part, reloaded it and power-cycled: "everything survived". They first reported MIX 0 not giving a dry track; it was their scene B holding MIX at full, and with that off MIX works ("it's working fine"). The engine settles to within one LSB of dry about 18 ms after MIX reaches 0 (dsp_host, MIX 127 then 0 with FDBK, BLUR and TONE set).

1. 3 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), two RAM trials of 120 s with `npm run module:dev -- grainbox --cycles 363 --state 123 --buffer 15870 --slots fx2`, Grainbox picked on T1 FX2 and checked running, each rolled back with no crash, stall, freeze or skipped track logged. Reported: MIX 127 still sounded like a lot of the original (the dry was gone; the grains at speed 1 from 30-130 ms back shadowed the track), CLOUD D distorted (its 7-bit crush), and asked for ambient improvements. Changed, with the author's OK: CLOUD sprays over up to the whole ring and detunes one head a call by up to 15 cents; CLOUD D deep instead of crushed; squared grain fades; ACT 127 every slice; FDBK (slot 11, replacing DGRD); a stereo place per grain with WIDE. verify.py's burst gate now renders 5 s (room for FDBK and TAIL at their longest; still exact silence at the end). Three RAM trials of the ambient build (`--cycles 382 --state 130`), each rolled back clean. The author then asked to replace DIRT (not needed for ambient) with TONE, a low-pass on the grains, and for FDBK 127 to freeze the ring: done. verify.py adds a freeze case per TYPE. Two RAM trials of that build (`--cycles 372 --state 130`), rolled back clean. The author then asked for three more ambient changes: textures swell in at TAIL's rate (SPARK still plucks), grains to 130 ms (about 90 ms with a slower head, so the spray keeps an eighth of the ring), and BLUR (all-passes before the feedback point) in place of RAND, its lines taking the buffer's last 1,022 words. The first BLUR build (three stages, 414.8 worst, declared 415) was refused by the unit's loader at verify, refusal 6 RUNTIME_CYCLES; nothing was installed. BLUR went to two stages (467 and 359 samples), worst 400.8. Not yet trialled on the unit.


## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

`python3 -B perf.py` in dsp_host, then `npm run perf:audit -- check evidence/performance.json --stamp`, 3 December 2026: static loop 363 words; measured unsplit 355.8 to 369.1, worst 407.9 (the dearest ORBIT setting with a split of 1 frame); stress clean (eight instances, per-core peaks 1612.0 and 1510.4, 0 clobbers, 0 stray writes). 1.30x SPRING REV (314.19), justified in the record (evidence/performance.json, after the review fixes).

## The cost pass (6 December 2026)

At the developer's request (their sets ran out of DSP room with several of their effects at once), the engine was made cheaper: bit-exact: one-word addressing for the upper state, shared subroutines, a halving loop, parallel moves in the sample loop. DSP code 2142 to 1572 words; perf.py worst 407.9 to 354.1 executed instructions a sample. verify.py bit for bit against reference.py, test_reference.py and perf.py's stress run (clobbers 0, stray 0) pass; evidence/performance.json re-measured and stamped. Instruction forms new to this engine (parallel moves and the like) pass dsp_host's decode gate; not yet run on a unit: the test procedure comes next. The developer waived their listening stage for this build ("I'll accept each listen and keep with out listening").

### The cost pass's build on the unit: FAILED (6 December 2026)

Package d0f0c4e5 (source 7c55f82b, the cost pass): `npm run test:procedure` on the author's MKII (OS 1.40C, development twin 117eb07f of base ddb56b72) failed at step 7, the scripted unit pass: the DSP's frames stopped while the pass swept GRAINBOX's knobs on T1 (stall record 1: frames stopped at tick 351235; both cores' last packet a PEEK; the host ISR holding a word the ColdFire never took). The DSP stayed stopped until a power cycle. verify.py and perf.py pass bit for bit on the same source in dsp_host, so the cause is something dsp_host does not model (TRAPS.md: the harness's dispatcher is not the dispatcher). Not yet found: the build changed the address registers and modifiers it uses (r2/m2/n2 for the upper state, r6/n6/m6 as loop pointers), added parallel moves and a `do #5` loop with `brkle`. This build is not to be kept or released; the tested package 192662ab stays the one on the author's card.

### The conservative build (6 December 2026)

After the cost pass's build stopped the DSP, the engine was rebuilt keeping only what uses the original's registers in their roles (r1, r3, r4, r5, n0, n1, n4, n5, m1, m3, m4, m5; no r2/m2/n2 or r6/n6/m6) and instruction forms that ship in other modules: no `brk`, no (Rn+Nn) parallel moves, the frame read as the original read it. DSP code 2142 to 1815 words; perf.py worst 407.9 to 378.9 executed instructions a sample; the output bit for bit the same as before (verify.py, test_reference.py 36, perf.py's stress run clobbers 0, stray 0); evidence/performance.json re-measured and stamped. On the unit: test:procedure steps 1-11 passed on its package 808a2cdb (below); the author's Keep is still to come.

### The cost pass's build on the unit (package 808a2cdb)

### Test procedure: grainbox 0.1.0-experimental, 2026-12-06

Build: revision `aaae9e611696`, package `grainbox.mwrm` SHA-256 `808a2cdb76fede5d1113f3af82eefa28e24093d8d34614fbaddf8d05f3d1b796`. `npm run test:procedure -- grainbox --package /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-grainbox/grainbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 619 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft grainbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-grainbox/grainbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: back on A01 from A03, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-grainbox/grainbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-grainbox/grainbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 808a2cdb (6 December 2026, two 120 s trials on the development twin), Grainbox on T1, T2 and T5 FX2 at once (both cores) while the pattern played: TYPE CLOUD, ORBIT and SPARK; on SPARK TONE 0, VAR D, WIDE, BLUR and FDBK 127; then TIME 1/2, ACT, SHAP, MIX and TAIL 127 and RPT 8 (every knob at its end); back to CLOUD with FDBK and BLUR 0 and TONE 127; SHAP swept end to end four times. Health after each: 0 stalls, 0 errors, no crash, CPU 622-729; the only stall record is the earlier one from the faulty cost-pass build (tick 351235), none new. MAIN recorded over USB (UR44 inputs 1-2) for 12 s and 40 s while the controls moved: no gap under -60 dBFS in 50 ms windows, level -13 to -19 dB RMS. CUE (inputs 3-4) stayed at the noise floor, -79 dB: nothing in this Part is sent to CUE, so CUE was not judged. The main and setup pages match the README; every value fits (CLOUD, ORBIT, SPARK, 1/2, 127). The sound not judged here (the author's stage). STOP, Part reloaded (working = saved), both trials rolled back, inventory empty again | `device try --seconds 120`, `pick:T1:FX2:GRAINBOX`, `pick:T2:FX2:GRAINBOX`, `pick:T5:FX2:GRAINBOX`, `enc`, `png:`, `health`, `stall`, `reload`, `ur44rec.py` |  |
| 12 | Submitter's own stage | unit | passed, as reported by jrs1717 (6 December 2026): on the flashed base ddb56b72, `device try 808a2cdb --seconds 60 --accept` (no crash, stall, freeze or skipped track; kept set stayed 24, Grainbox replaced in place); then by hand: Grainbox picked on an FX2 with knobs set, played, the Part saved and reloaded, a power cycle: "everything survived". Listening waived by the author for the cost pass | `device try --accept` |  |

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
| FX2 on both cores, three at once | the ring needs FX2's buffer on each core | step 11 (T1, T2, T5) | passed: no stall, error or crash; CPU up to 729 |
| Every knob at its end, all three types | the most feedback, blur, width and grain length at once on the new code | step 11 | passed: no stall or crash; MAIN without gaps |
| SHAP swept end to end while playing | the knob sweep that stopped the faulty cost-pass build | step 11, four sweeps | passed: no stall, frames kept running |
| The test procedure on the new code | the dispatcher, which dsp_host does not model | steps 7-9 | passed |
| Persistence | knob bytes saved in a Part, the kept set | step 12 | passed, as reported by the author: Part saved, reloaded and a power cycle: "everything survived" |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 808a2cdb76fe, MKII, OS 1.40C (development twin 117eb07f of base ddb56b72), test:procedure steps 6-11; the developer's stage done (Keep on the flashed base, Part save and reload, power cycle: "everything survived"; listening waived).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

