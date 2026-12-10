# Model:Cycles base source

Modwerk's base for Model:Cycles OS 1.13 is Modwerk's own source (GPL-2.0-or-later). `core/core.s` is the hook bus,
the Digitakt II's `core.s` byte for byte (28 November 2026). `core-mc/` is the core's recipe (`mod.json`: the boot's two
displaced calls, the cache invalidation and `core_boot_init`), the OS's own routines and data by name (`fw.s`, 25
`fw_*` symbols, no bytes) and `ev_boot` (`boot.s`); `../include/model-cycles/` declares them for C (`core.h`) and
assembly (`core.inc`). These replaced drumkilla's core-mc 0.3 from
[Elekloader v0.11.0](https://github.com/elekloader/elekloader/releases/tag/v0.11.0) on 28 November 2026, with the same
names, values and sites, so whatever was built for core-mc 0.3 links to this core; the
[import record](../../../imports/core-mc-source-f20ffda.json) stays as history. The core's five stock sites (boot,
`ev_tick`, `ev_draw`, `ev_key`, `ev_enc`) are in [base.json](base.json)'s `common`, each named by its stock bytes'
length and SHA-256.

[base.json](base.json) builds the core's `mod.json` and adds one hook, `ev_key_leds`
([base/key-leds.s](base/key-leds.s)): the key-LED frame after the LEDs are cleared and before the stock views set
theirs, as the Digitakt II has it. Its site is the frame's clear call (`0x40006a6e`); `fw_led_set` names the OS's own
setter, declared for C in [`../include/mc/core.h`](../include/mc/core.h). [events.json](../events.json) lists all six
hooks.

The base also owns the machine table `mw_machines` ([base/machines.c](base/machines.c), [base/machines.s](base/machines.s),
[`../include/mc/machine.h`](../include/mc/machine.h)): eight added machine slots, 6 to 13, after the six stock machines.
It moves the tables the OS reads per machine (the parameter descriptors, their per-machine and CC rows, the names, the
voice loop's update and render tables and its machine map) into its own memory, sized for fourteen machines, and owns
the 112 sites that read them: 48 references (`keep2`), 48 bounds (`bytes`) and 16 detours. Every bound is fixed at
fourteen machines and every slot has its descriptors from boot on, so no stock code changes when a module comes or
goes: a machine module contributes one record, linked into the build (the table's collection) or from its runtime
package (the loader puts it in the table's row; [base/tables.h](base/tables.h) reads both), and the next UI tick copies
its names and defaults into what the OS shows. The voice loop's update and render of an added slot
are the base's, which call the record the row holds or stay silent. The MACHINES wheel and the machine setter reach the
stock machines and the filled slots only, and the card's marks count them; without a record every stock flow is as it
was. The sites, and what each one is for, come from Modded-Cycles' and model27's reading of OS 1.13 (both MIT);
the code is Modwerk's.

A collection's number in `mod.json` is the size of one entry in bytes (a handler's address, 4), not a count of
handlers: the linker puts every subscriber of a hook in its table.

The recipe checks that the base keeps every site, export, import, weak symbol, contribution, collection, requirement
and conflict of the released `core-mc-0.3.elemod` (pinned in
[`sdk/imports/elekloader-core-mc-v0.3.json`](../../../imports/elekloader-core-mc-v0.3.json)). To reproduce it, build with
the toolchain of `sdk/build/Dockerfile`, the kit-pinned Elekloader SDK and your local copy of the exact stock OS:

```sh
npm run machine:base -- model-cycles --stock /private/model-cycles_OS1.13.syx --out /private/mc-base
```

## Results

- Built 2026-12-07 with the PRESET browser for sample machines (`base/sample.s`, `mw_sample_browse` in `base/sample.c`):
  on a track whose machine plays samples a sample file opens as the track's sound naming it, and the cursor's preview
  marks it for the pads and the TRIG keys and loads it into the pool; a file opened or previewed, and the cursor
  moving on, make the next tick look at every sound, so the preview loads and the old one goes at once. Rebuilt
  2026-12-08 on the pool with the full-table message, the preview naming its file by a number of its own (`PREVIEW`)
  instead of taking one of the 1,023 (`b8a0e534…`), on the pool's check of a loaded record's id (`2560ecee…`), and
  2026-12-10 on the pool's end mark where stock leaves +96 unset: package `ea108c48…`
  ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 59794 `.run`, 136784 `.bss`, 140 sites. Host test
  `test_sample.c`; on a unit with the test machine as recorded, on `f370f92e`, `b8a0e534`, `2560ecee` and `ea108c48`
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#the-preset-browser-for-sample-machines-base-b8a0e534-8-december-2026)).
- Built 2026-12-10 with stock's end mark where stock leaves +96 unset: after stock converts a record from version 1
  (0x4005cbec) and after it reads a preset file shorter than a record (0x400a2a28), the base writes 0xbacef00c there,
  so a stock machine's track never takes a sample's id from what the converter's memory or the reader's stack held
  before. Package `2e62c60f…`, 94 bytes `.boot`, 58978 `.run`, 136672 `.bss`, 138 sites. Host test `test_sample.c`; on
  a unit inside #2808's `ea108c48` as recorded
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#stocks-mark-where-stock-leaves-96-unset-base-2e62c60f-10-december-2026)).
- Built 2026-12-08 with the record's id checked on a load: stock leaves +96 unset when it converts an older record
  (older presets and projects), and that word took a number, or showed "Too many samples!" on a full table. It is now
  an id only on an added machine's record or when it has a number already or is in the +Drive's index. Package
  `b97f3fa4…` ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 58810 `.run`, 136672 `.bss`, 136 sites.
  Host test `test_sample.c`; on a unit inside #2808's `2560ecee` as recorded
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#the-records-id-on-a-load-base-b97f3fa4-8-december-2026)).
- Built 2026-12-08 with a message for a full number table: once all 1,023 numbers are given, a new id gets none (a load
  leaves the sound without a sample, `mw_sample_choose` leaves it as it was) and an `ev_draw` handler shows "Too many
  samples!" for about 3 s, where before the sample was lost without a word. Package `5ebaf238…`
  ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 58622 `.run`, 136672 `.bss`, 136 sites. Host test
  `test_sample.c`; not run on a unit
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#a-full-number-table-base-5ebaf238-8-december-2026)).
- Built 2026-12-08 with the sample pool looking at its sounds in passes: every sound in the tick after a choice, a
  loaded record or a change of the machine table, otherwise one kit, the working kit or the live sounds per tick (98
  ticks, about 3.3 s); a slot goes back after a whole pass, or two passes kit by kit, that found no sound naming it.
  64 KB read per tick instead of 128 KB. Package `ec235d95…` ([base-binding.json](../base-binding.json)), 94 bytes
  `.boot`, 58221 `.run`, 136668 `.bss`, 136 sites. Host test `test_sample.c`; on a unit as recorded
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#the-sample-pool-in-passes-base-ec235d95-8-december-2026)).
- Built 2026-12-07 with the sample pool for sample machines (`mc/sample.h`, `base/sample.c`): a sound names its
  sample by a number in k 27, its id saved at the record's +96 (`switches.s` calls `mw_sample_saved` and
  `mw_sample_loaded`), and the ids that sounds on a machine with `MW_MACHINE_SAMPLES` name load from the +Drive into
  `0x43000000–0x46000000`; P1 to P4 stay every machine's own: package `6417185c…`
  ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 57901 `.run`, 136644 `.bss`, 136 sites. Host test
  `test_sample.c`; on a unit with a test machine as recorded
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#the-sample-pool-base-6417185c-7-december-2026)).
- Built 2026-12-01 with a p-lock of an added machine saved as CHORD even when the pattern's file has no room for its
  row of index 33 (before, that row of k 9 kept the added machine, which stock reads): package `6ecdd4b9…`
  ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 55161 `.run`, 125356 `.bss`, 136 sites. Host test
  `test_fallback.c` (a full file); on a unit as recorded
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#a-full-p-lock-file-base-6ecdd4b9-1-december-2026)).
- Built 2026-12-01 with the sound word's knob pictures (ABI 2) and every table read from the build as well as from
  the loader's row (`collections` in base.json, [base/tables.h](base/tables.h)): package `50a44d75…`
  ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 55125 `.run`, 125356 `.bss`, 136 sites. Flashed on a
  unit alone with the Attack module loaded over USB, and with Attack linked into the image through a power cycle
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#tables-in-a-build-base-50a44d75-1-december-2026)).
- Built 2026-12-01 with the voice hooks and the sound word (k 31, `mc/voice.h`) on top of the params, and the LFO and
  velocity destinations set only where they have an owner: package `6723c268…`
  ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 53701 `.run`, 125356 `.bss`, 136 sites. Flashed on a
  unit with an Attack module (`49e751ef…` before the destinations' fix), as recorded
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#voice-hooks-and-the-sound-word-base-6723c268-1-december-2026)).
- Built 2026-12-01 with the machines' params P1-P4 and the stock fallback (an added machine saved as CHORD where stock
  reads it): package `12c3fee4…` ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 52088 `.run`, 125172
  `.bss`, 136 sites. Flashed on a unit, with `841c3411…` (the knob lookup through its vtable entry, 52076 bytes `.run`) and the
  params before it (`af9b5c71…`, 51008 bytes `.run`), as recorded
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#the-machines-params-and-the-stock-fallback-base-12c3fee4-1-december-2026)).
- Built 2026-11-30 with Modwerk's own core, the machine table and its switches, and the held sites of
  base/model-cycles-next (a module never patches over the base's sites): package `7b0c96d9…`
  ([base-binding.json](../base-binding.json)), 94 bytes `.boot`, 47540 `.run`, 125060 `.bss`, 126 sites. Before the
  held sites, `23a7a53a…` had 46512 bytes `.run`. Both flashed on a unit: the machine table and its switches as
  recorded ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#the-machine-table-and-its-switches-on-the-own-core-base-23a7a53a-30-november-2026)).
- Built 2026-11-28 with Modwerk's own core: package `dda53ffd…` ([base-binding.json](../base-binding.json)), 94 bytes
  `.boot`, 38250 `.run`, 115796 `.bss`, 8 sites; its exports, imports, sites, tables, contributions and every `fw_*`
  value equal those of `485c526a…`, the hook-bus base before it. Not yet run on a unit.
- Built 2026-11-25 with m68k-elf GCC 16.2.0 and binutils 2.47 against the kit at `3b31ef3`: package `646706ff…`
  (see [base-binding.json](../base-binding.json)), 76 bytes `.boot`, 38214 `.run`, 115796 `.bss`, 8 sites, with the
  link, the audio load, the log and the runtime loader ([LINK.md](../LINK.md)). Before it, `4d4d91d2…` (24 November,
  before the review fixes and whole-reply sends) had 37994 bytes `.run`; before the link, `2e5243e6…` had 220
  bytes `.run`, 16 `.bss` and 6 sites. core-mc 0.3's release has 180 bytes `.run` and 5 sites.
- Built 2026-11-24 on the hook-bus base before the own core, with m68k-elf GCC 16.2.0 and binutils 2.47 against the kit at `3b31ef3`: package `375717e1…`
  (see [base-binding.json](../base-binding.json)), 76 bytes `.boot`, 45008 `.run`, 124992 `.bss`, 120 sites, with the
  machine table; before it, `4d4d91d2…` (37994 `.run`, 115796 `.bss`, 8 sites) had the link, the audio load, the log
  and the runtime loader ([LINK.md](../LINK.md)), and `2e5243e6…` 220 bytes `.run`, 16 `.bss` and 6 sites. core-mc
  0.3's release has 180 bytes `.run` and 5 sites.
- The machine table on a unit (`375717e1…`, RAM-booted): the stock machines, wheel and marks as stock without a
  record; a test machine on trial in its slot, played and named; taken out, its track silent and "----"; put back, it
  plays again ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md#the-machine-table-base-375717e1)).
- An image of stock OS 1.13 with this base and a test module that blinks TRIG 16 through `ev_key_leds`, asking for each
  LED frame from `ev_tick` (`7bdfbcde…`), runs in digiemu and on a unit as expected: TRIG 16 blinks in every view, over the stock LEDs
  ([record](../../../../docs/verification/2026-11-23-model-cycles-base.md)).
- The first build of this base (`dee352df…`, without `ev_key_leds`) booted on a unit and behaved as stock. Its copy of
  core-mc's `mod.json` set every collection to 8, read as room for eight handlers; 8 is an entry size, so the linker
  would have refused every module. This base keeps the release's 4.
