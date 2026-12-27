# Defrost testing

Run over USB on the author's own units, OS 1.40C: an earlier build of 0.2.0 on an MKII, 0.1.0 on an MKI, by the author (Andrey-Sidorkin) listening and an agent reading the unit's RAM. Packages ran as trials in RAM; only `4228d174` was kept. "Heard" means the author's ears; "read" means a RAM read over the developer link.


## 0.2.0-experimental: current code, 27 December 2026

Package `94de7581`. On the MKII it ran in trials and in the test procedure, on a development build of base 0.8.12 (identity `7a94a76d`) in RAM, no other module installed; it was not kept.

**On the MKII, 27 December 2026:**

| Case | Without Defrost | `ccc7ce15` | `94de7581` |
| --- | --- | --- | --- |
| Play in one Part, STOP, another Part, PLAY (B02, T4, LOCK off), two runs each; FB read, not recorded | not run in this comparison | FB stays 60 for the 2.3 s read, both runs | FB 127 within 0.3 s, both runs |
| 24 Part changes while playing, B02 and B15, FB 127 on T4; FB read | not run | passed on 26 December | 12 of 12 without a trig: 60, then 127 again; 12 of 12 with a trig: 127 throughout |
| A note on the last step before the change (T4, B15 Part 4 to B16 Part 1, LOCK off), MAIN recorded | the echo rings on at -11 to -17 dB to the end of the take | gone in about 0.5 s | two takes: from about -17 dB to below -65 dB in about a second |

0 renders skipped, no new crash record. Nothing here was judged by ear.

**Found on the MKII, 27 December 2026**, with `ccc7ce15` on a development build of base 0.8.12 in RAM: play in one Part, STOP, choose another Part, PLAY. The track's FB stayed 60 and the echo of its first notes died away; without modules it rang on. Two takes, MAIN recorded, FB read in the live lane.

The cause, read in the module's own state in `ot_emu` (base 0.8.12): the first note after PLAY had the same place in the audio frame as the last one before STOP, and with AMP HOLD at 0 stock starts no hold time, so nothing Defrost looked at had changed. Now it also reads, every audio frame, which tracks start a voice.

| Take, `ot_emu` with its DSP, base 0.8.12 | `ccc7ce15` | `94de7581` |
| --- | --- | --- |
| Play Part 1, STOP, Part 2, PLAY; one trig on step 1, AMP HOLD 0 | **FB stays 60** | FB 127 at the first note |
| The same, AMP HOLD 127 | not run cleanly | FB 127 at the first note |
| The ten takes below | as listed below, on base 0.8.10; five of them again on 0.8.12 | all ten: the same fades and returns of FB |

Also on the MKII that day, `ccc7ce15`: a note on the last step before the change (T4, B15 Part 4 to B16 Part 1, LOCK off) passed: with Defrost its echo is gone in about 0.5 s, without it rings on at -11 to -17 dB. A track muted in OTFX showed nothing: its echo drops by 24 to 33 dB at the Part change with and without Defrost.

### Test procedure: defrost 0.2.0-experimental, 2026-12-27

Build: revision `ca62f03e1c8b`, package `0.2.0-experimental.mwrm` SHA-256 `94de758151459687a15a91219eaa5f1b5b5f6b747cc5d574e6b50b12539bde5e`. `npm run test:procedure -- defrost --package public/octatrack-modules/defrost/0.2.0-experimental.mwrm --share /tmp/modwerk-share.sock --no-emulator --scene 'ScRATCH, B16, Part 1, stopped' --out ~/.cache/modwerk-procedure/defrost-020-unit-1227/record`, 697 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure defrost` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- defrost` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on B16: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out ~/.cache/modwerk-procedure/defrost-020-unit-1227/record/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry ~/.cache/modwerk-procedure/defrost-020-unit-1227/record/device-test.md public/octatrack-modules/defrost/0.2.0-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on B16: transport stopped, back on B16 from B02; working = saved | `node scripts/device.mjs test public/octatrack-modules/defrost/0.2.0-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 16-19 --log ~/.cache/modwerk-procedure/defrost-020-unit-1227/record/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-procedure/defrost-020-unit-1227/record/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out ~/.cache/modwerk-procedure/defrost-020-unit-1227/record/price.json --scene 'ScRATCH, B16, Part 1, stopped' public/octatrack-modules/defrost/0.2.0-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on B16: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-procedure/defrost-020-unit-1227/record/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

The cost at rest was read on B16, a silent pattern: +0.2 points of the frame interrupt, +0.1 of the CPU meter.

#### Edge cases for this change

| Case | Result |
|---|---|
| STOP, another Part, PLAY | unit: FB back at the first note, two runs; emulator with sound, AMP HOLD 0 and 127 |
| Part change while playing, with and without a trig on step 1 | unit: 24 of 24 |
| A note on the last step before the change | unit, recorded: the echo fades, two takes |
| A Part by hand; Mute Modes OTFX; the other takes below | emulator with sound, base 0.8.12, all ten takes; on the unit only with `ccc7ce15` or not at all |
| Kept beside other modules, power cycle | not run with this package; `ccc7ce15` did it |
| Swing, track speed, arranger mode, MIDI control | not run |

## The build before, `ccc7ce15`, 24 December 2026


Three code inspections after 22 December found cases that `4228d174` handled wrongly; its records below stay as they are, for that build. The fixes are in package `ccc7ce15` (commit `b9a44300d`). On a unit: one trial by ear, the stress run, the procedure and a Part chosen by hand passed (below). A note on the last step before the change and a track muted in OTFX were not run there with this build.

**Heard on the MKII, 25 December 2026** (trial of up to 900 s, base `80cbb6d4` booted to RAM, nothing kept), T1 with FX2 DELAY at FB 127. The developer answered yes to both:

- STOP: the echo dies away over a few repeats without a click; PLAY: it holds again.
- A second STOP during the fade: nothing of the echo is left hanging.

**A Part chosen by hand on the MKII, 26 December 2026** (development base `cf0e6ea6` in RAM, `ccc7ce15` in a trial, one take each, MAIN recorded): 60 BPM, only T4 sounding, DELAY at FB 127, LOCK off, TIME 15 in both Parts; Part 1 chosen from Part 4 while playing, about a second before T4's next trig.

| | Level after the change |
| --- | --- |
| Without Defrost | -5 to -8 dB up to the trig: the echo goes on |
| With Defrost | -5 to -23 dB in about 1.1 s; the trig then brings FB 127 back |

The fade was cut short by that trig, so its end was not recorded here. Bank B was the same as its snapshot afterwards, no new crash record.

**Stress run on the MKII, 26 December 2026** (development base `cf0e6ea6` in RAM, `ccc7ce15` in a trial): 24 Part changes by program change while playing, B02 (Part 1) and B15 (Part 4), T4 frozen in both. All 12 changes into a Part without a trig on T4 took FB to 60 and brought 127 back; all 12 into one with a trig left FB at 127. 0 renders skipped, no new crash record (evidence/performance.json). Read, not judged by ear: seven other tracks played over the echo.

Seen there: a track waiting for its first trig in the new Part kept the old Part's number in `0x80001832` + track, where the emulator (base 0.8.10) showed 255. The fades and trigs were right all the same; the rule that saves a last lone track with AMP HOLD near 0 does not work without the 255.

What tells a trig (stock's code read, then measured in the emulator): the byte `0x8000485b` + 8 a track holds the trig's place in the 16-sample frame, and the long after it the time since the trig while AMP HOLD runs. An earlier fix read only the place, which one trig in sixteen repeats, so it missed those.

`ot_emu` in lockstep with its DSP, development twin of base 0.8.10, one FLEX kick on T1 with FX2 DELAY at FB 127, T1's own stem recorded and FB read in the live lane. "Before" is `4d8d32a8`, a build between the two, run on the same card.

| Take | Result with `ccc7ce15` | Before |
|---|---|---|
| 170 BPM, a trig on the last step before the Part change | FB 60 in 0.3 s, silent after about 1.5 s | the same |
| 120 BPM, T1 muted, two Part changes 2 s apart | FB stays 60, silent | the same |
| 120 BPM, DELAY, then a Part with LOFI on FX2 | fades until LOFI takes FX2, nothing written to it | the same |
| 120 BPM, T1 muted in the new row, trigs on steps 5 and 13 | the trigs do not run; silent, FB 127 back after 4.6 s | the same |
| 40 BPM, Part 2 chosen by hand | fades; the next trig brings FB 127 | the same |
| 105 BPM, the same, with the next trig on the same place in the frame | FB 127 at that trig, the note echoes at full level | **missed: FB stayed 60, the note's echo faded** |
| 120 BPM, STOP, another pattern chosen, PLAY | the tail goes on fading; the first note freezes as saved | the same |
| 120 BPM, STOP, STOP, PLAY | the tail goes on fading; the first note freezes as saved | the same |
| 120 BPM, Mute Modes `0.2.5` in OTFX, T1 muted by its key, Part 2 by hand | fades to silence past two silent trigs | **the first silent trig froze the rest of the echo (peak 14 to 11 for 4 s)** |
| the same, T1 unmuted after 4.4 s | FB 127 back at once, the next note echoes as saved | not run |

In the last two takes MUTE MODE was set to OTFX by writing its byte in RAM, not in the menu; the mute was the key (FUNC + T1).

By the host gate only: a trig or a Part change inside the module's tick, solo, a NEIGHBOR chain, other tracks' trigs in the tick of a Part chosen by hand, eight trigs at once. Not tested: a trig missed with AMP HOLD near 0 (a known limit, README), T8 as the master with a solo, MIDI program change together with MIDI START.

### Test procedure: defrost 0.2.0-experimental, 26 December 2026 (`ccc7ce15`)

Build: revision `e79e6a5c96e2`, package `0.2.0-experimental.mwrm` SHA-256 `ccc7ce156ff28464a5caa566d2a22733ced6928f1a41f3179e5a0adb30716708`. `npm run test:procedure -- defrost --package public/octatrack-modules/defrost/0.2.0-experimental.mwrm --share /tmp/modwerk-share.sock --no-emulator --scene 'ScRATCH, B16, Part 1, stopped' --out ~/.cache/modwerk-procedure/defrost-020-unit-1226/record`, 289 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure defrost` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- defrost` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on B16: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out ~/.cache/modwerk-procedure/defrost-020-unit-1226/record/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry ~/.cache/modwerk-procedure/defrost-020-unit-1226/record/device-test.md public/octatrack-modules/defrost/0.2.0-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on B16: transport stopped, back on B16 from B02; working = saved | `node scripts/device.mjs test public/octatrack-modules/defrost/0.2.0-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 16-19 --log ~/.cache/modwerk-procedure/defrost-020-unit-1226/record/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-procedure/defrost-020-unit-1226/record/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out ~/.cache/modwerk-procedure/defrost-020-unit-1226/record/price.json --scene 'ScRATCH, B16, Part 1, stopped' public/octatrack-modules/defrost/0.2.0-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on B16: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-procedure/defrost-020-unit-1226/record/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

Development base `cf0e6ea6` in RAM, no other module installed, on the MKII. The soak made 268 pattern changes in 122 s. The cost at rest was read on B16, a silent pattern: a light scene.

#### Edge cases for `ccc7ce15`

| Case | Result |
|---|---|
| Part change while playing, no trig on the track | unit: 12 of 12, FB 60 and back (stress run) |
| With Kits `5e7e0b17`, a Kit chosen by hand while playing | emulator with sound, 26 December 2026: **no fade**, the echo stays at about -20 dB and FB at 127, as without Defrost; the pattern stayed on Part 1. A known limit (README); not run on the unit |
| Part change while playing, a trig on step 1 | unit: 12 of 12, FB stays 127 |
| STOP, PLAY, a second STOP | heard on the unit, 25 December |
| A Part by hand; a note on the last step before the change; a track muted in OTFX | emulator with sound; not heard on the unit |
| Beside ten other modules, power cycle | kept on the MKII's flashed base `cf0e6ea6` since 25 December; all eleven came back after a cold start. The sound beside them was not judged there |
| Saving a project | Defrost saves nothing; not run with this package |

## 0.2.0-experimental: earlier build, recorded on an MKII, 22 December 2026

Package `4228d174`, base `6627789e`, beside the developer's nine other modules, in RAM trials that rolled back with no crash, stall or skipped track; the inventory was the same afterwards. MIDI START, MAIN recorded through an audio interface; the arrangement goes from one Part to another, T1 DELAY FB 127 in both, T1 not muted, no effects on T8, 65 BPM.

| Build | First row | Row change |
|---|---|---|
| no Defrost | rings on | rings on (peak 1734 to 1707), no click |
| `4228d174`, two passes | rings on | 1797, 835, 182 over the next repeats (0.66 s each), no click; the note on step 9 freezes again |
| `8b6788c5` and `7b7259e2` | **faded right after PLAY** | nothing left to fade |

- `4228d174` with T1 muted on the second row, two passes: the first row rings on, then 1788, 836, 390, 182, 85, 40 over the next repeats, no click, no new loop.
- `4228d174`, STOP on the first row: 1809, 608, 285, 134, 63, 30 over the next repeats, no click.
- The fault of the earlier builds: PLAY took the arrangement back to the first row, and that Part change faded the new note's echo. Fixed by ignoring a Part change in the first half second after PLAY. The emulator never showed the fault.
- With different effects on T8 in the two Parts the level fell by 31 dB at the change, with a click, without Defrost as well.
- A Defrost removed or replaced during a hold (up to 20 s after STOP) seems to have left FB low here too, as read on the MKI twin (below): the echo no longer froze, with FB 127 on the screen, until the developer turned the knob down and back.
- `4228d174` kept on the developer's MKII beside the nine others, 22 December 2026: saved to the card, no fault logged. After a power cycle the unit came back with all ten modules, Defrost among them; asked to listen for the fade again, the developer reported "all OK".
- Emulator, `4228d174`, 120 BPM: a trig on step 1 of the new pattern fades nothing, FB stays 127; with LOCK on, FB went from 100 to 60 at the Part change (the scene was silent, so not heard).
- More recordings with `4228d174` from the card, the same evening: two-row arrangement, DELAY on T1 at TIME 23, FB 127 in both Kits, only T1 audible, MIDI START. Peaks per 0.25 s from the row change (or STOP); no click in any of them.

| Scene | Recorded |
| --- | --- |
| 120 BPM, T1 muted on row 2 | 1764 → 1441 → 536 → 234 → 56 → 27 → 11, about 2 s to silence |
| the same with LOCK on (state set and reported by the developer) | 1763 → 1634 → 551 → 260 → 100 → 27 → 12 |
| 180 BPM, T1 muted on row 2 | 1818 → 1045 → 191 → 35 → 6, about 1 s |
| 120 BPM, LOCK off, a trig on step 1 of row 2 | no fade: the echo holds (1727 → 1601) and each new note joins it; STOP then fades it, 2009 → 918 → 427 → 114 → 42 → 20 |
| 120 BPM, LOCK on, a trig on step 1 of row 2 | the old echo ends at the trig and the note plays dry; the same without Defrost (1138 → 9 in both), so stock's |

- Stress, 20 cycles of START, row change and STOP at 180 BPM over MIDI: the echo faded to silence in all 20, 0 renders skipped, no new crash record, the set unchanged (evidence/performance.json).
- CPU price on the development twin `d324c269` of base 0.8.10, E01 with trigs on eight tracks playing: at rest frame interrupt -0.1 points, CPU meter +0.1, 0 renders skipped (evidence/cpu-price.json). The procedure's own reading, on the empty E12: 0 and +0.1.
- `test:procedure` steps 1-10 passed on the MKII, below.
- The developer, listening to the last passes: "вроде все хорошо" (all seems fine), the length of the fade stays; confirmed again after the procedure, the same day.
- Emulator, same package: a muted row change fades, and a restart after a double STOP keeps the first row's echo.

## 0.2.0-experimental: earlier builds in the emulator

22 December 2026, `ot_emu` in lockstep with its DSP, development twin of base 0.8.6 (`355cfdfa`; first noted here as 0.8.10 by mistake), one FLEX kick on T1 with FX2 DELAY at FB 127, 120 BPM; T1's own stem recorded, FB read in the live lane. No hardware evidence. The sections below are about 0.1.0 unless they name 0.2.0.

Package `7b7259e2` (the release code):

| Case | Result |
|---|---|
| Arrangement, next row another Part with DELAY, T1 muted in that row (the pattern has a trig on T1) | FB 60 within 0.3 s, the echo gone about 2 s after the change, FB 127 back after 4.6 s, no new loop |
| The same row, T1 not muted, trig on step 9 | the echo falls until the trig, which puts FB 127 back at once; the new note echoes at full level |
| Pattern change to a Part with LOFI on T1 | the echo ends at the change (the base hands FX2 over there); slot B left as stock had it |

Package `e031ded3` (an earlier build without the release at the first trig): STOP tail as in 0.1.0; pattern change DELAY to DELAY without trigs, gone after 2 s; TIME 127, gone after about 15 s, no new loop within the 25 s recorded.

Without Defrost the same muted row rings on at full level. On the MKI with base 0.8.2 stock ended it after about two repeats; on the MKII with base 0.8.10 it rings on (above).

## Host gate

`python3 -B verify.py`: 187 checks pass with the current 0.2.0 (183 with `ccc7ce15`, 52 with `4228d174`, 35 with 0.1.0: STOP, the 0.3 s ramp, PLAY, the 20 s and 4 s holds, Part and bank changes, a Part change to another effect (nothing written once it takes FX2), a taken FB, garbage state, the generated unit).

## On the unit

Builds: development twin of base 0.8.2 (`46c30886`, booted to RAM) and the flashed base 0.8.2 (`24e480c4`).

- **Where the values live (read, twin).** With T1's DELAY at FB 20, VOL 30, BASE 40, WDTH 50, LOCK on, the frame record showed those values at +26/+28/+30/+32 and LOCK at +52; the live lane and the scene output held the same.
- **STOP, STOP, STOP without Defrost (heard, twin):** cuts a frozen echo at once. Defrost leaves it to stock.
- **Writing only the frame record (heard, twin):** no audible change; stock rebuilds it every frame. Hence the lane and the scene output are written too.
- **Turning LOCK off at the end of a fade (heard, twin):** the last repeat came closer. Defrost leaves LOCK alone.
- **FB falling gradually over 3 s, 6 s, or on a cubic (heard, twin):** sounded the same as a single drop; most of the loop goes in the first repeats.
- **A single drop at STOP (heard, twin):** 115, 105, 95 and 85 each too long, 60 kept (build `ea0fd6984`, flashed base) (an earlier "90 ends in two repeats" was the Part change); a 0.1 s ramp still clicked at times, 0.3 s chosen. PLAY froze the echo again as before.
- **Part change in an arrangement, T1 DELAY → LOFI in the new Part, no trig on T1 there (heard and read, twin):** stock keeps DELAY running (record FX2 id 8) but applies the new Part's values at once. The echo broke off after about two repeats; with Defrost holding every DELAY value on both pages (read in the lane and records) it still broke off the same way, and with T1's VOL the same in both Parts. Not fixable from the module; that code was dropped.
- **Build `cd2ea3903` on the flashed base (heard):** STOP fades the frozen echo smoothly; PLAY freezes it again.
- **Build `db753d9da` on the flashed base (heard):** the same Part change now ends after one repeat (FB 0 on the running DELAY); STOP still fades smoothly.
- **Part change to a Part with DELAY on T1 too (heard and read, twin, build `e0d67bb50`):** the same values in both Parts, yet the echo still ended after about two beats: stock breaks it off on any Part change. Hence one rule for every Part change: FB 0 for 4 s.
- **A value left behind (read, twin):** a trial rolled back during a 20 s Part hold left FB 122 in T1's lane across Part changes, while the Part itself still held 127 (seen on the screen); it was gone later. Hence the short holds.

## Stock flows

- **Pattern contents (seen, flashed base, project copy):** T1 in pattern 1 (step 1 trig, step 2 trigless) and pattern 2 (empty) unchanged after an arrangement run with STOP, PLAY and two Part changes, first without Defrost, then with it (7 fades).
- **An unexplained change (reported, flashed base):** the author noticed new trigless locks and a new trig on T1 in two patterns, and a tempo change entering the arrangement, after a trial of `cd2ea3903` (FB only). That was the first time they looked at the patterns that day: earlier trials on the same project ran builds that also wrote SEND and LOCK (`b861868eb`, `72a7611f5`) or held a Part-change snapshot (`807aa6071`, `65f4c24a8`), so which trial it followed is not known. No trial ran a build of the released kind (`50e1e0b4` or later) before it. Defrost writes only FX2 values in RAM, never pattern memory or the tempo; the A/B run above with `cd2ea3903` did not reproduce it. Cause unknown.
- Saving and loading projects, Parts and patterns, scenes, recording, MIDI: not tested.

## Performance

`npm run device:price -- --write` on the development twin `46c30886`, the author's own project playing a pattern in pattern mode, 8 s per reading: at rest frame interrupt -0.3 points and CPU meter -0.4 (noise), re-measured on the final build `ac38a4f68`; price 0 % of a frame (`evidence/cpu-price.json`). Each UI tick reads the transport, the Part and eight FX2 ids and writes only when a fade starts or ends.

## Test procedure (agent)

### Test procedure: defrost 0.2.0-experimental, 2026-12-22

Build: revision `fe082b234553`, package `df020c.mwrm` SHA-256 `4228d174dd9a1858258db166e9e8c957f3065fa33759a765caec1d37098be758`. `npm run test:procedure -- defrost --package ~/.cache/modwerk-defrost-emu/df020c.mwrm --share /tmp/modwerk-share.sock --emulator ~/.cache/modwerk-songbook-emu/emu-adapted/ot_emu --twin ~/.cache/modwerk-twin/0810-dev-b --pick-pattern 12 --scene 'E12 (empty), Part 1, stopped' --out ~/.cache/modwerk-procedure/defrost-020-unit2`, 396 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure defrost` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- defrost` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal (emulator) | emulator | passed: the development twin d324c269b61c1a20 in ot_emu, not hardware evidence; Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs status --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-47839/share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-47839/share.sock --out ~/.cache/modwerk-procedure/defrost-020-unit2/emulator/part-start.json`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-47839/share.sock`<br>`npm run device:test -- --share /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-47839/share.sock --testing-entry ~/.cache/modwerk-procedure/defrost-020-unit2/emulator/device-test.md ~/.cache/modwerk-defrost-emu/df020c.mwrm`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-47839/share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-47839/share.sock --start ~/.cache/modwerk-procedure/defrost-020-unit2/emulator/part-start.json` | logs/05-emulator.log |
| 6 | Read the unit | unit | passed: Part 1 on E12: working = saved, saved once so that RELOAD works at the end; T5, T6 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out ~/.cache/modwerk-procedure/defrost-020-unit2/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry ~/.cache/modwerk-procedure/defrost-020-unit2/device-test.md ~/.cache/modwerk-defrost-emu/df020c.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on E12: transport stopped; working = saved | `node scripts/device.mjs test ~/.cache/modwerk-defrost-emu/df020c.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 64-67 --log ~/.cache/modwerk-procedure/defrost-020-unit2/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-procedure/defrost-020-unit2/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out ~/.cache/modwerk-procedure/defrost-020-unit2/price.json --scene 'E12 (empty), Part 1, stopped' --pick-pattern 12 ~/.cache/modwerk-defrost-emu/df020c.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on E12: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start ~/.cache/modwerk-procedure/defrost-020-unit2/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | partly: Defrost has no control or screen; the fades recorded on the flashed base (above); MAIN and CUE not recorded over USB |  |  |
| 12 | Submitter's own stage | unit | done: heard, kept, back after a power cycle, confirmed by the developer |  |  |

#### Edge cases for 0.2.0

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Fast tempo | the fade is timed in seconds | MKII, 180 BPM | silent in about 1 s, no click |
| Muted track, no trig in the new pattern | nothing else ends the echo | MKII, 65 and 120 BPM | fades to silence |
| Trig on step 1 of the new pattern | it comes with the Part change | MKII, LOCK off | no fade, the echo holds; STOP fades it |
| LOCK on | the DELAY is frozen another way | MKII, 120 BPM | fades; a trig on step 1 ends the echo as stock does |
| PLAY that changes the Part | it faded the new echo in earlier builds | MKII, arrangement restarted | the first row rings on |
| New Part with another FX2 | Defrost must not write into it | emulator, LOFI, build `7b7259e2` | nothing written |
| Removed during a hold | FB may stay low | MKII | FB seems to stay low until the knob is turned; in the README |
| Beside other modules, power cycle | shared UI tick, persistence | MKII, nine others, kept | all ten back |
| Swing, track speed, slow tempo under 65 BPM | the fade does not follow the sequencer | not run | not tested |
| Bank change; project save and reload | a Part change by another route; nothing is saved by design | not run on this version (host gate) | not tested |

### Test procedure: defrost 0.1.0-experimental, 2026-12-02

Build: revision `a0ae80f0d508`, package `defrost.mwrm` SHA-256 `76244f074431f376cffe0bad79097c82f9ea3e91a0430e06b97331d7c009c61a`. `npm run test:procedure -- defrost --share /tmp/modwerk-share.sock --no-emulator --out /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3`, 369 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- defrost` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- defrost` | logs/02-compat.log |
| 3 | Name the build | host | passed | `npm run module:dev -- defrost --build-only --out /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/defrost.mwrm` | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on D02: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/device-test.md /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/defrost.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on D02: nothing to put back; working = saved | `node scripts/device.mjs try /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/defrost.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 48-51 --log /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/defrost.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on D02: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-drossel-Projects-modwerk--claude-worktrees-defrost-9a3d7c/65e43228-b402-400f-9191-6feedcbde4a3/scratchpad/proc3/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | partly: Defrost has no control or screen (README); MAIN and CUE not recorded over USB; a Part change to LOFI read in RAM (below) | — | — |
| 12 | Submitter's own stage | unit | to do |  |  |

Also on package `76244f07`, 2 December 2026: `npm run device:price -- --write` 0 % of a frame (a first reading +0.5 was noise: step 9 and a second reading gave 0); 20 cycles of `npm run device -- do 'PLAY w1200 STOP w300 FUNC+MIDI w250 RIGHT YES w300 NO w150'` in a 120 s trial, every one answered, no crash, stall, freeze or skipped track.

**A Part change to another effect (the review's case, read in RAM and heard).** T1 DELAY frozen in Part 1, Part 3 with LOFI on T1 and its first trig on step 9. On package `c3b130b5` (which put the own FB back when the effect changed) LOFI got the DELAY's FB 127 in slot B: stock leaves the running DELAY's values in the lane at the Part change and writes LOFI's own only at the trig. Fixed in `9c6e7df1e`: once another effect takes FX2, Defrost writes nothing more. On package `76244f07`: FB 0 while DELAY still ran (one repeat), then LOFI took FX2 at step 9 with the values stock gave it (slot B 0, not 127). With the trig on step 1 instead, LOFI took FX2 before the Part change was seen, and Defrost wrote nothing.

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Part change to a Part with another effect on that track | Defrost wrote FB into what becomes that effect's slot B | read in RAM and heard on package `76244f07`, trig on step 9 and on step 1 | passed: nothing written once the effect takes FX2 |
| Part change in an arrangement while the echo rings | Defrost writes FB 0 for 4 s on any Part change | heard on the flashed base, builds `db753d9da` and later | one clean repeat; stock breaks it off after two without Defrost |
| Bank change while it rings | counted as a Part change | host gate (`verify.py`); heard on the twin by the author | host gate passed; on the unit a trig in the new pattern ended the echo itself, so the one-repeat ending was not heard |
| STOP during a Part hold | two holds on one track | host gate; heard by the author | passed: the echo did not come back |
| PLAY right after STOP | the hold must end at once | host gate; heard (PLAY freezes the echo again) | passed |
| A lock or knob on FB during a hold | Defrost must not overwrite the player | host gate; FB knob turned after STOP by the author | passed: the author's value stayed |
| A scene on the crossfader with FX2 FB during the STOP tail | the scene output is one of the places Defrost writes | scene B FB 0 on T1, crossfader moved during the tail, by the author | passed: the crossfader took FB, no jump |
| The module removed during a hold (trial expires) | the low FB stays in the lane | read on the twin (a trial rolled back mid-hold left FB 122) | known limitation, holds kept short (README) |
| Trial install, removal and rollback | the loader | steps 7 and 8 | passed, inventory and Part back to the start |
| DSP code, DSP FULL, both cores | none: ColdFire only, no DSP code | not run: nothing to test | — |
| Persistence (Part reload, project reload, power cycle) | nothing is saved by design | not run: left to the submitter | — |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 76244f074431, Octatrack MKI, OS 1.40C, development twin 46c30886 of base 0.8.2, test:procedure steps 6, 7, 8, 9, 10; the developer's stage done (package 50e1e0b4; the LOFI case on 76244f07).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Developer stage

Reported by the author (Andrey-Sidorkin) on the development twin `46c30886`, package `50e1e0b4`, 120 s trials, nothing kept:

- STOP right after a Part change: OK, the echo did not come back.
- FB knob turned after STOP: OK, the knob's value stayed.
- A scene with FB on the crossfader during the STOP tail: OK, as expected.
- Beside the other modules usually installed: seems OK.
- RELOAD of the Part after the trial: the track's own FB was back.
- A bank change: the new pattern had a trig on that track, which ended the echo itself.
- In an arrangement, a pattern picked by hand waits until the current one has played out (stock), so the Part changes only then.
- Project save and reload, a power cycle, MIDI and recording with it: not tested (nothing is saved by design).
