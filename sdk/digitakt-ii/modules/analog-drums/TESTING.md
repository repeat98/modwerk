# Analog Drums testing

## 0.1.0-experimental (the drum models)

- **Assembly:** `src/player.sharc` assembles with `assembleSharc`: a 4,544-byte code block from L2 `0x200e0000` and the 2,816-byte recipe table from `0x200e4000`; working words from `0x200e6000` (not loaded), all inside the claimed range.
- **Simulation (local, not hardware evidence):** a source-level simulation of the player's SHARC subset (float32 arithmetic, an 8-bit RECIPS seed, ALU-only flags, FIX both rounding and truncating), outside the repository, ran every instrument in all four models for 1.5 s at TUNE 0, TONE half, DEC full, ATK 0, plus TONE, DEC and ATK at their ends and the pitch at 1/8 and 8 times. Each case: no NaN or infinity; every register the stock player keeps came back unchanged; the second voice of the pair copied the first; output within the clean models' peak of about 0.36 (0.4 is a full-scale sample) and the D models' 0.4. Kick 808 measured 50 Hz, toms 113 to 275 Hz while sweeping, hats' and cymbals' centroids 7 to 13 kHz. The simulation found two bugs before any unit did (a loop counter shared with a filter register; `R0 = FIX F0` overwriting the float it rounds), both fixed.
- **Cost (simulated instruction count, one voice, worst block):** about 3,800 for kick and toms, 4,500 for snare and rim, 3,000 for the clap, 5,200 for hats, cymbal and cowbell; the odd voice of a pair copies (about 100). A stock SAMPLE voice measured about 3,500 in the emulator, and the block has 666,667. Not measured on a unit.
- **Assumption to check on the unit:** the pitch reads the step as Morpha's player does (a step of 0.25 plays C4). If the drums sound an octave off, that constant is wrong.
- **ColdFire build:** compiled in the pinned toolchain (`scripts/build-elemod-isolated.sh`, source commit `f7795fa2e`).
- **Local image:** `scripts/link-image.mjs` in the same toolchain, the author's stock `Digitakt_II_OS1.17.syx`, base `modwerk-base-digitakt-ii-d7ec4d3c.elemod` and this module; version `AD02`, sound chip composed. Image SHA-256 `20b3b1e439c6b380d000fed7a56cfb4ec93ee9ad39027a5e1e53f321ac903148`.
- **Hardware:** not tested.
- **Emulator:** not tested.

## 0.1.0-experimental (first prototype: a silent player)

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
- **Stock 1.17 (author's report, 7 December 2026):** with the stock OS flashed back, SETTINGS had no "1T3 Voice" row, so that row comes from the Modwerk base.

Every item in docs/module-guides/machines.md (Digitakt and Digitone section) and docs/TEST_PROCEDURE.md is not tested. Firmware, dumps and build outputs stay out of this folder.
