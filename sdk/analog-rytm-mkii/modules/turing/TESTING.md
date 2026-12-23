# Turing testing

Work in progress (0.1.0-experimental). Nothing here qualifies a release yet. Keep firmware, dumps and build outputs
out of this folder.

## Host tests

`tests/host_test.c` (register, LCK, LEN, depth, scale snapping, bake preview): all pass (22 December 2026).

## Development builds, 22 December 2026

Built from branch `module/turing` (on upstream `0f5be3923`), linked with `link-image.mjs` on the plain development
base (core 0.7.1) and stock OS 1.74, Turing as the only module. Unit: paulsso's Analog Rytm MKII, flashed development
base DV01, test builds RAM-booted over USB.

| Build | Where | Observed |
| --- | --- | --- |
| TU03 | rytm-emu | Boots, no faults. LFO steps LFO, TURING, LFO. Loop cells, DST list, bake writes locks. |
| TU04 | unit | TURING page, DST list, LCK below 64 rewrites while playing, YES bakes (DST back to OFF). BD TUN locks in whole semitones; CH LEV bake matched the loop exactly at LCK 127, DEP +63. |
| TU06 | rytm-emu | All four values always on the page; FUNC + turn on C sets LCK 64 from 34 and from 104. |
| TU07 | unit | Plain trig keys on TURING go to stock (trigs, GRID RECORD) and leave the loop alone; FUNC + T16 flipped cell 16. |
| TU08 | rytm-emu | NO right after YES puts BD's TUN locks in A01 back byte for byte (steps 1-11 read), DST back to TUN; a bake over an earlier bake, then NO, gives the earlier bake back. |
| TU08 | unit | BD, DST SWD, pattern A01 empty of locks: YES locked SWD on all 16 steps, NO put all 16 steps back byte for byte (1408 bytes read), DST back to SWD, "UNDONE" shown. The header shows "K001:KIT 1" instead of "TURING" after a bake: stock does the same on every page (rytm-emu: FILTER and LFO show their name on entry, the kit name a few seconds later), so not a bug. paulsso on a clean track: the lock trigs the bake added stayed after NO (stock's lock trig maker does nothing with on 0). |
| TU09 | rytm-emu | Undo puts back each made step's trig flags as read before the bake. turing-undo and turing-bake pass. Lock trigs gone after NO: not yet seen on the unit. |
| TU09 | unit | Documentation captures (media/capture.json): page, list, BAKED, UNDONE. |
| TU09 | unit | paulsso, clean track: YES made lock trigs on the empty steps, NO removed them ("UNDONE"). Trig LEDs: paulsso saw the loop on the trig LEDs in GRID RECORD and outside it. |

## Source binding

`evidence.sourceSha256` is the SHA-256 of the JSON object mapping `build.json` and every file in `src/` (sorted) to its SHA-256. TU09 was built before a comment-only edit of `src/main.c`; relinking the edited source gives the same image (2a29bb27…).

## Package, 23 December 2026

Compiled in the pinned toolchain (`build-elemod-isolated.sh`, image `sha256:a3cec3b0…`) from commit 96f9207c8: `sdk/imports/packages/turing/turing-0.1.0-experimental-os1.74.elemod`, SHA-256 d691a9c5… (source tree 9ef35804…). Linked with `link-image.mjs --elemod` on the development base it gives TU09's image byte for byte (2a29bb27…), the build every unit result above from TU09 is about.

## Memory and load, 23 December 2026

- Memory: linked on the development base, the shared mod area's `ramSpare` drops from 3,688,044 to 3,678,596 bytes with TURING (9,448 bytes); fast SRAM unchanged (0).
- Audio load: the base's load reading over the link, window average of eight readings 2.5 s apart, pattern A01 playing, BD's DST on TUN. TU09: 52.05 % and 52.08 % in two runs. DV01, the same base without TURING, same project: 51.48 %. So about 0.6 % of the audio block. Window peaks 63.2 % to 64.8 % with and without.

Not tested yet: audio of baked locks judged by a
person, persistence across a power cycle, Turing beside other modules, UI tick and drawing time. Live modulation is not possible yet:
it needs a base hook, requested from the owner on the board (23 December 2026).
