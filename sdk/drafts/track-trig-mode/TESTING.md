# Track Trig Mode testing

## On the unit

Not tested on this Modwerk build. Hardware tests are planned for 7 December 2026.

Upstream (octabam, not this build), as its README reports: Hteah's MKI runs ACCLOOP15 (switching, save, reload, power cycle) and ACCLOOP17 (the QUICK MUTE exit fix); octabam's emulator gate `upstream/tools/verify/verify_track_trig_mode.py` on its native remix.

## Software checks

- `verify.py`: the base's take-hook dispatcher frame at 0x400866cc, 0x400867a2 and 0x400888aa is 32 bytes as `TAKE_FRAME` assumes; `trigmode.s` assembles with m68k-elf-as. Passed 6 December 2026.
- Emulator: not tested.

## Stock flows

Not tested. To compare with and without the module: FUNC + UP / DOWN in every trig mode, track changes in each mode, MIDI mode, SAVE PROJECT, LOAD PROJECT, RELOAD PROJECT, a power cycle, and loading a saved project on the stock OS.

## Edge cases to run

- A project saved without the line: every track starts unset.
- The line beside Scale Quantizer's lines: both modules read back their own.
- A short or bad `#TRIG_MODES=` line: what was read stays.

## Performance

Not measured. Nothing runs per frame; work happens on a key press, a track change and project load or save.
