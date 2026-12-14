# LFO Learn testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.0-experimental

**Host test** (`python3 verify.py`, 14 December 2026): `test_lfo_learn.c` runs `lfo_learn.c` against a model of the unit's memory. It covers nothing learned yet, the first PMTR turn at DEP 0 and the turn after it, the other five encoders, an LFO at DEP above 0 and back at 0, a turn on the LFO page (learns nothing), re-arming by a new turn, another track, another Part's DEP, the DESIGN page, MIDI mode, no bank, and out-of-range tracks and slots; the C core never writes the Part. `lfo_learn.s` is exactly what m68k-elf-gcc 16.2.0 makes of `lfo_learn.c`. Passed.

**Emulator** (adapted `ot_emu`, MKII panel, 14 December 2026; not hardware evidence). Base: a development twin of `base/knob-turned-lfo-pmtr` 47758a880, which has the same two hooks as `base/octatrack-next` after #2940 (MAIN.raw `bb004f0a…`). Package `daa39f8a…` (344 bytes of code and data, 12 of bss, 2 hooks, no stock-code site), built from this folder on `base/octatrack-next` 1f34c52d3. Each run installed its set over the emulated USB link (`device set … --accept`: no crash, stall, freeze or skipped track), then turned knobs through the panel and read the Part bytes. Track 1, Part 1, empty project:

| Step | LFO Learn alone | LFO Learn, then a second subscriber (order 60) that takes every PMTR turn and stores 13 | Second subscriber alone |
| --- | --- | --- | --- |
| FX1 knob B (slot 19), then LFO 1 at DEP 0: PMTR one detent | 19 | 19 (LFO Learn) | 13 |
| LFO 1 again, one detent | 19 (declined: base dial) | 13 (declined, second gets it) | 13 |
| LFO 2: DEP to 10, PMTR one detent | 0 (declined) | 13 (declined, second gets it) | 13 |
| LFO 3: DEP to 10, PMTR 40 detents | 12 (declined) | 13 (declined, second gets it) | 13 |
| LFO 3: DEP back to 0, PMTR one detent | 19 | 19 (LFO Learn) | 13 |

The Part byte and its battery-backed copy held the same value after every step, and DEP was never changed by either module. Two do-nothing controls (one declining every LFO SETUP turn, one only listening to knob turns) gave 0, 0, 0, 12, 12 on the same steps: every turn LFO Learn declines stores what the base stores without it. With no module installed at all the base's own dial reached 6 instead of 12 on the 40-detent turn; that is the base before and after any install, not LFO Learn.

**Reported value with Scale Quantizer** (its published package 0.1.5-experimental, `092a8a13…`, installed with LFO Learn): three PTCH turns on the SRC page of track 1. With SCALE OFF, `ev_knob_turned` reported 0x42, 0x43, 0x45; with SCALE set to its first scale, 0x59, 0x63, 0x77. Each time the reported value was the byte stored in the Part. The next PMTR turn at DEP 0 landed on PTCH (0).

Not tested in the emulator: saving and reloading a project, Part switching while LFO SETUP is open, MIDI tracks, an MKI panel.

## On the unit

Not tested.

## Stock flows

Stock only, in the emulator (`ot_emu`, MKII panel, stock OS 1.40C, empty project, 6 December 2026), to plan the module: LFO SETUP ([FUNC]+[LFO]) lists LFO 1, LFO 2, LFO 3 and DESIGN on the left; knob A is PMTR, B WAVE, C MULT, D TRIG, E SPD, F DEP, for the LFO picked in the list. A fresh Part's LFO 1 shows PMTR SRC PTCH with DEP 0. One detent on A left PMTR at PTCH; thirteen moved it to RATE. Not hardware evidence.

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
