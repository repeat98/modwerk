# LFO View testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer.

## Host gate

`python3 -B sdk/drafts/lfo-view/verify.py`, 10 December 2026, on the draft's first commit: 49 passed, 0 failed. It compiles `lfo_view.c` for the host (`LV_HOST`) against a model of the OS 1.40C memory it reads and stubs of the stock routines it calls. It covers the SETTINGS record and OFF; the dial on a modulated knob only; the dotted outline at depth 0; no dial past PMTR 29, in another trig mode or in MIDI mode; UP/DOWN + knob through the page-1 writer, clamped; trigs 11-13; LED repaint only on change; tap latch; letting go off the page; FUNC + UP, MIDI, a window and a held trig staying stock's; another trig mode while held; OFF while latched; the YES jump. It proves logic only, not the drawing on a real screen.

## Build

- Source: revision `e6609d6ee538` (sdk/drafts/lfo-view as committed).
- Package: `python3 -B sdk/runtime/loader/build.py sdk/drafts/lfo-view/package.c --subscribe ot_settings:lv_setting:50 -o lfo-view.mwrm`, with the pinned m68k-elf GCC 16.2.0 and binutils 2.47 (octabam's `make setup-linux`). Module `a5dbfbb6`, 5,464 bytes: 4,728 of code and data, 96 of bss, 104 relocations, 5 hooks (module_draw, module_key, module_enc, module_tick, an ot_settings record), no stock-code sites. SHA-256 `d7ce0cb727a6ccdefd935762aad442280e45de9492d0cd995aa84176ef671ce3`.
- `npm run module:dev -- lfo-view --build-only` does not build it ("neither DSP code nor ColdFire units"): a C-only draft is built with `build.py` as above, as Slice Mem was.

## On the unit

Unit: the developer's Octatrack MKII, OS 1.40C, RAM-booted on development twin `a726d533` of base 0.8.6 (the twin Slice Mem was tested on; the flashed base `ddb56b72` is unchanged). Scratch project, bank H laid out as docs/TEST_PROCEDURE.md's test bank, starting on H01, Part 1 equal to its saved copy, transport stopped. USB bridge on Windows, session in WSL2 (`device serve --socket 47811 --share /tmp/modwerk-share.sock`). Run by a Claude Code agent, 11 December 2026.

### Stage 1: the agent's tests

`npm run test:procedure -- lfo-view --package lfo-view.mwrm --share /tmp/modwerk-share.sock --no-emulator --scene 'H01, Part 1, stopped'`, package `d7ce0cb7`, 307 s:

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor -- --draft lfo-view`) |
| 2 | Beside every other module | not run: a draft is judged beside every other module by step 1's compatibility line |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run: no adapted `ot_emu` or twin build folder for it on this computer (`--no-emulator`) |
| 6 | Read the unit | passed: Part 1 on H01, working = saved; T2-T8 muted at the start |
| 7 | Scripted unit pass (`device:test`) | passed: trial in RAM, rolled back; selftest passed, modules 1/1 intact, longest frame 375 µs; 12 of 12 Part switches; inventory unchanged; crash test not run |
| 8 | Soak | passed: 120 s, 2,400 operations, 285 pattern changes, no crash, stall or frozen frame; Part put back |
| 9 | Cost on the unit (`device:price`) | passed: at rest frame interrupt +0, CPU meter +0.2 (H01 playing, 3 readings of 8 s) |
| 10 | Put back | passed: inventory empty as at the start; Part 1 on H01 working = saved |
| 11 | Agent by hand | done, below |
| 12 | Submitter's own stage | done, below |

Steps 7 to 9 ran with the setting as the base applied it: OFF (the twin had no LFO VIEW choice stored). So they measure the module installed and quiet, not with it ON.

**By hand (step 11).** Inside a 120 s RAM trial (`node scripts/device.mjs try lfo-view.mwrm --seconds 120 --socket /tmp/modwerk-share.sock`, rolled back at the end), driven with `scripts/device-send.py` beside it, screenshots read from the LCD:

- PROJ > MODWERK > SETTINGS lists LFO VIEW; YES opens OFF / ON with OFF marked; DOWN, YES marks ON.
- T1, SRC page (STATIC), LFOs as the Part held them (LFO 1 on DEL SEND, LFOs 2 and 3 on PTCH, all at depth 0): the PTCH knob shows "2.3" under its name and the dotted dial; the other knobs are stock's.
- DOWN held, knob A +20: LFO 2 and 3's DEP went 0 → 20 in the Part (read from RAM), LFO 1's stayed 0.
- LFO SETUP (FUNC + LFO) on LFO 1, YES: closed and opened the FX2 page, whose SEND knob showed "1" and its dial.
- UP tapped (latched), knob F +10: LFO 1's SPD went 32 → 42; UP tapped again, knob F +5: SPD unchanged (the knob is stock's again).
- LFO VIEW set back to OFF; the trial rolled back with no crash, stall, freeze or skipped track logged; Part 1 reloaded (working = saved), inventory empty.
- Not read by the agent: the trig LEDs (no LED read-back) and the drawing while a pattern plays.

### Procedure, run again

WSL's `/tmp` was cleared after the first run, with its record. `test:procedure` ran again on the same package `d7ce0cb7` (rebuilt byte for byte), 11 December 2026, twin `a726d533` RAM-booted again: steps 1, 3, 4, 6-10 passed (selftest passed, longest frame 376 µs; soak passed; Part 1 on H01 put back). Its record wrote `tests.qualification` (`npm run module:qualify -- lfo-view --procedure DIR --base "development twin a726d533 of base 0.8.6, MKII, OS 1.40C" --write`).

### Release run with Keeps

`npm run device:qualify -- --keeps-ok --testing-entry qualify.md lfo-view.mwrm`, run by the developer in their own terminal, 11 December 2026, on twin `a726d533` RAM-booted again after a power cycle (the flashed base `ddb56b72` kept Slice Mem `8729fd82` alone; noted first). Package `d7ce0cb7`: installed and kept, then removed and kept (active set back to empty, generation 2, card set 7 with 0 modules); all at once, playing: CPU 481, T1-4 peak 357, T5-8 peak 428 per mille; Part switches 12 of 12; crash test not run. Result: passed. Part 1 on H01 reloaded after. Not covered: the power cycle with it kept and what survives it.

### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| OFF as installed | It draws on stock pages and takes keys | Steps 7-9 with the base's OFF; host gate | passed: nothing taken, at rest +0 frame |
| ON / OFF switch in SETTINGS | Its only setting | By hand, both ways | passed |
| Default LFOs on PITCH at depth 0 | Stock's default shows a dial on PTCH | By hand on T1 (LFOs 2, 3 on PTCH) | passed: "2.3" and dotted dial |
| DOWN + knob on a knob with two LFOs, one LFO elsewhere | Writes the Part through stock's page-1 writer | By hand, Part bytes read back | passed |
| Tap latch and unlatch | A key held by a module | By hand | passed |
| YES in LFO SETUP | Synthesises NO and a page key | By hand, LFO 1 → FX2 | passed |
| Trig LEDs 11-13 while held, stock's back after | Stock's LED layer set aside | Developer, stage 2 | reported as expected |
| Another trig mode while UP held | Switches trig mode and back | Developer, stage 2 | reported as expected |
| FUNC + UP, a held trig + UP | Stock gestures beside its own | Developer, stage 2 | reported as expected |
| Speed and depth changes while playing | Audible result | Developer, stage 2 | reported as expected |
| Three LFOs on one knob ("1.2.3") | Widest number row, link bracket | not run: not set up in the Part | not tested |
| Live pixel flashing at a limit | Timing-based drawing | not run | not tested |
| A Part or pattern change while latched | State kept per track | not run | not tested |
| MIDI tracks | Must stay stock | host gate only | not tested on the unit |
| YES on DESIGN, or on another module's destination | Must stay stock | host gate only | not tested on the unit |
| Install, Keep and removal (Keep each way) | The lifecycle a release must deliver | `device:qualify --keeps-ok` | passed |
| Removal or a sync while latched | Stock's LED layer pointers are set aside while held | not run | not tested |
| Part reload, project save and reload, power cycle with it ON | Persistence of the setting; selection in RAM | not run: no Keep, no power cycle | not tested |

### Stage 2: the developer's test

Three 120 s RAM trials of package `d7ce0cb7` on the same twin (inventory read before each: `lfo-view`, module `a5dbfbb6`), each rolled back with no crash, stall, freeze or skipped track logged and Part 1 on H01 reloaded after. The developer's report, as given (11 December 2026):

1. The dial and its inner pixel while playing: "All elements displayed exactly as expected."
2. Trig LEDs 11-13 while holding DOWN, stock's back after: "the 3 Trigs displayed and behaved exactly as expected"
3. Another trig mode while holding UP: "The display switched temporarily to show all 6 parameters with the LFO dials exactly as expected then switched back to the previous Trig mode when the UP button was released."
4. FUNC + UP and a held trig + UP staying stock: "This worked exactly as expected"
5. How speed and depth changes sounded: "Exactly as expected"
6. Anything wrong: "Nothing felt or looked wrong"

Not done: a Keep, a power cycle, project save and reload with it ON.

## Screenshots

`media/ot-setting-on.png`, `ot-src-dial.png` and `ot-yes-jump.png`: the unit's LCD read over USB (`device-send.py png:`), 11 December 2026, package `d7ce0cb7` in a 120 s trial on twin `a726d533` (MAIN SHA-256 `00b8e72d…`), rolled back with nothing logged, Part 1 on H01 reloaded after. Plan and hashes in `media/capture.json`.

## Emulator

Not hardware evidence. `ot_emu` (octabam `f7d72906`, Modwerk's adapted build from `scripts/octatrack-emulator/build.py`), `--interactive --dsp --dsp-rt --frame`, `pace on`, MKII panel, no card, on twin `a726d533` (MAIN SHA-256 `00b8e72d…`), 11 December 2026. A USB session beside it (`device.mjs serve --emulator`); package `d7ce0cb7` in 120 s trials, each rolled back with nothing logged. Instructions counted with `watch`/`hits` between the base's call sites and their returns: key `0x40061dc8`, encoder `0x40061e00`, UI tick `0x40061e94`, screen draw `0x40013cae`. Each count includes the stock code and interrupts inside the call. LFO VIEW ON, T1 with all three LFOs on PTCH (the dial reads 1.2.3).

| Call | Without the module | With LFO View |
| --- | --- | --- |
| DOWN or UP held (key) | 386 | about 3,000 |
| DOWN + knob A, depth written (encoder) | 26,413 | 68,957 |
| YES in LFO SETUP, the jump (key) | not measured | 148,413 to 149,155 |
| A page key while latched | not measured | up to 86,894 |
| Screen draw with the dials | 407 | 15,609 to 20,904 stopped, 33,003 playing |
| UI tick | median 1,840, at most 119,441 | median about 2,000, at most 122,987 stopped, 175,400 playing |

**Stress run:** with Part 1 playing, the YES jump ten times; STOP, PLAY, Part 2 (PART held, RIGHT); ten more; STOP. The trial's tick count rose throughout (34,334 to 35,914), the slot stayed running, the trial rolled back with no crash, stall, freeze or skipped track logged.

`npm run perf:audit -- check sdk/octatrack/modules/lfo-view/evidence/performance.json`:

| Check | Result |
| --- | --- |
| record | key-press coldfire record for lfo-view@0.1.0-experimental |
| cycles | worst event 175400 of 26600000 cycles (1%) |
| stock benchmark | none: a key-press module adds nothing to the frame interrupt |
| stress | 20 presses of the dearest event while playing, no hang |

## Stock flows

Compared on the unit with the module installed and OFF (steps 7-9: Part switches, the soak's pattern changes, the selftest) and, with it ON, FUNC + UP/DOWN and a held trig + UP (stage 2). Not compared: scenes, LFO DESIGN, recording.

## Performance

- Procedure step 9 (installed, setting OFF, H01 playing): frame interrupt +0, CPU meter +0.2.
- CPU price, `npm run device:price -- --write --base "a726d533fc8493b3 (…)" --scene "H01, Part 1, stopped" lfo-view.mwrm`, 11 December 2026, after the developer's trials had left the stored setting ON: frame interrupt +0.1, CPU meter +0.6 at rest; 0.1 % of a frame written to `resources.cpuPrice`, readings in `evidence/cpu-price.json`. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
