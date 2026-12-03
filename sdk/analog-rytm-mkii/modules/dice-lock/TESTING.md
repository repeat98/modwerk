# Dice Lock testing

- Module: `analog-rytm-mkii/dice-lock` 0.1.0-experimental, Analog Rytm MKII OS 1.74, on the Modwerk base (core-ar2 0.7).
- Unit: chevyone's Analog Rytm MKII, every build RAM-booted over the development link on the development base (plain
  variant, main 7e55ba8ac, `.elemod` 73a7737e); the flash held DV01. Nothing was written to the flash.
- Builds: DL08 to DL29 from this folder (`node scripts/link-image.mjs --stock … --elemod … --module analog-rytm-mkii:dice-lock`).
  DL29 is this source without the probes: `.syx` `a598dc90ac6a9cf1bf3ecf26ee57b7b2e288658318faeae7b032d9fd111c7445`.
  DL28 is DL29 plus a timer around the tick and the draw, for the CPU figures.
- Package: `sdk/imports/packages/dice-lock/dice-lock-0.1.0-experimental-os1.74.elemod` (`e0981f73…`), compiled in the
  pinned toolchain (`scripts/build-elemod-isolated.sh`, recipe `bbf9fb48…`) and exported by `package-elemod-recipe.mjs`.
  DL30 links it with the same base: `.syx` `18a449cc69f860575b01599a483b2de1ae38ea95c99f7de61f02623ba1d4d2a4`. The unit
  reported the same image CRC for DL29 and DL30 (`f7a3fdd2`), so the results below are the shipped package's.
- Procedure: `npm run test:procedure -- analog-rytm-mkii:dice-lock --stock … --elemod … --label DL30 --link` stopped at
  step 1 before the package was pinned: `module:doctor` failed only its browser-builder line (no pinned `.elemod`).
  Steps 2, 4, 5, 8 and 9 do not exist for the Rytm yet (the runner says so); steps 6, 7, 10 and 11 were done over the
  link by hand, below.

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
| Patterns longer than 16 steps, a track at its own speed | the step word and the bar | not run | not run |
| Power cycle, pattern change | the slots live in RAM only | known: the locks stay and stop following (README) | as documented, not run on DL29 |
| Beside other Rytm modules | key gestures and sites | not run: linked alone | not run |

## Not tested

- A project save and reload, and a power cycle with the locks saved.
- The test cases in `sdk/machines/analog-rytm-mkii/tools/cases/dice-lock/` with `rytm_test.py` (written from the link
  test above, not yet run by the runner).
- rytm-emu.
