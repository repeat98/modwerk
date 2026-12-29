# Xfader Cut testing

What ran, on which build, and what it showed. Emulator and hardware results are kept apart; "not tested" means exactly that.

The build: package `xfader-cut.mwrm`, SHA-256 `f5fab4aa2616ffbbbbae9fdc7933c5fe83275d7061db8440215ec3d69af25849`, 1,016 bytes of code and data. Built from this folder on main at 1addb0f056 it comes out byte for byte the same as the package that ran on the unit.

## Host

`python3 -B verify.py` passes, `unit.s` assembled: the six guarded stock sites, the one hook, the constants and the symbols. `npm run module:doctor -- --draft xfader-cut`: the experimental lines are green, the compatibility check beside every other active module included.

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

Saving: stars set on T1, SAVE PROJECT, changed, RELOAD PROJECT. The stars come back from the card and cut as before, for POST (5 checks) and PRE (6).

## On the unit (29 December 2026)

One MKII, OS 1.40C, reported by its owner, jonathanwardle1992-beep. The base was a RAM-booted development build with the shared hooks of repeat98/modwerk#3034 merged, not a released one. Every run was a timed test that removes itself; nothing was kept or flashed.

- **POST**, version 0.1.0 (the same POST rules, before PRE was added; package 4b8b75e0…): a clean cut at both ends, "every time". With the fader sent to positions 1 and 2, the track level read zero in 18 of 18 readings. The 45-minute run ended by itself with no crash, stall, freeze or skipped track logged.
- **PRE**, version 0.2.0, this package: delay tails ring out after the cut ("Yes, they ring out"). T1 had MIN* on A, T2 MIN* on B, with no lock on the other side and XLV without stars. The 45-minute run ended by itself with no crash, stall, freeze or skipped track logged. A log read the levels about every 1.6 seconds: of 12 spells with two or more equal readings, 11 showed the cut expected at that fader position. The twelfth, at 127 during fast moves near the A end, showed T1 cut in one of its two frame buffers and open in the other; the log reads the values one after the other, so it cannot tell a moving fader from a miss.
- Two earlier POST builds cut the B end only at position 0. That fader rests at 1 or 2, so B often did not cut: the reason the B end is 0 to 2.

## Not tested

- The CPU price on a unit, at rest and in use (`npm run device:price`), and worst-case cycles. The module looks at the playing Part's locks in every audio frame, so its price at rest has to be measured.
- The test procedure (`npm run test:procedure`) and a released base on the unit.
- By ear: MAX* and MIN* together on one track's XVOL; PRE and POST stars on one track at once.
- The CUE output, recorders, a Part change, scene clear, copy and paste, Part Save and Reload, and parameter locks or LFOs on the same track.
- A MKI.
