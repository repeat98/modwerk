# BREAK_LAB testing

Version `0.1.0-experimental`. Results below are what was observed; anything not listed is not tested. **It has not run on a unit yet:** everything here is host tests and the digiemu emulator.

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

`ramSpare` from `link-image.mjs`: 128,688 bytes with core 4.4 alone, 108,008 with BREAK_LAB (BL01), so the module takes **20,680 bytes**. In FV08 with MIDI FX and VOCODER on base 5.0, 57,872 bytes stay free. No fast SRAM. Nothing runs in the audio render. All of its global names start with `blab_`, so it links beside MIDI FX, whose FX step code it copies.

## Emulator (digiemu, OS 1.54)

digiemu loads no samples, so items 1 and 2 wrote a synthetic loop (eight decaying hits over 96,000 frames) into the idle recorder buffer and pointed T1's sample slot at it, as MIDI FX's tests did. Trigs on T1 steps 2, 3, 5, 6, 9, 12, 14 and 15 by grid recording.

1. **Alone on T1** (FV08). SETTINGS > BREAK_LAB (the row above MIDI FX), MODE ORDER, SLCS 16, RUN, page closed, PLAY: ahead of the playhead steps 2, 3, 5, 6, 9 and 12 held STRT locks on slices 2, 3, 5, 6, 9 and 12, each gone after its step played. LFO showed VIEW with `S12/16` top right while T1 played, then LOCKS with `S:ORDER 16` and TRACK. After STOP every lock was gone, and the sixteen tracks' data and the eight audio tracks' locks were the same as before PLAY, byte for byte (SHA-256 `71877e0f…` before and after). VIEW showed `LAB` once stopped. No halt.
2. **Beside MIDI FX on T1** (FV08). MIDI FX VELO RAND 64, RUN; BREAK_LAB MODE REV, SLICE 2 REV 100 %, RUN; both pages closed, PLAY: ahead of the playhead the same steps held MIDI FX's velocities (42, 125, 82, 87, 78, 106) and BREAK_LAB's STRT locks on slices 15, 14, 12, 11, 8 and 5 at once, each back after its step played. After STOP the pattern was byte for byte as before (`71877e0f…`). No halt.
3. **The pages, by panel input** (BL01, the capture plan in `media/`, the DOC_LOOP fixture loaded on T1's slot through the SRC page). SETTINGS ended with BREAK_LAB OFF (the underscore drawn by the stock font); the page opened on T1 SLICE OFF with the loop's four hits and 16 slice lines; MODE ORDER and RUN numbered the trigs 3 to 15 by step; TRIG showed SLICE 2, whose knobs set LEN AUTO, REV 30 % and PTCH ±2; TRIG again SLICE, and MODE RAND showed `--` on every trig; RECORD, TRIG 5 held and LEVEL three detents showed `S3/16` and step 5 framed on slice 3; LFO showed VIEW with `LAB`, LOCKS with `S:RAND 16`, TRACK. No halt.

## Test procedure (stage 1)

Not run with `npm run test:procedure`: the Digitakt mk1 has no USB link and no emulator rehearsal in it yet, so stage 1 is the host tests and the emulator above. It is not hardware evidence.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| The pattern after STOP | it writes locks into the saved pattern while playing | emulator items 1 and 2 | pass (emulator): byte for byte |
| Beside MIDI FX on one track | both change the same steps for a pass | emulator item 2 | pass (emulator) |
| A STRT lock of the musician's own | it must win | emulator item 3 (the hand slice); MIDI FX FX12 ran the same code | pass (emulator) |
| FX steps, PRB, RND, LINK, FREEZE | a step not chosen must play as it is | host tests; not run with BREAK_LAB in the emulator | partly (host) |
| Tracks longer than 16 steps | FX steps repeat per block of 16 | — | not run |
| Swing, track speed below or above 1x, tempo change while playing | it locks steps before they play | — | not run: to the developer (stage 2) |
| Pattern change while playing | the locks of the pattern before must go back | — | not run: to the developer (stage 2) |
| Hand edits near the playhead while playing | an edit must not be undone when the locks go back | — | not run: to the developer (stage 2) |
| Start from MIDI clock (no PLAY key) | the first steps are locked from the playhead instead | — | not run |
| Saving while playing | the steps around the playhead hold slice locks then | — | not run; README says to stop first |
| Beside other Digitakt mods, DIGISLICER in particular | shared SETTINGS list, key events; DIGISLICER also works with STRT | — | not run |
| Load | it runs every UI tick | — | not measured |
| Sound by ear | only a person at the unit can judge | — | not run: to the developer (stage 2) |

## Developer's test on the unit (stage 2)

Nothing reported yet.

## Not tested

- On a unit: everything.
- Audio output: slices were read from the lock bytes, not heard or recorded.
- A real sample's waveform (only the synthetic loops), 32 slices on screen, ROT and DIV in the emulator.
- Load in the emulator's timing model.
