# DJ Xfade testing

What was run, on which build, and what it showed. Emulator and hardware results are kept apart; "not tested" means exactly that.

## Host (5 December 2026, macOS, Apple clang, m68k-elf-gcc from Homebrew)

`python3 -B verify.py`, all passing:

- `xf_tables.h` matches `gen_tables.py`; `dj_xfade_core.s` matches `dj_xfade.c` compiled with `-mcpu=5475 -O2`.
- `test_xfade.c` with the host compiler (`-Wall -Wextra -Werror`):
  - Group A = T1, group B = T4: at position 127 T1's MAIN word stays 0x7f00 and T4's is 0; at 0 the reverse. Ungrouped slots, every cue send, table index, split and the bus words after the slots are unchanged.
  - EQUAL POWER over all 128 positions: the two groups' power sum is 1 within 0.00016; the middle is -2.96 dB each.
  - LINEAR: -6 dB each in the middle (within 0.4 dB). CUT: both full in the middle, closed at the end, open four steps from it.
  - A slot already 0 (muted) stays 0. Inputs AB and CD are slots 8 and 9. Positions outside 0-127 clamp; a corrupt saved word cleans to nothing grouped.
  - The settings page: eleven rows with their values, three choices per row, labels within 15 characters, out-of-range choices ignored.

Static size: `m68k-elf-size` 1,913 bytes of text (768 of them the curve tables) and 4 bytes of bss.

## Under the ColdFire port

Base with `ev_level_page` (draft PR repeat98/modwerk#2694), development twin f9ad477959d2565b on OS 1.40C, 6 December 2026, `npm run test:procedure -- dj-xfade --no-unit` with its emulator rehearsal (ot_emu, no DSP): the package `dj-xfade.mwrm` (SHA-256 383b655c…) installed as a trial beside nothing else, 12 of 12 Part switches ran, the inventory came back unchanged, result passed. Not hardware evidence. The frame checks did not run (the emulator's DSP frames stand still without `--dsp`), so the hook itself was not exercised.

Second run, 10 December 2026, same twin, `ot_emu` with both DSP cores in lockstep (`--dsp --frame`, no `--dsp-rt`: under `--dsp-rt` the frame counter stayed at 0 on this Mac), a fresh set and empty project made on a scratch card from the emulator's own menus, package `dj-xfade.mwrm` built by `module:dev --build-only` and accepted as a trial. Read with `npm run device -- mem` (not hardware evidence):

- PROJ > MODWERK > SETTINGS lists DJ XFADE; its page shows TRACK 1... with `-`; TRACK 1 set to GROUP A and TRACK 4 to GROUP B from the menus, the list then shows A and B.
- The level page at the hook holds each slot's MAIN word at halfword 4k+1 (0x6c00, LEVEL 108 on the empty project).
- Crossfader raw 255: position 127, T1 0x6c00 (full), T4 0. Raw 0: position 0, T1 0, T4 0x6c00. Raw 128: position 64, T1 0x5b18, T4 0x5a88, the EQUAL POWER values `gen_tables.py` gives (-2.9 and -3.0 dB). T2, T3, T5-T8, the inputs and every cue word unchanged throughout.
- Seen in passing: YES on a choice marks it and stays in the choice list; NO returns to the page. That is the base's shared settings list, not this module's code.

Not tested here: mutes and solos at the hook, CURVE LINEAR and CUT on the unit's path, the sound, which physical end of the fader reads raw 255, a scene morph beside it, a power cycle keeping the settings.

## On the unit

10 December 2026, the developer's Octatrack MKI, OS 1.40C, the development twin f9ad477959d2565b RAM-booted (nothing flashed, the card's kept set left alone), package SHA-256 383b655c… as a 15-minute trial with no Keep, on the developer's own project:

- The trial ran with no crash, stall or refusal logged (`npm run device -- try --seconds 900`).
- Reported by the developer, not observed by the agent: tracks 3 and 4 grouped on the settings page, the crossfader moved, "klingt gut" (sounds good). Group A plays at the fader's left end, the scene A side, as the README says.

Not tested on the unit: LINEAR and CUT, clicks on fast moves, scene locks on grouped tracks, mutes and solos, CUE, the inputs, Part change, a power cycle keeping the settings, the CPU price (`npm run device:price`).

## Stock flows

Not tested. To compare with and without the module: the crossfader with scene locks on grouped and ungrouped tracks, mutes and solos (stock and Mute Modes), CUE and cue levels, recorders with track and MAIN sources, Part change and reload, project load, power cycle.

## Performance

Not measured. Listing it needs evidence/performance.json (`npm run perf:audit -- template coldfire`) and a CPU price measured on a unit.
