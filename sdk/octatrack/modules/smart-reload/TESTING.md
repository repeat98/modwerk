# Smart Reload testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Host gate

`verify.py`: 44 checks of smart_reload.c against simulated memory and a stock RELOAD PART that copies the saved Part's
scenes back: the row's scenes written to the working Part and the bank's copy, the Part marked edited, the scene sent
to the sound per side; a `--` side left to the Part; pattern mode, no row, a row past the last, a REM row, another
bank, another Part, another Part reloaded and nothing to reload all leave stock's reload alone; stock's answer passed
back; the message is ROW SCENES RELOADED when a scene of the row came back, else stock's; beside a module that answers FUNC + CUE itself, the
next tick shows it once, over an open message only. Then `generate.py --check`: the unit is what smart_reload.c generates.

## Under ot_emu (not hardware evidence)

The row layout and the current-row variable (RESEARCH.md): rows poked with scenes showed them in the arranger rows;
PLAY from row 0 set the Part's scenes to the row's. With 0.1.0 RELOAD PART itself was not run there (the project's Part
was never saved).

0.2.0, 23 December 2026, developer build `c0e98d38` (1,068 bytes, before FUNC + CUE beside Kits was changed) on a development twin `e8c97b33`, MKII panel, no
sound, transport stopped. Part 1 saved from the Part menu, then T1's delay FB changed before each reload:

| Beside | Reload | Message | FB back to the saved value |
| --- | --- | --- | --- |
| Arr Rows, Songbook | Arranger mode, row 000 with scenes 1/1, FUNC + CUE | ROW SCENES RELOADED | yes |
| Arr Rows, Songbook | The same row, the Part menu's RELOAD | ROW SCENES RELOADED | seen on the screen |
| Arr Rows, Songbook | Pattern mode, FUNC + CUE | PART 1 RELOADED | yes |
| Arr Rows, Songbook, Kits | Arranger mode, FUNC + CUE on a pattern with a Kit | Kits' own KIT RELOADED | yes |

Then build `71f4b049` (1,204 bytes; FUNC + CUE also counts where a module replaces stock's handler, as Kits does), the same twin. The Kit or Part saved with
scenes 3 and 5, the cursor on row 000 with scenes 1 and 1; scenes read from RAM after each press:

| Beside | Press | Scenes after | FB back |
| --- | --- | --- | --- |
| Arr Rows, Songbook, Kits; build `c0e98d38` | FUNC + CUE | 3 and 5, the Kit's | yes |
| Arr Rows, Songbook, Kits | FUNC + CUE | 1 and 1, the row's | yes |
| Arr Rows, Songbook, Kits | RELOAD KIT in Part Edit | 3 and 5, the Kit's | not checked |
| Arr Rows, Songbook, Kits | Pattern mode, scenes 7 and 8 chosen, FUNC + CUE | 3 and 5, the Kit's | not checked |
| Arr Rows, Songbook | FUNC + CUE | 1 and 1, the row's | yes |
| Arr Rows, Songbook | The Part menu's RELOAD | 1 and 1, the row's | yes |
| Arr Rows, Songbook | Pattern mode, scenes 7 and 8 chosen, FUNC + CUE | 3 and 5, the Part's | not checked |

While the arranger played row 001 beside Arr Rows, Songbook and Kits (emulator with sound; the Kit saved with scenes 3 and
5, scenes 5 and 5 chosen by hand): FUNC + CUE showed KIT RELOADED, the scenes became 1 and 1, the row's, and playing went on.
The scenes in the sound, the same way (a kick on every fourth step of T1; scene 5 with VOL and XVOL at their lowest; the
crossfader at the scene B end, `fader 0` in the emulator):

| Scenes A and B | Sound |
| --- | --- |
| 1 and 1, the row's, playing | peak -20.5 dB |
| 5 and 5, chosen by hand | silent |
| 1 and 1, after FUNC + CUE | peak -20.5 dB, the same average level |
| 3 and 5, the Kit's saved pair, chosen by hand as a control | silent |

So the kick after FUNC + CUE comes from the row's scenes, not the Kit's. An earlier try had a DELAY with feedback at 127 on
the kick, whose tail no scene silences.

Temp Save (with an earlier build of the same day): on the arranger's screen FUNC + YES made no copy and FUNC + NO was
stock's DISARM ALL, so its undo was not run in arranger mode.

Then build `1fcd881c` (1,324 bytes; the message beside Kits), base `80cbb6d4`'s development twin, MKII panel, no sound,
transport stopped, beside Songbook, Arr Rows, Mute Modes, Play Modes, Defrost, Bus Comp, Push Pull, Quick Resampling and
Sidechain Comp. The Kit or Part saved with scenes 3 and 5; seen in screenshots:

| Kits | Reload | Message | Scenes after |
| --- | --- | --- | --- |
| yes, Smart Reload installed last | Row 000 with scenes 1/1, FUNC + CUE | ROW SCENES RELOADED | 1 and 1 |
| yes | RELOAD KIT in Part Edit | KIT RELOADED | not read |
| yes | Pattern mode, FUNC + CUE | KIT RELOADED | 3 and 5 |
| yes | Row 000 with `--`/`--`, scenes 7 and 8 chosen, FUNC + CUE | KIT RELOADED | 3 and 5 |
| no, Smart Reload installed first | Row 000 with scenes 1/1, FUNC + CUE | ROW SCENES RELOADED | 1 and 1 |
| no | The Part menu's RELOAD on that row | ROW SCENES RELOADED | 1 and 1 |
| no | Pattern mode, FUNC + CUE | PART 1 RELOADED | 3 and 5 |
| no, Smart Reload removed | Row 000 with scenes 1/1, FUNC + CUE | PART 1 RELOADED | 3 and 5 |

With sound, all ten and Kits, the arranger playing row 001 (the kick test above, crossfader at the scene B end): FUNC + CUE
showed ROW SCENES RELOADED, the scenes went from 5 and 5 to 1 and 1, and the sound from silent back to peak -20.5 dB, the
level before; the Kit's saved pair 3 and 5, chosen by hand, was silent. Playing went on.

Not run there: the MKI panel with 0.2.0. Whether KIT RELOADED shows for a frame first was not measured.

## On the unit

Version 0.2.0-experimental, build `71f4b049`, before the message beside Kits: a temporary trial on the developer's MKII on 25
December 2026, base `80cbb6d4` in RAM, beside nine modules with Kits. As reported: FUNC + CUE on a playing row brought the
knobs back and kept the row's scenes. Build `1fcd881c`, a temporary trial on the same unit
and base the same day, beside Kits, as the developer reported it: a row with scenes 2 and 3 gave ROW SCENES RELOADED, playing and
after STOP; a row with `--`/`--` and pattern mode gave KIT RELOADED. The developer did not notice KIT RELOADED showing first.

**Test procedure on the same MKII, 26 December 2026, run by the author's agent.** Package `1fcd881c`, revision 125716429,
the development build of a local base 0.8.11 (cf0e6ea6, identity 8d7eda73) in RAM, no other modules, ScRATCH, B16, Part 1.
- Passed: steps 1 to 4 and 6 to 10. 12 of 12 Part switches ran; the soak did 2,400 operations in 122 s with 285 pattern
  changes, no new crash record and no stall.
- At rest: frame interrupt 29.1 % before and with it, CPU meter 46.0 % and 46.1 %, no skipped render.
- Put back: no modules, B16 Part 1, stopped. All four Parts of bank B, the mutes and the focused track equal their state
  before the run, the unsaved edits of Parts 2 and 3 included.
- Not run: step 5 (on this base it fails in ot_emu, for Songbook too). An earlier start the same night stopped at step 1,
  before the unit: the packages and measurements of 0.2.0 were not made yet.

Not run with 0.2.0 on a unit: a Keep and a power cycle, project save and reload, MIDI scene changes, recording, the message
without Kits, an MKI. Everything below ran on 0.1.0-experimental, builds as named.

The developer's MKI (OS 1.40C), base `eb667962` (updated by the developer on 24 November 2026), Smart Reload the only
module, kept over USB; as the developer reported it:

- Build `42af5ec36` (package `b03bdf29`): after FUNC + CUE in arranger mode the row's scene showed as selected, but the
  Part's saved scene sounded until the row came round. Fixed in `ec80422b2`: each scene is also sent to the sound
  (stock's 0x40002df4, as SCENE A/B + TRIG does).
- Build `ec80422b2` (package `7e7889c9`): RELOAD PART in arranger mode while playing brings the knobs back to the saved
  Part and the row's scenes are selected and heard at once; pattern mode is stock's. A `--` side then took the saved
  Part's scene (rows 02/10, 03/`--`, `--`/`--` gave 03/09 and 01/09), which is not what those rows play without a reload
  (03/10, 03/10, as the main screen shows them): the developer chose the rows-above rule instead (`0008101dc`).
- Build `0008101dc` (package `717e8ec8`), beside Arr Rows 0.2.0 (`46e75872`) and Songbook with setlists (`eb6f5b44`), in
  a setlist whose song had three rows copied and pasted with Arr Rows, and a debug build of the same source showing the
  row taken and the scenes chosen: rows 0-5 (02/10, 03/`--`, `--`/`--`, then the pasted three) gave A2 B10, A3 B10,
  A3 B10 on screen, in the sound and in the message alike. RELOAD from the Part menu (the Part in use, and another
  Part) and pattern mode as expected.

## Stock flows

Compared on the unit: RELOAD PART in pattern mode (stock's), RELOAD from the Part menu. Not run: a reload stopped on a row that is not the first, reloads during scene or crossfader moves
with locks and LFOs (scenes guide), MIDI scene CCs, beside other modules.

## Edge cases

| Case | Why it is a risk | How run | Result |
|---|---|---|---|
| Pattern mode | must stay stock's | host test; the developer's MKI | pass on `ec80422b2` |
| A row side set to `--` | must get what the row plays without a reload | host test; the developer's MKI | pass on `0008101dc` |
| The Part has nothing saved | stock reloads nothing | host test | pass in the host test; not run on a unit |
| RELOAD of another Part (Part menu) | only the Part in use takes the row's scenes | host test; the developer's MKI | pass |
| A row in another bank or playing another Part | the row's scenes are not this Part's | host test | pass in the host test; not run on a unit |
| Stopped, between rows | the current row is the one PLAY continues from | the developer's MKI | pass on `0008101dc` |
| Rows pasted with Arr Rows, in a Songbook setlist | other modules edit the rows and the slots | the developer's MKI | pass on `0008101dc` |
| device:test / device:qualify lifecycle | install, Keep, Undo, removal on the scripted path | none | not run; install and Keep by hand only |

### Release build 0.1.0-experimental (29 November 2026)

Source `2b2175d2` (the diagnostic tick and the SR_DEBUG message removed), package `f6236768` (900 bytes), the
developer's MKI (OS 1.40C), development twin `46c30886` of base 0.8.2, trials only (nothing kept).

- `npm run test:procedure -- smart-reload --package … --no-emulator`: steps 1-4 and 6-10 passed (scripted unit pass,
  120 s soak, cost at rest, Part 1 on D02 put back); step 5 (emulator rehearsal) left out.
- 20 cycles of PLAY, FUNC + CUE, STOP and a Part change (FUNC + MIDI, an arrow, YES) in arranger mode: every cycle
  answered, the longest frame gap after each press 395-402 us, `health` afterwards errors 0.
- The developer, in a 120 s trial: RELOAD PART in arranger mode kept and played the row's scenes; `--` sides and
  pattern mode as expected ("вроде все ок"), as the developer reported it.
- Not tested on this package: beside Arr Rows and Songbook (build `0008101dc` was), a Keep and a power cycle, an MKII.
- ot_emu: FUNC + CUE never reached 0x4004aab4 there (a watch saw no hit), so no emulator count.

| Case | Why it is a risk | How run | Result |
|---|---|---|---|
| The dearest press while playing, 20 times with STOP and a Part change | a hang on the UI task | the developer's MKI, `device do` | pass |
| Installed and used nowhere | the 0.2-point rest limit | `device:price`, 8 readings of 16 s | 0 % (earlier 3x8 s readings +0.4, +0.4, -0.7; midi-scenes +0.4 in the same run as a control) |

### Release build after review (30 November 2026)

Source `5c3c0463`: the row's scenes only when stock's own FUNC + CUE (the jsr at 0x4005e05a) or the Part menu's RELOAD
(0x4002dd56) calls the reload, by the return address; another caller gets stock's reload only. Host gate: 23 checks,
two new (the Part menu's RELOAD; another caller). Package `86454243`, the developer's MKI (OS 1.40C).

- On a development twin `46c30886` of base 0.8.2 (RAM boot): `test:procedure` steps 1-4 and 6-10 passed (Part 1 on
  D02); five timed FUNC + CUE presses and 20 cycles of PLAY, FUNC + CUE, STOP and a Part change, every cycle answered,
  frame gaps 397-424 us; cost at rest 0 % (8 readings of 16 s; the procedure's 3 x 8 s reading +0.8).
- On the flashed base `24e480c4` (0.8.2): kept beside Arr Rows and Songbook, then a power cycle; RELOAD PART in arranger
  mode kept the row's scenes and the rest worked, as the developer reported it. The developer also saw a "wrong card"
  message at boot (and in the trial below), then the Set and projects as usual, and Songbook's setlists empty (that
  Songbook build has none); neither is Smart Reload's, which does nothing at boot.
- Beside Kits 0.1.1 and Temp Save 0.1.1 in a 120 s trial on the flashed base: both were installed (inventory), but on
  this MKI their own keys did nothing of theirs (Temp Save's FUNC + YES gave stock's ARM ALL; FUNC + MIDI opened
  stock's Part window, not LOAD KIT), so their reloads beside Smart Reload were not run; not tested on a unit.

| Case | Why it is a risk | How run | Result |
|---|---|---|---|
| Another module calls stock's reload (Kits' RELOAD KIT, Temp Save's undo) | they expect stock's reload, not the row's scenes | host test (a caller that is not stock's) | pass in the host test; not run on a unit (see above) |
| The Part menu's RELOAD | stock's second caller keeps the row's scenes | host test | pass in the host test |
| Keep beside Arr Rows and Songbook, power cycle | persistence beside the arranger modules | the developer's MKI, flashed base | pass, as reported |

## Performance

**0.2.0, ot_emu, 26 December 2026 (not hardware).** With sound, MKII panel, the development build of a local base 0.8.11
(8d7eda73), package 1fcd881c alone. FUNC + CUE on a row with scenes, from stock's reload to its message: 24,288 to 42,033
ColdFire instructions over 27 presses, against a target of 26,600,000 cycles; pattern mode 20,223 (one press). 20 cycles of
PLAY, FUNC + CUE, STOP and a Part change: ROW SCENES RELOADED 20 times out of 20, no stall, crash or loader error.
One quick press in the very moment the pattern changed never reached stock's reload in the slow emulator, so nothing was
reloaded; the same press held worked. Just before that change, with the next row already counted but the old Part still
playing, stock's PART n RELOADED shows and the module writes nothing: as designed.
Not measured: a row far down a long arrangement. CPU price on the MKII 0 % of a frame (`evidence/cpu-price.json`).

**0.1.0, the developer's MKI:** the dearest press took at most 75 ms, USB round trip included, and 20 presses while playing
passed. CPU price 0 % of a frame there too.
