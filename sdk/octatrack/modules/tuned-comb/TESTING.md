# Tuned Comb testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.1-experimental: the same comb for less DSP (26 December 2026)

Everything up to the unit table ran on a Mac, in the DSP emulator (`dsp_host`) or the cycle model (`sdk/cycle-scan`). Unit results further down are 0.1.0's.

What changed is `tuned_comb.asm`: a split frame's first call no longer solves the pitch (the main call does), the first solve and the clearing of the lines are spread over an instance's first six frames, and the sample loop and the solve are shorter. Controls, defaults, the effect id and saved values are 0.1.0's.

| Check | Result |
|---|---|
| `verify_tuned_comb.py`, the author's render gate, on a private `sdk/octabam` copy | 24 of 24 pass. Its impulses now come after the start, and the reference models the start; no limit changed |
| `python3 -B verify_against_0_1_0.py`: held knobs, 167 renders (notes, both polarities, LP open to closed, MIX 0 to 127), FX1, FX2 and the shared FX2 block, both cores, noise, full scale, silence | 0 samples differ from 0.1.0 once the start is over |
| The same with moving knobs, no trig split (jumps every frame, steps, LFOs, LP open, full scale) | 0 samples differ |
| Held knobs, a trig split at each of 1 to 15 | 0 samples differ in this gate's three settings. Over 400 random settings with LP below 127, 17 settle on a delay up to 12/4096 of a sample from 0.1.0's: the delay's walk stops within 8/4096 of its target, from wherever the split left it. The largest difference seen in a sample was -62 dBFS |
| Moving knobs, a trig split at each of 1 to 15, against 0.1.0 made to solve in the main call only | 0 samples differ |
| How late a knob move lands with a trig split | one move: 0 to 16 samples after 0.1.0, at most 0.36 ms. With LP below 127, a move the frame after another: up to 32 samples, 0.73 ms, because the frame between works out the first move and reads no knobs |
| The start, with sound from the first sample | bit-identical to 0.1.0 at C3 (the defaults, MIX 127) and at C5; higher notes miss their first repeats, for about 2 ms |
| State from two seeds, eight copies in one core, silence in | alike, alike, silence out |
| Words of the buffer touched | 0 to 3,071 on FX1 and FX2, the 3,072 it declares; what the slot held before is not heard |
| Dearest frame, executed instructions a sample | 214.9 (3,439 a frame) with nothing subtracted, over about 400,000 settings; 215 is declared. 0.1.0: 302.6, and 340.0 in its first frame. The one frame that also runs init: 223.3 (0.1.0: 493.6) |
| Cycle model, dearest frame | 286.6 cycles a sample with a trig split (0.1.0: 420.9), 278.1 without |
| Eight copies that start in one frame | 1,684 instructions a sample at most (0.1.0: 2,350, its line clear not counted). In the cycle model a start frame is 278.7 cycles a sample a copy at most; init adds about 280 cycles, counted by hand (0.1.0: 407.6 and about 3,250). Base 0.8.12 starts one module effect a core in a frame. With LP below 127 the pitch then settles by the twelfth frame (4.4 ms), in 0.1.0 by the seventh |
| Program words | 1,336 to 1,310 |
| `stress.py`, sixteen instances, 32 s | exit 0, no hang, 0 stray writes, 0 clobbers; per-core peaks 1,703.5 and 1,703.7 instructions a sample (0.1.0: 2,599.6 and 2,597.5) |
| `sdk/effects/tuned-comb/tests/ot_compare.py`, the Digitakt II port against this folder's reference | all pass, as before |

Zipper noise: six-second renders of a drum and saw loop and of a sine, with locks on every sixteenth, LFOs on LP, FINE and FB and a pitch slide, unsplit and with trig splits at 1, 8 and 15. Energy above 10 kHz and around multiples of the frame rate stays within 0.9 dB of 0.1.0's. The sharpest corner in the output (largest second difference) rises by 1.4 dB at most (locks, split at 8) and stays under that of the same render without a split. These are numbers; nobody has listened.

The model is not a measurement: on the owner's MKII 0.1.0 read 231.3 cycles a sample with held knobs, 3 % above the model. No unit has timed moving knobs.

Every instruction form in the new code has run in stock's code or a released module (disassembly compared, 936 instructions; 22 of the forms only with other registers of the same class).

Still to do on a unit: knob locks and LFOs with trigs, a project saved with 0.1.0, listening, and the cost reading with moving knobs.

### Test procedure: tuned-comb 0.1.1-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `7d1115b629ecc61838b57b689d2d7de309123ef9a5097a836b8f0ef37ca8707f`. `npm run test:procedure -- tuned-comb --package public/octatrack-modules/tuned-comb/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.1, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Eight on a core, FX1 and FX2 of four tracks, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 16 played; with all tracks at once, DSP peak 46 % on T1-T4 and 55 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (tuned-comb and cassettebox) | no stop, no skipped frame, both Parts unchanged |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.0, two takes of each | closest pair of bars 119.7 dB below the signal; two takes of the old version: 118.5 dB; no gap, no skipped frame |
| A Part set up with 0.1.0 and still in memory when 0.1.1 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.0; a power cycle with it installed; an MKI | not tested |

## Gates (software)

- `verify_tuned_comb_knobs.py` (the author's FUNC-stop gate, Unicorn, no firmware) passed 23 of 23 on octabam `0b8bca2d`'s `func_stops.s`, 2 December 2026. This port leaves the FUNC stops out (README, Compatibility), so neither ships here.
- `verify_tuned_comb.py` (the author's render gate in dsp_host, adapted as README.md lists), 2 December 2026: **24 passed, 0 failed.** Run in the `modwerk-source-tools` image with dsp_host built in it, on a private copy of this tree's `sdk/octabam` with every module of `sdk/octatrack/modules` and this draft as `modules/tuned-comb`, the stock OS 1.40C MAIN OS (`164f3122…`), `--shm-size=2g`. Ringbank, Void and Air Chorus were left out of that copy: issue #2533 (a scratch build overwrites a selected module's dispatch, or the next payload record, for ids past 0x1f or shared). Among the checks: MIX 0 a bit-exact passthrough; `-guard` clean on FX1, a second FX1 base and FX2; the render against the float reference on payloads A and B (max error 8.63e-04); an impulse rings at the named note within 0.40 cents over 16 settings, A#0 to A8, both FB polarities (stock's loop would be flat by up to 109 cents there); the solve following the reference block by block under jumps and under every-block modulation; FB's T60 law within 5.1 % to C7; at most 12 LSB left after a note dies; a −60 dBFS DC at the input kept out of the loop (wet under −52.5 dBFS); FX2 live and bit-identical to FX1; eight instances on one core each bit-identical to one alone.

## On the unit

The author's own runs, on his MKII in octabam builds 98 and 99 (27 November 2026, FX1 of all eight tracks), are recorded in `manifest.py`'s `proof_note` as he reported them. The runs below are Modwerk's, on the owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin 17abd3e0 of base 0.8.5 (nothing flashed), 8 December 2026.

### Test procedure: tuned-comb 0.1.0-experimental, 2026-12-09, the package that ships (522c2947)

Build: the listed module at this pull request's head, `public/octatrack-modules/tuned-comb/0.1.0-experimental.mwrm`, SHA-256 `522c2947597e504f1378281b05e36470c0f0b8ddeefdee861657c50f93b0b61d`, named "Tuned Comb" from its catalogue document as CI builds it. `npm run test:procedure -- tuned-comb --package public/octatrack-modules/tuned-comb/0.1.0-experimental.mwrm --no-emulator --price-base 'development twin 2b383411 of base 0.8.6, MKII'` on the owner's MKII, OS 1.40C, RAM-booted on development twin 2b383411 of base 0.8.6.

Revision `d669ff0b5ef8`, 9 December 2026, steps 6 to 10 in one turn of the unit queue, 587 s.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor -- tuned-comb`) |
| 2 | Beside every other module | passed (`modules:compat -- tuned-comb`) |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (no ot_emu session) |
| 6 | Read the unit | passed: Part 1 on C02, working = saved |
| 7 | Scripted unit pass | passed: self-test with the module intact (longest frame 414 µs, peaks CPU 39.1 %, T1-4 33.8 %, T5-8 52.6 %); Tuned Comb on FX2 of T1 alone and of T5 alone admitted in 118 and 119 ms (peaks 28.5 and 47.7 % of a frame); on FX2 of T1-T3 and T5-T7 at once while playing, CPU 38.4 %, core peaks 48.8 and 57.2 %, T4 and T8 refused by the base; 12 of 12 Part switches ran their effects within 3 s; inventory the same at the end |
| 8 | Soak | passed: 2,400 operations in 122 s, worst CPU 49.9 %, no crash, stall, freeze or skipped track. No pattern changed in it (patternChanges 0: the unit took none of the soak's program changes) |
| 9 | Cost on the unit | passed: frame interrupt 38.6 % before, at rest and on T1 FX2 (CPU meter 54.4 % in all three; DSP T1-4 +2.8 in use); the price 0 % of a frame; curve on T1, T3, T6, T7 first 0, each 0; admitted alone on the empty and the medium pattern (C05, 81.6 % with stock alone), nothing dropped, no stalls |
| 10 | Put back | passed: back on C02, Part 1 reloaded, working = saved |
| 11 | Agent by hand | not again on this package: the 8 December checks by hand (package 77ecdfce) stand, below |
| 12 | Submitter's own stage | to do: the owner's listening, Keep and power cycle |

#### Edge cases

522c2947 and 5aaeff8c differ in 7 bytes, the case of the name in the header (`cmp -l`: offsets 52-60), so the edge cases run on 5aaeff8c below hold for this package; T4 and T8 were refused again here, as there.

### Test procedure: tuned-comb 0.1.0-experimental, 2026-12-09, package 5aaeff8c (not shipped)

5aaeff8c was built while `modules:generate` had stopped, so the builder named it from its DSP key ("TUNED COMB"); with the catalogue document in place the same source builds 522c2947 ("Tuned Comb"), which ships. The two differ only in those seven bytes.

Build: the listed module at this pull request's head, the package that ships, `public/octatrack-modules/tuned-comb/0.1.0-experimental.mwrm`, SHA-256 `5aaeff8c9b00e0de5aaf887bd6c5fca6b6f95f7cbfcf919191811789cccaa8cf` (built in Docker and by `npm run octatrack:module-packages`; it differs from 522c2947 below only in the case of its name, TUNED COMB). `npm run test:procedure -- tuned-comb --package public/octatrack-modules/tuned-comb/0.1.0-experimental.mwrm --no-emulator --price-base 'development twin 2b383411 of base 0.8.6, MKII'` on the owner's MKII, OS 1.40C, RAM-booted on development twin 2b383411 of base 0.8.6.

Revision `6cb76c4ed314`, 9 December 2026, steps 6 to 10 in one turn of the unit queue.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor -- tuned-comb`) |
| 2 | Beside every other module | passed (`modules:compat -- tuned-comb`) |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (no ot_emu session) |
| 6 | Read the unit | passed: Part 1 on C02, working = saved |
| 7 | Scripted unit pass | passed: self-test with the module intact (longest frame 427 µs, peaks CPU 43.7 %, T1-4 33.9 %, T5-8 46.8 %); TUNED COMB on FX2 of T1 alone and of T5 alone admitted in 118 ms (peaks 28.6 and 47.7 % of a frame); on FX2 of T1-T3 and T5-T7 at once while playing, CPU 38.4 %, core peaks 48.7 and 57.3 %, T4 and T8 refused (below); 12 of 12 Part switches ran their effects within 3 s; inventory unchanged |
| 8 | Soak | passed: 2,400 operations in 122 s, worst CPU 50.0 %, no crash, stall, freeze or skipped track. No pattern changed in it (patternChanges 0: the unit took none of the soak's program changes) |
| 9 | Cost on the unit | passed: frame interrupt 38.6 % before, at rest and on T1 FX2 (CPU meter 54.3, 54.4, 54.5 %; DSP T1-4 +6.8 in use); the price 0 % of a frame; curve on T1, T3, T6, T7 first 0, each 0; admitted alone on the empty and the medium pattern (C05, 81.5 % with stock alone), nothing dropped. evidence/cpu-price.json and frame-cost.json are this run's. The record's `rest` of 3.5 is the longest frame's change (79.4 to 82.9 %), within that reading's own spread of 3.5 |
| 10 | Put back | passed: back on C02, Part 1 reloaded |
| 11 | Agent by hand | not again on this package: done on 8 December on 77ecdfce (below), the same DSP code |
| 12 | Submitter's own stage | to do: the owner's listening, Keep and power cycle |

**T4 and T8 on FX2.** With the 3,072-word buffer declared, the all-at-once pass placed TUNED COMB on FX2 of three tracks a core and the base refused the fourth (T4, T8). Package 77ecdfce, the same code with no buffer declared, placed seven of eight on 8 December. So it is the base's rule for an FX2 effect that reads its slot buffer, as Midiverb meets it, not the DSP load. FX1 on T4 and T8 was not tried.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FX2 on every track at once | the declared buffer is new in this package | step 7's all-at-once pass | three a core placed, T4 and T8 refused cleanly; no incident |
| FX1 and FX2, both DSP cores | Modwerk's port makes FX2 live | 8 December by hand, T1 FX1, T1 FX2 and T5 FX1 at once (package 77ecdfce) | ran; no incident |
| A boot away from the twin during a trial | the unit queue shares the unit | not planned: after step 10 the unit was RAM-booted into another session's base draft twin and did not come back on USB; the trial had rolled back by then | needs a power cycle; not this package's doing as far as seen |
| DSP FULL; a Part saved with it, project reload, power cycle; removed while a saved Part names it | persistence and admission | not tested (the Keep and the power cycle are the owner's) | |


### Test procedure: tuned-comb 0.1.0-experimental, 2026-12-08

Build: revision `c8361cf785f6` with this draft's uncommitted changes, package SHA-256 `77ecdfce81b5e1a98ce30a504abb7f2a723b23f38b748974e40ef71b1a9930fc` (`npm run module:dev -- tuned-comb --build-only --cycles 334 --cycles-kind executed`: the default 600-cycle budget is refused by the base, RUNTIME_CYCLES). `npm run test:procedure -- tuned-comb --package FILE --no-emulator --price-base 'development twin 17abd3e0 of base 0.8.5, MKII'`, 565 s.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor -- --draft`) |
| 2 | Beside every other module | not run for a draft: module:doctor's compatibility line, step 1 |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run (no ot_emu session) |
| 6 | Read the unit | passed: Part 1 on C02, working = saved |
| 7 | Scripted unit pass | passed: self-test with the module intact, peaks CPU 44 %, T1-4 43.6 %, T5-8 54.7 %, longest frame 412 µs |
| 8 | Soak | passed: 2,400 operations in 122 s, worst CPU 52.4 %; no crash, stall, freeze or skipped track. No pattern changed in it (patternChanges 0; corrected 9 December: this line said pattern and Part changes) |
| 9 | Cost on the unit | passed; written by a second `device:price --write` run on the same package named `tuned-comb.mwrm` (the procedure's run read the same, but takes the module id from the file name): at rest frame +0, CPU -0.1; in use on T1 FX2 frame +0.1, CPU +0.1, DSP T1-4 +8.7; curve on T1, T3, T6, T7 first 0, each 0; admitted on the empty pattern (longest frame 39.4 %) and the medium one (C05, 76.8 %), 0 dropped, 0 stalls |
| 10 | Put back | passed: back on C02, Part 1 reloaded |
| 11 | Agent by hand | done, below |
| 12 | Submitter's own stage | to do: the owner's listening, Keep and power cycle |

**Still open: the buffer.** Package 77ecdfce declared no slot buffer (buffer 0, `module:dev`'s default for a draft), but the effect writes all 3,072 words of it, and the base plans slot buffers from that figure (dsp.c `BUFFER_READS`, the NO ROOM check). The release must declare it: `npm run module:dev -- tuned-comb --build-only --cycles 334 --cycles-kind executed --state 132 --buffer 3072` (package 522c2947, 8 December 2026). Its unit steps 6 to 8 passed on 8 December; the release ran the whole procedure again on 9 December on the package that ships (above).

By hand (step 11), in RAM trials of the same package:

- The page draws as stock's comb does, PTCH, FINE, LP / FB, MIX, titled TUNED COMB; the FX1 chooser lists it last (media/).
- Picked by keys on T1 FX1, T1 FX2 and T5 FX1 at once (both slots, both DSP cores) while the pattern played; on T1 FX1 MIX up, LP closed, FB to both ends, PTCH and FINE to both ends. No incident in the unit's log for that boot. CPU 41.2 % before, 43.4 % with the three.
- The pick by name (`--pick T1:FX1:TUNED COMB`) did not find it: the chooser names a USB effect from a descriptor outside the development MEM window. `pickid:T1:FX1:30` by its id works.
- When a trial ends, the slots that ran it read NONE; picking the stock effect again or reloading the Part brings them back.
- Not done: MAIN and CUE recorded over USB and checked for dropouts; listening.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FX1 and FX2, both DSP cores | Modwerk's port makes FX2 live, which octabam's FX1-only build never ran | T1 FX1, T1 FX2 and T5 FX1 at once, playing, knobs moving | ran; no incident |
| Eight instances a core | it is 3.1x the stock comb | dsp_host stress, sixteen instances (evidence/performance.json) | clean, peak 2,599.6 of 3,120 a sample; not run on the unit |
| The link lost mid-trial | the session's serve loop exited during a trial | observed, not planned: the base rolled the unaccepted trial back by itself, same boot | rolled back, no incident |
| DSP FULL | a dear effect fills a core | not tested | |
| Saved in a Part, project reload, power cycle; removed while a saved Part names it | persistence | not tested: needs a Keep, the owner's | |

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

`npm run fx:audit` (plan with a 3 s tail, then the signals rendered through TUNED COMB in dsp_host on the gate's scratch image, track 1 FX1, payload A, 2 December 2026, then check). Three knob sets:

**FB 72 (a ring of about 0.1 s), LP open, C3, MIX 127:** no check failed.

| Signal | out dBFS | harmonics | aliasing | residual | DC dBFS | rails | verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| 1.1 kHz −12 / −1 dBFS | −15.9 / −4.9 | −123.9 / −135.6 | −136.2 / <−140 | −119.9 / −131.0 | −129.5 | 0 | ok |
| 2.7 kHz −12 / −1 | −15.3 / −4.3 | −124.7 / −135.4 | −129.7 / <−140 | −120.5 / −131.5 | −129.5 | 0 | ok |
| 5.3 kHz −12 / −1 | −16.2 / −5.2 | −134.8 / <−140 | −129.8 / <−140 | −119.6 / −130.7 | −129.5 | 0 | ok |
| 9.1 kHz −12 / −1 | −15.9 / −4.9 | <−140 | −125.5 / −136.5 | −119.8 / −130.8 | −129.5 | 0 | ok |
| idle | after the input stops: digital silence | | | | | | ok |
| DC −60 dBFS alone / under a tone | after 1.5 s: −138.5 / −82.3 dBFS | | | | | | ok |

**The manifest's dearest knobs (PTCH 95, FINE 127, LP 0, FB 0, MIX 64):** no check failed; every tone within 0.1 dB of its input level, harmonics and aliasing under −140 dBc, idle digital silence, the −60 dBFS DC −66 dBFS after 1.5 s (the dry half at MIX 64; the wet takes no DC).

**The defaults with MIX 127 (FB 96, a ring of about 1.3 s):** the audit flags aliasing at 2.7 kHz (−40.2 dBc) and 5.3 kHz (−52.8 dBc), residual about −34 dBc, and an idle tail at −110.9 dBFS still decaying. With the knobs held the comb is linear, so it makes no new frequencies: these are its own resonances at C3's harmonics, rung by each tone's onset and still sounding when the audit's window opens at 0.37 s. The FB 72 run above, the same in every way but a ring short enough to die before the window, is clean. No sample reached the rails in any run.

Not listened to on a unit yet.

## Performance

0.1.1's figures are in `evidence/performance.json` and in its section above; the ones here are 0.1.0's.

In dsp_host (emulated DSP, executed instructions, not chip cycles), 2 December 2026, in the same container and private copy as the render gate; numbers and method in `evidence/performance.json`:

- Static: `tools/build/cycle_count.py --verify`, 190 cycles a sample for the sample loop; eight a core 1,520 of 3,120 usable.
- `python3 -B modules/tuned-comb/perf.py bench` (Modwerk's tool, Vibrato's adapted): worst of 34 cases 333.44 a sample (the dearest knobs, trig split at frame 1); the moving-knob pattern 290.12 unsplit, 333.19 split; fixed knobs 237.62. Stock on the original image, same cases: COMB FILTER 107.94, SPRING REV 314.19, DJ EQ 330.94. So 1.06x SPRING REV, the cost target for new FX, and 3.1x the stock comb it improves on.
- `python3 -B stress.py` (8 December 2026, the shared firmware-free harness `sdk/octatrack/tools/dsp_gate.py`, a synthetic image with the table at P:0x3000 and a 1,024-word sine at X:0x6c00): sixteen instances, FX1 and FX2 of all eight tracks on stock's buffer layout, all twelve parameter words of every instance redrawn each sixteenth with three LFOs a slot, six trig splits, `-guard -dirty 0x5a`, 32 s: no hang, 0 stray writes, 0 clobbers, 16 guarded instances; per-core peak 2,599.6 and 2,597.5 a sample. `perf:audit` wants twelve locked slots and TUNED COMB has five knobs, so the stress changes the seven words it does not read as well, as Flanger's does. The earlier `perf.py stress` (2 December, the private native image) changed only the ten named slots of a track: clean, peak 2,292.
- `npm run perf:audit -- check evidence/performance.json --stamp`: no check failed; stamped.

On the unit: the CPU price, cost at rest and the frame curve, above (test procedure step 9; evidence/cpu-price.json and frame-cost.json).
