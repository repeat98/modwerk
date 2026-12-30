# Cassettebox testing

## 0.1.1: the same tape for fewer DSP cycles (26 December 2026)

Everything up to the unit table ran on a Mac, in the DSP emulator and the chip's cycle model. The sections after it are the record of 0.1.0.

| One copy, the dearest setting | 0.1.0 | 0.1.1 |
|---|---:|---:|
| Executed instructions a sample, a trig split in the block (`perf.py`, 4,096 blocks) | 264.1 | 212.2 |
| The same over 60,000 blocks with GAPS, DUST and GLCH up, so that more events meet in one call | not run | 214.2 |
| The dearest block the event generator can reach: every state of its cycle counted, then that block run | not run | 214.9 |
| The same if every branch took its longer side in both calls (counted from the source), which no state of the generator does | 277.1 | 220.6 |
| No split | 220.2 | 171.4 |
| Cycles a sample in the chip model, a trig split in the block, the dearest of random blocks | 469.3 | 306.1 |
| Cycles a sample in the chip model, the generator's dearest block | not run | 313.2 |
| No split | 380.2 | 224.1 |
| Program words on each core | 1,235 | 1,116 |

The model is `sdk/cycle-scan/interlock_scan.py`. The state is 120 words an instance (112 before), and the tape uses words 1,024 to 2,047 of the slot's buffer (0 to 1,023 before).

For the package: `npm run module:dev -- cassettebox --build-only --cycles 215 --cycles-kind executed --state 120 --slots both --buffer 2048`. Booked at 7/4 that is 377 cycles, and eight copies on a core 3,010 of the 3,120 T5-T8 have for effects. The longest path would book 387.

What changed in `engine.asm`:

- A call runs left's frames, then right's, through one loop. Loads, stores and copies ride on the arithmetic, and most waits between a write and its use are gone. A channel still makes four accesses to the buffer a sample.
- The constants of the loop sit in the state block, and the head's place carries its own offset, so the read needs no extra address step.
- The per-call work has fewer moves: a phase's step and its sum are one product, the deck's table needs no pointer step, and the triangle is in line where it was called.
- The tape moved 1,024 words up: the stock OS keeps words of its own at the start of one FX2 buffer. Nothing below the tape is written or read.

Two differences from 0.1.0, both in `reference.py`:

- The first hiss word of the left channel is halved against the generator's word before it instead of against 0. Only the first moments after the effect loads differ. The most found in 768 loads (every DECK on every slot of both cores): -32.3 dBFS, inside the hiss of HISS 127 on POCKT, and 782 samples (18 ms) until every sample is the same again. A later run of 372 other starts found the last differing sample at 934 (21 ms).
- The head's limit is 495 samples behind the writer, not 509. The head never gets there: over every state of the generator the wander stays within 0.13 of its range, so with drift, flutter, the pinch roller, WIDE, a crease and a full hiccup all at their worst at once the head is at most 466 samples behind (`test_ring_and_delays` leaves the roller and the crease out).

What ran on this engine:

- `python3 -B verify.py`: every gate passes, bit for bit the model. New gates: a trig split at each position 1-15 at each DECK with every knob moving; eight instances on core 0, then on core 1, each on a buffer of its own, under the write guard; words +$400 to +$7ff of the buffer written and nothing around them written or read; address registers, offsets and modifiers left odd by another effect before `init` and before `proc`. The seventh of eight on one core is left out of the comparison: dsp_host writes a word of its own into it, and 0.1.0's engine differs from its model there too. The product gate now takes every operand order the assembler encodes signed, not `x0,y1` alone; it still compares each product with the disassembly.
- Against 0.1.0's own `engine.asm`: 1,000 random runs (one to eight instances on both cores, knobs moving every 1 to 40 blocks or at 0, 64 and 127, splits 0-15, silence to full scale, several kinds of junk in the state), 2,935 instances. In 161 of them the left channel starts apart, there by at most -59.9 dBFS and up to frame 605 (the most found since is above); the right channel and every later sample are the same. Four renders of 12 s, one a DECK, with the tape wearing from clean: every sample the same. A second comparison, written apart from the first, gave 0.1.0 the new first hiss word and ran 2,677 instances on the stock FX1 and FX2 bases of both cores: one to five splits a block, the effect started again while playing, another effect run in its block, odd registers before every call, worn tapes and random generator states. Every sample was the same, and only words 1,024 to 2,047 of a buffer changed.
- `python3 -B test_reference.py`: 33 of 33.
- `python3 -B perf.py`: the figures above; stress with eight instances on one core, then on the other: exit 0, no stray write, no clobber, peak 1,613.4 instructions a sample on either core.

Instruction forms: every instruction, with its parallel move and registers, is in the OS's own DSP code or in a released package's. None is new. Four are only in Resonator 0.1.3 or Johnson Johnson 0.1.2: `mpy x0,y1,a` and `mac x0,y1,a` with `x:(r3)+,y1`, `mac y1,x1,a b,x:(r1)`, `tfr y0,b b,x:(r1)+n1`.

Open: 0.1.0 read above this model on a unit, for a reason nobody has shown. Eight copies of 0.1.1 on a core ran on the unit (below); its cycles a copy were not read there. Not done: listening.

### Test procedure: cassettebox 0.1.1-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `f793b1edeb16e8327ee7d85cac35f1828055d52a1a79f29dd335691addb1b02e`. `npm run test:procedure -- cassettebox --package public/octatrack-modules/cassettebox/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.1, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Eight on a core, FX1 and FX2 of four tracks, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 16 played; with all tracks at once, DSP peak 52 % on T1-T4 and 60 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (tuned-comb and cassettebox) | no stop, no skipped frame, both Parts unchanged |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.0, two takes of each | closest pair of bars 9.7 dB below the signal; two takes of the old version: 9.6 dB (its wow, flutter and hiss are drawn at random; HISS 0: 34.3 against 38.7 dB); no gap, no skipped frame |
| A Part set up with 0.1.0 and still in memory when 0.1.1 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.0; a power cycle with it installed; an MKI | not tested |

## 0.1.0-experimental

The current package is ab55aa03 (the 6 December 2026 hiss and synthwave rework: 1235 words, worst 264.1 executed instructions a sample): test:procedure steps 1-10 passed on the author's MKII (7 December), step 11 by hand (the hiss check, then the review's checks: HISS 127 on core 0 and an FX1 slot, DECK switched while playing), and the author's stage: kept, played, Part saved and power-cycled ("Sounds great, everything survived"). The cost pass's package 716461fc and the earlier 534be9f6 each passed steps 1-11 and the author's stage (below).

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (not hardware evidence)

`python3 -B verify.py`, 4 December 2026: every gate passes. The engine matches `reference.py` bit for bit at every DECK (its defaults, its dearest, every knob at 127), each knob alone at 127, every knob swept, AGE wearing the tape for 12 s, a trig split every block, an LFO's fraction bits, garbage state, two seeds and two real FX1 bases ($1c00, $3400: 1024- but not 2048-aligned). MIX 0 is the track exactly, 256 samples late. With HISS, DUST and AGE at 0, silence in gives exact silence out and a burst's tail ends in exact silence at every DECK. `python3 -B test_reference.py`: 31/31 (5 December, with AGE 1-10 holding).

## On the unit

### Test procedure: cassettebox 0.1.0-experimental, 2026-12-04

Build: revision `37a9987f300a`, package `cassettebox.mwrm` SHA-256 `534be9f61d75498f0a5f30960c9aedc217e0ae6f1eb454de2733f0150f5399d6`. `npm run test:procedure -- cassettebox --package <run>/../cassettebox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 642 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft cassettebox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../cassettebox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../cassettebox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../cassettebox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 534be9f6, Cassettebox on T1 FX1, T2 FX2 and T5 FX1 at once (both slots, both cores) while the pattern played: the defaults; every knob at 127 with DECK VHS; AGE to 7 (held); DECK HIFI and POCKT; MIX 0. Health after each: 0 stalls, 0 errors, no crash, CPU 614-658. After STOP: stall none recorded, latest entry 34.1 us late (0 in the guard's 80-190 us window). Main and setup pages match the README; each DECK name fits the header (HIFI, HOME, POCKT, VHS); the first run of this step, on 32b766b8, found STUDIO and POCKET cut to five letters (renamed, build 534be9f6). The sound not judged (the author's stage). STOP, Part reloaded, the trial rolled back. MAIN and CUE not recorded over USB: the recorder is not built on this computer | `device try`, `pick:T1:FX1:CASSETTEBOX`, `pick:T2:FX2:CASSETTEBOX`, `pick:T5:FX1:CASSETTEBOX`, `png:`, `health`, `stats`, `stall`, `late`, `reload` | main.png, setup.png, setup-full.png, age-hold.png, deck-hifi.png, deck-pockt.png |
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
| FX1 and FX2, both cores | the ring sits in the slot's buffer: an FX1 slot's 1024-aligned 3,072 words, an FX2's 16K | step 7 (T1 and T5 FX2, each alone); step 11 (T1 FX1, T2 FX2, T5 FX1 at once); verify.py at FX1 bases $1c00 and $3400 | passed: T1 admitted in 115 ms (core 1 peak 484 per mille); three at once played clean; bit for bit at both FX1 bases in dsp_host |
| Eight instances at once | each its own ring and 112 state words | step 7: picked on T1-T8 FX2, playing | passed: six placed, CPU 663, core 1 peak 741, core 0 peak 853 per mille; two refused by the base for budget, no crash, stall or dropped frame |
| The frame-cost curve, playing | the per-call work (wear, events, the roller, uneven heads) runs on the ColdFire's frame | step 9: `device:price --curve T1,T3,T6,T7` | passed: at rest frame -0.1, cpu -0.2; adds +1.5, +0, +2.6, +1.7 (first 2.6, each 2.6); medium admitted, longest frame 89.2 %, 0 dropped |
| Every knob at 127 on VHS | the largest head swing, the most events, the deepest wear | step 11, 8 s playing; test_the_head_stays_in_its_line in the model | passed: no stall, error or crash |
| AGE 1-10 hold | new: wear frozen while the knobs keep their share | step 11 (AGE 7, 6 s); verify.py: AGE 1, 10, 11, 127 and 0 bit for bit; test_age_1_to_10_hold_the_wear | passed |
| DECK changed while playing | each deck's tables at once; the head step clamp | step 11: VHS, HIFI, POCKT; test_a_sudden_knob_never_lurches_the_head in the model | passed: no stall, error or crash; whether it zips is the author's to hear |
| MIX 0 | the dry must line up with the tape | step 11; verify.py: MIX 0 is the track exactly, 256 samples late | passed |
| Silence and the tail | one-poles and the click can stick a few LSB off zero | verify.py: exact silence in and after a burst, HISS, DUST and AGE at 0, every DECK | passed in dsp_host; not measured on the unit |
| A trig split every block | the per-call work twice a block | verify.py: a split of 5 frames, bit for bit; perf.py: worst 264.1 at a split of 1 (339.2 before the 6 December cost pass) | passed in dsp_host |
| Persistence (Part reload, power cycle) | knob bytes saved in the Part | step 12, the author on the flashed base | passed (reported by the author): "everything survived"; a project reload not reported |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 534be9f61d75, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 6 to 11; the developer's stage on 534be9f6: kept, played, Part reload and power cycle survived.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

The author's trials of this build's sound (4 December, after the review fixes and the additions): "Sounds super cool" (AGE 1-10 hold, 32b766b8, the same DSP code as 534be9f6).

#### The author's stage on 534be9f6 (as reported)

4 December 2026, the author's MKII on their flashed base ddb56b72 (OS 1.40C): package 534be9f6 kept beside the card's 20 other modules (`npm run device -- try cassettebox.mwrm --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set otherwise unchanged, 20 to 21). The author chose Cassettebox on a track's FX1 (the README's screens were read over USB as they did), played it, saved the Part, reloaded it and power-cycled: "everything survived!"

#### Earlier trials

1. 4 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), two RAM trials of 120 s with `npm run module:dev -- cassettebox --cycles 271 --cycles-kind executed --state 88 --buffer 1024 --slots both` on T1 FX1, each rolled back with no crash, stall, freeze or skipped track logged. Reported, with GAPS, DUST and GLCH varied: "Lots of clicking and background noise"; DUST "seemed extreme vs a more subtle dust on a cassette or tape". Changed, with the author's OK: hiss 8 dB lower, softened (each noise word averaged with the last) and HISS's default 16; crackle much rarer at low settings (the knob squared, at most about 20 pops a second at 127), quieter, and through playback's low-pass; dropouts and glitches rarer at low settings (squared) with the dropout gain gliding over about 10 ms; the speed hiccup a glide; the drift's wander slower; the random source's taps made maximal (it had cycled every 4,599 steps). The author also asked for aged VHS sound: DECK gained VHS (narrow, a low cut in place of the head bump, a slow deep warble, more hiss). A trial of that build (`--cycles 286 --state 96`), rolled back clean: "Sounds really good!" The author then asked whether the sound degrades as AGE is turned up, and agreed to wear adding its own share of the artifacts: full wear adds the equivalent of HISS 16, GAPS 20 (24 since), DUST 20 and GLCH 10, so a worn tape degrades even with those knobs at 0. A 120 s trial of that build, rolled back clean: "This is dope". The author then asked for degradation over time that depends on the knob positions, and chose "destination, then beyond": with AGE above 0 the tape starts clean, DRFT, FLUT, HISS, GAPS, DUST, GLCH and TONE grow toward their knobs, reach them at half wear and go on to about twice them worn out (AGE 0 applies the knobs at once). Asked for anything else that would help the '80s sound, two were added: loud highs dull out (the top closes with the level, more with DRIV) and the hiss breathes with the level (0.35 in silence, whole at full level). Then a fresh-session code review (10 findings), fixed overnight without the author: the right channel's hiss was about 20 dB under the left's (its noise word came from the high half of the generator's product; now two full generator steps, one a channel); a sudden DRFT, FLUT, WIDE or DECK change could lurch the head within one call (its step is now at most 6 % speed); every instance shared its random seeds (now mixed with the instance's buffer base); the level follower heard only the left input (now the louder of the two); trig splits sped the drift and flutter (their phases now advance by the call's length); verify.py's FX1 gate now runs at real FX1 bases. Documented rather than changed, for the author: AGE leaving 0 starts the tape clean at once, and at low AGE half wear is very slow (AGE 1: about 1.7 hours); the 10 ms dropout glide keeps short dips shallower than their targets (a lost contact reaches about 0.3 to 0.5, not 0.1; a hiccup peaks near a quarter of its 48 samples). Not yet trialled on the unit.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

`python3 -B perf.py` in dsp_host, then `npm run perf:audit -- check evidence/performance.json --stamp`, 6 December 2026, after the cost pass: static loop 192 words; measured unsplit 219.6 to 220.2, worst 264.1 (the dearest HIFI setting with a split of 1 frame); stress clean (eight instances, per-core peaks 1056.0 and 968.8, 0 clobbers, 0 stray writes). 0.84x SPRING REV (314.19), 0.80x DJ EQ (330.94); 4 instances a core.

Before the cost pass, 4 December 2026: static loop 260 words; measured unsplit 288.2 to 288.9, worst 339.2; stress per-core peaks 1359.0 and 1256.9. 1.08x SPRING REV, 1.02x DJ EQ.

## The cost pass (6 December 2026)

At the developer's request, the engine was made cheaper, conservatively: it keeps the original engine's address and modifier registers and their roles (r0 the audio, r5 with m5 = $3ff and n5 the tape, r1 = r7 with n1 for DECK's tables, r6 read only for the knobs), and every instruction form it uses appears in a shipped module or in the original engine. Bit-exact changes: fewer moves and moves folded into the arithmetic as parallel moves of kinds the shipped effects use; limits dropped where the value cannot clip; each channel's hiss and crackle worked out once a sample and added in the tape's cubic; the drive, the dropout gains and MIX step where they are first used; the dry read where it is mixed; the peak once for both channels; a branch-free triangle and one clamp routine for both heads; one-word short immediates; fewer per-call moves. Two changes too small to hear, made in reference.py and the engine together: right's last noise word starts as the generator's seed (only the first right-channel hiss sample after the effect is picked differs), and the level follower's peak is kept whole and limited at +1 instead of halved (a difference of one LSB). DSP code 1,408 to 1,229 words; perf.py worst 339.2 to 264.1 executed instructions a sample (unsplit 288.9 to 220.2). verify.py bit for bit against reference.py, test_reference.py (32 tests) and perf.py's stress run (clobbers 0, stray 0) pass; evidence/performance.json re-measured and stamped. Not yet run on a unit: the test procedure comes next. The developer waived their listening stage for this build ("I'll accept each listen and keep with out listening").

### The cost pass's build on the unit (package 716461fc)

### Test procedure: cassettebox 0.1.0-experimental, 2026-12-06

Build: revision `6b2029909062`, package `cassettebox.mwrm` SHA-256 `716461fc6b7d825222588e06f31256694e557a46a000141f8b62dddd2cccc128`. `npm run test:procedure -- cassettebox --package /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-cassettebox/cassettebox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 598 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft cassettebox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-cassettebox/cassettebox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-cassettebox/cassettebox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cons-cassettebox/cassettebox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 716461fc (6 December 2026, one 120 s trial on the development twin), Cassettebox on T1, T2 and T5 FX2 and T3 FX1 at once (both cores, both slots) while the pattern played: DECK HOME, POCKT, VHS; on VHS WIDE, DUST, GLCH, TONE and AGE at 127; then DRFT, FLUT, DRIV, HISS, GAPS and MIX at 127 (every knob at its end); rapid Part switches (Parts 2, 3 and back to 1, 100 to 300 ms apart); DECK back down to HIFI with AGE and TONE 0; DRIV swept end to end. Health after each: 0 stalls, 0 errors, no crash, CPU 653-704; no new stall record. MAIN recorded over USB (UR44 inputs 1-2) for 45 s while the controls moved: no gap under -60 dBFS in 50 ms windows; CUE not judged (nothing in this Part is sent to it). The main and setup pages match the README; every value fits (VHS, 127). The sound not judged here (the author's stage). STOP, Part reloaded (working = saved), the trial rolled back, inventory empty | `device try --seconds 120`, `pick:`, `part1`-`part3`, `enc`, `png:`, `health`, `stall`, `reload`, `ur44rec.py` |  |
| 12 | Submitter's own stage | unit | passed. 6 December 2026, the author's MKII on the flashed base ddb56b72: `device try 716461fc --seconds 60 --accept`: no crash, stall, freeze or skipped track logged; the kept set stayed at 24 modules, Cassettebox replaced in place. Listening, Part reload and power cycle: not yet Then, as reported by jrs1717 (6 December 2026): Cassettebox picked on an FX2 with knobs set, a short listen, the Part saved and reloaded, a power cycle: "everything sounds good and survived". | `device try --accept` |  |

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
| FX1 and FX2 on both cores, six at once | the new code on the dispatcher at its most instances | step 7: all at once | passed: six placed (T1-3, T5-7), CPU 731, core 1 peak 575, core 0 peak 750 per mille; no crash, stall or freeze |
| Part switches with six instances | every switch re-picks the effect | step 7: part2/part1 switches | passed: no crash, stall, freeze or skipped track logged |
| A 120 s soak across patterns 1-4 | the new code under program changes and playing | step 8 | passed: no fault logged; a note that the CPU sat at 90 % or more for 8 s |
| Admission and the frame cost | cheaper code, the same slot | step 9: `device:price --curve T1,T3,T6,T7` | passed: rest 0, first 0, each 0; empty and medium patterns admitted (longest frame 88.4 %), 0 dropped, 0 stalls |
| Every knob at its end, played, by hand | the cost pass's new code paths | step 11 (four instances, FX1 and FX2, both cores, Part switches) | passed: no stall, error or crash; MAIN without gaps |
| Persistence | knob bytes saved in a Part, the kept set | step 12 | passed, as reported by the author: Part saved and reloaded, power cycle: "everything sounds good and survived" |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 716461fc6b7d, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 1-11; the developer's stage done: kept on the flashed base, a short listen, Part saved and reloaded, power cycle: "everything sounds good and survived".
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## The hiss and synthwave rework (6 December 2026)

The owner asked for an authentic tape hiss; the author could not hear HISS turned up and asked for a more '80s synthwave voice overall. Hiss about 25 dB louder at 127 and tilted bright; it breathes only to 0.7; HOME's warble slower and deeper, its bump 0.35 and its top 10 kHz; defaults DRFT 44, FLUT 16, DRIV 44, HISS 40, WIDE 72. test_reference.py 33 pass; verify.py 46 gates bit for bit; perf.py worst 264.1 executed a sample (unchanged), stamped.

### The rework's build on the unit (package ab55aa03)

#### Test procedure: cassettebox 0.1.0-experimental, 2026-12-07

Build: revision `bf2dc93413d0`, package `cassettebox.mwrm` SHA-256 `ab55aa032ecbc96a74f9592181144828d702446777989890793158def46f5921`. `npm run test:procedure -- cassettebox --package /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cb-hiss/cassettebox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-cassettebox/run`, 638 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure cassettebox` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- cassettebox` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-cassettebox/run/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-cassettebox/run/device-test.md /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cb-hiss/cassettebox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A02, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cb-hiss/cassettebox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-cassettebox/run/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-cassettebox/run/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-cassettebox/run/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/cb-hiss/cassettebox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-cassettebox/run/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on ab55aa03 (6 December 2026, development twin 117eb07f), Cassettebox on T1 FX2 alone (T2-T8 muted by CC 49, knobs by CC 40-45), the pattern playing, HISS 0 for 7 s then 127: the quietest 10 ms windows on MAIN rose from -34.5 to -31.8 dBFS (5th percentile -27.9 to -24.4), as a hiss floor near -32 dBFS predicts; T1's sample never falls under about -34 dBFS, so the hiss alone was not isolated. With the transport stopped the track's FX rendered nothing (MAIN -95 dBFS). No crash or stall; Part 1 reloaded (working = saved), every track unmuted. The sound not judged here (the author's stage) | `device try --seconds 60`, `pick:`, `midiseq.py` (CC 40-45, 49), `ur44rec.py`, `reload` |  |
| 12 | Submitter's own stage | unit | passed, as reported by the author (6 December 2026): kept ab55aa03 on the flashed base, listened to the new hiss and synthwave defaults, saved the Part with it and power-cycled: "Sounds great, everything survived" | the author's Keep, Part save and power cycle |  |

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
| | | | |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package ab55aa032ecb, the author's MKII on OS 1.40C (development twin 117eb07f of base ddb56b72), test:procedure steps 6, 7, 8, 9, 10; step 11 by hand; the developer's stage done ("Sounds great, everything survived").
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

- Earlier attempts on ab55aa03 (6 December 2026) stopped on the test setup, not on Cassettebox: the shared device session ran an old device.mjs that could not restore NONE on T5 FX2 (`No 0 in the FX2 chooser`; current main's pick already allows id 0), and on Part 2 the price run's pattern changes touched Part 1. With the session restarted on current code and Part 1's T1 FX2 set back to DELAY and saved (the author's choice; the author had saved Cassettebox there at step 12, which the twin shows as MISSING), the run above passed steps 1-10.

- The review's extra checks on ab55aa03 (7 December 2026, development twin 117eb07f, test bank A01 Part 1), by hand: Cassettebox on T6 FX2 (core 0) and T1 FX1 (an FX1 slot) at once, each track alone in turn (others muted by CC 49), the pattern playing, HISS 0 then 127 (CC 43 on FX2, CC 37 on FX1): the quietest 10 ms windows on MAIN rose from -28.8 to -25.2 dBFS on T6 and from -30.1 to -25.1 dBFS on T1 FX1. Then on T6 FX2 with the whole pattern playing, DECK switched HOME, POCKT, VHS, HIFI, HOME and rapidly back and forth (screens show each value): MAIN recorded 30 s with no gap under -60 dBFS in 50 ms windows, health 0 stalls and 0 errors after each change. Every track unmuted, Part 1 reloaded (working = saved), the trials rolled back.
