# Level Scroll testing

## Host test: 0.1.3-experimental, 26 December 2026

`python3 -B sdk/drafts/level-scroll/verify.py` compiles `level_scroll.c` against a model of the memory it reads: 13 tests pass.

- For the menu and for FILE: every start row and turns of -14 to 14, plus the largest possible turns, in lists of 1 to 12 rows. The cursor lands where it should and stops at both ends. The right list is drawn once a turn, and not at all at an end.
- The turn goes on to stock, with nothing touched, when the menu is closed, another encoder turns, UP belongs to something else (a window on top, FUNC held, another page), LEVEL has a use (ATTR), or the list's numbers make no sense.
- FILE is drawn at once, and once in a UI tick at most: later turns in the same tick are drawn together on the next. If something opens over the page first, the draw is left to stock. An idle tick reads and draws nothing. The menu is drawn every turn.
- Nineteen faults put into the code one at a time each failed the test.

The model cannot show that the addresses are right or how it feels. They were read from OS 1.40C.

## What stock does

Read from the OS 1.40C code, not measured: the menu's key layer lists all seven encoders with no handler, so a turn does nothing there. AED's FILE page gives all seven a handler that returns at once. Ten of the 14 encoder tables of this form in the OS put LEVEL to use. The file browser's adds the turn to its row, as this module does. Stock draws an AED page only when a timer that runs every fourth UI tick finds a request, about 15 times a second, UP and DOWN included. The menu is drawn on every press.

The owner of an MKII saw LEVEL do nothing in the AED SLICE menu on 26 December 2026.

## Hand trial: 0.1.0-experimental, 26 December 2026

Package sha256 `8fbe66f12dceb7e08bb47d9011d004b89e1cbc593b85b125ace4d894dd2cfaa7`, on the author's MKII, OS 1.40C, flashed released base 0.8.10 `0541c8f4`, beside 31 installed modules: `node scripts/device.mjs test <package> --seconds 600`, rolled back.

- The author worked from a list: one click at a time, both ends, YES on CREATE SLICE GRID, LEVEL on a track page, the menu while playing. Their report: "moves at the right speed and as expected". They did not report the steps one by one.
- They found that LEVEL does not scroll AED > FILE, which is a page and not a pop-up menu. 0.1.1 adds it. ATTR stays stock, as they asked: LEVEL changes values there.
- Verdict: no crash, stall, freeze or skipped track. Crash and stall records unchanged, 0 renders skipped, all 31 modules present afterwards.

## Hand trial: 0.1.1-experimental, 26 December 2026

Package sha256 `35efa4b835d9b3fd602cb3e9b1ea59a3a43d756e548a2ce5fb859d6c4d72ae9e`, the same unit, base and 31 modules, `--seconds 600`, rolled back.

- The author's report: FILE scrolls, though not as smoothly as the other menus, and no dropouts while a pattern plays. They did not report on ATTR, the ends or the other steps.
- 0.1.1 asked for stock's timed draw, which explains the coarse look. 0.1.2 draws the page at once.
- Verdict: no crash, stall, freeze or skipped track. Crash and stall records unchanged, 0 renders skipped, all 31 modules present afterwards.

## Hand trial: 0.1.2-experimental, 26 December 2026

Package sha256 `f735a2252b30c0d6cdd198a89a382d8c5fcf97d008262b90f7254b505bfdcbcd`, the same unit, base and 31 modules, `--seconds 600`, rolled back.

- The author's report: FILE is "still not as smooth as the other menus but much better". They did not report on ATTR, the ends, listening while playing, or the pop-up menu on this version.
- Verdict: no crash, stall, freeze or skipped track. Crash and stall records unchanged, 0 renders skipped, all 31 modules present afterwards.
- A likely cause of what is left: 0.1.2 drew at most every 16 ms and gave any sooner turn to stock's timed draw, up to about 66 ms later, the last click of a spin included. 0.1.3 draws such a turn on the next UI tick, about 16 ms at most. The 0.1.3 trial bears this out.

## Hand trial: 0.1.3-experimental, 26 December 2026

Package sha256 `0be7220a3a3abdc2f688360c7a80519f2a163cca680622d6da4bdc4ac121c80d`, the same unit, base and 31 modules, `--seconds 600`, rolled back.

- The author's report: "file scrolls as smoothly as the other popups and theres no dropouts when audio plays". They did not report on ATTR or the ends.
- Verdict: no crash, stall, freeze or skipped track. Crash and stall records unchanged, 0 renders skipped, all 31 modules present afterwards.

## The package that would ship

Built as the site publishes it (`titled()` in `scripts/octatrack-module-packages.py`): ABI 8, 416 bytes, sha256 `2eb524b3e57314120a41487dec6177a4d6f302ecfae01e7af80498803d76e947`, the same from two builds. Its code, data and relocations are byte for byte those of the 0.1.3 trial package above; only the header differs. This file has not run on a unit.

## On the unit

A release run still has to cover this full list; the hand trials above cover part of it:

| Case | What should happen |
| --- | --- |
| AED > SLICE > YES, LEVEL one click each way | one row a click, clockwise is down. If it is too fast or slow, the step changes |
| LEVEL past the first and last row | stops at the end |
| The menu on a sample with slices (longer than the window) | the list scrolls with the cursor |
| YES after LEVEL on a harmless row, then NO at the question | the row under the cursor is the one chosen; nothing changes |
| UP, DOWN, NO, FUNC + UP and FUNC + DOWN in the menu | as stock |
| FUNC held, LEVEL turned | nothing, as stock |
| AED > FILE (FX2), LEVEL one click each way and past both ends | one row a click, stops at the ends, as smooth as the menu |
| AED > FILE, LEVEL spun fast, stopped and playing | no lag behind the knob, no dropout |
| A question or window opened from FILE, LEVEL turned | the list behind it does not move |
| AED > ATTR (FX1) and the other AED tabs, LEVEL turned | as stock |
| LEVEL with the menu closed, on a track page | as stock |
| LEVEL while a question or message is over the menu | nothing |
| AED > TRIM > YES and AED > EDIT > YES, and one list opened from each | LEVEL scrolls; leave with NO |
| The menu to edit or save a recording; RENAME and DELETE; RANDOMIZE and INVERT | LEVEL scrolls; leave with NO |
| The same while a pattern plays | no dropout; no crash, stall or skipped render logged |

## Stock flows

Not compared on a unit yet. The table above names them.

## Performance

Not measured. On a UI tick the module checks one flag, and draws FILE if a turn is waiting. When an encoder turns: a few reads, and with the menu open one list update and one draw of the menu. The USB package is 300 bytes of code and 4 of memory.
