# Master Thru testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Version 0.1.0-experimental, a draft. Up to 10 December every trial ran a prototype build of it (the pages only, no DSP part). From 16 December they ran the package with its engine on a development twin of the base (RAM-booted over USB, nothing flashed), before the write took the lease.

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

**16 December 2026, MKI, OS 1.40C, development twin `07d04f2534f1c019…` of `base/octatrack-next` with base/master-thru-feature (`--dev --measure-voices`, a development read-only row), RAM-booted.** The package with its engine, kept on the twin. Reported by the developer from the unit:

- First, with the inputs fixed (no write): input A on the top row was heard at the master, and its VOL and PAN worked. B alone was silent, which showed the block's inputs are C D A B.
- Then with the first per-frame write (halfword 3 = INAB << 8 | INCD, no tag, no lease), package `328ce0c3a4c204c5b3eaf4c5e6646f28c192cab00f8cd957b433b59d2b528f43`: INAB switched A B, A, B and A+B (INCD likewise); PAN and switching behaved as on a THRU machine; the level matched a THRU machine at VOL 0 with the same input; MASTER TRACK off silenced the inputs; bank and Part changes kept them.
- Price: core 0's idle passes a frame, installed with MASTER TRACK on against removed, 30.5 fewer (39 cycles a sample); core 1, 9 a sample (master_thru_dsp_price.json).
- Loader errors 0. An Undo right after a fresh install could leave the slot RELEASED: a base bug, fixed in #3006.

Mistake that day: keeping a package on the twin rewrote the card's set files, so the flashed base came back with no modules. The developer's four effects were installed again on the flashed base.

**18 December 2026, MKI, OS 1.40C, development twin `b8cbd2ff1f4eec46c0778e0419e53c1bfe6ac92b4f2dc16e90857480b164bbd3` (base/master-thru-feature `3ce370cce`), RAM-booted.** Package `b522fc7ae3f6ecdaf27280df47160b4355cc4f203d7cc6c6b56391fc8ecc37d0` (module/master-thru `ade7fb3a2`): the tagged write, no lease yet. Read over USB and heard:

- With the hook writing, both frame buffers held the tag (for example `8a75` for INAB A, INCD C), and the DSP followed it. Without it (removed, or MASTER TRACK off), both held stock's `0x0200`.
- A build that never writes (twin `e174c5a79f56c9727f0cd28ceddea48edfa2a7ed1f99aa6c3d79a24acd649943`, package `6e6facd168977e9b4623d0e6ec4f62a7eee687f3a43126bcdb4fdcc3d79cd18c`): inputs A–D silent, the other tracks normal.
- MASTER TRACK off: no write, the slot parked, T8 an ordinary track. Back on: active again, the tag back, the inputs heard. An Undo of a removal: still active, the tag there. An accepted removal: stock's value in both buffers, a new install binds and the tag returns.
- Switching, VOL and PAN as on 16 December. Loader errors 0.

**21 December 2026, MKI, same twin (`b8cbd2ff…`) and package (`b522fc7a…`).** The owner's question, whether stock's AMP stage reads word 3 on the master:

- With no module installed and MASTER TRACK on, T8's word `$1e` halfword read `0x0600` in both frame buffers (`0x8000030c`, `0x8000050c`); T7's read `0x0000`. Bit 17 of that word sends both AMP routines to their plain copy (ENGINE.md).
- Inputs A–D silent, a sustained pad and a short sound on T1–T7 through the master: the developer heard the same level and release tail with the package installed (a 4-minute trial) and after it rolled back.
- The trial's verdict: no crash, stall, freeze or skipped track.

**26 December 2026, MKI, OS 1.40C, development twin `a7b09d6b0b72042309e60f7327d8671f8bfd84821a4787792bff8fa3baddc8a4` of base/master-thru-next (`--dev --measure-voices`, Master Thru's one-entry leased row), RAM-booted.** Package `77e0eb1a1257d643afeb20d8ccf639bc764727391660bef1570630a9b1b48024` (module/master-thru, `mt_frame` under the lease), built against that twin's symbols. Reported by the developer from the unit, and read over USB:

- A 15-minute trial, rolled back: INAB and INCD switching, VOL and PAN all as the page shows. MASTER TRACK off silenced the inputs and T8 played as an ordinary track; back on, they returned. No side went silent and no muted track leaked into MAIN (the DMA-block trap at X `$3700` on core 0, ENGINE.md). The trial's log: 0 refusals, and no crash, stall, freeze or skipped track.
- After the accepted removal, with MASTER TRACK on, the inputs were not heard at the master (developer).
- Kept on the twin: halfword 3 read `8877` in both frame buffers (INAB A B, INCD off), so the lease was granted and the write made. A removal rolled back (an Undo): the module stayed active and the tag stayed. An accepted removal: halfword 3 went back to stock's value in both buffers.
- Price, pattern playing, MASTER TRACK on, six readings each: core 0's idle passes a frame went from 2305.5 to 2272.4 (33.1 fewer, about 41 cycles a sample), core 1's from 2558.9 to 2548.8 (about 9 a sample). The CPU meter showed no rise (55–56 % before, 50–51 % with it, the same pattern).

Not run on the unit: a refused lease. The board granted it throughout. A build that never writes kept the inputs silent on 18 December.


## Stock flows

Not tested beyond the above.

## Performance

The page is built once, on the first AMP press on the master. Per frame on the ColdFire, only while MASTER TRACK is on: `mt_frame` takes the base's write lease and writes one halfword. Its cost has not been measured. The DSP engine runs on both cores for every track, returns at once for all but the master, and for the master mixes 16 samples a block: 39 cycles a sample on core 0 and 9 on core 1, measured on the MKI on 16 December 2026 (before the lease) with `--measure-voices` idle passes (master_thru_dsp_price.json).
