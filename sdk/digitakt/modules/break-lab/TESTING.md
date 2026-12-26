# BREAK_LAB testing

Version `0.1.0-experimental`. Results below are what was observed; anything not listed is not tested. It has run once on the developer's unit, in the FV08 combination (stage 2 below); everything else here is host tests and the digiemu emulator.

BREAK_LAB was split out of the author's MIDI FX on 18 December 2026. Its SLICE, SLICE 2, hand slice and waveform code is MIDI FX's from FX16, so the emulator results recorded for them in `../midi-fx/TESTING.md` (items 6, SLICE to TRACK, FX11–FX15) ran the same code inside MIDI FX. They are not repeated here as BREAK_LAB results.

## Build

| What | How |
| --- | --- |
| Image | `node scripts/link-image.mjs --elemod vendor/elekloader/catalog/core-4.4-os1.54.elemod --module digitakt:break-lab`, `--version BL01`, SHA-256 `37ac5a37e7a65e28577d79588f56df6130a63dd43c58dfe7f8916f0f17d31944` (not committed; the screenshots) |
| Combination | `FV08`, SHA-256 `5de31265ab1369e6f2a235ebd335382d166f16134ca272c85b93369f9ebca3a4`: Modwerk base 5.0 (`50abc670`) with Machine Pages 2.0, MIDI FX, BREAK_LAB and VOCODER (not committed; emulator items 1 and 2) |
| OS | Digitakt mk1 OS 1.54 (stock SHA-256 `f78ba80f…3e3cf6`), core 4.4 |

## Host tests

`python3 -B sdk/digitakt/modules/break-lab/tests/test_steps.py` compiles the FX step rules (`src/steps.c`) with `tests/steps_test.c` under ASan and UBSan: 40,289 checks, 0 failures. They cover MAN exactly the steps on; the TRIG, ODD and EVEN filters; EUC k of 8 and 16 for every k and rotation, the right count, evenly spaced, the rotation on a hit; PRB 0, 50 and 100 % within the steps on; RND exactly min(k, allowed) distinct steps, each step about equally often; LINK; the same seed giving the same draws, which FREEZE relies on. The slice choice itself (ORDER, REV, RAND, ROT, DIV) is in `src/main.c` and is checked in the emulator only.

## Memory

`ramSpare` from `link-image.mjs`: 128,688 bytes with core 4.4 alone, 107,764 with BREAK_LAB (BL03, SHA-256 `7c6e5bb0…`), so the module takes **20,924 bytes** with the FUNC and YES give-back (20,836 in BL02, 20,680 in BL01). In FV10 with MIDI FX and VOCODER on base 5.0, 57,468 bytes stay free. No fast SRAM. Nothing runs in the audio render. All of its global names start with `blab_`, so it links beside MIDI FX, whose FX step code it copies.

## Emulator (digiemu, OS 1.54)

digiemu loads no samples, so items 1 and 2 wrote a synthetic loop (eight decaying hits over 96,000 frames) into the idle recorder buffer and pointed T1's sample slot at it, as MIDI FX's tests did. Trigs on T1 steps 2, 3, 5, 6, 9, 12, 14 and 15 by grid recording.

1. **Alone on T1** (FV08). SETTINGS > BREAK_LAB (the row above MIDI FX), MODE ORDER, SLCS 16, RUN, page closed, PLAY: ahead of the playhead steps 2, 3, 5, 6, 9 and 12 held STRT locks on slices 2, 3, 5, 6, 9 and 12, each gone after its step played. LFO showed VIEW with `S12/16` top right while T1 played, then LOCKS with `S:ORDER 16` and TRACK. After STOP every lock was gone, and the sixteen tracks' data and the eight audio tracks' locks were the same as before PLAY, byte for byte (SHA-256 `71877e0f…` before and after). VIEW showed `LAB` once stopped. No halt.
2. **Beside MIDI FX on T1** (FV08). MIDI FX VELO RAND 64, RUN; BREAK_LAB MODE REV, SLICE 2 REV 100 %, RUN; both pages closed, PLAY: ahead of the playhead the same steps held MIDI FX's velocities (42, 125, 82, 87, 78, 106) and BREAK_LAB's STRT locks on slices 15, 14, 12, 11, 8 and 5 at once, each back after its step played. After STOP the pattern was byte for byte as before (`71877e0f…`). No halt.
3. **The pages, by panel input** (BL01, the capture plan in `media/`, the DOC_LOOP fixture loaded on T1's slot through the SRC page). SETTINGS ended with BREAK_LAB OFF (the underscore drawn by the stock font); the page opened on T1 SLICE OFF with the loop's four hits and 16 slice lines; MODE ORDER and RUN numbered the trigs 3 to 15 by step; TRIG showed SLICE 2, whose knobs set LEN AUTO, REV 30 % and PTCH ±2; TRIG again SLICE, and MODE RAND showed `--` on every trig; RECORD, TRIG 5 held and LEVEL three detents showed `S3/16` and step 5 framed on slice 3; LFO showed VIEW with `LAB`, LOCKS with `S:RAND 16`, TRACK. No halt.
4. **The SETTINGS row switch** (FV09 `8617af03…`, the developer's choice of 19 December 2026, after asking on the unit how to switch a track off from SETTINGS). Found first with a debug build: on a SETTINGS row the OS calls the row's change function with delta +1 for RIGHT and -1 for LEFT; LEVEL/DATA does not call it. Then on FV09, trigs on T1 1, 3, 5, 7: MIDI FX VELO RAND 64 RUN and BREAK_LAB RUN on T1, both rows `ON`; PLAY; LEFT on MIDI FX's row showed `OFF` and, still playing, the pattern was byte for byte as before PLAY; LEFT on BREAK_LAB's row the same; RIGHT on each showed `ON` and the steps changed again; LEFT twice then RIGHT brought the tracks back; after STOP the pattern was as before. No halt.
5. **FUNC and YES give every lock back** (FV10 `9c4400d2…`, after the review of #3059). Trigs on T1 1, 3, 5, 7, BREAK_LAB MODE ORDER RUN on T1, SETTINGS closed, PLAY: the pattern held slice locks. FUNC held: the pattern was byte for byte as made at 170 ms and every 170 ms to 1,020 ms; FUNC released, 800 ms later it held locks again. YES pressed: as made at once and 600 ms later, locks again at 1,600 ms. FUNC + RECORD (Copy Pattern) while playing, STOP, PTN + TRIG 2, FUNC + STOP (Paste Pattern): pattern A02, different before, was then byte for byte A01 as made. The same script on FV09 (without the give-back): locks with FUNC held and after YES, and A02 after the paste held BREAK_LAB's locks. No halt.

## Test procedure: break-lab 0.1.0-experimental, 2026-12-19

Build: revision `3d039e776722`, package `Digitakt_OS1.54_midi-fx+break-lab+vocoder_FV10_2026-12-19_9c4400d2.syx` SHA-256 `9c4400d2a62bc8904efe10412ed8a433670f4110ddb5903d7fb7a29d9ce9dda0`, the FUNC and YES give-back. `npm run test:procedure -- break-lab --package <that image>`, 10 s. The shipped package is `sdk/imports/packages/break-lab/break-lab-0.1.0-experimental-os1.54.elemod` (SHA-256 `a73f9c218610…`), exported from the same source. The first run, on FV09 (`8617af03…`, revision `696e3412e799`), gave the same steps. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- break-lab` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Digitakt mk1 has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: Digitakt mk1 has no scripted emulator rehearsal yet |  |  |
| 6 | Read the unit | unit | not run: Digitakt mk1 has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 7 | Scripted unit pass | unit | not run: Digitakt mk1 has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 8 | Soak | unit | not run: no soak for Digitakt mk1 yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | not run: no price on the unit for Digitakt mk1 yet (device:price reads the Octatrack's frame interrupt) |  |  |
| 10 | Put back | unit | not run: Digitakt mk1 has no USB link the procedure drives yet: the machine recipe's next piece (docs/MACHINE_RECIPE.md#where-each-machine-stands) |  |  |
| 11 | Agent by hand | unit | not run on a unit: the pages, the SETTINGS row and the FUNC and YES give-back driven in digiemu (emulator items above) |  |  |
| 12 | Submitter's own stage | unit | done by the developer on FV08 and FV09, as reported in stage 2 below; FV10 not yet run on the unit |  | stage 2 |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| The pattern after STOP | it writes locks into the saved pattern while playing | emulator items 1 and 2 | pass (emulator): byte for byte |
| Beside MIDI FX on one track | both change the same steps for a pass | emulator item 2 | pass (emulator) |
| A STRT lock of the musician's own | it must win | emulator item 3 (the hand slice); MIDI FX FX12 ran the same code | pass (emulator) |
| FX steps, PRB, RND, LINK, FREEZE | a step not chosen must play as it is | host tests; not run with BREAK_LAB in the emulator | partly (host) |
| Tracks longer than 16 steps | FX steps repeat per block of 16 | — | not run |
| Swing, track speed below or above 1x, tempo change while playing | it locks steps before they play | — | not run: to the developer (stage 2) |
| Pattern change while playing | the locks of the pattern before must go back | stage 2, FV08 | no halt (unit); the pattern before not inspected |
| Hand edits near the playhead while playing | an edit must not be undone when the locks go back | — | not run: to the developer (stage 2) |
| Start from MIDI clock (no PLAY key) | the first steps are locked from the playhead instead | — | not run |
| Copy and paste while playing | a copy taken while playing would carry the slice locks | emulator item 5: FUNC + RECORD while playing, FUNC + STOP into A02 | pass (emulator, FV10): A02 byte for byte as A01 was made; FV09 failed the same script |
| Saving while playing | a save would keep the slice locks of the steps ahead | emulator item 5: YES gives every lock back before the OS acts on it | pass for the pattern at YES (emulator); the save itself not run: digiemu does not show the saved project |
| Clear while playing | FUNC + PLAY clears; the locks must not come back onto a cleared track | FUNC held (emulator item 5) | pass for FUNC held (emulator); the clear itself not run |
| Power-off while playing | the Digitakt may keep the working pattern at power-off | — | not run: to the developer, on FV10 |
| Backup or pattern dump over USB or MIDI while playing | a dump requested by a computer (e.g. Elektron Transfer) goes through neither FUNC nor YES, so it may carry the slice locks of the steps ahead | — | not run: to the developer, on FV10 |
| Beside other Digitakt mods, DIGISLICER in particular | shared SETTINGS list, key events; DIGISLICER also works with STRT | — | not run |
| Load | it runs every UI tick | stage 2, FV08, eight tracks | not measured; no stutter or slow knobs heard (unit) |
| Sound by ear | only a person at the unit can judge | stage 2, FV08, a break and a counted sample | pass (unit), reported as a whole |

## Developer's test on the unit (stage 2)

FV08 (`5de31265…`, MIDI FX + BREAK_LAB + VOCODER on Modwerk base 5.0) on the developer's Digitakt mk1, 18 December 2026, sent with Elektron Transfer, tested in a new, empty project. Reported by the developer, item by item:

- It started without a halt and the stock pages answered. SETTINGS ended with BREAK_LAB OFF and MIDI FX OFF.
- A drum break on T8, trigs on all 16 steps. SETTINGS > BREAK_LAB showed the break's waveform with 16 slice lines. MODE ORDER, RUN, PLAY played the break.
- MODE REV and RAND, SLICE 2 (REV 50 %, PTCH 2), RUN FREEZE and a held trig's own STRT after STOP: each sounded different, but the developer could not tell by ear whether it was right. Not counted as a pass.
- With MIDI FX VELO RAND on the same track: the slices and the changing velocities played at once. After STOP the trigs were as before (checked on the unit, not byte for byte).
- All eight audio tracks on BREAK_LAB RAND and MIDI FX running, PLAY: no stutter, no track dropped out, the knobs answered as usual. A pattern change while playing: no halt.
- VOCODER: not tried yet.
- A second run on 19 December 2026, same image and track, with a sample of the developer counting one to sixteen at tempo 60 so the order can be heard: ORDER, REV, RAND, FREEZE, SLICE 2 (REV 100 %, then PTCH 5) and a hand slice on step 5 (`S3/16`) beside REV. Reported as working as a whole ("passt"); repeated on FV09 with "REV counts backwards, FREEZE repeats" named.
- FV09 (`8617af03…`, FV08 with the SETTINGS row switch) on the same unit, 19 December 2026: LEFT on the MIDI FX and the BREAK_LAB row switched their tracks off and RIGHT brought them back, reported as working on both rows.

## Not tested

- On a unit: everything but the stage 2 items above; swing, track speed and tempo changes in particular.
- Audio output: slices were read from the lock bytes, not heard or recorded.
- A real sample's waveform (only the synthetic loops), 32 slices on screen, ROT and DIV in the emulator.
- Load in the emulator's timing model.
