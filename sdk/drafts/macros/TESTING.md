# Macros testing

Host test (`test_macros.py`): opening and closing, choosing tracks and parameters, inverted tracks, both pages, range limits, a track without the effect, held scenes and trigs, restoring and rejecting the saved record.

Emulator: Not tested.

Unit, 21 December 2026: MKII, OS 1.40C, RAM-booted development base `4bf14cbc`, no other module, package `0a41b6f7`, two timed tests driven over USB (remote keys and encoders), on an unused bank.

- Without the module, T1 held + knob A pressed left no visible change on the screen (one press, knob A only).
- With it, the page opened and drew; NO and FX1 returned to the stock screens.
- Knob A on FX1 BASE for T1 and T2: +10 changed both from 0 to 10 in the Part and no other FX1/FX2, AMP or LFO value; -10 put them back. +200 stopped at 127, -200 at 0.
- Choosing a parameter (FX1 BASE, AMP VOL) and tracks by holding a knob worked. The six assignments came back after the module was removed and loaded again.
- Turning while an empty pattern played: no skipped render, crash or stall. Both tests rolled back cleanly.

Later builds the same night, same unit and base, no other module, driven over USB:

- `f5da01e1`: a knob clicked is selected; a track tapped and the parameter turned while selected. The author used the page by hand; the log shows it opened four times in a row.
- `49260e74`: the numbered squares.
- `335e75f4`, on an unused bank: FX1 DEC with T7 normal and T8 inverted, +5 gave 69 and 59 from 64, -5 put both back.
- `7d7577ff`: RIGHT and LEFT change the page, each with its own assignments; page 1's record of the earlier build was read unchanged. No crash, stall or skipped render.
- `c881395f`: the six help steps drew and moved; YES went through them. While they showed, stopped, the longest frame was 39.6 %, 0 skipped.
- `5e4c1ed5`: both pages with their page number, a selected knob, help steps 1 and 6, on the screen; assignments unchanged by it.
- Stock, no module: a LEVEL click shows the level as a number for a moment; Part 1's bytes did not change (one click).
- `e15befec` (the source with HINT_FOR at 36000 ticks, so the hint waits for a key): the hint showed after the start. The author then used the LEVEL click and the help by hand and liked it. The six-second hint itself: host test only.
- A trial is not removed while the sequencer plays: STOP, then `recover`.

Not tested: a judgement of the sound, a power cycle, the CPU price, other modules.

Still to check: LEVEL pressed and turned; the value heard on a track that is not shown; Part save and reload; a power cycle; P-locks and scenes on a macro's parameter; beside LFO View and Butter Fingers.
