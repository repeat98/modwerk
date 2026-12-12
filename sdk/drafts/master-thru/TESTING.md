# Master Thru testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Version 0.1.0-experimental, a draft: every trial below ran a prototype build of it (the pages only, no DSP part), not a package.

**4 December 2026, MKI, OS 1.40C, base `ddb56b72`, prototype trial `a48f2bce` (the page only), RAM trial over USB, rolled back.** Reported by the developer (@takuhito-bit) from the unit's screen:

- With MASTER TRACK on, T8 → PLAYBACK opens the page (stock shows nothing there).
- INAB and INCD read as on a THRU track; the controls are named INAB, VOL, PAN, INCD, VOL, PAN, inside their frames.
- INAB > VOL > PAN and INCD > VOL > PAN were linked by stock's arrows in this build (a later one drops the link marks).
- VOL and PAN show -64..+63 with 0 at the centre, as AMP's BAL.
- The knobs change their values, and a trig held while turning one takes a lock.

The trial's log: no crash, stall, freeze or skipped track (`device.mjs try` verdict).

**4 December 2026, MKI, OS 1.40C, base `ddb56b72`, prototype trial `f99c4cb4` (the current pages), RAM trial over USB, rolled back.** Reported by the developer from the unit: PLAYBACK reads INAB VOL PAN> over INCD VOL PAN>, AMP reads >ATK HOLD REL on both rows, no link marks; the master is named MASTER+THRU, nothing cut off or overlapping; nothing else on other tracks or screens changed. Which screens showed the name was not recorded. Trial log: no crash, stall, freeze or skipped track. On 5 December the developer dropped the name: the master is MASTER again, as stock. The build without it has not been tried on a unit yet.

Between that build and the ones below, trials `12824cd8`, `f1d4baa5`, `39903350`, `b543346f` and `39ac8669` tried the look of these marks (stock's link arrow drawn after PAN, the font's arrow, a triangle glyph added to the label font): each displayed, each rolled back with nothing logged, and the developer chose the plain `>`.

**4 December 2026, MKI, OS 1.40C, base `ddb56b72`, prototype trial `07c177fc` (both pages, still no DSP part), RAM trial over USB, rolled back.** Reported by the developer from the unit:

- With MASTER TRACK on, T8 → AMP opens the page (stock shows nothing there), and its knobs turn.
- Moving the envelope knobs, and locking them on T8's trigs, changed nothing heard in the master's mix. So stock's AMP stage leaves the master alone with these slots set (they are stock's ATK, HOLD, REL, VOL, BAL and XVOL slots of T8), as Master Thru's design needs.

The trial's log: no crash, stall, freeze or skipped track.

**4 December 2026, MKI, same build (`07c177fc`), a second RAM trial, rolled back.** Reported by the developer: with MASTER TRACK on, T1–T7's PLAYBACK and AMP pages were stock's for their machines; with MASTER TRACK off, T8's PLAYBACK and AMP pages were stock's for its machine; turned back on, T8 showed this module's two pages again. The machines on each track were not recorded.

An earlier trial the same day (`9f8e33d6`, built on FLEX's page) opened the page with numbers for INAB and names that crowded their frames; that is why the page is now THRU's.

**5 December 2026, MKI, OS 1.40C, base `ddb56b72`, prototype trial `b026a357` (the master keeps stock's MASTER), RAM trial over USB, rolled back.** Reported by the developer from the unit:

- With MASTER TRACK on, the master is named MASTER; T8's PLAYBACK and AMP open this module's pages.
- INAB and INCD offer –, A B, A, B, A+B (C/D likewise); VOL and PAN run -64..+63; ATK 0..127, HOLD from 0.007 up to INF, REL 0 to INF, on both rows.
- With the values moved and MASTER TRACK then turned off, T8's own machine (STATIC, with a sample) took them: on its AMP page VOL and BAL, among others, sat all the way left. T8 sounded once its VOL was raised. So the master's PLAYBACK and AMP values are T8's own slots, and its machine reads them when the master goes away.

The trial's log: no crash, stall, freeze or skipped track.

Stock's master pages, without the module (5 December 2026, MKI, OS 1.40C, captured over USB): `media/stock-master-playback-mki.png` (PLAYBACK: no controls, MASTER in the bottom bar) and `media/stock-master-amp-mki.png` (AMP: no controls). No MKII captures.

**5 December 2026, MKI, same build (`b026a357`), a second RAM trial, then removed.** Reported by the developer from the unit: with MASTER TRACK on, the pages' knobs behaved as in the trial above; the values were moved and the project saved. USB was then unplugged (the base rolled the module back) and the unit restarted: the module's pages were gone and the master was stock's. With the saved project loaded on that unit, without the module, and MASTER TRACK turned off, T8's STATIC machine loaded with the saved values in its own slots: on AMP, its values all the way left; on PLAYBACK, PTCH and RATE all the way left, STRT all the way right, LEN, RTRG and RTIM at the centre. What T8 sounded like after the reload was not recorded. This trial's log did not report a verdict (USB was unplugged during it).

So the values set on the master's pages stay in T8's PLAYBACK and AMP slots, are saved with the project, and become T8's own machine's values whenever the master goes away, with the module or without it.

**5 December 2026, MKI, OS 1.40C, base `ddb56b72`, same build (`b026a357`), a third RAM trial over USB (30 minutes), rolled back.** Reported by the developer from the unit, with MASTER TRACK on:

- LFOs: T8's LFO DEST offers these slots by stock's AMP names, so the module's PAN is listed as BAL. With an LFO on them and the pattern playing, nothing froze, nothing on screen broke and no other track misbehaved. As on stock, the pages' knobs keep showing the set value while an LFO moves it; with no DSP part yet, nothing is heard.
- Scenes: on both pages, holding a scene key and turning a knob assigns the slot as stock does, with the trig keys showing the assignments as on any other page.

The trial's log: no crash, stall, freeze or skipped track.

Not tested: the sound (no DSP part yet).

Known: LFO DEST names the module's PAN as stock's BAL. Whether to rename it there is left open until the slot question on the PR is settled.

**10 December 2026, MKI, OS 1.40C, base `ddb56b72`, prototype trial `daef5e79` (the AMP page only, no DSP engine), RAM trial over USB, rolled back.** Reported by the developer (@takuhito-bit) from the unit, every point as expected:

- With MASTER TRACK on, T8 → AMP reads INAB VOL PAN over INCD VOL PAN, nothing cut off or overlapping.
- INAB offers –, A B, A, B, A+B; INCD likewise.
- B, C, E and F run -64..+63 with 0 at the centre.
- A trig held while turning a knob takes a lock.
- T8 → PLAYBACK is stock's empty page.
- T1–T7's pages are stock's.
- With MASTER TRACK off, T8's AMP page is stock's again.

The trial ran about 4 minutes with no refusal in its log, then was rolled back (`device recover`). Not tested: the sound (no engine yet).

## Stock flows

Not tested beyond the above.

## Performance

Not measured. The page is built once, on the first AMP press on the master; nothing runs per frame on the ColdFire. The DSP engine runs on core 0 for every track but returns at once for all but the master; for the master it works out its eight coefficients and mixes 16 samples a block (ENGINE.md). Its cost on a unit (`npm run device:price`, the DSP load) is not measured yet.
