# Level Scroll testing

## Host test: 0.1.0-experimental, 26 December 2026

`python3 -B sdk/drafts/level-scroll/verify.py` compiles `level_scroll.c` against a model of the menu's memory: 8 tests pass.

- Every start row and turns of -14 to 14, plus the largest possible turns, in menus of 1 to 12 rows. The cursor lands where it should and stops at both ends. The menu is drawn once a turn, and not at all at an end.
- The turn goes on to stock, with nothing touched, when the menu is closed, another encoder turns, something is on top of the menu, stock has a handler for LEVEL, or the list's numbers make no sense.
- Seven faults put into the code one at a time each failed the test.

The model cannot show that the addresses are right or how it feels. They were read from OS 1.40C.

## What stock does

Read from the OS 1.40C code, not measured: the menu's key layer lists all seven encoders with no handler, so a turn does nothing there. Eleven of the 14 encoder tables of this form in the OS have a handler for LEVEL. The file browser's adds the turn to its row, as this module does. The owner of an MKII saw LEVEL do nothing in the AED SLICE menu on 26 December 2026.

## On the unit

Not tested. The plan, as a timed test that rolls back:

| Case | What should happen |
| --- | --- |
| AED > SLICE > YES, LEVEL one click each way | one row a click, clockwise is down. If it is too fast or slow, the step changes |
| LEVEL past the first and last row | stops at the end |
| The menu on a sample with slices (longer than the window) | the list scrolls with the cursor |
| YES after LEVEL on a harmless row, then NO at the question | the row under the cursor is the one chosen; nothing changes |
| UP, DOWN, NO, FUNC + UP and FUNC + DOWN in the menu | as stock |
| FUNC held, LEVEL turned | nothing, as stock |
| LEVEL with the menu closed, in AED and on a track page | as stock |
| LEVEL while a question or message is over the menu | nothing |
| The other pages that open this kind of menu | LEVEL scrolls; name each page here |
| The same while a pattern plays | no dropout; no crash, stall or skipped render logged |

## Stock flows

Not compared on a unit yet. The table above names them.

## Performance

Not measured. The module runs only when an encoder turns: a few reads, and with the menu open one list update and one draw of the menu. The USB package is 168 bytes of code and no other memory.
