# Octatrack base 0.8.6: no knob step of 0, and a freeze keeps the frozen code's stack, 2 December 2026

## Why

- Field, base 0.8.5, 30 November 2026: one unit froze until a power cycle while playing, 28 minutes into a session. The freeze record's four program counters were 0x40032468 and 0x4003246a in the UI task: stock's default knob stepper (0x4003240c), in the loop that takes the knob's step off its accumulator while it covers one. With a step of 0 that loop never ends. The record could not say who called the stepper, so the cause stays open.
- `fxpage.s`'s `mw_knob_step` stages a module knob's step as 32768 / max(count, 40). Over 32768 values that is 0. No released module has such a knob, and that unit's Part held only stock effects and machines, so this is not that freeze's proven cause. It is the one way the base's own code can hand the stepper a 0.

## Changes

- `mw_knob_step`: a step of 0 becomes 1 (a detent moves 256 values).
- `diag.c`: at the first freeze sample (5 s), the 32 bytes above the frame interrupt's exception frame, the interrupted code's stack as `crash.s` keeps it for a crash, go to battery RAM `MWFS` (0x100f91c8, `battery-ram.json`), under `MWFZ`'s magic and boot. `FREEZE_PC` carries them in `fx` and `keys`. A loop's return address there names its caller. `freezeStack()` decodes them, and the pull script and `device.mjs diaglog` name them from a kept build's symbols.

## Builds

- base 0.8.6 `bcb211e3521a77ac52059ec381c4f01bcac1d191d64d9d2a46999bace5597bb7` (source 201178e25); package `54a9eb11…`, fills `adb8538a…` (unchanged).
- browser `.bin` = `build_core.py` `.bin`: `a2d837b40b3c25abd50abccc3bb5d21495d374dc9f643129d6c026f820d016ac` (851,116 bytes). Packed 851,100 of 851,712, 612 free: 88 more than a1ac4d53; MAIN 1,365,600 (+144).
- `octatrack:module-packages -- --base-only` relinked the base-bound rows: only `requiredBase` changed, no package bytes.
- The `--dev` twin with every beta flag packs 336 bytes over a flash slot (about 250 of them before this change), and `build_core.py` stops before writing `MAIN.raw`. A RAM-boot twin for these tests drops `--sample-editor`: 840,096 bytes, MAIN `~/.cache/modwerk-local/ot/freeze-stack-twin` on the owner's computer.

## Tests

- Emulator (`sdk/tests/test_knob_step.py`, own MAIN image): case F, a module knob of 65,536 values. Before the change the stepper never returned (the fixture's step budget ran out); after it, the step is 1 and one detent moves 256 values. Cases A-E unchanged: 9 checks pass.
- Host (`test_diag.c`): the record carries the stack for a 0-byte and a 2-byte frame pad, and 0 when the frame is not the frame transfer's. Decoders: `device-log.test.ts`, `diagnostics-pull.test.mjs`.

## In the emulator (not hardware evidence)

`ot_emu --interactive --mkii --dsp --frame` (the adapted build) on the development twin, `pace on`, about 11 % of real time. `--dsp-rt` faulted at start (DSP PC 0xfff000), so frames stood still and no freeze was ever seen; plain `--dsp` runs them. `freezetest:8` over the USB bench, then `diaglog`:

- FREEZE `a=22069` (8 s of frames) and FREEZE_PC with `its stack held 0x7d4044c7 0x3ef14800 0x4 0x1 0x4d 0x0 0x0 0x0`: capture, battery RAM, record and decoder work end to end.
- All four samples were at level 5, in stock's frame handler's mixing loop (0x4000ced4): the emulator spends its time there. That handler opens a 252-byte frame whose first longs are the interrupted code's saved d0-d7, so the eight longs are the frozen loop's registers: `0x3ef14800` is 8 x 132,000,000, `test_freeze`'s bound. The bytes are read from right above the frame, as meant. A level-0 sample, with a return address, needs the unit.

## On a unit

Not tested on a unit: none was on USB on 2 December. Needed, about two minutes, on the development twin of this source:

1. `npm run device -- boot <twin>/core`, then `npm run device -- do 'freezetest:8 w12000 diaglog'`. The FREEZE_PC line ends `its stack held …` with a return address in the base's UI tick (`test_freeze`'s caller, named from the twin's symbols). That proves the bytes sit where `diag.c` reads them on the unit's own interrupt frames.
2. A module select and a 0..127 module knob (Midiverb's PROG, any module effect's first knob) step as on 0.8.5: the guard changes only counts over 32768.
