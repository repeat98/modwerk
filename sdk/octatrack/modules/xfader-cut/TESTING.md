# Xfader Cut testing

What ran, on which build, and what it showed. Emulator and hardware results are kept apart; "not tested" means exactly that.

Five builds are named here:

- 0.2.0: package SHA-256 `f5fab4aa…`, 1,016 bytes.
- 0.2.1: SHA-256 `fc5676b83e8ece0375e45b6c4599e133c6deedba968f0ac7ea51ea8e73cf8e49`, 1,368 bytes. The cut's rules are the same, and it rests while no star is set.
- 0.2.2: SHA-256 `1af91b0d563fa9c62fa36ae740d8f376130315061ed5aabe2cd3fb9001af6a05`, 1,432 bytes. With a star on either side the track is full between the ends, whatever the two values are; 0.2.1 played the louder of the two there, so MIN* on both sides was silent everywhere. XVOL's knob has its own pictures for the stars.
- 0.2.3: SHA-256 `a52241c27b37e33d5568ce831a4d84e345294bfa6e2081afb920b3d1eeaf662d`, 1,496 bytes. Only the code in the audio frame changed, to do the same for less; the gestures, the stored values, the text and the knob are 0.2.2's code. What was repeated on it is under "0.2.3 against 0.2.2". Results further down name the version they were taken on.
- 0.3.0, this folder: SHA-256 `8c13de503057fe6ac6786725b767b8930b72c025825e0a85acb460de42a096a2`, 1,900 bytes. It draws where the track is cut in the box of XVOL and XLV. Nothing else changed.

## Host

`python3 -B verify.py` passes, `unit.s` assembled: the nine guarded stock sites, the one hook, the constants and the symbols. `npm run module:doctor -- xfader-cut`: the experimental lines are green, the compatibility check beside every other active module included.

## 0.3.0: the picture of the cut (30 and 31 December 2026)

**What changed.** Only the drawing: XVOL's knob in a held scene's box, and the XLV box. Assembled and compared with 0.2.3, the code of the audio frame, the check for stars, the gestures and the text is the same, instruction for instruction. So the results of 0.2.3 for the cut, its cost in the audio frame and its worst case hold for 0.3.0. The stored values are the same too.

**In the emulator** (`ot_emu`, development twin 9c07f49a), 30 and 31 December 2026, not hardware evidence:

- Every check below was run again on 0.3.0 on 31 December: POST 26, PRE 25, resting 19, saving 5 and 6, scenes and Parts 66. In the first run one of the 66 failed, a level that is read only once there, and such a read can fall in the moment stock writes it; with every level read nine times all 66 pass, on 0.2.3 and on 0.3.0, and none of the 342 readings differs.
- XVOL and XLV, 13 settings of the two scenes each, from screenshots: no star anywhere gives stock's knob and stock's letters; with a star the line drops at A, at B or at both ends, as the table under Controls in the README says; MAX* and MAX give a line with no drop.
- 18 more screens with MIN* on scene B for both volumes. The XLV box has the picture on the AMP, SRC, LFO and FX1 pages. Nothing of it shows with no scene held, with encoder F or LEVEL turned, with a trig held, or on a track without a star. It follows a scene picked while SCENE B is held. With scene B muted it still draws the scene as set. None of this changed a stored lock or the track's own XVOL.
- One drawing of the box, counted in instructions: XVOL 497 to 731 (0.2.3 about 575), XLV 410 to 1,099 (365 to 485). While a scene is only held, nothing is drawn again.

**On the unit**, 30 December 2026, the MKII and twin of the runs below, a timed RAM test of this same package, nothing kept:

- By its owner: the picture shows as it should and the cut works ("Yes, both work").
- CPU meter while playing, medians of six readings that spread by up to about 7.5 points: T1 72.0 with no scene held, 74.2 held, 72.3 with LEVEL turning; T2 71.8, 71.8 and 71.8 with encoder F turning. No cost to be seen above that spread.

**On the unit, 31 December 2026**, the same package, MKII and twin, timed RAM tests, nothing kept:

- **The test procedure**, 314 s, bank B empty: steps 1 to 4 and 6 to 10 pass; step 5 was left out (`--no-emulator`). Step 7: no crash, stall or skipped track in 12 Part switches. Step 8: 2,400 operations in 122 s, 258 pattern changes, passed (seed 474454382). Step 9, no star: 0.0 points of the frame interrupt, -0.3 of the CPU meter.
- **Cost with stars**, 0.3.0 and 0.2.3 in turn on the bank described under "A stress test and the cost with stars set", three readings of 8 s a state, the fader between the ends:

| Version | Frame interrupt | Longest frame | CPU meter |
|---|---|---|---|
| 0.3.0 | 42.7 % to 44.6 %, +1.9 | 91.8 % to 92.7 % | +1.1 |
| 0.2.3 | 42.7 % to 44.7 %, +2.0 | 92.0 % to 92.7 % | +1.1 |
| 0.3.0 | 42.6 % to 44.6 %, **+2.0** | 93.0 % to 95.0 % | +1.0 |
| 0.2.3 | 42.7 % to 44.7 %, +2.0 | 92.4 % to 93.0 % | +1.4 |

- **One reading left out of that table:** taken straight after the soaks, before the Part was reloaded, 0.3.0 added 2.9 points (45.0 % to 47.9 %, longest frame 99.9 % to 102.3 %, no render skipped). The soak had changed levels, effects and mutes by then, and 0.2.3 was not read in that state, so the two cannot be compared there.
- **The soak with a star on every track** (seed 578402966, 238 pattern changes), twice: passed, no crash, stall, loader error or skipped render. In the second run the eight track levels (XLV) were read 4,782 times together with the fader and the locks: of 4,701 readings in which the fader stood still, none was wrong (688 at the A end, 1,194 at the B end, 2,819 in between). During that run, with its constant reading, the unit noted once that the CPU meter stood at 90 % or more for a second; the soak's own highest reading was 93.3 %. The first run, read once a second, had no such note and reached 88.8 %. There the levels were read apart from the fader, and 1 of 119 did not match it, as in the first run of 0.2.3; the second run was made to settle that.
- **The same soak without the module:** highest CPU reading 88.0 %. Longest frame 102.2 %, against 116.8 % and 107.0 % in the two runs with it. This peak differs from run to run (111.5 % without the module in an earlier run, further down). Frame interrupt over the run 46.0 % without, 47.9 % and 50.4 % with it.
- **The picture:** T1 with XVOL MIN* on A shows the line rising after the A end, and with XLV MIN* on B the line falling at the B end, read from the unit's screen while playing.
- Bank B was put back; it differs from a copy made before in one flag byte at its end. The project was not saved.

Not repeated on 0.3.0: listening to the cut at length, recorders and CUE, two Parts that both cut, and opening a project without the module. The code of the audio frame and the stored values are 0.2.3's.

## 0.2.3 against 0.2.2 (30 December 2026)

**Same results, host.** The audio frame's routine of both versions, assembled, was run in a small ColdFire interpreter on the same memory: 98,400 cases over all 25 pairs of lock values on every slot, random mixes of stars, plain values and values no version stores, all 128 fader positions, each of the three states the routine keeps, scenes muted or not, both frame halves. Every byte written, every register handed back and the kept state were the same. Eleven mistakes put into the new code on purpose were all found.

**Same behaviour, emulator** (`ot_emu`, development twin 9c07f49a). Every check below was run again on 0.2.3 and passes: POST 26, PRE 25, resting 19, saving 5 and 6, scenes and Parts 66.

**On the unit**, the same MKII and twin as below, timed RAM tests, nothing kept:

- **The test procedure**, 317 s, bank B empty: steps 1 to 4 and 6 to 10 pass; step 5 was left out (`--no-emulator`). Step 7: no crash, stall or skipped track, 12 of 12 Part switches ran their effects, DSP peaks 416 and 503 per mille. Step 8: 2,400 operations in 122 s, 258 pattern changes, passed (seed 723495413). Step 9, no star: 0.0 points of the frame interrupt, -0.1 of the CPU meter.
- **Cost with stars**, both versions one after the other on the bank described under "A stress test and the cost with stars set", three readings of 8 s a state, the fader between the ends. Each figure for 0.2.3 was read twice, with the same result:

| Version | Frame interrupt | CPU meter |
|---|---|---|
| 0.2.2 | 42.7 % to 46.4 %, +3.7 | +2.0 |
| 0.2.3 | 42.7 % to 44.7 %, **+2.0** | +1.4 |

- **No star in the bank**, trigs on all eight tracks: 0.0 for both. One case is not at rest: play a pattern whose scenes have stars, then start one without a single trig in another bank. Stock goes on with the scenes that played before, so their stars play on and the module works: +1.3 with 0.2.2, +0.8 with 0.2.3.
- **The soak with a star on every track** (seed 578402966, 238 pattern changes), twice with 0.2.3 and once with 0.2.2: passed, no crash, stall, loader error or skipped render. In the first run the levels were read about once a second, apart from the fader, and 3 of 119 did not match it; so the second run read them more strictly. There the eight track levels (XLV) were read 4,407 times together with the fader and the locks: of 4,363 readings in which the fader stood still, none was wrong (651 at the A end, 1,092 at the B end, 2,620 in between). In the run of 0.2.2 two of 4,436 did not match, each with the cut of the opposite end; the values are read one after the other, so a scene or fader move in between can do that.
- **By ear**, by its owner: T1 with XLV MAX* on A and MIN* on B is cut only at the B end, T2 with XVOL MIN* on A and MAX* on B only at the A end ("both cut").
- Bank B was put back afterwards; it differs from a copy made before in one flag byte at its end.

**Later the same day**, the same package, MKII and twin, bank B again:

- **Recorders and CUE:** all 13 takes under "Recorders and the CUE output" were taken again, read from the waveform in the audio editor, with the results in that table.
- **Cost with stars, parameter locks and LFOs:** the eight-track bank with a star on every track in both scenes, and on each track two VOL locks and LFO 1 on XVOL at depth 127. `device:price`, three readings of 8 s a state, twice: 44.7 % to 46.8 %, **+2.1** both times, CPU meter +1.3. No render skipped. XVOL itself takes no parameter lock: on the AMP page encoder F does nothing without a scene held.
- **An LFO on XVOL opens a PRE cut.** In that bank, playing, XVOL of tracks with MIN* at their end moved with the LFO (0 to 127 at the widest), while XLV of the tracks cut there by LEVEL read zero in every one of 60 samples at each end. Without the module, T1 with plain MIN on XVOL at its end moved the same way (61 to 127 in 80 samples): stock adds the LFO after the scenes.
- **A change between two Parts that both hold a star:** B01 on Part 1 with XVOL MIN* on B, B02 on Part 2 with XVOL MIN* on A, T1 with two VOL locks and an LFO on its pitch. Switched while playing, four times: XVOL read 0 at the starred end only and 127 at the other end and in the middle, each time. By ear, by its owner: T1 is cut only at B on B01 and only at A on B02 ("both cut").
- Bank B was put back; it differs from a copy made before in two flag bytes.

Not repeated on 0.2.3: opening a project without the module. The stored values are the same.

## Emulator (29 December 2026, not hardware evidence)

`ot_emu` on a development build of the base from main at 1addb0f056 (MAIN.raw SHA-256 60c9b0f0…), the package running as a timed test, a sequence playing on T1 and T2. Keys and encoders are pressed and turned as on the panel; the levels are read from memory, so nothing was listened to.

POST (XLV), 26 checks, all passing:

- MAX stays for three clicks and the fourth gives MAX*; the same for MIN*. One click back returns to MAX or MIN.
- MAX* on A and MIN* on B: silent at the B end, 127 at the 124 other positions. MIN* on A and MAX* on B: silent only at the A end. MAX on A and MIN* on B cut the same.
- Without a star, MAX and MIN fade over the whole fader; with both stars taken off again the fade is the same as before them, position for position.
- B cuts at 2; wavering to 3 does not reopen it, 4 does. A cuts at 127; wavering to 126 does not reopen it, 125 does. Jumps from end to end work.
- At 0, 1, 2, 64 and 127 the level stock sends to the DSP read 0 or 127 as expected in all 15,000 readings. The word it is copied from holds stock's blend for a moment in each frame, before the hook runs.
- Two tracks set opposite ways swap at the ends and both play in between. The other tracks and the inputs are untouched.
- Muting scene B opens the track at the B end; unmuting silences it again.

PRE (AMP XVOL), 25 checks, all passing: the same gestures and cuts, and

- without a star, the fade equals the one read on the same base without the module, at all 128 positions;
- the track level (XLV), AMP VOL and T3 to T8 are untouched;
- every track's own XVOL stays 127, also after turning encoder F with no scene held.

Resting (0.2.1), 19 checks, all passing: with no star stock's bytes are back at 0x4000cf40; setting MIN* wakes it; it rests again after the last star is gone; a star that turns up in another Part of the bank, or in the playing Part's locks, wakes it.

The POST and PRE checks were run again on 0.2.1.

Scenes and Parts (0.2.1 and 0.2.2, `ot_emu` with its DSPs running, a sequence playing on T1; keys pressed as on the panel):

- PRE and POST stars on one track at once: POST cuts at the A end, PRE at the B end, open in between.
- Scene copy and paste bring a star into an empty scene, and it cuts at once. Scene clear takes it out and the track is open again. The scene's rows come out byte for byte the same.
- MIN* on both sides: silent at both ends and full in between on 0.2.2; silent over the whole fader on 0.2.1.
- Part changes while playing, 24 in a row included, with the fader resting at an end: each Part's own cut is there straight away, and a Part without a star fades as without the module. A star set in Part 2 leaves Part 1 alone.
- Part SAVE, then changed, then RELOAD: all 16 scenes come back and cut as before.
- A pattern change that brings another Part brings its cut.
- With every star cleared it rests; a Part RELOAD that brings stars back wakes it.

Saving: stars set on T1, SAVE PROJECT, changed, RELOAD PROJECT. The stars come back from the card and cut as before, for POST (5 checks) and PRE (6).

The scene and Part checks were run again on 30 December 2026: 66 of 66 pass.

0.2.2, 30 December 2026. All the checks above were run again on it and pass: POST 26, PRE 25, resting 19, saving 5 and 6, scenes and Parts 66. New ones, all passing, for a report from the unit that copying a scene broke the cut, "even on the original scene":

- PRE MIN* on T1 in scene 1, copied to scene 2, with scene 9 on B. The copy cuts as the original does, and so does the original afterwards.
- Scene 1 on A with its copy on B, and the copy on both sides: T1 is cut at each end and full in between. On 0.2.1 it was silent everywhere, which is what the unit held when the report was made: SCENE A and SCENE B both on scene 1.
- MIN* on A and MIN on B: cut at both ends. MIN on both, and MAX and MIN, with no star: stock's silence and stock's fade.
- XVOL's knob, from screenshots with SCENE A held: flat to the left for MIN*, flat to the right for MAX*, and stock's pictures for MIN, MAX and no lock.

## The test procedure in the emulator (29 and 30 December 2026, not hardware evidence)

`npm run test:procedure -- xfader-cut`, package `fc5676b8…`, development twin 9c07f49a (base 0.8.13 from main at 1addb0f056). Steps 1, 3 and 4 pass. The scripted unit pass (step 7) does not pass in the emulator, so steps 8 and 9 did not run there; all of them passed on the unit (below):

- On the runner's own session (no DSPs) Part 2 does not become active and a DSP stall is logged. Bar LED 0.1.0, a published module, fails the same way there.
- On a session with the DSPs running, all 12 Part switches run their effects. Two complaints are left. "core1 peaked at 1000 per mille" is the emulator's meter (docs/TEST_PROCEDURE.md); Bar LED reads the same.
- "The loader rolled back 1 transaction(s)" came in 9 of 10 runs with Xfader Cut and 4 of 9 with Bar LED. It is not Xfader Cut's alone, and the module touches no effect loading, but these runs do not rule out that it makes it more frequent. In 20 more runs on an overloaded computer neither module had it, so it depends on timing. On the unit, at full speed, the same counter stayed at 0 (below).

## On the unit (29 December 2026)

One MKII, OS 1.40C, reported by its owner, jonathanwardle1992-beep. For 0.1.0 and 0.2.0 the base was a RAM-booted development build with the shared hooks of repeat98/modwerk#3034 merged, not a released one. Every run was a timed test that removes itself; nothing was kept or flashed.

- **POST**, version 0.1.0 (the same POST rules, before PRE was added; package 4b8b75e0…): a clean cut at both ends, "every time". With the fader sent to positions 1 and 2, the track level read zero in 18 of 18 readings. The 45-minute run ended by itself with no crash, stall, freeze or skipped track logged.
- **PRE**, version 0.2.0: delay tails ring out after the cut ("Yes, they ring out"). T1 had MIN* on A, T2 MIN* on B, with no lock on the other side and XLV without stars. The 45-minute run ended by itself with no crash, stall, freeze or skipped track logged. A log read the levels about every 1.6 seconds: of 12 spells with two or more equal readings, 11 showed the cut expected at that fader position. The twelfth, at 127 during fast moves near the A end, showed T1 cut in one of its two frame buffers and open in the other; the log reads the values one after the other, so it cannot tell a moving fader from a miss.
- **0.2.1**, on development twin 9c07f49a of the base from main: the same PRE settings cut as cleanly as before, with the echoes ringing out ("Yes, same as before"). The 30-minute run ended by itself with no crash, stall, freeze or skipped track logged.
- **0.2.2**, 30 December 2026, on development twin 9c07f49a: PRE and POST stars on one track. T1 had XVOL MIN* in scene 1 on A and XLV MIN* in scene 10 on B: cut at both ends, playing in between, with echoes ringing out at the A end and stopping at the B end ("works as expected"). Read from the unit afterwards: each lock was in its own scene only, and with the fader resting at 2 T1's track level read zero.
- **0.2.2** again, the same day, by its owner: XVOL's knob shows MIN* and MAX* as it should; a scene and its copy on opposite sides cut at both ends; Part changes, and parameter locks and LFOs on a track with a star, "ok". Read afterwards, Part 2 held no star, so a change between two Parts that both cut has been checked in the emulator only.
- The 45-minute run of that second listening test ended by itself with no crash, stall or skipped track. The unit's log noted the CPU meter at 90 % or more for 1.5 s, once, 6½ minutes in, while its owner was playing; no fault came with it and the cause was not looked into.
- Two earlier POST builds cut the B end only at position 0. That fader rests at 1 or 2, so B often did not cut: the reason the B end is 0 to 2.

## Cost on the unit (29 December 2026)

`device:price` on the same MKII, on development twin 9c07f49a of the base from main at 1addb0f056 (RAM boot, nothing flashed): pattern A01 with trigs on all eight tracks, T2 muted, stock effects, three readings of 8 s a state. Without the module the frame interrupt read 42.5 %. No render was skipped.

| Version | Scene | Frame interrupt | CPU meter |
|---|---|---|---|
| 0.2.0 | no star | +0.8 | +0.4 |
| 0.2.0 | PRE MIN* on T1 and T2 | +2.9 | +1.7 |
| 0.2.1 | no star | 0.0 | +0.2 |
| 0.2.1 | PRE MIN* on T1 and T2 | +2.9 | +1.7 |

0.2.0 was over the 0.2 limit at rest, which is why 0.2.1 rests: `ev_in_use` answers 0 while the bank's four Parts hold no star, and the base puts stock's bytes back at 0x4000cf40, the module's only site in the audio frame. On the unit the site held stock's bytes with no star and the module's jump as soon as a star was set.

## The test procedure on the unit (30 December 2026)

**0.2.2** (`1af91b0d…`), run the same way as 0.2.1 below, on the same MKII, twin and empty bank, 314 s:

- Steps 1, 3, 4 and 6 to 10 pass. Steps 2 and 5 as below.
- Step 7: no crash, stall or skipped track; 12 of 12 Part switches ran their effects; with everything at once the DSPs peaked at 418 and 504 per mille.
- Step 8: 2,400 operations in 122 s, 238 pattern changes, passed (seed 578402966).
- Step 9, at rest: 0.0 points of the frame interrupt and +0.1 of the CPU meter (21.3 % and 34.9 % before), 0 skipped.
- Loader counters after it: rollbacks 0, errors 0, rejected 0; no new crash or stall record; stock's bytes back at the sites read.
- No star was set in that bank, so it rested throughout, as 0.2.1 did.

**0.2.1:**

`npm run test:procedure -- xfader-cut --package … --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --scene "B01, Part 1, stopped"`, 311 s, on the same MKII. Package `fc5676b8…`, development twin 9c07f49a (base 0.8.13 from main at 1addb0f056), loaded into RAM; the released base itself takes no development requests. The bank was empty: no trigs, stock effects.

- Steps 1, 3, 4 and 6 to 10 pass. Step 2 is left to the doctor for a draft; step 5 was run on its own (above).
- Step 7: no crash, stall or skipped track; 12 of 12 Part switches ran their effects; with everything at once the DSPs peaked at 338 and 428 per mille.
- Step 8: 2,400 operations in 122 s, 299 pattern changes, passed (seed 208180403).
- Step 9, at rest: 0.0 points of the frame interrupt and 0.0 of the CPU meter (21.3 % and 34.7 % before and after), 0 skipped.
- After it all the loader's counters read rollbacks 0, errors 0, rejected 0; the crash and stall records are the ones from before.
- No star was set in that bank, so the module rested throughout: this shows it does no harm installed, not how it behaves under a soak while cutting.

## A stress test and the cost with stars set (30 December 2026)

0.2.2 (`1af91b0d…`) on the same MKII and twin, timed RAM tests. Bank B: four trigs on each of the eight tracks in B01 to B04, stock effects, T2 muted at the start. A star on every track in all 16 scenes, set with the knobs in scenes 1 and 9 and copied with the panel's scene copy and paste: scenes 1 to 8 have XVOL MIN* on the odd tracks and XLV MIN* on the even ones, scenes 9 to 16 the other way round. So with one of each on A and B every track has a PRE star on one side and a POST star on the other.

- **Cost**, `device:price`, three readings of 8 s a state, the fader between the ends: frame interrupt 42.7 % without the module and 46.4 % with it (**+3.7**), CPU meter 67.7 % and 69.6 % (+1.9), longest frame 92.3 % and 94.0 %, 0 renders skipped.
- **`octatrack-soak.mjs`**, 2,400 operations in 122 s, seed 578402966, 238 pattern changes, with crossfader moves and scene changes among them: passed. No crash, stall, loader error or rollback, 0 renders skipped.
- **The cut during it**, read about once a second: a track level (XLV) was at zero in 17 of 17 samples with the fader at the A end, 33 of 33 at the B end and 0 of 70 in between. The module was in the audio frame in all 120.
- **After it**, still playing, the fader sent to both ends and the middle: XVOL and XLV of all eight tracks were as set, each time.
- **The same soak without the module:** longest frame 111.5 %, against 111.2 % with it, so that peak is the soak's own. Frame interrupt over the run 46.0 % without and 50.0 % with it.
- Afterwards Part 1 was reloaded and the trigs taken out. The bank then differed from a copy made before in one flag byte at its end.

## Recorders and the CUE output (30 December 2026)

0.2.2, and 0.2.3 with the same results, on the same MKII and twin, bank B: four trigs on T1, XVOL MIN* on A and XLV MIN* on B, T8's recorder taking one bar while playing. Read from the waveform in the audio editor, not heard. For CUE, T1 was cued and the recorder's source was CUE.

| SRC3 | Between the ends | XVOL MIN* at its end | XLV MIN* at its end |
|---|---|---|---|
| T1 | recorded | silent | **recorded in full** |
| MAIN | recorded | silent | silent |
| CUE | recorded | silent | **in full** |

- A fader moved to the end during the take shows the sound up to there and silence after it, for XVOL with T1 and CUE and for XLV with MAIN.
- With plain MIN on XLV, T1 and CUE are recorded in full at that end as well: stock takes both before the track level, and the module does not change that.

## Worst case, flood and memory (31 December 2026, emulator, not hardware evidence)

0.3.0 (`8c13de50…`) in `ot_emu` on development twin 9c07f49a, measured again in the way described for 0.2.3 below. `npm run perf:audit -- check evidence/performance.json --stamp`:

```
✓ record          coldfire record for xfader-cut@0.3.0-experimental
✓ cycles          worst event 8496 of 96505 cycles (9%)
✓ stock benchmark under the same flood the longest frame interrupt grows by 2.9 us (0.8% of the 362.8 us frame) and idle time falls by 0.6 points vs stock
✓ stress          1000 messages/s at 250 BPM for 15 s, no stuck note, no hang, 0 dropped
```

- **Measured in the frame:** over 16,835 frames the dearest is 531 instructions, the same case as on 0.2.3. The bound, 677, is of the same code.
- **Flood:** as below, and with SCENE B held on the AMP page twice for 1.3 s, so that the picture is drawn under load. Longest frame 50.0 % without the module and 50.8 % with it, mean 27.2 % and 27.6 %. No message lost, no frame skipped, no stall.
- **Memory:** 1,900 bytes of code and data (1,848 and 52), no bss, at most 48 bytes of stack in the frame, the same 82 bytes of stock code replaced at nine sites.

### 0.2.3 (30 December 2026)

0.2.3 (`a52241c2…`) in `ot_emu` on development twin 9c07f49a. `npm run perf:audit -- check evidence/performance.json --stamp`:

```
✓ record          coldfire record for xfader-cut@0.2.3-experimental
✓ cycles          worst event 8496 of 96505 cycles (9%)
✓ stock benchmark under the same flood the longest frame interrupt grows by 4.4 us (1.2% of the 362.8 us frame) and idle time falls by 0.6 points vs stock
✓ stress          1000 messages/s at 250 BPM for 15 s, no stuck note, no hang, 0 dropped
```

- **Bound:** 677 instructions (1,198 on 0.2.2) in one audio frame, the longest path through the assembled `unit.s` with every loop at its fixed count (10 XLV slots, 8 XVOL slots, 8 passes looking for a star). At 16 cycles an instruction that is 10,832 of the 96,505 cycles in a frame. These are instructions priced by a rule of thumb, not chip time.
- **Measured:** the instructions between the jump at 0x4000cf40 and the return to 0x4000cf4a, over 16,835 frames: all 25 pairs of lock values on every slot, scenes muted and not, 8 fader positions, then all 256 with the dearest pair. Dearest 531 (996 on 0.2.2): MAX* on A and MAX on B, the fader at the A end. With a star on every slot between the ends it takes 248.
- **Outside the frame:** the check for stars in the UI tick, at most 703 instructions; one encoder click, at most 55.
- **Flood:** 15 s without the module and with it, the same input: 15,002 three-byte messages, 1,500 clock bytes, eight tracks with a trig on every step, a star in every volume lock of the bank, the crossfader moving every 5 ms, STOP with a note held, PLAY, two Part changes, scenes muted. Longest frame 50.2 % and 51.4 %, mean 27.3 % and 27.8 % (the base's `guard`). No message lost, no frame skipped, no stall. evidence/performance.json has the method.
- On 0.2.2, with the DSPs running, three interrupts of the system's own land between those two addresses in every frame (3,284 instructions); traced one by one, they are not the module's and are not counted above.
- **Memory:** 1,496 bytes of code and data (1,450, 44 and 2 of padding), no bss, at most 48 bytes of stack in the frame, 82 bytes of stock code replaced at nine sites.

## Screens (31 December 2026)

0.3.0: five captures, made the same way as the ones below (media/capture.json): XVOL MIN, MIN* on B, MAX* on A, MIN* on both sides, and XLV MIN*. The lock in memory was 0, 1, 119, 1 and 1. XVOL MIN has no star, and its file is the one of 0.2.3, byte for byte.

30 December 2026, 0.2.2 and 0.2.3:

Four captures from `ot_emu` with the package running, read from the LCD plane with the SCENE key held (media/capture.json): XVOL MIN, MIN* and MAX*, and XLV MIN*. The lock in memory was 0, 1, 119 and 1. Taken again with 0.2.3: the same four files, byte for byte.

## A project with stars, opened without the module (30 December 2026)

**In the emulator** (`ot_emu`, DSPs running). Set by hand with 0.2.2 running: XLV on T1 and XVOL on T2, MAX* on A and MIN* on B. SAVE PROJECT, then the same card opened on two images without the module, development twin 9c07f49a and the official OS 1.40C. On both:

- the project opens and the locks are the ones saved (126, 1, 119, 1); every track's own XVOL is 127;
- both volumes fade over all 128 positions with no cut: XLV from 1 to 126, XVOL from 1 to 119. Plain MIN and MAX, set by hand on the same tracks, run from 0 to 127;
- some readings of XVOL's word caught it while stock was writing it (127, the track's own value, in one of the two halves). It happens on both images, at no particular position.

**On the MKII**, a project saved with 0.2.2 (`1af91b0d…`) running on development twin 9c07f49a: T1 XLV MAX* on A and MIN* on B, T2 XVOL MIN* on A and MAX* on B.

- The saved bank on the card holds all four Parts as they were in memory, byte for byte.
- After a power cycle, on the flashed released base 0.8.13 (`027aa40c…`) with 37 other modules and without this one, the project opens and both tracks fade, by ear.
- Read again on the twin after that: all four Parts unchanged, 0 of 25,288 bytes differ.
- With 0.2.2 loaded again, T1 is cut only at the B end and T2 only at the A end, by ear.

This is the second run. In the first, both tracks faded too, but T2's MAX* in scene 2 was then found as MAX (119 had become 127), with two of T2's SRC setup values. The saved file was intact, so the change came after the save. With the unit's own base, module set and project in the emulator, opening, playing, the crossfader, the pages, holding the scenes and mutes left the star alone; turning encoder F up with SCENE B held changes it in the same way, and with this module running one click down does too. A turn of the encoder is the likely cause, not a proven one. The second run started from the same file (RELOAD PROJECT).

Not run on the unit: the official OS.

## Not tested

- On the unit with 0.3.0: the test procedure and the soak with stars.
- On the unit: a project with stars opened on the official OS (emulator only).
- This module running on a flashed released base (the procedure and the soak ran on its development twin).
- On the unit: scene clear and Part Save with stars (emulator only so far). Scene copy and paste were used there, and the copies cut as set.
- By ear: the CUE output and a recording played back.
- A MKI.
