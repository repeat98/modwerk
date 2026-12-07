# Analog Drums testing

## 0.1.0-experimental (first prototype: a silent player)

- **Assembly:** `src/player.sharc` assembles with Modwerk's SHARC assembler (`assembleSharc`): one 72-byte code block from L2 `0x200e0000`, player entry at program counter `0xbf0000`.
- **ColdFire build:** compiled in the pinned `sdk/build/Dockerfile` toolchain (`scripts/build-elemod-isolated.sh`, source commit `393994674`): the package contributes one `core_machines` entry and a version-2 sound-chip part (one 96-byte code block at L2 `0x200e0000`, the player for type 8).
- **Local image:** `scripts/link-image.mjs` in the same toolchain, from the author's stock `Digitakt_II_OS1.17.syx` (SHA-256 `26c22f66…50d5`), the Modwerk base built by `npm run machine:base` (`modwerk-base-digitakt-ii-d7ec4d3c.elemod`, matching `base-binding.json`) and this module; version `AD01`, sound chip composed. Image SHA-256 `f93429615a4b12bffc3c151e0b0c657ca56c11a5a6256201e64da1d264c2fb63`.
- **Hardware (author's report, 7 December 2026, the author's Digitakt II, image above sent with Elektron Transfer):**
  - The unit started normally.
  - SETTINGS opened normally; its last row read "1T3 Voice" (the base's linked-voices row, not this module's).
  - AnDrums was in the SRC page's machine list and could be chosen.
  - Knobs B, C, E, F and G showed this machine's names.
  - Its track was silent when triggered, as this prototype's player writes silence.
  - Everything else behaved normally.
  - Save, then reload: the track kept AnDrums.
- **Emulator:** not tested.

Every item in docs/module-guides/machines.md (Digitakt and Digitone section) and docs/TEST_PROCEDURE.md is not tested. Firmware, dumps and build outputs stay out of this folder.
