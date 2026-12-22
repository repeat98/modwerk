# LFO View testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer.

## 0.1.1-experimental: UP/DOWN only when pressed first (17 December 2026)

The author found that with LFO View and Play Modes both installed, Play Modes' TRACK + UP/DOWN did nothing: LFO View took UP/DOWN unless FUNC or a trig was held. 0.1.1 takes them only when no other key is down. Package SHA-256 `a0aab6dd18cbe66bfb4dd2e137a1b3bcaf005f9de8ee0abaddb396f7eb9a194b` (4,908 bytes of code and data, 104 of bss, no stock-code sites), built as below. The sections after this one are about 0.1.0's package `d7ce0cb7`.

- Host gate: `python3 -B sdk/octatrack/modules/lfo-view/verify.py`, 65 passed, 0 failed. New: TRACK 1, TRACK 8, CUE, REC or TEMPO held, then UP or DOWN, left alone through repeats and release and taken again after; UP first, then TRACK; TRACK + DOWN while latched, the latch stays; FUNC + UP while latched ends it; a key held while the setting goes from OFF to ON.
- ot_emu, not hardware evidence: twin `a726d533`, LFO VIEW ON, T1's SRC page, a watch on stock's UP/DOWN handler `0x400491a0`, the site Play Modes hooks. Play Modes itself was not installed: a trial of both as one set was refused on this twin (reason not found).

| Gesture | 0.1.0 reaches the handler | 0.1.1 reaches the handler |
| --- | --- | --- |
| DOWN held alone + knob A | no | no |
| TRACK 1 held + DOWN, + UP | no | yes |
| CUE held + DOWN | no | yes |
| UP tapped (latch, then unlatch) | no | no |
| Latched, TRACK 1 held + DOWN | no | yes |

- Cost in ot_emu, measured again (`evidence/performance.json`): the dearest call 160,843 instructions, a UI tick while playing; 20 YES jumps while playing without a hang. UP or DOWN costs up to 1,395.
- On the unit, the author's test: Octatrack MKII, OS 1.40C, flashed base `e05aee5b` (0.8.7) with 23 kept modules, Play Modes `be4ff75a` among them. Package `a0aab6dd` in a 240 s RAM trial, rolled back, 17 December 2026. Asked whether TRACK + UP/DOWN and LFO View's own controls both worked as expected, the author reported: "Both worked". The steps given also covered TRACK + DOWN while latched; the report does not name it separately. The unit logged no fault and one note, the CPU at 90 % or more for 1 s; its log holds such peaks from before the trial too, without LFO View installed. All 23 modules were live afterwards.
- On the unit, the agent's tests, 17 December 2026, package `a0aab6dd` on development twin `a726d533` of base 0.8.6 (RAM boot), bank H, H01, Part 1. `npm run test:procedure -- lfo-view --package … --no-emulator --scene 'H01, Part 1, stopped'`, 308 s: steps 1 to 4 and 6 to 10 passed, step 5 not run. Self-test passed, longest frame 396 µs; soak 2,400 operations with 300 pattern changes; at rest frame interrupt +0.1, CPU meter +0.7; Part 1 working = saved at the end. The stored setting was ON.
- By hand in RAM trials, LFO VIEW ON: the SETTINGS row and its ON; the dials on SRC (PTCH, LFO 3) and FX2 (BASE, LFO 1); DOWN + knob, +10 and -10, and +48 and -48, Part 1 byte for byte the same after; TRACK 1 + DOWN, and the same after a tap on UP; the YES jump from LFO 1 to FX2 BASE. Each trial rolled back with nothing logged. Screens only: the latch itself and the trig LEDs can't be read over USB.
- Before those, some screens were driven after their trial had ended: `device-send.py` waits behind a running trial unless this checkout holds the unit (`npm run unit -- hold`). They are not counted here. Keys sent blind in PROJ also reached SAVE CUR BANK, and bank H of the scratch project was very probably saved to the card.
- A twin of 0.8.7 (`0d9702df`) started in ot_emu but hung on the unit after its RAM boot (blank or frozen screen, no USB); a power cycle brought the flashed base back. Cause not known.

| Edge case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| TRACK + UP/DOWN beside Play Modes | The reported conflict | Author's trial beside Play Modes | reported as working |
| TRACK + UP/DOWN while latched | The latch took every UP/DOWN | Host gate, ot_emu; a step of the author's trial | passed in the first two; not reported separately on the unit |
| UP or DOWN first, then another key | Must stay LFO View's | Host gate | passed there; not tested on the unit |
| The other key let go before UP/DOWN | The release must go where the press went | Host gate | passed there; not tested on the unit |
| A release another module takes | Its key would count as held until pressed and let go again | Not run | not tested |

## Host gate

`python3 -B sdk/drafts/lfo-view/verify.py`, 10 December 2026, on the draft's first commit: 49 passed, 0 failed. It compiles `lfo_view.c` for the host (`LV_HOST`) against a model of the OS 1.40C memory it reads and stubs of the stock routines it calls. It covers the SETTINGS record and OFF; the dial on a modulated knob only; the dotted outline at depth 0; no dial past PMTR 29, in another trig mode or in MIDI mode; UP/DOWN + knob through the page-1 writer, clamped; trigs 11-13; LED repaint only on change; tap latch; letting go off the page; FUNC + UP, MIDI, a window and a held trig staying stock's; another trig mode while held; OFF while latched; the YES jump. It proves logic only, not the drawing on a real screen.

## Build

- Source: revision `e6609d6ee538` (sdk/drafts/lfo-view as committed).
- Package: `python3 -B sdk/runtime/loader/build.py sdk/drafts/lfo-view/package.c --subscribe ot_settings:lv_setting:50 -o lfo-view.mwrm`, with the pinned m68k-elf GCC 16.2.0 and binutils 2.47 (octabam's `make setup-linux`). Module `a5dbfbb6`, 5,464 bytes: 4,728 of code and data, 96 of bss, 104 relocations, 5 hooks (module_draw, module_key, module_enc, module_tick, an ot_settings record), no stock-code sites. SHA-256 `d7ce0cb727a6ccdefd935762aad442280e45de9492d0cd995aa84176ef671ce3`.
- `npm run module:dev -- lfo-view --build-only` does not build it ("neither DSP code nor ColdFire units"): a C-only draft is built with `build.py` as above, as Slice Mem was.

## On the unit

Unit: the developer's Octatrack MKII, OS 1.40C, RAM-booted on development twin `a726d533` of base 0.8.6 (the twin Slice Mem was tested on; the flashed base `ddb56b72` is unchanged). Scratch project, bank H laid out as docs/TEST_PROCEDURE.md's test bank, starting on H01, Part 1 equal to its saved copy, transport stopped. USB bridge on Windows, session in WSL2 (`device serve --socket 47811 --share /tmp/modwerk-share.sock`). Run by a Claude Code agent, 11 December 2026.

### Removal while latched, and a latch change tried and dropped

The review asked what happens when the module is removed (an Undo or a sync) while UP or DOWN is latched. The latch sets aside stock's trig LED layer pointers (`0x460e762c`, `0x460e7630`) until unlatched. The base calls no module before removing it, and in ot_emu stock never filled those words again (page keys, track keys, FUNC + UP/DOWN, TEMPO, PROJ, MIXER, a pattern change), so a removal mid-latch leaves the trig LEDs dark until a power cycle, and in another trig mode leaves TRACKS.

A build that left the trigs to stock while latched (`6f39101f`, 11 December 2026) passed its procedure and agent checks on the unit, including a trial rolled back mid-latch from CHROMATIC with the LED words intact afterwards. The developer tried it and rejected it: the latch exists to keep the LFO selection on trigs 11-13 while turning knobs freely ("Latched should latch both the LFO Tracks screen (showing all 6 dials), and also latch the LFO Trig selection buttons"). The source went back to `d7ce0cb7`'s, byte for byte (rebuilt: the same SHA-256), and the README lists the removal case as a limitation. A call before removal is noted as a request for the base.

### LFO depth on the dial, 11 December 2026

The developer saw the inner pixel stop short of the outer ring's ends. Measured on the unit without the module (the engine's PTCH word for T1 at `0x80000510`/`0x80000690`, as `live_value` reads it, 2,000 reads a depth over USB), PTCH at 24, LFO 1 alone at speed 16, triangle: depth 8 gave 16-32, 16 gave 8-40, 32 gave 0-56, 64 gave 0-88, 127 gave 0-127. One LFO at depth D swings the value by ±D, the range the ring draws. With LFOs 1 and 2 both on PTCH at depth 32 and speed 97 (the Part as it was), the two partly cancel, so the value stays well inside the ±64 the ring shows as the reach. No change to the code. The Part reload after the sweep also reverted Part 1's unsaved edits; T1's LFO values were turned back by hand.

Developer's 120 s RAM trial of `d7ce0cb7` afterwards (rolled back, nothing logged): LFO 1 alone at 32 and at 127 on PTCH, LFO 2 back at 32, and the latch holding trigs 11-13. The developer's report: "Both as expected".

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
| A Part or pattern change while latched | State kept per track | not run on `d7ce0cb7` | not tested |
| MIDI tracks | Must stay stock | host gate only | not tested on the unit |
| YES on DESIGN, or on another module's destination | Must stay stock | host gate only | not tested on the unit |
| Install, Keep and removal (Keep each way) | The lifecycle a release must deliver | `device:qualify --keeps-ok` | passed |
| Removal or a sync while latched | Stock's LED layer pointers are set aside while held or latched | ot_emu only (the words stay zero) | documented: dark trig LEDs until a power cycle |
| LFO depth range on the dial | The ring and the pixel must match what the engine does | Engine read on the unit at five depths; developer's trial | passed: ±depth, as drawn |
| Keep and power cycle with it ON | Persistence of the setting | Developer, flashed base `ddb56b72` | passed: still ON, dial shown |
| Part reload, project save and reload with it ON | Selection in RAM | not run | not tested |

### Stage 2: the developer's test

Three 120 s RAM trials of package `d7ce0cb7` on the same twin (inventory read before each: `lfo-view`, module `a5dbfbb6`), each rolled back with no crash, stall, freeze or skipped track logged and Part 1 on H01 reloaded after. The developer's report, as given (11 December 2026):

1. The dial and its inner pixel while playing: "All elements displayed exactly as expected."
2. Trig LEDs 11-13 while holding DOWN, stock's back after: "the 3 Trigs displayed and behaved exactly as expected"
3. Another trig mode while holding UP: "The display switched temporarily to show all 6 parameters with the LFO dials exactly as expected then switched back to the previous Trig mode when the UP button was released."
4. FUNC + UP and a held trig + UP staying stock: "This worked exactly as expected"
5. How speed and depth changes sounded: "Exactly as expected"
6. Anything wrong: "Nothing felt or looked wrong"

Not done: project save and reload with it ON.

**Keep and power cycle, 11 December 2026.** The developer power-cycled to the flashed base `ddb56b72` (Slice Mem `8729fd82` kept alone, noted first). With the developer's OK, the agent installed `d7ce0cb7` in a 10 s trial (no fault logged) and kept it with `node scripts/device.mjs try lfo-view.mwrm --seconds 10 --accept`: active set `d7ce0cb7…`, generation 1, inventory Slice Mem and LFO View `a5dbfbb6`. The developer set LFO VIEW to ON, power-cycled, and reported: "Still ON, dial shows". LFO View stays kept on the unit.

## Screenshots

`media/ot-setting-on.png`, `ot-src-dial.png` and `ot-yes-jump.png`: the unit's LCD read over USB (`device-send.py png:`), 17 December 2026, package `a0aab6dd` in RAM trials on twin `a726d533` (MAIN SHA-256 `00b8e72d…`), rolled back with nothing logged. The animations are 0.1.0's, package `d7ce0cb7`, 11 December 2026. Plan and hashes in `media/capture.json`.

## Emulator

Not hardware evidence. `ot_emu` (octabam `f7d72906`, Modwerk's adapted build from `scripts/octatrack-emulator/build.py`), `--interactive --dsp --dsp-rt --frame`, `pace on`, MKII panel, no card, on twin `a726d533` (MAIN SHA-256 `00b8e72d…`), 11 December 2026. A USB session beside it (`device.mjs serve --emulator`); package `6f39101f` (the latch fix) in 120 s trials, each rolled back with nothing logged. Instructions counted with `watch`/`hits` between the base's call sites and their returns: key `0x40061dc8`, encoder `0x40061e00`, UI tick `0x40061e94`, screen draw `0x40013cae`. Each count includes the stock code and interrupts inside the call. LFO VIEW ON, T1 with all three LFOs on PTCH (stock's default; the dial reads 1.2.3). The first measurement, on package `d7ce0cb7` before the latch fix, read the same within a few per cent; its dearest call was a UI tick at 175,400.

| Call | Without the module | With LFO View |
| --- | --- | --- |
| UP or DOWN held, a tap to latch, DOWN held over a latch (key) | 386 | about 3,000 |
| A trig while latched, left to stock (key) | not measured | 2,770 |
| UP/DOWN + knob A, held or latched, SPD or DEP written (encoder) | 26,413 | 68,941 to 68,957 |
| YES in LFO SETUP, the jump (key) | not measured | 148,284 to 150,876 |
| A page key while latched | not measured | up to 86,705 |
| A Part change while latched and playing (key) | not measured | up to 33,117 |
| Screen draw with the dials | 407 | 14,788 to 16,271, 21,159 playing |
| UI tick | median 1,840, at most 119,441 | median about 1,920, at most 126,880; 160,843 in the stress run |

**Stress run:** with Part 1 playing, the YES jump ten times; STOP, PLAY, Part 2; ten more; STOP. The trial's tick count rose throughout (59,330 to 66,568), the slot stayed running, `ui` read part 2 at the end, and the trial rolled back with no crash, stall, freeze or skipped track logged.

`npm run perf:audit -- check sdk/octatrack/modules/lfo-view/evidence/performance.json`:

| Check | Result |
| --- | --- |
| record | key-press coldfire record for lfo-view@0.1.0-experimental |
| cycles | worst event 160843 of 26600000 cycles (1%) |
| stock benchmark | none: a key-press module adds nothing to the frame interrupt |
| stress | 20 presses of the dearest event while playing, no hang |

## Stock flows

Compared on the unit with the module installed and OFF (steps 7-9: Part switches, the soak's pattern changes, the selftest) and, with it ON, FUNC + UP/DOWN and a held trig + UP (stage 2). Not compared: scenes, LFO DESIGN, recording.

## Performance

- Procedure step 9 (installed, setting OFF, H01 playing): frame interrupt +0, CPU meter +0.2.
- CPU price, `npm run device:price -- --write --base "a726d533fc8493b3 (…)" --scene "H01, Part 1, stopped" lfo-view.mwrm`, 11 December 2026, after the developer's trials had left the stored setting ON: frame interrupt +0.1, CPU meter +0.6 at rest; 0.1 % of a frame written to `resources.cpuPrice`, readings in `evidence/cpu-price.json`. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
