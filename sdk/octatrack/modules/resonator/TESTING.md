# Resonator testing

Software results below ran in the DSP emulator (dsp_host, from the octabam checkout `npm run upstream:tools` keeps) on the source of this commit. Unit results are labelled with their build.

## 0.1.3 against 0.1.2, 25 December 2026: the same sound from 973 words instead of 1,480

Everything down to "On a unit" ran in the DSP emulator on a Mac. The unit runs of this version follow it. Unit results under the older headings are of 0.1.2 or older.

What changed: modes 1 to 6 share one copy of the loop body (a `do` inside the sample loop) instead of one copy each, small table entries are packed several to a word, and the per-block code shares its interpolation and note routines. Knobs, tuning, the state block (91 words) and `init`'s contents are unchanged; scratch words inside the block hold other values between calls.

| Check | Result |
|---|---|
| Source compared | the swarm prototype's base is the released 0.1.2 source (`resonator.asm`, `tables.py`, `manifest.py` by SHA-256) |
| Program words a core | 1,480 (813 code, 667 table) to 973 (501 code, 472 table) |
| The released 0.1.2 package's code against this version's: 6,400 instances (3,024 on core 0, 3,376 on core 1) from arbitrary state, raw knob words, random and full-scale input, random trig splits, moving knobs | output, kept state and the rest of X memory bit-identical in all |
| The same from `init` over a dirty state block: 1,280 instances (536 and 744) with knobs moving | bit-identical in all |
| The same two checks with 18 planted faults, one at a time | every fault seen |
| `sdk/cycle-scan/verify_ident.py`, stamped on 0.1.2 and checked on 0.1.3 | 40 of 40 renders identical; without `--scratch` it reports the changed scratch words between $42 and $5a |
| `verify.py` on both versions | all 47 gates of 0.1.2 pass on both; every figure is the same but the size and the meter, read at the pitch gate's last setting (191.4 to 189.8 instructions a sample). 0.1.3 adds two gates: the dearest block, and no label defined twice |
| Dearest block, executed instructions a sample with a trig split | 195.44 (3,127 a block; 193.69 unsplit); 0.1.2: 198.94 (3,183) |
| Cycle model, a sample, unsplit (`node scripts/cycle-scan.mjs record resonator`) | defaults 226.06 to 220.69, dearest 239.38 to 227.00 |
| The same model over 62 settings by 8 retune blocks, with a trig split | dearest 244.7 to 230.5 |

`verify.py` now finds the sample loop as the outer one of the two last `do`s and requires exactly two: its old rule took the last `do`, which would now be the inner loop and miss code around it.

The package: `public/octatrack-modules/resonator/0.1.3-experimental.mwrm`, SHA-256 `508b4a9abad3f70e94643e15a86ec7d225f51e6cb6454b97c0b388a3b2fe6ac9` (6,196 bytes; 0.1.2: 8,220). `npm run octatrack:module-packages -- --check` rebuilds it byte for byte. It has six relocated words (four in 0.1.2) and the same 91 state words. Its DSP code played 1,920 more instances bit-identical to the 0.1.2 package.

The package declares 196 executed instructions a sample: the dearest block with a trig split, 195.44, rounded up. The base books 7/4 of that, 343 cycles. 0.1.2 declared 197 (345 cycles) from the cycle record's dearest setting, which has no split, so its own dearest block, 198.94, was above it.

### Instruction forms the chip has not run in Resonator

30 of 219 instruction forms (opcode, operand registers, addressing mode) are in neither 0.1.2 nor stock's DSP code. The emulator cannot prove them. The unit run below used the published package that holds them all; its recordings match 0.1.2's in the four settings listed there.

- New in shape: `lsl y0,a` (a shift by a register's count, four times, in no released package), `move p:(r5+n5),a` / `x0` / `x1` / `y0` (in no released package), `macr x1,x0,b` (in no released package), `move x0,m1` to `m5` (Mini Verb and Phaser have it).
- Known operations with other registers, in no released package: `and y1,a`, `clr b #>N,y0`, `tlt x1,b`, `lua (r5)+n5,r2`, `move p:(r2)+n2,b`, `move p:(r4)-,x1`, and `move` of `a`, `a1`, `b1`, `x0`, `x1`, `y1` to `x:(r1+d)`.
- Known operations with other registers that another module's released package has: `tfr y0,a`, `tfr x1,a`, `tfr b,a`, `teq x0,b`, `tlt b,a`, `move b,x:(r1+d)`, `move a,x:(r3+d)`.
- Not a form, but new here: a `do` inside the sample loop. The system stack goes four entries deep instead of three.

### On a unit

25 and 26 December 2026, on the owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin `09e5b12b` of base 0.8.12. The release package (`508b4a9abad3`) ran in unsaved trials on an empty bank with every track muted, samples on all eight tracks. No run left a crash or stall record or skipped a frame.

| Row | Result |
|---|---|
| Self-test | passed, four times |
| Defaults, a chord in a key with four voices, COLUN, BELL, and TONE 110 with MIX 127, each on T1 and T5 FX2, two knobs turned while it plays | all ran on both cores, longest frame 78.5 % |
| 16 copies, one on every FX slot of T1–T8, CHRD 6, DCAY and MIX 127, four voices, a key on | all admitted, eight a core. DSP peak 53.2 % on T1–T4 and 62.4 % on T5–T8, longest frame 79.7 % |
| 150 Part changes while playing, between the 16 copies and an empty Part | no stop, longest frame 84.0 % |
| DSP load of one copy | +4.9 points on its core at the defaults; 0.1.2 read 5.0 the day before ([record](evidence/cpu-price.json)) |
| CPU price | 0 % of a frame, at rest and in use. The longest frame with one to four copies did not grow ([record](evidence/frame-cost.json)) |
| Sound against 0.1.2, recorded over USB, two takes of each | the closest bars differ by −120 dB (chord in a key), −104 dB (defaults), −50 dB (COLUN) and −103 dB (BELL) from the signal. Two takes of 0.1.2 differ by −116, −106, −50 and −101 dB |
| Pictures | taken again with this version |
| Listening by ear | not tested |
| Saved projects from 0.1.2, power cycle with it installed, MKI | not tested |
| Test procedure steps 5 to 12 | not run as a procedure; what ran is above |

## 0.1.2 against 0.1.1, 24 and 25 December 2026: the same sound

### On a unit, 25 December 2026

The owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin `ca3f8750` of base 0.8.11. The release package (`327926b4d031`) ran in unsaved trials with every track muted. None of them left a crash or stall record.

- **DSP load.** One Resonator on T1 FX2, beside a sample on every track, took 5.0 points of the DSP that T1–T4 share. 0.1.1 took 8.0 (19 December 2026, an older base). Three readings of 8 s each ([record](evidence/cpu-price.json)).
- **CPU.** Installed and unused, or in use on one track, it added at most 0.1 points to the audio frame. The longest frame with one to four instances read +1.8, +1.6, +0.7, +1.4 points, which is the scatter of single readings ([record](evidence/frame-cost.json)).
- **Part changes.** 150 Part changes with this release and the new Phaser, Mackity, TZ Flanger, Resonator, Midiverb and Repitch on different tracks: no stop, no skipped frame, longest frame 101.7 %.
- **Sound.** 0.1.1 and 0.1.2 were recorded over USB one after the other at the default settings. The best-matching bars differ by -47 to -52 dB; two bars of 0.1.1 differed by -56 dB. The track without an effect differed by -44 to -47 dB in the same bars, because trigs fall on different fractions of a sample.

Not done: listening by ear, a saved Part or project with it, a power cycle with it installed, an MKI and the unit steps of the test procedure (6 to 11).

### Test procedure: resonator 0.1.2-experimental, 25 December 2026, software steps

Build: revision `de24494ae`, package SHA-256 `327926b4d03186b47462a69470732e831c0adf5d97e2fb6b3288707628f074d0`. `npm run test:procedure -- resonator --package public/octatrack-modules/resonator/0.1.2-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day is listed under "On a unit, 25 December 2026".

Every unit result below this section is of 0.1.1 or 0.1.0, whose sample loop is another one.

### In the DSP emulator, 24 December 2026

0.1.2 rewrites the sample loop and the pointer setup before it. In the state block four words moved, the old loop's two scratch words went and `init` writes one constant (one third); it still has 91 words. Knobs, tables and tuning are unchanged.

| Check | Result |
|---|---|
| The released 0.1.1 package's code against this version's: 6,400 instances (3,264 on core 0, 3,136 on core 1) from arbitrary state, raw knob words, random and full-scale input, a random trig split 0-15, 1 to 3 blocks | output, state and the rest of X memory bit-identical in all |
| The same from `init` over a dirty state block: 1,600 instances (736 and 864), 60 to 220 blocks each with knobs moving, the state compared after every block | bit-identical in all |
| The same two checks with 13 planted faults, one at a time | every fault seen, three of them only from `init` |
| `sdk/cycle-scan/verify_ident.py`, stamped on 0.1.1 and checked on 0.1.2 (`--scratch 38,3f,40,41,4c,59`) | 40 of 40 renders identical; with a fault planted, 1 of 40 |
| `verify.py` on both versions | all 47 gates pass on both, and every figure they print is the same |
| Cycle model, a sample (`node scripts/cycle-scan.mjs record resonator`) | defaults 357.50 to 226.06, dearest 370.81 to 239.38 |

The package declares 197 executed instructions a sample (256 in 0.1.1): the cycle record's dearest setting, 196.63, rounded up. The base books 7/4 of that, 345 cycles instead of 448.

The loop now uses `dmac`, which no Resonator had before, in two forms. Stock's own code has `dmac ss x0,y1,a` on both cores. `dmac ss x0,y0,b` is in neither stock payload; stock has it only with a minus sign. In all, 36 of the loop's 61 different instruction words are in neither stock nor 0.1.1. The emulator cannot prove those; the recordings above are their test on the chip.

The package's ColdFire part, which draws the pages, is byte for byte 0.1.1's.

## Test procedure on the unit, 19 December 2026 (0.1.1)

The package: `public/octatrack-modules/resonator/0.1.1-experimental.mwrm`, SHA-256 `e2ff22f7806cc1b3a7278a7f756c8e976e6cf10ec7876a46ca2834a6a90816e6` (8,460 bytes, 1,540 DSP words, 91 state words, `--cycles 256 --cycles-kind executed`). `npm run octatrack:module-packages` built it from the 0.1.1 source, and `-- --check` rebuilds it byte for byte.

The owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin `0710d272` of Modwerk base 0.8.8, project Dev17, bank C: Part 1 equal to its saved copy, C01 the medium pattern, C02 the empty one. Nothing was installed at the start.

**Revision `14f30d7a2`, package `e2ff22f7806c`:** `npm run test:procedure -- resonator --package public/octatrack-modules/resonator/0.1.1-experimental.mwrm --no-emulator --scene 'C01, Part 1, stopped'`, 546 s, steps 1 to 4 and 6 to 10 passed. The checkout had one uncommitted change during the run, in a development script outside the module; the module's source and package were as committed.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor --procedure resonator`) |
| 2 | Beside every other module | passed (`modules:compat -- resonator`) |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed (`cycle-scan check`) |
| 5 | Emulator rehearsal | not run: left out (`--no-emulator`) |
| 6 | Read the unit | passed: twin `0710d272`, nothing installed, Part 1 on C01 equal to its saved copy |
| 7 | Scripted unit pass | passed: self-test with it installed (CPU peak 55.8 %, longest frame 386 us); alone on FX2 of T1 and T5 admitted in 117 and 116 ms (peaks 496 and 542 per mille of a frame); all eight at once while playing admitted (CPU 56.7 %, core peaks 733 and 774 per mille); 12 of 12 Part switches ran their own effects within 3 s; the inventory as before. One note, below |
| 8 | Soak | passed: 2,400 operations in 122 s, no crash, stall, freeze or skipped track; Part 1 reloaded afterwards, equal to its saved copy. Below |
| 9 | Cost on the unit | passed, below |
| 10 | Put back | passed: the inventory empty, Part 1 on C01 equal to its saved copy |
| 11 | By hand | the captures below |
| 12 | Owner's stage | in part: the owner listened with MIX moved by its knob (below); the rest is under "Not tested on 0.1.1" |

**Step 7's note.** The trial ended with the verdict "note … the CPU meter over its limit" and "no fault logged", then rolled back cleanly. The base logged the CPU meter above its limit (stamped 1,645 s after boot); it logged no crash, stall or fault. The log does not say which of the step's cases it came in. The step's own CPU readings were 43.2 % with one instance and 56.7 % with all eight playing.

**Step 8, the soak.** `octatrack-soak.mjs --seconds 120 --programs 32-35`, seed 1875541644: 2,400 operations at 20 a second, among them 717 program changes and 244 bursts of them on channel 1, knob moves, the crossfader, scenes, mutes, levels, starts and stops. Its own count of pattern changes read 0, so it shows no pattern change. Resonator was installed but on no slot: the soak picks no effect. The unit answered in 12 ms (median), 22 ms at most; CPU at most 53.2 %.

Step 9, `device:price` on T1 FX2, C01, Part 1, three readings of 8 s a state:

| | Frame interrupt | CPU meter | DSP T1-4 | DSP T5-8 |
|---|---|---|---|---|
| Before | 39.8 % (longest 85.8 %) | 55.5 % | 40.3 % | 45.5 % |
| Installed, used nowhere | +0 | -0.1 | +0 | -0.1 |
| On T1 FX2 | +0 | +0.1 | +8.0 (peak +8.0) | +0 (peak +0.1) |

Curve on T1, T3, T6 and T7: the longest frame moved -2.4, +4, -2.3 and -1.5 points, so the tool reads rest 0, first 4, each 0 (`evidence/frame-cost.json`). The longest frame scattered by up to 5.4 points between readings at rest, more than any of these steps, and the mean frame interrupt did not move: the work is on the DSP. Two more curve readings of the same package the same evening, same scene, read -4.7, -1, -1.3, -0.9 (rest 0, first 0, each 0) and -1.7, -1.3, -4, -0.6 (rest 4, first 0, each 0): the three runs disagree by about 4 points, so the recorded first 4 is the size of the reading's noise on this scene, not a cost that repeats. Admission: alone on the empty pattern admitted (longest frame 40.3 %), on the medium one admitted (85.6 %), no dropped render, no stall.

### By hand, 19 December 2026 (0.1.1)

In a separate timed RAM trial of the same package, on track 2 at pattern C04: the FX1 SETUP effect chooser with the cursor on Resonator, the FX1 main page and the FX1 SETUP page, captured from the LCD over USB (`media/`, `media/capture.json`). The chooser and setup captures are byte-identical to 0.1.0's; the main page differs in the project tempo (134.0), in the track's sample line (empty where 0.1.0's capture showed a sample name) and in one glyph of the step counter.

### The owner's listening, 19 December 2026 (0.1.1)

In a RAM trial of the same package on the same twin: Resonator on FX1 of track 2, pattern C04 playing, DCAY 67, GAIN 20, MIX at 0 to start. The owner moved MIX by its knob and reported the crackle gone. The trial ran about two minutes and logged no crash, stall, freeze or skipped track; it was rolled back afterwards. verify.py's emulator gate checks the same thing in the DSP emulator ("a moving MIX (0-40, one step a block) makes no step at the block's edge").

### Not tested on 0.1.1

- **Listening beyond that:** other DCAY, GAIN and TONE settings, other sources, and a Part loaded with MIX already up (the ring must not fade in from silence).
- **Audio over USB.** Not recorded.
- **MIX moved by an LFO, a scene or the crossfader** on the unit.
- **Two instances on one track, a Part and project save and reload, a Keep and a power cycle.**
- **Resonator in use during a soak, and pattern changes:** the soak above ran with it on no slot and counted no pattern change.
- **The emulator rehearsal** (step 5).
- **MKI:** no MKI here.

## Earlier trials on the unit (0.1.0 drafts)

Every unit result from here to "Stock flows" is on 0.1.0 builds or earlier drafts, whose DSP code differs from 0.1.1's (0.1.0: 1,511 words and 89 state words against 1,540 and 91), so none of it covers the 0.1.1 package.

The owner's Octatrack, OS 1.40C, Modwerk base e11525835106699a, 23 November 2026, each a RAM trial over USB (`npm run module:dev`), rolled back at the end:

| Build | Trial | What ran | Seen |
|---|---|---|---|
| 0.1.0, four modes, INTV and TUNE (fcabecbac) | 900 s | the owner played it on a loop | verdict: no crash, stall, freeze or skipped track. The owner: "not bad", but the dry was still clear at MIX 100 (fixed: the dry now falls as (1 - MIX)^2) |
| four modes, CHRD, COLUN, TONE, SCALE (uncommitted; trial 261c20de) | 900 s | the owner played it | verdict: no crash, stall, freeze or skipped track. The owner: not user-friendly. COLUN's state unclear, TONE barely audible, no resonator types, SCALE and CHRD undescriptive, voice count unclear. This version answers each |
| eight partials, TYPE and VOIC, DAMP on page 2 (2dbc0da58; trial 3511769c) | unplugged by the owner at about 493 s | the owner | the owner: TYPE belongs on page 2, DAMP on page 1, CHRD and COLUN need stepped and two-state switches, SCALE seemed to do nothing (with one voice it moves only the root), DAMP mostly duplicates DCAY. This version: DAMP gone (fixed damping), TONE on page 1, VOIC defaults to three voices, labels via #2084 |

The "refusals" figure a trial prints is word 4 of the base's USB diagnostics: vendor requests the link refused, which grows with the tools' own traffic (it read 15,087 to 22,410 through the 24 November session), not a module refusal. The panel showed stepped knobs as numbers in a development package then; it shows their words now.

## Test procedure on the unit, 24 November 2026 (0.1.0)

The owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin `8fd6d456` of base 0.8.1 (built from `9d5aec73a` with the beta base's flags and `--dev`), project Dev17, bank C: picks on the empty C02, readings on C04 at 126 BPM (trigs on steps 1/5/9/13 of T1-T4, T6, T7; T2 and T4 play samples), Part 1 equal to its saved copy, the scene Tape Echo 0.1.9's frame cost was read on. The package declares its measured cost (`npm run module:dev -- resonator --build-only --cycles 256 --cycles-kind executed --state 89`); a draft built with the builder's placeholder of 600 modeled cycles is refused at verify (loader refusal 6).

**Build `9d5aec73a`, package `bcdf3d49b012`:** `npm run test:procedure -- resonator --package … --pick-pattern 2 --measure-pattern 4`, 427 s, steps 1 to 10 passed.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor --draft`) |
| 2 | Beside every other module | judged by step 1 for a draft |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed (`cycle-scan check`) |
| 5 | Emulator rehearsal | not run: no emulator session; the unit steps ran directly |
| 6 | Read the unit | passed: twin `8fd6d456`, nothing installed |
| 7 | Scripted unit pass | passed: self-test with it installed (CPU peak 55.4 %, longest frame 400 us); alone on FX2 of T1 and T5 admitted in 118 ms (peaks 492 and 578 per mille of a frame); all eight at once while playing admitted (CPU 57.3 %, core peaks 723 and 825 per mille); 12 of 12 Part switches ran their own effects within 3 s |
| 8 | Soak | passed: 2,400 operations in 122 s, no crash, stall or frozen frame. PROG CH RECV was on 16, so its program changes did nothing: the procedure's soak sends programs 0-3 (bank A) on channel 1, which would have left the unit in bank A for step 9 |
| 9 | Cost on the unit | passed, below |
| 10 | Put back | passed: the inventory as at the start |
| 11 | Agent by hand | below |
| 12 | Owner's stage | to do |

Step 9, `device:price` on T1 FX2, 8 s a reading:

| | Frame interrupt | CPU meter | DSP T1-4 | DSP T5-8 |
|---|---|---|---|---|
| Before | 38.3 % (longest 91.7 %) | 62.0 % | 36.4 % | 47.2 % |
| Installed, used nowhere | +0 | -0.1 | +3.0 | -1.5 |
| On T1 FX2 | +0.1 | +0.2 | +6.8 | +0.1 |

Curve on T1, T3, T6 and T7: the longest frame moved -1.3, 0, -0.2 and -1.7 points, so rest 0, first 0, each 0: the work is on the DSP, none in the frame interrupt. Admission: alone on the empty pattern admitted (longest frame 39.6 %), on the medium one admitted (89.2 %), no dropped render, no stall. The figures for `resources.cpuPrice` and `evidence/` are read again with `device:price --write` once the module is listed (`--write` writes only to `sdk/octatrack/modules/`).

Earlier runs of the same day, for the record: on C01, whose busiest step trigs all eight sample tracks, both solo picks were refused with CPU FULL, RESONATOR NEEDS +3 %: an effect `frame-costs.json` does not list is charged 3 % when it wakes, on a reserve of 101 % + 8 for a pattern that has not played, against the 110 % line. Once `first` = 0 is listed, that charge goes. Step 9 first failed because `device:price` ignored `MODWERK_DEV_SOCKET`, and a rerun stopped at step 7 because the previous soak's CCs had edited the Part (both reported with their fix in the tooling pull request).

**Rebuild `2a622a8f5`, package `16600fb3681f`** (the COLUN switch's words, NOTE / COLUN; the DSP code is the same 1,511 words): the same command, 427 s, steps 1 to 10 passed. Step 7: self-test passed (CPU peak 54.8 %, longest frame 396 us); alone on FX2 of T1 and T5 admitted in 118 and 135 ms (peaks 415 and 495 per mille); all eight at once while playing admitted (CPU 56.9 %, core peaks 722 and 755 per mille); 12 of 12 Part switches. Step 8: 2,400 operations, passed. Step 9: frame interrupt +0 at rest and +0.1 in use, CPU meter +0.1 and -0.3; curve -2.5, +0.1, -1.9, -1.8, so rest 0, first 0.1, each 0; admitted on the empty (39.7 %) and the medium pattern (90.0 %), no dropped render, no stall. Step 10: the inventory as at the start.

The DSP columns scatter between single 8-s readings: the two runs read +3.0 / +6.8 (at rest / in use) and -7.6 / +0.4 points on the instance's core for the same DSP code. One reading does not give the DSP cost; dsp_host's 250.8 executed instructions a sample at worst does, and the listing's `device:price --write` should take several readings.

### By hand, in a 30-minute trial of `bcdf3d49b012`

The trial ended with the verdict "no crash, stall, freeze or skipped track logged during the trial" and rolled back; the inventory was empty after it.

- **Screens.** Chosen by the README's steps (FUNC + FX1, LEVEL to Resonator, YES). The main page reads PTCH, CHRD, DCAY / TONE, GAIN, MIX as the README says; stepped knobs show their words (CHRD MAJ, TYPE STRNG, VOIC 3, SCALE OFF). The COLUN switch drew OFF / ON in place of its name: it is the mode select, which names itself with its value, so `2a622a8f5` relabels it NOTE / COLUN, and in a trial of `16600fb3681f` the switch read NOTE, and COLUN when turned on. The chooser lists the draft as "Resonator", in mixed case; to check on the listed build.
- **MAIN over USB.** 15 s of C04 with Resonator on T2 FX1, recorded on Windows (`sounddevice`, WDM-KS): peaks -14.6 and -13.7 dBFS, no run of exact zeros inside sound, no 16-64-sample block played twice. CUE was not recorded: Windows opened the Octatrack's input only as two channels (WASAPI's 20-channel input refused the format).
- **DSP frame gap** 395-418 us after every case below (normal 380-420).

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Alone on FX2 of T1 and of T5 (both DSP cores) | its code and 89 state words on either core | step 7 | pass |
| Eight at once while playing | eight 1,511-word copies and their DSP load | step 7 | pass: all admitted, CPU 57.3 % |
| FX1 and FX2 of one track (T2) | two state blocks side by side | picked, played 5 s, `health` | pass |
| DCAY, GAIN and MIX at 127, four voices, a second Resonator on FX2 | the loudest ring and the soft clip | played 10 s, MAIN recorded | pass: peaks -4.1 / -3.8 dBFS (the clip's ceiling), no sample at full scale, no zeros or repeats |
| TYPE, VOIC and COLUN switched while ringing | a voice retunes one partial a block | encoders while playing | pass |
| Pattern changes while ringing: C04, C03, C01 (all eight tracks), C04 | tails across patterns, the busy pattern | PATTERN + TRIG while playing | pass: CPU 57-62 % |
| CHRD locked on steps 5 and 9, PTCH on step 13 | stepped selects locked per trig | grid recording, played 8 s | pass (the locks drew inverted; the sound is the owner's to judge) |
| FILTER picked over a ringing Resonator, then Resonator again | its state starts from zero on a new pick | picks while playing | pass, 116-118 ms each |
| MIX and DCAY locked in scene A, crossfader swept | knobs morph between scenes | fader sweeps while playing | pass |
| Soak with it in use: T2 FX1 and FX2, T4 FX1, T6 FX2; programs C01, C03, C04, C05 on channel 1 | transitions with four instances running | `octatrack-soak.mjs --programs 32,34,35,36 --pc-channel 1`, 120 s | pass: 2,400 operations, 252 pattern changes (124 a minute), CPU at most 75.2 % |
| The trial ends | the rollback with instances on four slots, and while one rings | the 1,800 s trial of `bcdf3d49b012` expired (stopped, four slots); a 150 s trial of `16600fb3681f` expired while C04 played with DCAY at 127 on T2 | pass: both rolled back with a clean verdict, the inventory empty and the slots NONE. The rollback stopped the transport |
| LFO on MIX, DCAY and TONE | modulation of continuous knobs | | not run: assigning an LFO by remote keys was not verified on screen |
| MIX 0 bit-exact on the unit | passthrough | | not run on the unit: MAIN carries every track; verify.py proves it in dsp_host |
| Beside Analog BD | DSP space on a card build | | not run: a card build; over USB step 7's admission covers it |
| MKI | | | not run: no MKI here |

Left for the owner at the unit: how it sounds and plays (chords, bodies, Colundi, TONE), the locked chords and the scenes by ear, two instances with different settings, MIDI, and a Part save and reload, a project save and reload, and the Keep with a power cycle: what survives.

### Release run: device:qualify, 24 November 2026 (0.1.0)

`npm run device:qualify -- --keeps-ok public/octatrack-modules/resonator/0.1.0-experimental.mwrm` on the same unit, twin and scene: the release package, SHA-256 `16600fb3681f45e8c2708f4f69da1befe24df696b5e0c4f868bd0eb891eb0fb5`, which `npm run octatrack:module-packages` rebuilt byte for byte from the listed source, so every unit result above is on these exact bytes. Each install and removal Kept. Alone on FX2 of T1 and T5 admitted in 120 and 119 ms (peaks 415 and 495 per mille of a frame); all eight at once while playing admitted (CPU 55.5 %, core peaks 722 and 762 per mille); 12 of 12 Part switches; passed, no failures.

The owner's kept set was read first from a RAM boot of the flashed image `e11525835106699a` (0.8): Tape Echo 0.1.9, Air Chorus 0.1.3, Grain 0.1.3 and Analog BD 0.1.7. After the run the flashed image was RAM-booted again and each of those packages Kept with `device.mjs try --accept`; a further RAM boot of it loaded the same four from the card.

The owner waived the hands-on stage (step 12) for this version on 24 November 2026: "can we release it now? I don't need the handson trial". Listening, a Part and project save and reload, and a power cycle with it kept were therefore not run by hand.

## Stock flows

The module patches no stock code and claims no keys or screens. On 0.1.1 the effect chooser and Part switches ran on the unit; parameter locks and scenes ran on 0.1.0 (above). Part and project saves are the owner's stage.

## Render gate (verify.py)

`python3 sdk/octatrack/modules/resonator/verify.py`, all passing:

| Gate | Result |
|---|---|
| Every instruction decodes as written; no mpysu; the sample loop is straight-line | pass |
| The short table, for every knob value: each note's theta (top octave in 48 bits, shifted down by octaves) | bit-exact: the 24-bit theta of every note 0-127 (at most 0.20 cents from the curve) |
| Decay, input gain and TONE interpolated between every fourth value, for every knob value | T60 within 0.66 %, gain within 0.030 dB, TONE corner within 1.64 % of their curves |
| MIX 0 is bit-exact passthrough (COLUN on, every other knob high) | pass |
| MIX 100 with the ring silenced (GAIN 0): dry at (28/128)^2 | -26.4 dB |
| MIX 127 with the ring silenced: no dry left | digital silence |
| MIX at constant power, from the table, every MIX value | dry^2 + ring^2 within 0.025 dB from MIX 4, -0.138 dB at worst (MIX 2); dry exact |
| Noise (1 s, then 2 s) at the default setting, MIX 0, 32, 64, 96, 127 | -2.0, -1.4, -0.5, -0.1 dB per step |
| The ring alone (MIX 127) on 8 s of noise, default setting, DCAY 0 / 32 / 64 / 96 / 127, from 6 s | -3.8 / -4.0 / -4.2 / -4.2 / -3.3 dB from the dry |
| Zero in, zero out, BELL, four voices, full GAIN and DCAY, COLUN off and on | pass |
| NOTE 69, one PURE voice, ten-second ring | 440.0008 Hz |
| NOTE 0 / 115 / 116 / 127 (both ends of the octave shift) | 8.1756 / 6271.9272 / 6644.8755 / 12543.8527 Hz |
| COLUN degree 78 / 79 | 440.0008 / 441.0000 Hz |
| COLUN degree 0 / 127 | 10.8019 / 12000.0002 Hz |
| MAJ on A3, four PURE voices | 220.00, 277.18, 329.63, 440.00 Hz |
| MAJ on Colundi 78, snapped | 440.00, 528.00, 639.00, 880.00 Hz |
| MAJ on D4 in C MAJ (turns D minor) | 293.67, 349.23, 440.00, 587.33 Hz |
| C#4 in C MAJ snaps down to C4 | 261.63 Hz |
| MAJ triad in three voices | 220.00, 277.18, 329.63 Hz |
| Two STRNG voices of MAJ, four harmonics each | 220, 440, 660, 880 and 277.18, 554.36, 831.55, 1108.73 Hz |
| One BELL voice on A3, eight partials | 110, 220, 264, 330, 440, 550, 586.74, 660 Hz |
| One STRNG voice on Colundi 78: harmonics not snapped | 440, 880, 1320, 1760 Hz |
| DCAY 64 T60 (table 0.512 s) | 0.512 s |
| DCAY 66 / 99, between table points (curve 0.563 / 2.669 s) | 0.561 / 2.670 s |
| Tail after a 0.9 FS burst, BAR MAJ7 in four voices, DCAY 64 at 6 s and DCAY 100 at 30 s | 0 LSB: digital silence |
| Full-scale 440 Hz sine on a STRNG voice at 440 Hz, GAIN and DCAY at 127 | peaks at 2/3 FS (the soft clip's ceiling), +0 LSB |
| The soft clip's aliasing: fx:audit's 9.1 kHz tone at -1 dBFS, GAIN 127, DCAY 0, the rest at the dearest setting; every folded harmonic to the fundamental, worse channel | -47.1 dBc (gate: -45; -21.3 with GAIN reaching +24 dB) |
| Once tuned, a trig split at frame 7; garbage in the r7 block before init | bit-identical to the plain render |
| One PURE voice: L == R; a four-voice chord: L differs from R; TONE 0 vs 127 differ | pass |
| TONE 30 (low-pass) / 99 (high-pass), between table points: a tone at the voice's pitch against TONE 64 | -4.66 / -5.25 dB (the one-pole's model: -4.66 / -5.26 dB) |

Pitch is the least-squares period over every rising zero crossing from 1 s to 6 s; chord and body partials are the phase step of half-second demodulations from 0.5 s to 2 s at each expected frequency, within 0.05 Hz.

## Sound quality

### Ring and dry levels

Measured in dsp_host, the ring alone (MIX 127) against the dry, default setting otherwise (PTCH 57, CHRD MAJ, TONE 64, GAIN 32, STRNG): noise is 8 s of white noise at ±0.5 FS, measured from 6 s; drums are 4 s of a 120 BPM eighth-note loop (a pitch-falling sine kick and a noise-and-tone snare, peaks near -1 dBFS), measured from 2 s. Peak is the ring's; pegged, the share of samples at the soft clip's ceiling.

| voices | DCAY | GAIN | noise, before | noise, now | drums, before | drums, now | drum peak dBFS, before / now | pegged, before / now |
|---|---|---|---|---|---|---|---|---|
| 1 | 0 | 32 | -16.4 | -9.3 | -6.3 | -0.7 | -4.6 / -3.5 | 0 / 0.71 % |
| 1 | 32 | 32 | -20.1 | -7.5 | -12.3 | -1.5 | -9.1 / -3.5 | 0 / 0.68 % |
| 1 | 64 | 32 | -23.5 | -6.9 | -17.9 | -1.6 | -17.3 / -3.5 | 0 / 0.02 % |
| 1 | 96 | 32 | -27.7 | -7.2 | -19.6 | +1.1 | -24.4 / -4.9 | 0 / 0 |
| 1 | 127 | 32 | -32.4 | -8.1 | -18.6 | +5.7 | -27.5 / -4.5 | 0 / 0 |
| 3 | 0 | 32 | -10.8 | -3.9 | -2.7 | +1.8 | -3.5 / -3.5 | 0.19 / 2.32 % |
| 3 | 32 | 32 | -16.7 | -4.1 | -9.5 | +0.4 | -6.2 / -3.5 | 0 / 1.66 % |
| 3 | 64 | 32 | -20.6 | -4.0 | -16.2 | -0.5 | -14.6 / -3.5 | 0 / 0.45 % |
| 3 | 96 | 32 | -24.2 | -3.7 | -19.1 | +1.5 | -22.2 / -3.7 | 0 / 0 |
| 3 | 127 | 32 | -28.5 | -4.1 | -18.5 | +5.7 | -27.1 / -4.2 | 0 / 0 |

At GAIN 127, three voices, the same drums: GAIN now tops out at +12 dB (GAIN/32) instead of +24 dB ((GAIN/128)^2 x 16), so the share of samples at the ceiling, with the input gain of this commit's predecessor / now:

| DCAY | 0 | 32 | 64 | 96 | 127 |
|---|---|---|---|---|---|
| at the ceiling, GAIN to +24 dB | 34.3 % | 27.1 % | 31.2 % | 75.4 % | 84.8 % |
| at the ceiling, GAIN to +12 dB | 14.6 % | 10.8 % | 10.4 % | 19.5 % | 43.7 % |
| noise, the ring to the dry | +6.6 / +4.3 dB | +6.6 / +4.4 | +6.7 / +4.4 | +6.7 / +4.6 | +6.7 / +4.5 |

(The noise row: +24 / +12 dB GAIN; the noise ring is soft-clipped at both, so it rises only 2 dB.)

The input gain went from (1 - r)^0.75 / 4 to 0.157 (1 - r)^0.45 with up to 2 dB less below DCAY 32. On noise the ring now sits 3.7-4.1 dB under the dry at every DCAY with three voices (it fell by 18 dB across DCAY before); one voice is about 4 dB quieter, as its eight partials share one voice's energy. Not level with the dry: a ring that loud drove these drums (peaks near -1 dBFS) through the soft clip, whose ceiling is -3.5 dBFS, on 4.1 % of samples at DCAY 0 (0.167 (1 - r)^0.45, noise -1.6 to -3.6 dB) and 5.2 % with (1 - r)^0.5 / 4; 0.6 kept the drums cooler but let noise fall 10 dB across DCAY. The drum ring now runs 2.3 % / 1.7 % / 0.5 % into the ceiling at DCAY 0 / 32 / 64 with three voices at GAIN 32, none from 96. At GAIN 127, 12 dB hotter than the dry's level, hot drums still reach the clip (table above).

### MIX

The guide's check, `compare` on the plan's noise render at MIX 0, 32, 64, 96, 127, level step to step:

| setting | before | now |
|---|---|---|
| default (DCAY 64, GAIN 32, three STRNG voices) | -4.94, -6.68, -7.99, -1.85 dB | -2.25, -1.63, -0.62, -0.10 dB |
| dearest (see below) | -4.95, -6.83, -9.56, -3.63 dB | -4.26, -4.77, -3.09, -0.49 dB |

At the dearest setting the ring is the dry's level plus GAIN 127's +12 dB, soft-clipped, about 3-4 dB under the dry on this noise: the dry's fall outruns the ring's rise until MIX 96. With GAIN reaching +24 dB the steps were -0.08, -0.36, -0.20, -0.06 dB. The default setting is the guide's check and passes.

### fx:audit

`npm run fx:audit` (plan `--tail 20`), each signal rendered in dsp_host through this source at the manifest's dearest setting (PTCH 60, CHRD MAJ7, DCAY 127, TONE 127, GAIN 127, MIX 127, COLUN on, TYPE BELL, four voices):

| signal | out dBFS | harmonics | aliasing | residual | DC dBFS | rails | verdict |
|---|---|---|---|---|---|---|---|
| tone-1100hz-12db | -35.1 | -85.7 | -22.4 | -15.3 | -125.8 | 0 | FAIL |
| tone-1100hz-1db | -24.1 | -69.8 | -22.4 | -15.3 | -107.3 | 0 | FAIL |
| tone-2701hz-12db | -37.7 | -87.8 | -87.2 | -12.3 | -119.5 | 0 | ok |
| tone-2701hz-1db | -26.7 | -75.1 | -88.8 | -12.3 | -117.4 | 0 | ok |
| tone-5301hz-12db | -41.3 | -90.3 | -71.3 | -15.7 | -122.2 | 0 | ok |
| tone-5301hz-1db | -30.3 | -82.2 | -71.5 | -15.7 | -108.4 | 0 | ok |
| tone-9102hz-12db | -44.9 | -95.0 | -84.5 | -14.6 | -114.8 | 0 | ok |
| tone-9102hz-1db | -33.9 | -102.5 | -90.9 | -14.5 | -108.1 | 0 | ok |
| idle | after the input stops: digital silence | | | | | | OK |

The 1.1 kHz "aliasing" is the eight partials' ring landing on fold-back bins (the same at -12 and -1 dBFS, which a linear ring does and a nonlinearity does not; every earlier version measures -22.4 to -22.7 dBc). With GAIN reaching +24 dB the clip's harmonics reached -45.7 dBc on the -1 dBFS 1.1 kHz tone; at +12 dB, -69.8 dBc. The plan needs `--tail 20`: with 12 s a ten-second ring at GAIN's top had not finished.

The same with DCAY 0, so only the soft clip is left (plan `--tail 12`), GAIN reaching +12 dB: every tone ok (harmonics -49.7 / -26.6 dBc at 1.1 kHz, -55.0 / -32.5 at 2.7, -62.1 / -39.9 at 5.3, -117.7 / -126.7 at 9.1; aliasing <-140 / <-140, -102.2 / -122.5, <-140 / <-140, -69.2 dBc at -12 / -1 dBFS) except the 9.1 kHz tone at -1 dBFS: -47.1 dBc, the cubic's third harmonic (27.3 kHz) folded to 16.8 kHz. With GAIN reaching +24 dB it was -21.3 dBc there and 1.1 / 2.7 / 5.3 kHz at -1 dBFS failed too (-52.4 / -41.6 / -29.9 dBc), as the tone ran into the hard limit before the cubic. The tone enters the clip at about 0.9 of its range now, inside the cubic: a soft clip that compresses this much makes this much third harmonic, and at 9.1 kHz it lands above Nyquist. Simulated for the case: first-order antiderivative anti-aliasing -33 dBc at the cost of a two-tap average on the whole ring (-0.6 dB at 5.3 kHz, -1.9 dB at 9.1); 2x oversampling with 23-tap half-bands -46 dBc at about 50 instructions a sample. Neither is used.

`compare` on the noise render, each knob at its two ends with the rest at the dearest setting: every knob differs (PTCH +29.6 dB, CHRD -7.6 dB, DCAY -3.8 dB, TONE -12.3 dB, GAIN from silence, MIX -0.7 dB, COLUN +3.1 dB, TYPE -5.8 dB, VOIC -1.0 dB) except SCALE, identical because COLUN is on and SCALE works with COLUN off only.

## Performance

0.1.3: `verify.py`'s dsp_host meter reads 195.4 executed instructions/sample at the dearest block, a note in a key with a trig split (25 December 2026). 0.1.2's 191.4 below is from the pitch gate's last setting, not its dearest block; 0.1.3 reads 189.8 there. The module is 501 words of code and a 472-word P table (973 DSP words), 91 state words.

0.1.2: `verify.py`'s dsp_host meter reads 191.4 executed instructions/sample at the worst block (24 December 2026). The sample loop is rewritten: 166 words instead of 232, and most of its waits are gone. The module is 813 words of code and the 667-word P table (1,480 DSP words), 91 state words.

0.1.1: `verify.py`'s dsp_host meter reads 251.9 executed instructions/sample at the worst block (27 November 2026). The ring's mix gain now glides 1/64 a sample toward MIX's, six instructions in the sample loop, and snaps onto it within 64 LSB once per call; the record's matched bench below adds 6.94 a sample to 0.1.0's. The module was 873 words of code and the 667-word P table (1,540 DSP words), 91 state words.

0.1.0: dsp_host meter, executed instructions/sample at the worst block, GAIN at 127, nine settings each with a trig split at frame 1, 7 and 15 and without: 250.8 at worst (four STRNG voices of 5TH around note 118 in C MAJ, DCAY 126, split), 249.6 without a split; four BELL voices of MAJ7 snapped to Colundi 248.7 and 247.5; one BAR voice 246.0 and 244.8. The constant-power mix costs four instructions a sample less than the old crossfade, MIX and TONE are set once per block. Before this table and mix: 255.1 and 252.1. The sample loop runs eight partials at 18 cycles each; one partial is retuned per block. The module was 844 words of code and a 667-word P table (1511 DSP words; 1851 before the short table), 89 state words. The Colundi search walks the table in address registers; a note's theta, the decay and TONE cost more per block than a lookup did.

### Worst case against stock (evidence/performance.json)

`npm run perf:audit -- check sdk/octatrack/modules/resonator/evidence/performance.json` passes; the record is stamped on the source it was measured on, 0.1.3-experimental, measured again on 25 December 2026 (not on a unit).

- **Static bound:** by the rule of `tools/build/cycle_count.py` (a cycle a word), counted by hand from the assembler listing because the tool refuses a nested loop, the per-sample loop `rzframe` is 84 words plus 6 x 14 for modes 1 to 6: 168 cycles a sample (166 in 0.1.2, 232 in 0.1.1, 225 in 0.1.0), no branch. Per block: 16 x 172 for the loop (4 more for the inner `do`), plus every code word outside it charged as often as a call can enter it, the seven-step Colundi search and the five-step kernel loop charged seven and five times, and 4 cycles for each branch, call, return and `do`: 773 per call (984 in 0.1.2, 981 in 0.1.1, 959 in 0.1.0). Two calls per block cover a trig split: 16 x 172 + 2 x 773 = 4,298 cycles a block, 17,192 for four instances on a core (0.1.2: 18,496, 0.1.1: 22,696), against a budget of 49,920. Every knob end and branch is inside the bound: COLUN, VOIC 1-4, every TYPE and SCALE are branches of the same per-call path.
- **Measured, matched against stock:** `benchmark_reverbs.run` as `benchmark_stock_dsp.py` runs it (one instance per core at positions 0 and 4, 4,096 blocks of 16 frames, the null stub's peak subtracted), on a private native image built from this source by `build_bus` (Resonator's 973 words in the space of SPRING REV and PLATE REV), through the stock benchmark's cases: fixed knobs, its moving-knob pattern and a trig split at every position 1-15, plus the dearest settings and the corners of COLUN, VOIC, TYPE, SCALE and PTCH (0, 118, 127), with and without a split: 249 cases (0.1.1 and 0.1.0: 106 of these). On the 0.1.2 source the same run gives 0.1.2's figures below again. Executed instructions in dsp_host, not chip cycles; no stalls modelled.

| Effect | Worst, with trig splits | Worst, unsplit |
|---|---|---|
| Resonator 0.1.3 | 191.25 (moving knobs, split at 1) | 189.50 |
| Resonator 0.1.2 | 194.75 (moving knobs, split at 1) | 193.06 |
| Resonator 0.1.1 | 254.75 (moving knobs, split at 1) | 253.56 |
| Resonator 0.1.0 | 247.81 (moving knobs, split at 1) | 246.62 |
| SPRING REV (the reference) | 314.19 | 257.50 |
| DARK REV | 242.38 | 193.25 |
| DJ EQ (the dearest stock effect) | 330.94 | 293.38 |

The stock figures reproduce `benchmark_stock_dsp.py` on the owner's OS 1.40C exactly (unsplit). Resonator 0.1.3 is 0.61 of SPRING REV's worst (0.1.2: 0.62, 0.1.1: 0.81, 0.1.0: 0.79). The table counts what an effect runs above the empty effect NONE, which itself runs 67 instructions a block. With them Resonator's worst block executes 3,127, 195.44 a sample, within the 196 its package declares (`--cycles 196 --cycles-kind executed`). That is the most any setting runs: 98,784 note settings and 100,352 Colundi settings that reach every branch, each on all eight partials, with a split at 1 and without, peak at the same 3,127 (Colundi: 3,092). Unsplit it is 3,099, the cycle record's 193.63. `verify.py` fails above 196; it reads 195.4 there, without null subtraction, and 189.8 at the pitch gate's last setting, the older versions' figure (0.1.2: 191.4, 0.1.1: 251.9, 0.1.0: 250.8).
- **Stress:** four Resonators per core behind DJ EQ, 2 s in dsp_host: no hang, no clobber, no write outside its own block (0.1.3: peak 2,082.6 instructions a sample per core for the whole chain; 0.1.2: 2,095.8 instructions a sample per core for the whole chain; 0.1.1: 2,336.3; 0.1.0: 2,308.6).

## Memory

0.1.3, from the native card build (`build_bus` on OS 1.40C, Resonator in the space of SPRING REV and PLATE REV: 973 of 1,657 words on each payload, 684 free; 0.1.2: 1,480, 177 free; 0.1.1: 1,540, 117 free; 0.1.0: 1,511, 146 free), reconciled with the build map. `tests.qualification.memory` lists the USB package's regions instead (after the table).

| Region | Space | Size | Scope |
|---|---|---|---|
| Program payload A: 472-word table and 501-word code | DSP P | 973 words (2,919 bytes) | once per core |
| Program payload B: the same | DSP P | 973 words (2,919 bytes) | once per core |
| Used and initialized X state, r7 + 0..0x5a | DSP X | 91 words (273 bytes) | per instance |
| The rest of the 256-word X block an FX instance gets | DSP X | 165 words (495 bytes) | per instance, unused |
| System stack: four entries of two words on each core (the sample loop's `do` and the one inside it) | DSP X | 16 words (48 bytes) | shared |
| Cloned FX descriptor (416 bytes), five label formatters for CHRD, COLUN, TYPE, VOIC and SCALE (1,372 bytes) and the wide-dial helper (116 bytes) | ColdFire flash | 1,904 bytes | shared |

768 bytes per instance, 7,790 shared, 13,934 for the eight instances claimed (0.1.2: 10,820 and 16,964; 0.1.1: 11,180 and 17,324; 0.1.0: 11,006 and 17,150). No allocator buffer, no Y memory, no scratch outside r7, no ColdFire code per frame. DSP sizes are logical 24-bit words.

The USB package's header gives 973 program words a core, 91 state words an instance and 2,204 bytes of ColdFire code and data, no bss: 273 bytes per instance, 5,123 shared, 7,307 for eight instances (0.1.2: 1,480 words, 6,644 and 8,828). `tests.qualification.memory` still records 0.1.1's, from package `e2ff22f7`: 1,540 words, 6,824 shared, 9,008 for eight. The package replaces the card build's ColdFire share and is not counted on top of the table; the X block's unused rest and the stack are as in the table.
