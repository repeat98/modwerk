# Dice Lock testing

- Module: `analog-rytm-mkii/dice-lock` 0.1.0-experimental, Analog Rytm MKII OS 1.74, on the Modwerk base (core-ar2 0.7).
- Unit: chevyone's Analog Rytm MKII, every build RAM-booted over the development link on the development base (plain
  variant, main 7e55ba8ac, `.elemod` 73a7737e); the flash held DV01. Nothing was written to the flash.
- Builds: DL08 to DL41 from this folder (`node scripts/link-image.mjs --stock … --elemod … --module analog-rytm-mkii:dice-lock`).
  DL29 is this source without the probes: `.syx` `a598dc90ac6a9cf1bf3ecf26ee57b7b2e288658318faeae7b032d9fd111c7445`.
  DL28 is DL29 plus a timer around the tick and the draw, for the CPU figures.
- Package: `sdk/imports/packages/dice-lock/dice-lock-0.1.0-experimental-os1.74.elemod` (`e0981f73…` for DL30; rebuilt after the second review as `c5bdcd86…`), compiled in the
  pinned toolchain (`scripts/build-elemod-isolated.sh`, recipe `bbf9fb48…`) and exported by `package-elemod-recipe.mjs`.
  DL30 links it with the same base: `.syx` `18a449cc69f860575b01599a483b2de1ae38ea95c99f7de61f02623ba1d4d2a4`. The unit
  reported the same image CRC for DL29 and DL30 (`f7a3fdd2`), so the first results below are the first package's.
- Procedure: `npm run test:procedure -- analog-rytm-mkii:dice-lock --stock … --elemod … --label DL30 --link` stopped at
  step 1 before the package was pinned: `module:doctor` failed only its browser-builder line (no pinned `.elemod`).
  Steps 6, 7, 10 and 11 were done over the link by hand, below. Steps 2 (beside other modules) and 5 (`rytm_test.py
  emu`) do exist for the Rytm (the Rytm column of docs/TEST_PROCEDURE.md); they were run after review, on DL37 to DL39
  below. Steps 4, 8 and 9 do not apply.
- After review (4 December 2026): DL37 links this source with sample-layer, lfo-rnd, quick-velocity-aftertouch-assign
  and ctrl-all on the same base; DL38 links it alone; DL39 is DL37 plus the own-speed fix.
- Second review (4 and 5 December 2026): DL40 links this source (the window stays shut on a knob with no lock word)
  with the same four modules: `.syx` `c6b294dc8009cd24b88bf754fdf0ac7e1017c46d3f241839c0ead26d2aa0ab3b`. DL41 links
  the shipped package instead of the source, with the same modules and label: the same `.syx` SHA-256, byte for byte.
  The unit reported DL40's image CRC `b8799f3f` for every run below.

## Over the link on DL29 and DL30 (3 December 2026)

Pattern A01 playing, track 10 (OH) selected, reading the pattern's lock block before and after each gesture:

1. FLTR, knob E held, LEVEL ten detents right: the window "DICE LOCK FRQ", four squares, STEPPED (screenshot); FRQ
   locked on all 16 steps.
2. YES + knob E: FRQ's 16 locks changed, depth kept.
3. SRC, knob A held, LEVEL ten detents right: "DICE LOCK TUN"; TUN locked on 16 steps. The pattern's PAD SCALE read
   scale 4, key 5 (F Mixolydian): every TUN value fell on F G A Bb C D Eb.
4. Back on FLTR, YES + knob E: FRQ changed again although TUN was held last (each parameter keeps its own dice).
5. NO + knob E, then SRC, NO + knob A: the track's locks were byte for byte as before step 1, the two rows the user
   had there (words 5 and 11) untouched.

The same five steps on DL30 (the package) passed again; its TUN values fell on F G A Bb C D Eb as well.

## After review: the cases, beside other modules, 64 steps, own speed, power cycle (4 December 2026)

Two bugs found and fixed on the way:

- NO and NO + knob put the lock values back but not stock's count of locked words on the step (step + 84), which
  stock's own TRIG + knob clear decrements. Found by comparing with a stock clear in the emulator; now restored too.
- Beside sample-layer, its ENGINE page (which it answers as page 16 before DICE LOCK was asked) opened the DICE LOCK
  window and locked SMPL TUN. DICE LOCK now asks first for pages 1-7 and 12-19, never answering, so it always knows
  the page on screen. One build with 27 such entries beside the neighbours stopped opening the window anywhere, with
  no link warning, and 15 entries work. The cause is not explained: the core walks the list to its end with no cap, so
  this is not a known limit. A core "page on screen" hook (base work) would make the entries unnecessary.

Results:

| Step | Build | How | Result |
| --- | --- | --- | --- |
| 5, emulator | DL37 (with the four modules), DL38 (alone) | `rytm_test.py emu`: `dice-lock-hold-undo`, `dice-lock-two-params`, and `dice-lock-beside` on DL37 | pass |
| 7, unit | DL37 | `rytm_test.py unit … --allow-state-change --record`, the same three cases | pass; references recorded |
| 2, beside | DL37 on the unit | the five link steps above again, plus the screens | pass: the window opens on FLTR FRQ, SRC TUN, SMPL (sample-layer) and LFO SPD; ENGINE shows sample-layer's list and LFO RND's LEVEL reaches stock's list, neither opens the window nor writes a lock |
| 64 steps | DL37 | pattern LEN 64, BD's TUN held to the right, read over the link | pass: all 64 steps locked, counts 1, the 16-step bar repeated four times; YES rolled; NO byte for byte as before, counts included |
| Own speed | DL37, then DL39 | PER TRACK, BD at 2X, LEN 16 | DL37 refused silently (the window stayed on TURN LEVEL); fixed in DL39: 16 steps locked, a new bar every track bar while held, YES rolls, NO restores. Step alignment by ear not judged; 1/2X not run |
| Power cycle | DL39, then DV01 | 16 FRQ locks on BD, SAVE PROJECT, power off and on (DV01 boots, without DICE LOCK) | pass: the 16 locks and counts byte for byte as before; the user heard the pattern sound the same |

## Second review on DL40 (5 December 2026)

Unit at rest, pattern A01, BD selected, RAM-booted DL40, every run through the unit queue:

| What | How | Result |
| --- | --- | --- |
| The three cases | `rytm_test.py unit dice-lock-hold-undo dice-lock-two-params dice-lock-beside --allow-state-change --record` | 3 pass; window references recorded again |
| TUN in F Mixolydian | SRC knob A held, LEVEL ten detents right, let go; BD's lock rows read | 16 steps locked, TUN 69 57 73 66 74 67 69 62 64 66 76 54 71 73 59 61: every offset from 64 on F G A Bb C D Eb |
| PAD SCALE changed after the locks | the user set PAD SCALE to CHROMATIC (key F); rows read again | unchanged: the locks keep the scale they were rolled in |
| CHROMATIC | YES + knob A, rows read | 72 58 54 53 62 56 75 72 59 65 76 50 46 49 68 50: offsets off Mixolydian (−11, −6, 1, 8, 11), every semitone in use |
| NO + knob after the scale change | NO + knob A, rows read | BD's lock block empty again, counts 0, as before the hold |
| sample-layer's TRANSIENT | BD's ENGINE set to TRANSIENT by the user; SMPL knob A held + LEVEL ten right, knob E held + LEVEL ten left; screens and the lock block read | pass: no window, stock's TRK LEVEL popup each time, the lock block byte for byte as before |

## Earlier builds on the unit

- DL08, DL09: the follow and the depth: locks = knob + dice × depth, moving with the knob and kept at the edges.
- DL13, DL14: SMOOTH glides through stock parameter slide; STEPPED stays square after the slides SMOOTH made go.
- DL20: the sticky centre (four detents to leave 0, two a square), YES + knob at the same depth.
- DL22: SRC names from the machine's own page (B DET, C DEC, E CFG, G BAL on the checked machine); no crash.
- DL23: NO + knob on CP's FRQ: the 16 locks back to what they were before; the unit kept answering.
- DL24: TUN keeps to PAD SCALE (by ear, D Dorian). PAD SCALE is per pattern, the same two bytes in every track.
- DL25: eight slots. DL26 broke the page detection (no window anywhere); DL27 fixed it: FLTR knob A gave ATK and SRC
  knob A gave TUN over the link.

## CPU (DL28, 3 December 2026)

DMA timer 0 around every `ev_tick` and `ev_draw` call, two reads about five seconds apart, pattern playing:

| State | Tick | Window drawing |
| --- | --- | --- |
| Stopped, no parameters | 0.006 % | 0.000 % |
| Playing, no parameters | 0.140 % | 0.001 % |
| Playing, a knob held and rolling | 0.444 % | 3.04 % |
| Playing, eight parameters following | 0.180 % | 0.011 % |
| Eight parameters, a followed knob turning | 0.442 % | 0.001 % |

The share is of elapsed time and includes any interrupt that ran during a call, so these are upper bounds. Nothing runs
in the audio interrupt. While nothing is held, each tick reads one parameter's knob.

## The user's own stage (as reported)

- "this is the bomb", "real good now it has that inspired vibe": stepped and smooth heard as distinct after DL14.
- TUN in a scale: "funciona, va en una escala" (DL24).
- Eight parameters: "los recuerda ahora" (DL25); TUN on the open hat works on DL27.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| NO while holding | the hold's locks, slides and lock trigs must all go back | DL23, DL29 over the link | pass: locks byte for byte as before |
| Two parameters on one track | one slot must not overwrite another | DL29 over the link, step 4 | pass |
| SRC page detection | stock asks other pages' info while SRC shows | DL27 and DL29 over the link, SRC knob A | pass: TUN, not the LFO's SPD |
| TUN in a scale | the snap must use the key | DL29: values against F Mixolydian | pass |
| LOCK MEM FULL! | a new row with no room | not run: no pattern near the limit was built | not run |
| Screen saver | the window must not draw over a dark screen | not run | not run |
| Patterns longer than 16 steps | the step word and the bar | DL37, LEN 64 over the link | pass |
| A track at its own speed | the step word and the bar | DL39, BD at 2X over the link | pass (failed on DL37, fixed); 1/2X not run |
| Power cycle | the slots live in RAM only | DL39: save, power cycle, read over the link | pass: locks byte for byte, plays the same |
| Pattern change | the slots live in RAM only | known: the locks stay and stop following (README) | as documented, not run |
| Beside other Rytm modules | key gestures and page info | DL37: emulator, unit cases and screens | pass after the ENGINE fix |
| Lock count on undo | stock counts locked words per step | emulator against a stock clear, then DL37 | pass after the fix |
| PAD SCALE CHROMATIC | the snap's table ends before it | DL40: YES + knob on TUN, values read | pass: every semitone |
| PAD SCALE changed after locks are written | the locks were snapped to the old scale | DL40: CHROMATIC after F Mixolydian, values read, then YES | locks keep the old scale until YES or a new hold (README) |
| SMOOTH on TUN | the slide moves between two notes | not run | documented: the glide passes notes outside the scale (README) |
| SRC TUN and SMPL TUN both rolled | each snaps on its own | not run | documented: their sum can leave the scale (README) |
| A knob with no lock word (sample-layer's TRANSIENT) | the window would take LEVEL and write nothing | DL40, SMPL knobs A and E | pass: no window, LEVEL stays stock's, no lock written |

## Not tested

- LOCK MEM FULL!, the screen saver, a pattern change while slots follow.
- Track speeds other than 1X and 2X, and the exact step alignment at 2X by ear.
- SMOOTH on TUN through notes outside the scale, and SRC TUN with SMPL TUN, by ear (documented in the README).
- The second review's power cycle: the power cycle ran on DL39; DL40 changes only the window's opening.
