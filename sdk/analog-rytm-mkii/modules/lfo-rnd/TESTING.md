# LFO RND — test report

- Module: `lfo-rnd` 1.2.2 (1.2.1 and 1.2.0 below), for Analog Rytm MKII OS 1.74 on core-ar2 0.4 and later; Modwerk's base is core-ar2 0.7.
- Source: https://github.com/Iced-Cream/rytm2_mods at `e029f7540c2df2a5185620ca68b4c08579e120c6` (tag `v1.3`), `lfo-rnd`.
  `include/ar2-1.74.inc` (`c57431f7…874b`) and `shared/shared.s` (`8cc89465…62d6`) are byte-identical to it.
  `src/lfo-rnd.s` (`434dd93f…9c0b`) is rytm2_mods' `lfo-rnd/os1.74/lfo-rnd.s` (`9363d09a…f648`) with six comments
  reworded so none quotes a stock instruction; it assembles to the same bytes (the package reproduces with `--check`).
  1.2 changed `src/lfo-rnd.s` and the sites only: the page, its four knobs and the LFO key's second press are entries in
  core-ar2's `core_pages`, `core_params` and `core_view_pages` instead of 1.1's detours at the entries of page_info,
  page_get_value, param_apply_delta and param_value_text and its own list for the LFO view, which core-ar2 0.4 and later own.
- Original: MrScruff's rytm-mods `0004-lfo-rnd`.
- Stock OS 1.74: `.syx` `cb0f99d6…e123`, main OS `34cd0c4d…1f3b`.
- Tested build P4A4 (OS 1.74, core-ar2 0.4's first version + all eleven rytm2_mods ports, lfo-rnd 1.2 from rytm2_mods `7ff47d7`): `.syx`
  `1c0311697543789316c10dbbbfa78b9a717a180eb26611f2f0d1b732a428d65c`.
- Tested build Q4A4 (core-ar2 0.4's second version + the same eleven, lfo-rnd's page-key list through `core_view_pages`, rytm2_mods `d20f352`): `.syx` `aeeefc50…`.
- Tested build U4A4 (OS 1.74, core-ar2 0.4's final version + the same eleven, the bytes of rytm2_mods v1.3, this folder's source): `.syx`
  `18681f8709242b9d3c5117335a81cd5659ea01c583e3e8477d536e379517b785`.

## 1.2.2: the destination list through the base (hardware ML03, 2026-12-13, and PV01, PO21, PS01, 2026-12-21; emulator 2026-12-12)

1.2.2 changes `src/lfo-rnd.s` and `build.json` only (`sourceSha256` `a4a418c1…a75d`): the six stock sites of the
destination list (setter, reader, the picker's two container-index calls, the knob's list call, the list builder) are
the base's `mw_param_stores` hook now, and LFO RND contributes one record, `lfo_rnd_store`, for ids 1..4. Read, write,
the list's entries and its left position are 1.2.1's.

| Check | How | Result |
| --- | --- | --- |
| Same screens as 1.2.1 | rytm-emu, the same plans on ML01 (1.2.2, hook base) and LR21 (1.2.1, base without it) | identical |
| DS1 list: open at the left, turn, NO, YES; DP1 | rytm-emu ML01 | passes |
| Beside MOD ENV on the same table | rytm-emu ML01: both lists open and commit on their own; DS2 turned while DS1's list is open does not move it | passes |
| Stock LFO DST | rytm-emu ML01 | unchanged |
| On a unit | ML03 in RAM (`60e9c692…66e8`): DS1's list opens at the left and NO closes it (ML01's screens); both modules played together by hand: "Todo bien" | passes, by ear |
| Saved setting, power cycle | PV01 on a unit, with ANALOG BD: DS1 and DP1 set, kit saved, power cycled, kit reloaded | passes: "si todo carga OK" |
| A kit saved with 1.2.1 | on a unit: saved on PO21 (1.2.1, the base without the hook), power cycled, loaded on PV01 (1.2.2) | passes: "yes it all works" |
| On the voices and send-bus variants | on a unit, by ear: PV01 beside ANALOG BD, PS01 beside CHORUS | passes; PS01: "los 2 funcionan" (both work) |
| On the merged release base (send-bus) | PR04 on a unit, from RAM, 2026-12-23: with BD ANALOG and CHORUS, about a minute by ear; a kit saved and reloaded on the image loaded before it (merged packages too), then a power cycle | passes, by ear: "ahora al encenderlo suena igual" (now, switched on, it sounds the same); DS1 and DP1 were not read back |

PR04, `.syx` `2c3d352f4e50b88f029d5ab6b15551378ffe92d2c2c066e70ec04d5509c5b400`: release package `fbe48e6c` (send-bus, with the hook and the runtime
loader), LFO RND 1.2.2, CHORUS and ANALOG BD. The merged plain (`76c9071c`) and voices (`92f8bae9`) packages have no unit result of their own.

The 21 December builds, all OS 1.74 on dev bases (core-ar2 0.7.1), on chevyone's Analog Rytm MKII:

- PV01, `.syx` `72a32453feab61bd38af910ea28453540639a5cfceff0fe350e95cdcdbf860cd`: voices variant with the hook (`9356ccd4`), LFO RND 1.2.2, ANALOG BD. Flashed by the tester.
- PO21, `.syx` `d749efc3402151d90311aec7504c016a602b795b6a18099b61470628cc4c0771`: voices variant without the hook (`d90eb8a9`), LFO RND 1.2.1, ANALOG BD. Run from RAM.
- PS01, `.syx` `0c62b8963fe700ce25a4ab64102d7ef14a1e60abf1be799c4ce7efd00ea55bed`: send-bus variant with the hook (`c65fa0b9`), LFO RND 1.2.2, CHORUS. Sent as a RAM boot, but the unit then reported it as the flashed OS.

Not run on 1.2.2: a save to the +Drive sound library, and a kit from 1.2.0 or earlier. The kept values are the tester's
report; no screens were compared on these builds.

## 1.2.1: the knobs turn like stock (hardware T582, 2026-12-02; emulator 2026-12-01)

**Hardware, 2026-12-02 (run T582), LU13** (`22064377…6dbe`: Modwerk's base `ba530f45`, core-ar2 0.7, analoghealth 1.3 for remote keys and
this package), on the same Analog Rytm MKII with OS 1.74. Every plan and flash had passed in the emulator first.

1. LU13 flashed over stock and stock 1.74 flashed back, each in 77 s with no hang.
2. On BD, 16 detents of 4 counts and two 32-count flicks, a screen after each: DS1 moved as stock LFO DST and DP1 as stock LFO
   MUL for the same inputs (DP1 stops at its sixteenth stop in the flick, where MUL's 24 positions go on).
3. DS1 turned to AMP:Reverb Send and YES: DS1 reads REV. The list reopened on that entry and NO kept REV. DP1 reached 64, and both
   were kept after leaving the page and coming back.
4. By hand, DS1, DS2, DP1 and DP2 slowly and fast and LFO <-> LFO RND, against stock LFO DST and LFO MUL: "felt smooth enough"
   with the sequencer stopped, "felt smooth" with BD and SD playing.

The feel was judged from the screens and by hand; the audio path is unchanged from 1.2.0 (T207) and was not measured again.


Test procedure, 2 December 2026, at `21440b62c` (`npm run test:procedure -- lfo-rnd --stock … --elemod <plain base ba530f45> --label LP13 --no-unit`): software checks passed and the build was named (image `cdfa1eac…77fb`, compiled from this folder; the tested LU13 adds analoghealth for remote keys). Not run here: beside every other module (no Rytm gate yet), the DSP cost model (Octatrack only), the Rytm emulator cases, the soak and the price on the unit (none for the Rytm yet). The unit steps ran under elkbench as T582 above.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Stock LFO DST, DEP and MUL | 1.2.1 writes the turn fields of the parameter records of ids 1..4 | emulator: 297 stock screens equal to a stock-only build's, also after visiting LFO RND; T582: stock DST and MUL shots | unchanged |
| DS1 against stock LFO DST | the destination now takes DST's turn | T582: 16 detents and two flicks, a screen after each | same moves (reported from the shots) |
| DP1 against stock LFO MUL | the depth now takes MUL's turn | T582: the same inputs | same moves; DP1 stops at its 16th stop in the flick where MUL's 24 go on |
| List end, commit, reopen, NO | a destination writes on every step | T582: DS1 to AMP:Reverb Send, YES, reopen, NO | passes |
| Leaving the page and coming back | the copy runs when the page reads its values | T582: LFO, TRIG, LFO | kept |
| Turning while the sequencer plays | the copy and the writes run in the UI task | T582, by hand with BD and SD playing | "felt smooth" (reported) |
| Beside Sample Rate | Sample Rate patches the same knob handler, where the encoder profile is read | not linked together yet | not run |
| Saved setting, power cycle | storage | unchanged from 1.2.0 (T207) | not run on 1.2.1 |

**Emulator, 2026-12-01.** 1.2.1 changes `src/lfo-rnd.s` only (`sourceSha256` `93115d55…55c2`, by the method in
`evidence/source-parity.json`). Its package is `sdk/imports/packages/lfo-rnd/lfo-rnd-1.2.1-os1.74.elemod`
(`c2f324e4…f0cf50`, `.run` 1740 bytes). The full record is `evidence/emulator-1.2.1.json`.

- Cause of repeat98/modwerk#2499: DS1 and DP1 took the default encoder turn of the dead records they reuse, and DS1
  moved one list entry per whole step. 16 detents moved DS1 12 entries where stock LFO DST moves 2.
- 1.2.1 copies LFO DST's turn (record 67: its factors and encoder profile) to DS1/DS2 and LFO MUL's (record 65) to
  DP1/DP2, and moves one position per whole step.
- In analog-emu dtboot 48bcd3c on the dev base for core-ar2 0.7 (RG01, `349d4df9…7cb5`), compared on the same image:
  - **DS1 moves exactly as stock LFO DST in every case:**
    - 16 detents move both twice, on the 2nd and 9th detent.
    - A flick after a wake moves both 1 + 1.
    - Single +4, +8, +8 messages move both 0, +2, 0.
    - A 100-count panel spin moves both 5, a 30-count one 1.
  - **DP1 moves exactly as stock LFO MUL:**
    - 16 detents move both 12 positions, on the same detents.
    - A flick after a wake moves both 5 + 5.
    - Single messages move both +1, +2, +2.
    - A 30-count panel spin moves both 8; a 100-count spin takes both to their ends.
  - **The list keys behave as on stock.** DOWN/UP do not move the highlight; stock's own list does not move with them
    in the emulator either. YES commits the knob-moved entry, reopen lands on it, and NO closes.
  - **Two display-only differences**, neither moving a value:
    - 3 s after YES, LFO RND's label row is back to DS1 while stock still shows the value over DST. 1.2.0 showed the
      same.
    - On the first, swallowed turn from rest, DP1's label shows its value, as stock DEP's does. MUL shows its value
      all the time.
  - **Stock LFO DST, DEP and MUL screens are unchanged,** also after visiting LFO RND.
- Documentation captures (LR13, plain base `ba530f45`, `db1fb290…c888`): DS1 needs 87 steps of 4 counts to reach
  FILT:Frequency. The five frames are byte-identical to 1.2.0's.
- Memory: 1752 bytes of shared mod RAM. The plain base alone leaves 119004 bytes (link-image `ramSpare`); with this
  package it leaves 117252.

## Hardware: this package on Modwerk's base

On the same Analog Rytm MKII with OS 1.74, 2026-11-08 (run T207), Iced-Cream's unit ran LT12 under elklock:
`scripts/link-image.mjs` in `modwerk-source-tools` from stock 1.74 with the Modwerk base's plain variant (`ba530f45`,
core-ar2 0.7), analoghealth 1.3 (`c32aa50c`, remote keys and screen dumps) and this package (`9ff379de…4db6`), `.syx`
`f9622564736c613a638575e29d7484a0c2cee94fb4e8d05c9d8656f9581e01f1`. Every plan had passed the same steps in the
emulator first. LT12 was flashed over stock, the plans ran with remote keys and screen checks, and stock 1.74 was
flashed back.

1. Idle load before the first key: CPU 74.9 % and 74.6 % 30 s apart, DSP 70.2 %, heap flat.
2. On CP, LFO opened the LFO page; a second press opened LFO RND.
3. DS1's destination list confirmed FILT:Frequency and DS1 read FRQ. DP1's popup showed 64.
4. A 10 s take of CP playing 16ths (channel 5) at DP1 64, then one at DP1 0. Both had no dropouts. Over the 80 hits of
   each take, on the 125 ms step grid, the per-hit spectral centroid had a standard deviation of 5.66 semitones at
   DP1 64 and 0.45 at DP1 0, 12.6 times the spread: the cutoff moves note to note only with depth.
5. After a power cycle by hand without a save, LFO RND still read DS1 FRQ and DP1 64.

Kit save and reload and 1.0 kits were not repeated on this base (they passed on core-ar2 0.3 and 0.4 below).

## Hardware: 1.2 on core-ar2 0.4

On an Analog Rytm MKII with OS 1.74, 2026-10-21, Iced-Cream flashed P4A4, Q4A4 and U4A4 as part of the
core-ar2 0.4 unit test (runs T22, T23 and T25), ran the steps by hand and restored stock 1.74 after each.

P4A4 (Part A, the rytm2_mods pages through `core_pages` and `core_params`), the module's test steps:

1. LFO page, press LFO again: LFO RND with DS1, DS2, DP1, DP2.
2. Turn DS1: the destination list opens; pick FRQ, YES. DP1 to 32.
3. Play trigs on that track: the cutoff varies note to note. DP1 = 0: no change.
4. Save the kit, power-cycle, reload: the four settings are kept.
5. Power-cycle without saving the kit: the four settings are kept.
6. A kit saved with lfo-rnd 1.0: its settings show and play; change one, power-cycle, the change is kept and the rest are as they were.

Every step passed. Q4A4 moved the LFO key's second press into `core_view_pages`; the page keys passed beside the
other mods. U4A4 holds this folder's source: core's page step and title passed, LFO stepping LFO, LFO RND, LFO with
the header following; the six steps above were not repeated on it. Duration was not recorded. See
[the hardware report](evidence/hardware-testing.json).

On 2026-11-05 (run T133) the same unit ran V14H, core-ar2 0.10 with all eleven rytm2_mods ports, this module's
rytm2_mods v1.3 release object (`3cd13805…6a08`) among them, plus analoghealth for remote keys, as a load baseline:
the whole set idled at CPU 80.0 % (DSP 74.8 %) and reached 96 % (DSP 88.6 %) with notes on eight voice tracks.
This module's share was not separated.

## Hardware: earlier versions

- 1.1 (core-ar2 0.3 storage), 2026-10-20, C3A4 with all eleven v1.2 ports: steps 1 to 6 passed, with LFO RND kept
  through kit save and reload, a power cycle without a kit save, the +Drive sound library, and a kit sent and received
  by SysEx and by Overbridge.
- 1.0, 2026-10-14, R2T3 (core-ar2 0.1 with all eleven ports, run T9): the page, the sixteen-entry destination list,
  random offsets per note on two destinations, the list following the knob turned, no page on the FX track, and the
  settings kept through save, power cycle and reload.

## Source build comparison

Built from this folder with Modwerk's elemod builder and exported without firmware:

```sh
node scripts/build-elemod-packages.mjs --output OUT --source-commit SHA --module analog-rytm-mkii:lfo-rnd
node scripts/package-elemod-recipe.mjs OUT/analog-rytm-mkii/lfo-rnd/1.74.json sdk/imports/packages/lfo-rnd/lfo-rnd-1.2.0-os1.74.elemod
```

The cross assembler was GNU binutils 2.42 (`m68k-linux-gnu`, the source is assembly only), which reproduces the
committed Velocity Humanise 1.2.0 package byte for byte from the same commands; CI rebuilds this one in the pinned
`modwerk-source-tools` image (binutils 2.47) and requires it to match.

Compared with rytm2_mods v1.3's release object `lfo-rnd-1.2-os1.74.elemod` (`3cd13805…6a08`), the package has
identical sites (31, with the same stock guards and new bytes), relocations (9), symbols, exports, imports, storage
and `core_pages`, `core_params` and `core_view_pages` entries. `.run` is 1,664 bytes in both: every byte the release
object ships matches, and its 278 other bytes are runs elekloader's packager takes from the stock image at link time,
which this package carries as authored code.

The same package built in `modwerk-source-tools` (m68k-elf GCC 16.2.0, binutils 2.47) from source commit `751a4c4d`
(the same tree as this branch's first commit), materialised against stock OS 1.74 and linked with elekloader's released
`core-ar2-0.7.elemod` (`f1e9cb2c…c9c1`), gives main OS `8e19e468…733f`, byte-identical to the same core linked with the
release object (`scripts/verify-elemod-source-parity.mjs`, [source-parity.json](evidence/source-parity.json)). The
firmware and the linked builds stayed on the owner's computer.

## Emulator

[analog-emu](https://github.com/trigcondition/analog-emu) `4c07ed3` (trigcondition's Rytm and A4 emulator built on
rytm-emu), headless `dtboot`, the same input on LR12 and on stock 1.74 ([capture plan](media/capture.json)). LR12 is
`scripts/link-image.mjs` in `modwerk-source-tools`: the Modwerk base's plain variant (`ba530f45`) and this package from
stock OS 1.74, `.syx` `252003328bb687ed0996bb5b0073741dea0a56d65c8db46c70fb74534cd7ca26`.

- On BD, LFO opens the LFO page; a second LFO press opens LFO RND with DS1 and DS2 (LEV) and DP1 and DP2.
- Turning DS1 opens the destination list (CONFIRM? YES/N); YES on FILT:Frequency shows CONFIRMED! and DS1 reads FRQ.
- Turning DP1 shows the RANDOM 1 DEPTH popup stepping through the depths (10 in the capture).
- Stock with the same input gives byte-identical frames until the second LFO press, where it stays on the LFO page;
  afterwards its turns move LFO SPD and DEP.

The first pass's frame after the last list turn lagged one entry behind the selection YES confirmed; a zero-count turn
before YES lets the list settle, and the plan in `capture.json` has it. Key presses are 12M, as
[MODULE_UI_CAPTURES.md](../../../../docs/MODULE_UI_CAPTURES.md) asks. Playback and persistence were not exercised in
the emulator; the hardware runs cover them.

## Load and memory

Linked with `scripts/link-image.mjs` on the Modwerk base's plain variant: the base alone (BA12) leaves 119,004 bytes of
the shared mod area and 1,203,744 bytes of flash; with this module (LR12) 117,328 and 1,202,528. The module takes
1,676 bytes of RAM (`.run` 1,664, no `.bss`, no fast SRAM) and 1,216 bytes of flash, and 16 bits of sound storage
(`lfo_rnd_cfg` at sound bit 0 in LR12's lockfile).
The sequencer interrupt's detour reads the sound's field through `core_store_get`, which masks interrupts briefly,
once per voice trig. The audio interrupt's detour draws at most two offsets per voice track when a note starts and
adds the held offsets to their destinations every block. The page, knobs and lists run on UI edits and drawing.
Static reading, not a measurement.

## Not tested

- Kit save and reload, and a kit saved with lfo-rnd 1.0, on Modwerk's base (passed on core-ar2 0.3 and 0.4).
- DS2/DP2 and destinations other than FRQ on Modwerk's base.
- Beside Loop Sync, whose audio-interrupt site is next to this module's.
- Beside library modules other than rytm2_mods' own ports.
- Loading a kit saved with this module into a build without it.
