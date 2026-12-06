# Analog Drums testing

## 0.1.0-experimental (first prototype: a silent player)

- **Assembly:** `src/player.sharc` assembles with Modwerk's SHARC assembler (`assembleSharc`): one 72-byte code block from L2 `0x200e0000`, player entry at program counter `0xbf0000`.
- **ColdFire build:** not run yet (the m68k-elf toolchain image is not built on the author's computer).
- **Local image, emulator, hardware:** not tested.

Every item in docs/module-guides/machines.md (Digitakt and Digitone section) and docs/TEST_PROCEDURE.md is not tested. Firmware, dumps and build outputs stay out of this folder.
